import { config } from './config';

async function request(path, options = {}) {
  let response;
  try {
    response = await fetch(`${config.apiUrl}/api${path}`, { credentials: 'include', ...options });
  } catch {
    throw Object.assign(new Error('network'), { code: 'network' });
  }
  const data = await response.json().catch(() => null);
  if (response.status === 401 && path === '/auth/session' && data) return data;
  if (!response.ok || !data) {
    throw Object.assign(new Error(data?.error || 'network'), { code: data?.error || 'network', status: response.status });
  }
  return data;
}

export const authService = {
  session: () => request('/auth/session'),
  signIn() {
    // A top-level navigation allows the BFF to set the transaction cookie before Google opens.
    window.location.assign(`${config.apiUrl}/api/auth/login`);
  },
  signOut: () => request('/auth/logout', { method: 'POST' }),
  profiles: () => request('/profiles'),
  auditLogs: () => request('/audit-logs'),
  changeRole: (id, role) => request(`/profiles/${encodeURIComponent(id)}/role`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role }),
  }),
};
