export const ATTEMPT_WINDOW = 120_000;
export const COOLDOWN = 30_000;

export function retryAfter(attempts, now = Date.now()) {
  return Math.max(0, Math.ceil(((attempts?.until || 0) - now) / 1000));
}

export function recordRejection(attempts, now = Date.now()) {
  if (retryAfter(attempts, now)) return attempts;
  const inWindow = attempts && !attempts.until && now - attempts.start < ATTEMPT_WINDOW;
  const count = inWindow ? attempts.count + 1 : 1;
  return { count, start: inWindow ? attempts.start : now, until: count >= 5 ? now + COOLDOWN : 0 };
}
