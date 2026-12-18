import { Router } from 'express';
import { requireOrigin } from '../middleware/security.js';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function adminRoutes(config, api) {
  const router = Router();

  async function admin(req, res, next) {
    const { token, user } = await api.inspect(req.cookies.hb_at);
    if ((await api.profile(token, user.id))?.role !== 'admin') return res.status(403).json({ error: 'forbidden' });
    req.hbToken = token;
    return next();
  }

  router.get('/profiles', admin, async (req, res) => res.json(await api.profiles(req.hbToken)));
  router.get('/audit-logs', admin, async (req, res) => res.json(await api.logs(req.hbToken)));
  router.patch('/profiles/:id/role', requireOrigin(config), admin, async (req, res) => {
    const { id } = req.params;
    const role = req.body?.role;
    if (!uuid.test(id) || !['admin', 'user'].includes(role)) return res.status(400).json({ error: 'invalid_role_change' });
    const profile = await api.updateRole(req.hbToken, id, role);
    if (!profile) return res.status(404).json({ error: 'profile_not_found' });
    return res.json(profile);
  });

  return router;
}
