import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { ATTEMPT_WINDOW, COOLDOWN, recordRejection, retryAfter } from '../../src/lib/rateLimitLogic.js';
import { readSigned, setSigned } from '../lib/cookies.js';

export function apiRateLimit(config, auth = false) {
  return rateLimit({
    windowMs: ATTEMPT_WINDOW,
    limit: auth ? 60 : 180,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: req => req.ip ? ipKeyGenerator(req.ip) : 'unresolved',
    handler(req, res) {
      const seconds = Math.max(1, Math.ceil((req.rateLimit.resetTime.getTime() - Date.now()) / 1000));
      if (req.method === 'GET' && req.path === (auth ? '/login' : '/auth/login')) {
        return res.redirect(`${config.webOrigin}/login?error=rate_limited&retryAfter=${seconds}`);
      }
      return res.status(429).json({ error: 'rate_limited', retryAfter: seconds });
    },
  });
}

export function cooldown(req, config) {
  return retryAfter(readSigned(req, config, 'hb_attempts'));
}

export function rejected(req, res, config) {
  const attempts = recordRejection(readSigned(req, config, 'hb_attempts'));
  setSigned(req, res, config, 'hb_attempts', attempts, ATTEMPT_WINDOW + COOLDOWN);
  return retryAfter(attempts);
}
