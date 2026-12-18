import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import { readConfig, validateAuthConfig } from './config.js';
import { AuthError, createSupabaseRest } from './lib/supabaseRest.js';
import { noStore, securityHeaders } from './middleware/security.js';
import { apiRateLimit } from './middleware/rateLimit.js';
import { authRoutes } from './routes/authRoutes.js';
import { adminRoutes } from './routes/adminRoutes.js';

export function createApp(config = readConfig()) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(securityHeaders(config));
  app.use((req, res, next) => {
    res.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  const api = express.Router();
  const supabase = createSupabaseRest(config);
  api.use(noStore);
  if (config.corsOrigins.length) api.use(cors({ origin: config.corsOrigins, credentials: true }));
  api.use(apiRateLimit(config));
  api.get('/health', (req, res) => res.json({ status: 'ok', service: 'hbplus-auth-bff' }));
  api.use(cookieParser(), express.json({ limit: '8kb' }));
  api.use((req, res, next) => {
    try {
      validateAuthConfig(config);
      return next();
    } catch (error) {
      if (req.method === 'GET' && req.path === '/auth/login') {
        return res.redirect(`${config.webOrigin}/login?error=network`);
      }
      return next(error);
    }
  });
  api.use('/auth', apiRateLimit(config, true), authRoutes(config, supabase));
  api.use(adminRoutes(config, supabase));
  api.use((req, res) => res.status(404).json({ error: 'not_found' }));

  app.use('/api', api);
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status >= 400 && error.status < 600 ? error.status : 500;
    if (status === 500) console.error(JSON.stringify({ event: 'BFF_ERROR' }));
    return res.status(status).json({ error: error instanceof AuthError ? error.code : status === 503 ? 'network' : 'request_failed' });
  });
  return app;
}

export const app = createApp();
