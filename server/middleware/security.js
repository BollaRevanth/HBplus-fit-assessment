import helmet from 'helmet';

export const csp = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'", "'unsafe-inline'"],
  imgSrc: ["'self'", 'data:', 'https://*.googleusercontent.com'],
  fontSrc: ["'self'", 'data:'],
  connectSrc: ["'self'"],
  frameAncestors: ["'none'"],
  objectSrc: ["'none'"],
};

export function securityHeaders(config) {
  return helmet({
    contentSecurityPolicy: { directives: { ...csp, upgradeInsecureRequests: config.production ? [] : null } },
    xFrameOptions: { action: 'deny' },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    strictTransportSecurity: config.production ? { maxAge: 31536000, includeSubDomains: true } : false,
    crossOriginOpenerPolicy: false,
  });
}

export function noStore(req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

export function requireOrigin(config) {
  const origins = new Set([config.webOrigin, ...config.corsOrigins]);
  return (req, res, next) => {
    try {
      const origin = req.get('origin') || new URL(req.get('referer')).origin;
      if (origins.has(origin)) return next();
    } catch {
      // Requests without a usable browser origin fail closed.
    }
    return res.status(403).json({ error: 'origin_rejected' });
  };
}
