import express from 'express';
import cookieParser from 'cookie-parser';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { getDb } from './db.js';
import { attachUser } from './auth.js';
import setupRouter from './routes/setup.js';
import authRouter from './routes/auth.js';
import libraryRouter from './routes/library.js';
import watchRouter from './routes/watch.js';
import listsRouter from './routes/lists.js';
import streamRouter from './routes/stream.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CLIENT_DIST = path.resolve(__dirname, '..', 'client', 'dist');

export function createApp() {
  getDb();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb', type: ['application/json', 'text/plain'] }));
  app.use(cookieParser());
  app.use(attachUser);

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, name: 'PerPlex', time: Date.now() });
  });

  app.use('/api/setup', setupRouter);
  app.use('/api/auth', authRouter);
  // Stream must come before the routers mounted at /api, which require a login for everything
  // under /api. Stream media URLs authorize by session id instead (see routes/stream.js).
  app.use('/api/stream', streamRouter);
  app.use('/api/watch', watchRouter);
  app.use('/api', libraryRouter);
  app.use('/api', listsRouter);

  // Serve built React PWA in production
  if (fs.existsSync(CLIENT_DIST)) {
    app.use(
      express.static(CLIENT_DIST, {
        index: false,
        setHeaders(res, filePath) {
          if (filePath.endsWith('sw.js') || filePath.endsWith('manifest.webmanifest')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      res.sendFile(path.join(CLIENT_DIST, 'index.html'));
    });
  }

  app.use((err, _req, res, _next) => {
    console.error('[PerPlex Error]', err);
    res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
  });

  return app;
}

function getLanIps() {
  const nets = os.networkInterfaces();
  const ips = [];
  for (const [name, list] of Object.entries(nets)) {
    // Skip loopback, virtual, and VPN adapters so only real Wi-Fi/Ethernet addresses are printed.
    if (/loopback|wsl|vethernet|docker|vpn|wireguard|tailscale|zerotier|\btap\b|\btun\b/i.test(name)) continue;
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254.')) {
        ips.push({ name, address: net.address });
      }
    }
  }
  return ips;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const port = Number(process.env.PORT) || 32410;
  const host = process.env.HOST || '0.0.0.0';
  const app = createApp();
  app.listen(port, host, () => {
    const lanIps = getLanIps();
    console.log('');
    console.log('  ================================================');
    console.log('   PerPlex Media Server is running!');
    console.log('  ================================================');
    console.log(`   Local PC:   http://localhost:${port}`);
    for (const ip of lanIps) {
      console.log(`   Phones/TV:  http://${ip.address}:${port}  (${ip.name})`);
    }
    console.log('  ================================================');
    console.log('');
  });
}
