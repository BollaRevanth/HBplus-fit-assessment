import { createHmac } from 'node:crypto';
import { equalText } from './pkce.js';

function options(req, config, path, maxAge) {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.production || req.secure || req.get('x-forwarded-proto') === 'https',
    path,
    maxAge,
  };
}

function mac(config, name, value) {
  return createHmac('sha256', config.cookieSecret).update(`${name}.${value}`).digest('base64url');
}

export function readSigned(req, config, name) {
  const cookie = req.cookies[name];
  if (typeof cookie !== 'string') return null;
  const [value, signature, extra] = cookie.split('.');
  if (extra !== undefined || !equalText(mac(config, name, value), signature)) return null;
  try {
    return JSON.parse(Buffer.from(value, 'base64url').toString());
  } catch {
    return null;
  }
}

export function setSigned(req, res, config, name, data, age) {
  const value = Buffer.from(JSON.stringify(data)).toString('base64url');
  res.cookie(name, `${value}.${mac(config, name, value)}`, options(req, config, '/api/auth', age));
}

export function clearCookie(req, res, config, name) {
  const path = ['hb_at', 'hb_rt'].includes(name) ? '/api' : '/api/auth';
  res.cookie(name, '', options(req, config, path, 0));
}

export function setSession(req, res, config, session) {
  res.cookie('hb_at', session.access_token, options(req, config, '/api', session.expires_in * 1000));
  res.cookie('hb_rt', session.refresh_token, options(req, config, '/api', 604_800_000));
}

export function clearSession(req, res, config) {
  clearCookie(req, res, config, 'hb_at');
  clearCookie(req, res, config, 'hb_rt');
}
