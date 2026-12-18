import { createPublicKey, verify } from 'node:crypto';
import { isAllowedEmail } from '../../src/lib/domainValidator.js';

export class AuthError extends Error {
  constructor(status = 401, code = 'invalid_session') {
    super(code);
    this.status = status;
    this.code = code;
  }
}

export function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    fullName: user.user_metadata?.full_name || user.user_metadata?.name || '',
    avatarUrl: user.user_metadata?.avatar_url || null,
  };
}

export function createSupabaseRest(config) {
  let jwks;
  let jwksUntil = 0;
  let jwksRequest;
  const refreshing = new Map();

  async function request(path, { method = 'GET', token, body, prefer } = {}) {
    let response;
    try {
      response = await fetch(`${config.supabaseUrl}${path}`, {
        method,
        headers: {
          apikey: config.publishableKey,
          ...(token && { Authorization: `Bearer ${token}` }),
          ...(body && { 'Content-Type': 'application/json' }),
          ...(prefer && { Prefer: prefer }),
        },
        ...(body && { body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(10_000),
      });
    } catch {
      throw new AuthError(503, 'network');
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      if (response.status === 429 || response.status >= 500) throw new AuthError(503, 'network');
      if (data?.message === 'last_admin') throw new AuthError(409, 'last_admin');
      throw new AuthError(response.status === 403 ? 403 : 401);
    }
    return data;
  }

  async function getKeys(force) {
    if (!force && jwks && Date.now() < jwksUntil) return jwks;
    if (!jwksRequest) {
      jwksRequest = request('/auth/v1/.well-known/jwks.json').then(data => {
        jwks = data?.keys || [];
        jwksUntil = Date.now() + 60_000;
        return jwks;
      }).finally(() => { jwksRequest = null; });
    }
    return jwksRequest;
  }

  async function inspect(token) {
    const segments = typeof token === 'string' ? token.split('.') : null;
    if (segments?.length !== 3 || segments.some(segment => !/^[\w-]+$/.test(segment))) throw new AuthError();
    const [header, payload, signature] = segments;
    let claims, alg, kid;
    try {
      ({ alg, kid } = JSON.parse(Buffer.from(header, 'base64url').toString()));
      claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    } catch {
      throw new AuthError();
    }
    const now = Math.floor(Date.now() / 1000);
    if (claims?.iss !== `${config.supabaseUrl}/auth/v1` || claims.aud !== 'authenticated' ||
        claims.role !== 'authenticated' || typeof claims.sub !== 'string' ||
        !Number.isFinite(claims.exp) || !Number.isFinite(claims.iat) ||
        (claims.nbf !== undefined && (!Number.isFinite(claims.nbf) || claims.nbf > now))) throw new AuthError();
    if (claims.exp <= now) throw new AuthError(401, 'expired');

    if (alg === 'RS256' || alg === 'ES256') {
      const matches = key => key.kid === kid && key.kty === (alg === 'ES256' ? 'EC' : 'RSA') &&
        (!key.alg || key.alg === alg) && (alg !== 'ES256' || key.crv === 'P-256');
      const hadLiveCache = jwks && Date.now() < jwksUntil;
      let key = typeof kid === 'string' ? (await getKeys(false)).find(matches) : null;
      if (!key && hadLiveCache && typeof kid === 'string' && Date.now() > jwksUntil - 55_000) {
        key = (await getKeys(true)).find(matches);
      }
      if (!key || !verify('sha256', Buffer.from(`${header}.${payload}`), {
        key: createPublicKey({ key, format: 'jwk' }),
        ...(alg === 'ES256' && { dsaEncoding: 'ieee-p1363' }),
      }, Buffer.from(signature, 'base64url'))) throw new AuthError();
    } else if (alg !== 'HS256') {
      throw new AuthError();
    }

    const user = await request('/auth/v1/user', { token });
    if (!user?.email_confirmed_at || user.id !== claims.sub || user.email !== claims.email) throw new AuthError();
    if (!isAllowedEmail(user.email, config.allowedDomain)) {
      const error = new AuthError(401, 'domain_restricted');
      error.email = user.email;
      throw error;
    }
    if (user.app_metadata?.provider !== 'google') throw new AuthError();
    if (await request('/rest/v1/rpc/is_active_session', { method: 'POST', token, body: {} }) !== true) {
      throw new AuthError();
    }
    return { token, user, claims, alg };
  }

  return {
    inspect,
    exchange: (code, verifier) => request('/auth/v1/token?grant_type=pkce', {
      method: 'POST', body: { auth_code: code, code_verifier: verifier },
    }),
    refresh(refreshToken) {
      if (!refreshing.has(refreshToken)) {
        const pending = request('/auth/v1/token?grant_type=refresh_token', {
          method: 'POST', body: { refresh_token: refreshToken },
        }).finally(() => refreshing.delete(refreshToken));
        refreshing.set(refreshToken, pending);
      }
      return refreshing.get(refreshToken);
    },
    logout: token => request('/auth/v1/logout?scope=local', { method: 'POST', token }),
    profile: async (token, id) => (await request(`/rest/v1/profiles?id=eq.${encodeURIComponent(id)}&select=*`, { token }))?.[0],
    profiles: token => request('/rest/v1/profiles?select=*&order=email.asc', { token }),
    updateRole: (token, id, role) => request('/rest/v1/rpc/change_profile_role', {
      method: 'POST', token, body: { p_id: id, p_role: role, p_platform: 'web' },
    }),
    logs: token => request('/rest/v1/auth_audit_logs?select=*&order=created_at.desc,id.desc&limit=50', { token }),
    upsert: (token, user) => {
      const profile = publicUser(user);
      return request('/rest/v1/profiles?on_conflict=id', {
        method: 'POST', token, prefer: 'resolution=merge-duplicates',
        body: { id: profile.id, email: profile.email, full_name: profile.fullName, avatar_url: profile.avatarUrl, last_login_at: new Date().toISOString() },
      });
    },
    audit: (token, event) => request('/rest/v1/auth_audit_logs', { method: 'POST', token, body: event }),
  };
}
