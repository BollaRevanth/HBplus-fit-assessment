import AsyncStorage from '@react-native-async-storage/async-storage';
import { makeRedirectUri } from 'expo-auth-session';
import { CryptoDigestAlgorithm, CryptoEncoding, digestStringAsync } from 'expo-crypto';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';
import { config } from './config';
import { isAllowedEmail, isDomainError } from './domainValidator';
import { maskEmail } from './emailMasker';
import { recordRejection, retryAfter } from './rateLimitLogic';
import { nativeStorageKey, supabaseClient } from './supabase';
import { largeSecureStore } from './largeSecureStore';

const key = 'hbplus.rejections';
const platform = Platform.OS;

function fail(code, seconds = 0) {
  return Object.assign(new Error(code), { code, retryAfter: seconds });
}

function result(response) {
  if (response.error) {
    if (response.error.message === 'last_admin') throw fail('last_admin');
    if (response.error.code === '42501') throw fail('forbidden');
    throw fail('network');
  }
  return response.data;
}

async function attempts() {
  const stored = await AsyncStorage.getItem(key);
  try {
    return JSON.parse(stored);
  } catch {
    return null;
  }
}

async function rejectDomain() {
  const updated = recordRejection(await attempts());
  await AsyncStorage.setItem(key, JSON.stringify(updated));
  throw fail('domain_restricted', retryAfter(updated));
}

async function secureAuthorizeUrl(url) {
  const authorize = new URL(url);
  const method = authorize.searchParams.get('code_challenge_method');
  const challenge = authorize.searchParams.get('code_challenge');
  if (method === 's256' && challenge) return authorize.href;
  if (method !== 'plain' || !challenge) throw fail('invalid_callback');
  // Supabase can build a plain challenge when native Web Crypto lacks SubtleCrypto.
  // Hash it before opening the browser. The SDK keeps its original verifier for exchange.
  const hash = await digestStringAsync(CryptoDigestAlgorithm.SHA256, challenge, { encoding: CryptoEncoding.BASE64 });
  authorize.searchParams.set('code_challenge', hash.replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''));
  authorize.searchParams.set('code_challenge_method', 's256');
  return authorize.href;
}

async function verifiedUser(client, session) {
  const { data, error } = await client.auth.getUser(session.access_token);
  if (error?.name === 'AuthRetryableFetchError') throw fail('network');
  const user = data?.user;
  if (!user?.email_confirmed_at || user.app_metadata?.provider !== 'google') throw fail('expired');
  if (!isAllowedEmail(user.email, config.allowedDomain)) throw fail('domain_restricted');
  const signed = await client.auth.getClaims(session.access_token);
  const claims = signed.data?.claims;
  if (claims && (claims.sub !== user.id || claims.email !== user.email)) throw fail('expired');
  if (!result(await client.rpc('is_active_session'))) throw fail('expired');
  return { user, signed };
}

async function hydrate(client, session, { user, signed }) {
  const profile = result(await client.from('profiles').select('*').eq('id', user.id).maybeSingle());
  if (!profile) throw fail('expired');
  const expiresAt = signed.data?.claims?.exp ?? session.expires_at;
  return {
    authenticated: true,
    user: { id: user.id, email: user.email, fullName: profile.full_name, avatarUrl: profile.avatar_url },
    profile,
    jwtMeta: {
      alg: signed.data?.header?.alg || 'Verified by Auth',
      issuer: signed.data?.claims?.iss,
      issuedAt: signed.data?.claims?.iat,
      expiresAt,
      expiresInSeconds: Math.max(0, expiresAt - Math.floor(Date.now() / 1000)),
      emailClaimVerified: true,
      storageMode: 'encryptedKeystore',
    },
    platform,
  };
}

async function audit(client, user, event) {
  result(await client.from('auth_audit_logs').insert({
    user_id: user.id, email_masked: maskEmail(user.email), event_type: event, platform,
  }));
}

async function localSignOut(client) {
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) {
    // A failed revocation request must still remove the encrypted local credentials.
    await Promise.all([largeSecureStore.removeItem(nativeStorageKey), largeSecureStore.removeItem(`${nativeStorageKey}-code-verifier`)]);
  }
}

export const authService = {
  async session() {
    const client = supabaseClient();
    const response = await client.auth.getSession();
    if (response.error?.name === 'AuthRetryableFetchError') throw fail('network');
    const session = response.data?.session;
    if (!session) return { authenticated: false, retryAfter: retryAfter(await attempts()) };
    try {
      return await hydrate(client, session, await verifiedUser(client, session));
    } catch (error) {
      if (!['expired', 'domain_restricted'].includes(error.code)) throw error;
      await localSignOut(client);
      return { authenticated: false, error: error.code };
    }
  },
  async signIn() {
    const seconds = retryAfter(await attempts());
    if (seconds) throw fail('rate_limited', seconds);
    const client = supabaseClient();
    const redirectTo = makeRedirectUri({ scheme: 'hbplusauth', path: 'auth/callback' });
    if (!redirectTo.startsWith('hbplusauth:')) throw fail('native_build');
    const { url, flowId } = result(await client.auth.signInWithOAuth({
      provider: 'google', options: { redirectTo, skipBrowserRedirect: true, queryParams: { prompt: 'select_account' } },
    }));
    const browser = await WebBrowser.openAuthSessionAsync(await secureAuthorizeUrl(url), redirectTo);
    if (browser.type !== 'success') throw fail('cancelled');
    const callback = new URL(browser.url);
    const expected = new URL(redirectTo);
    if (callback.protocol !== expected.protocol || callback.host !== expected.host || callback.pathname !== expected.pathname) {
      throw fail('invalid_callback');
    }
    const fragment = new URLSearchParams(callback.hash.slice(1));
    const detail = callback.searchParams.get('error_description') || fragment.get('error_description');
    if (isDomainError(detail)) await rejectDomain();
    if ((callback.searchParams.get('error') || fragment.get('error')) === 'access_denied') throw fail('cancelled');
    const code = callback.searchParams.get('code');
    if (!code) throw fail('invalid_callback');
    const exchanged = await client.auth.exchangeCodeForSession(code, { flowId });
    if (isDomainError(exchanged.error?.message)) await rejectDomain();
    const { session } = result(exchanged);
    try {
      const verified = await verifiedUser(client, session);
      const user = verified.user;
      result(await client.from('profiles').upsert({
        id: user.id, email: user.email,
        full_name: user.user_metadata?.full_name || user.user_metadata?.name || '',
        avatar_url: user.user_metadata?.avatar_url || null, last_login_at: new Date().toISOString(),
      }, { onConflict: 'id' }));
      await audit(client, user, 'LOGIN_SUCCESS');
      await AsyncStorage.removeItem(key);
      return await hydrate(client, session, verified);
    } catch (error) {
      await localSignOut(client);
      if (error.code === 'domain_restricted') await rejectDomain();
      throw error;
    }
  },
  async signOut() {
    const client = supabaseClient();
    try {
      const { data } = await client.auth.getUser();
      if (data?.user) await audit(client, data.user, 'LOGOUT');
    } catch {
      // Finish logout if audit recording is unavailable.
    } finally {
      await localSignOut(client);
    }
  },
  async profiles() {
    return result(await supabaseClient().from('profiles').select('*').order('email'));
  },
  async auditLogs() {
    return result(await supabaseClient().from('auth_audit_logs').select('*')
      .order('created_at', { ascending: false }).order('id', { ascending: false }).limit(50));
  },
  async changeRole(id, role) {
    return result(await supabaseClient().rpc('change_profile_role', { p_id: id, p_role: role, p_platform: platform }));
  },
};
