import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export function makePkce() {
  const verifier = randomBytes(32).toString('base64url');
  return {
    verifier,
    challenge: createHash('sha256').update(verifier).digest('base64url'),
    state: randomBytes(32).toString('base64url'),
  };
}

export function equalText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function safeReturnTo(value) {
  return typeof value === 'string' && /^\/(?!\/)[a-z0-9/_-]*$/i.test(value) ? value : '/dashboard';
}
