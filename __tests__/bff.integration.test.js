import { generateKeyPairSync, sign } from 'node:crypto';
import request from 'supertest';
import { handler } from '../netlify/functions/api.js';
import { createApp } from '../server/app.js';
import { readConfig } from '../server/config.js';
import { DOMAIN_ERROR } from '../src/lib/domainValidator.js';

const url = 'https://test-project.supabase.co';
const origin = 'http://localhost:3000';
const id = '24f9ebbc-a773-4f61-bbe0-d6bd92d77a98';
const privateRefreshToken = 'refresh-token-fixture';
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'test-key', alg: 'ES256' };
const config = readConfig({
  SUPABASE_URL: url, SUPABASE_PUBLISHABLE_KEY: 'publishable-fixture',
  COOKIE_SECRET: 'test-fixture-signing-key-longer-than-32-bytes', WEB_ORIGIN: origin,
});
const originalFetch = global.fetch;

function fixture(email = 'example@hbplus.fit', role = 'user', options = {}) {
  const now = Math.floor(Date.now() / 1000);
  const alg = options.alg || 'ES256';
  const claims = {
    sub: id, email, iat: now - 120, exp: options.exp || now + 3600,
    aud: 'authenticated', role: 'authenticated', iss: `${url}/auth/v1`,
  };
  const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
  const message = `${encode({ alg, kid: jwk.kid })}.${encode(claims)}`;
  const signature = sign('sha256', Buffer.from(message), { key: privateKey, dsaEncoding: 'ieee-p1363' });
  const token = `${message}.${signature.toString('base64url')}`;
  const user = { id, email, email_confirmed_at: new Date().toISOString(), app_metadata: { provider: 'google' }, user_metadata: { full_name: 'Example Staff' } };
  const tokens = { access_token: token, refresh_token: privateRefreshToken, expires_in: 3600 };
  const profile = { id, role, email };

  global.fetch = jest.fn(async (input, init) => {
    const target = new URL(input);
    const method = init.method;
    const path = target.pathname;
    if (path === '/auth/v1/token') return Response.json(tokens);
    if (path === '/auth/v1/.well-known/jwks.json') return Response.json({ keys: [jwk] });
    if (path === '/auth/v1/user') return Response.json(user);
    if (path === '/auth/v1/logout' || path === '/rest/v1/auth_audit_logs' || (path === '/rest/v1/profiles' && method === 'POST')) {
      return new Response(null, { status: 204 });
    }
    if (path === '/rest/v1/rpc/is_active_session') return Response.json(options.active !== false);
    if (path === '/rest/v1/profiles') return Response.json([profile]);
    if (path === '/rest/v1/rpc/change_profile_role') return Response.json({ ...profile, role: 'user' });
    throw new Error(`Unexpected mock request ${method} ${path}`);
  });
  return { token };
}

async function transaction(agent, suffix = '') {
  const login = await agent.get(`/api/auth/login${suffix}`).expect(302);
  const authorize = new URL(login.headers.location);
  const callback = new URL(authorize.searchParams.get('redirect_to'));
  return { login, authorize, state: callback.searchParams.get('state') };
}

afterEach(() => {
  global.fetch = originalFetch;
  jest.restoreAllMocks();
});

test('the health check works through the Netlify rewrite adapter', async () => {
  for (const path of ['/api/health', '/.netlify/functions/api/health']) {
    const response = await handler({ httpMethod: 'GET', path, headers: {}, requestContext: {} }, {});
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({ status: 'ok', service: 'hbplus-auth-bff' });
  }
});

test('PKCE login issues HttpOnly cookies and session JSON contains only public metadata', async () => {
  const { token } = fixture();
  const agent = request.agent(createApp(config));
  const { login, authorize, state } = await transaction(agent, '?returnTo=%2F%2Fevil.example');
  expect(authorize.searchParams.get('code_challenge_method')).toBe('s256');
  expect(authorize.searchParams.has('hd')).toBe(false);
  const pkce = login.headers['set-cookie'][0];
  expect(pkce).toMatch(/Max-Age=600; Path=\/api\/auth;.*HttpOnly; SameSite=Lax/);
  const callback = await agent.get('/api/auth/callback').query({ code: 'one-time-code', state }).expect(302);
  expect(callback.headers.location).toBe(`${origin}/dashboard`);
  expect(callback.headers['cache-control']).toBe('no-store');
  expect(callback.headers['set-cookie']).toEqual(expect.arrayContaining([
    expect.stringMatching(/^hb_at=.*Max-Age=3600; Path=\/api;.*HttpOnly; SameSite=Lax/),
    expect.stringMatching(/^hb_rt=.*Max-Age=604800; Path=\/api;.*HttpOnly; SameSite=Lax/),
  ]));
  const session = await agent.get('/api/auth/session').expect(200);
  expect(session.body).toMatchObject({ authenticated: true, jwtMeta: { alg: 'ES256', emailClaimVerified: true, storageMode: 'httpOnlyCookie' } });
  expect(session.text).not.toContain(token);
  expect(session.text).not.toContain(privateRefreshToken);

  await agent.post('/api/auth/logout').set('Origin', 'https://other.example').expect(403);
  const logout = await agent.post('/api/auth/logout').set('Origin', origin).expect(200);
  expect(logout.headers['set-cookie']).toEqual(expect.arrayContaining([
    expect.stringMatching(/^hb_at=; Max-Age=0/), expect.stringMatching(/^hb_rt=; Max-Age=0/),
    expect.stringMatching(/^hb_pkce=; Max-Age=0/),
  ]));
  await agent.get('/api/auth/session').expect(401);
});

test('mismatched callback state clears PKCE and never exchanges the code', async () => {
  fixture();
  const agent = request.agent(createApp(config));
  await transaction(agent);
  const callback = await agent.get('/api/auth/callback?code=one-time-code&state=wrong').expect(302);
  expect(callback.headers.location).toBe(`${origin}/login?error=invalid_callback`);
  expect(callback.headers['set-cookie'][0]).toMatch(/^hb_pkce=; Max-Age=0/);
  expect(global.fetch).not.toHaveBeenCalled();
});

test('revokes a verified but disallowed Google session', async () => {
  fixture('example@gmail.com');
  const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
  const agent = request.agent(createApp(config));
  const { state } = await transaction(agent);
  const callback = await agent.get('/api/auth/callback').query({ code: 'one-time-code', state }).expect(302);
  expect(callback.headers.location).toBe(`${origin}/login?error=domain_restricted`);
  expect(global.fetch).toHaveBeenCalledWith(`${url}/auth/v1/logout?scope=local`, expect.objectContaining({ method: 'POST' }));
  expect(warning).toHaveBeenCalledWith(expect.stringContaining('e***@gmail.com'));
  expect(callback.headers['set-cookie']).toEqual(expect.arrayContaining([expect.stringMatching(/^hb_attempts=/)]));
});

test('five hook rejections cause cooldown and cancellation is handled separately', async () => {
  fixture();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  const agent = request.agent(createApp(config));
  const cancelled = await transaction(agent);
  await agent.get('/api/auth/callback').query({ state: cancelled.state, error: 'access_denied' })
    .expect(302).expect('Location', `${origin}/login?error=cancelled`);
  for (let index = 0; index < 5; index += 1) {
    const { state } = await transaction(agent);
    const callback = await agent.get('/api/auth/callback').query({ state, error: 'invalid_request', error_description: DOMAIN_ERROR }).expect(302);
    expect(callback.headers.location).toContain('error=domain_restricted');
  }
  await agent.get('/api/auth/login').expect(302).expect('Location', /error=rate_limited&retryAfter=30$/);
  expect(global.fetch).not.toHaveBeenCalled();
});

test('refresh rotates both cookies and revoked sessions fail closed', async () => {
  const { token } = fixture();
  const app = request(createApp(config));
  const refresh = await app.get('/api/auth/session').set('Cookie', `hb_rt=${privateRefreshToken}`).expect(200);
  expect(refresh.text).not.toContain(token);
  expect(refresh.headers['set-cookie']).toHaveLength(2);
  expect(global.fetch).toHaveBeenCalledWith(`${url}/auth/v1/token?grant_type=refresh_token`, expect.any(Object));

  fixture('example@hbplus.fit', 'user', { active: false });
  await app.get('/api/auth/session').set('Cookie', `hb_at=${token}`).expect(401);
});

test('HTTPS requests set Secure', async () => {
  const response = await request(createApp(config)).get('/api/auth/login').set('X-Forwarded-Proto', 'https').expect(302);
  expect(response.headers['set-cookie'][0]).toContain('; Secure;');
});

test('JWT verification rejects altered signatures and symmetric mode calls Auth', async () => {
  const { token } = fixture();
  const [head, body, signature] = token.split('.');
  const broken = `${head}.${body}.${signature[0] === 'A' ? 'B' : 'A'}${signature.slice(1)}`;
  const app = request(createApp(config));
  await app.get('/api/auth/session').set('Cookie', `hb_at=${broken}`).expect(401);
  expect(global.fetch).not.toHaveBeenCalledWith(`${url}/auth/v1/user`, expect.any(Object));

  const symmetric = fixture('example@hbplus.fit', 'user', { alg: 'HS256' });
  await app.get('/api/auth/session').set('Cookie', `hb_at=${symmetric.token}`).expect(200);
  expect(global.fetch).toHaveBeenCalledWith(`${url}/auth/v1/user`, expect.any(Object));
});

test('only admins can read the directory or change roles', async () => {
  const { token } = fixture();
  const app = request(createApp(config));
  await app.get('/api/profiles').expect(401);
  await app.get('/api/profiles').set('Cookie', `hb_at=${token}`).expect(403);
  await app.get('/api/audit-logs').set('Cookie', `hb_at=${token}`).expect(403);

  fixture('example@hbplus.fit', 'admin');
  const patch = () => app.patch(`/api/profiles/${id}/role`).set('Cookie', `hb_at=${token}`);
  await patch().set('Origin', 'https://other.example').send({ role: 'user' }).expect(403);
  await patch().set('Origin', origin).send({ role: 'owner' }).expect(400);
  await patch().set('Origin', origin).send({ role: 'user' }).expect(200);
});
