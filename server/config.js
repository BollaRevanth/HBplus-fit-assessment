import 'dotenv/config';

export function readConfig(env = process.env) {
  return {
    supabaseUrl: (env.SUPABASE_URL || '').replace(/\/$/, ''),
    publishableKey: env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY,
    cookieSecret: env.COOKIE_SECRET,
    production: env.NODE_ENV === 'production',
    webOrigin: new URL(env.WEB_ORIGIN || 'http://localhost:8081').origin,
    callbackUrl: new URL('/api/auth/callback', env.API_ORIGIN || env.WEB_ORIGIN || 'http://localhost:3000').href,
    allowedDomain: (env.ALLOWED_DOMAIN || 'hbplus.fit').trim().toLowerCase(),
    corsOrigins: (env.ALLOWED_CORS_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean),
  };
}

export function validateAuthConfig(config) {
  if (!config.supabaseUrl || !config.publishableKey || (config.cookieSecret?.length || 0) < 32) {
    throw Object.assign(new Error('Authentication configuration missing'), { status: 503 });
  }
}
