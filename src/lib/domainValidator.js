export const DOMAIN_ERROR = 'Access restricted. Please login using your official domain email.';

export function isAllowedEmail(email, allowedDomain = 'hbplus.fit') {
  if (typeof email !== 'string') return false;
  const parts = email.trim().toLowerCase().split('@');
  return parts.length === 2 && /^\S+$/.test(parts[0]) && parts[1] === allowedDomain;
}

export function isDomainError(message) {
  return typeof message === 'string' && message.includes(DOMAIN_ERROR);
}
