import { Router } from 'express';
import { isDomainError } from '../../src/lib/domainValidator.js';
import { maskEmail } from '../../src/lib/emailMasker.js';
import { clearCookie, clearSession, readSigned, setSession, setSigned } from '../lib/cookies.js';
import { jwtMeta } from '../lib/jwtMeta.js';
import { equalText, makePkce, safeReturnTo } from '../lib/pkce.js';
import { AuthError, publicUser } from '../lib/supabaseRest.js';
import { cooldown, rejected } from '../middleware/rateLimit.js';
import { requireOrigin } from '../middleware/security.js';

const PKCE_TTL = 600_000;

export function authRoutes(config, api) {
  const router = Router();

  function loginError(res, error, seconds) {
    const query = new URLSearchParams({ error });
    if (seconds) query.set('retryAfter', seconds);
    return res.redirect(`${config.webOrigin}/login?${query}`);
  }

  function block(req, res, email) {
    clearSession(req, res, config);
    console.warn(JSON.stringify({ event: 'DOMAIN_BLOCKED', email: maskEmail(email), platform: 'web' }));
    return loginError(res, 'domain_restricted', rejected(req, res, config));
  }

  function audit(token, user, eventType) {
    return api.audit(token, {
      user_id: user.id, email_masked: maskEmail(user.email), event_type: eventType, platform: 'web',
    });
  }

  async function revoke(token) {
    if (!token) return;
    try {
      await api.logout(token);
    } catch {
      console.warn(JSON.stringify({ event: 'UPSTREAM_LOGOUT_FAILED', platform: 'web' }));
    }
  }

  router.get('/login', (req, res) => {
    const seconds = cooldown(req, config);
    if (seconds) return loginError(res, 'rate_limited', seconds);
    const { verifier, challenge, state } = makePkce();
    setSigned(req, res, config, 'hb_pkce', { v: verifier, s: state, r: safeReturnTo(req.query.returnTo), t: Date.now() }, PKCE_TTL);
    // Supabase owns Google's state parameter. Bind our state to the application callback URL.
    const callback = new URL(config.callbackUrl);
    callback.searchParams.set('state', state);
    const authorize = new URL(`${config.supabaseUrl}/auth/v1/authorize`);
    authorize.search = new URLSearchParams({
      provider: 'google', redirect_to: callback.href,
      code_challenge: challenge, code_challenge_method: 's256', prompt: 'select_account',
    });
    return res.redirect(authorize.href);
  });

  router.get('/callback', async (req, res) => {
    clearCookie(req, res, config, 'hb_pkce');
    const transaction = readSigned(req, config, 'hb_pkce');
    if (!transaction || Date.now() - transaction.t >= PKCE_TTL || !equalText(transaction.s, req.query.state)) {
      return loginError(res, 'invalid_callback');
    }
    if (req.query.error || req.query.error_code || req.query.error_description) {
      if (isDomainError(req.query.error_description)) return block(req, res);
      return loginError(res, req.query.error === 'access_denied' ? 'cancelled' : 'network');
    }
    if (typeof req.query.code !== 'string' || !req.query.code) return loginError(res, 'invalid_callback');

    let session;
    try {
      session = await api.exchange(req.query.code, transaction.v);
      const { user } = await api.inspect(session.access_token);
      await api.upsert(session.access_token, user);
      await audit(session.access_token, user, 'LOGIN_SUCCESS');
      setSession(req, res, config, session);
      clearCookie(req, res, config, 'hb_attempts');
      return res.redirect(new URL(safeReturnTo(transaction.r), config.webOrigin).href);
    } catch (error) {
      await revoke(session?.access_token);
      if (error.code === 'domain_restricted') return block(req, res, error.email);
      clearSession(req, res, config);
      return loginError(res, error.status === 401 ? 'invalid_callback' : 'network');
    }
  });

  router.get('/session', async (req, res, next) => {
    const access = req.cookies.hb_at;
    const refresh = req.cookies.hb_rt;
    let rotated;
    try {
      let identity;
      if (access) {
        try {
          identity = await api.inspect(access);
        } catch (error) {
          if (!refresh || error.code !== 'expired') throw error;
        }
      }
      if (!identity) {
        if (!refresh) return res.status(401).json({ authenticated: false, retryAfter: cooldown(req, config) });
        rotated = await api.refresh(refresh);
        identity = await api.inspect(rotated.access_token);
        // Persist the rotated pair before querying the profile, even if PostgREST is temporarily down.
        setSession(req, res, config, rotated);
      }
      const { token, user, claims, alg } = identity;
      const profile = await api.profile(token, user.id);
      if (!profile) throw new AuthError();
      return res.json({ authenticated: true, user: publicUser(user), profile, jwtMeta: jwtMeta(claims, alg), platform: 'web' });
    } catch (error) {
      if (error.status !== 401 && error.status !== 403) return next(error);
      if (error.code === 'domain_restricted') await revoke(rotated?.access_token || access);
      clearSession(req, res, config);
      return res.status(401).json({ authenticated: false, error: error.code === 'domain_restricted' ? error.code : 'expired' });
    }
  });

  router.post('/logout', requireOrigin(config), async (req, res) => {
    let token = req.cookies.hb_at;
    try {
      if (req.cookies.hb_rt && !token) token = (await api.refresh(req.cookies.hb_rt)).access_token;
      if (token) {
        let identity;
        try {
          identity = await api.inspect(token);
        } catch (error) {
          if (error.code !== 'expired' || !req.cookies.hb_rt) throw error;
          token = (await api.refresh(req.cookies.hb_rt)).access_token;
          identity = await api.inspect(token);
        }
        await audit(token, identity.user, 'LOGOUT');
      }
    } catch {
      // Revocation and local cookie cleanup also run if audit recording fails.
    }
    await revoke(token);
    clearSession(req, res, config);
    clearCookie(req, res, config, 'hb_pkce');
    return res.json({ ok: true });
  });

  return router;
}
