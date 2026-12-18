export function maskEmail(email) {
  if (typeof email !== 'string') return '***';
  const parts = email.trim().toLowerCase().split('@');
  if (parts.length !== 2 || !/^[^\s@]+$/.test(parts[0]) || !/^[a-z0-9.-]+$/.test(parts[1])) return '***';
  return `${Array.from(parts[0])[0]}***@${parts[1]}`;
}
