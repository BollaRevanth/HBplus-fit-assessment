import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { app } from './app.js';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const index = join(dist, 'index.html');
if (existsSync(index)) {
  app.use(express.static(dist, { dotfiles: 'deny' }));
  // Express 5 requires a named wildcard. Braces include the root path.
  app.get('/{*splat}', (req, res, next) => {
    if (!req.accepts('html') || /\.[^/]+$/.test(req.path)) return next();
    return res.sendFile(index, { headers: { 'Cache-Control': 'no-cache' } });
  });
}

const port = process.env.PORT || 3000;
app.listen(port, () => console.log(`HB+ Auth Portal listening on port ${port}`));
