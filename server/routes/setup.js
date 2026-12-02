import express from 'express';
import {
  getDb,
  getSetting,
  isSetupComplete,
  sanitizeUser,
  setSetting,
} from '../db.js';
import {
  createSession,
  hashSecret,
  requireAdmin,
  setSessionCookie,
} from '../auth.js';
import { normalizePlexUrl, testPlexConnection } from '../plex.js';
import { detectLocalPlexToken } from '../localPlex.js';

const router = express.Router();

// Before setup only: is there a Plex server on this PC whose token we can read?
router.get('/detect', async (_req, res) => {
  if (isSetupComplete()) return res.status(403).json({ error: 'Setup is already complete.' });
  const token = await detectLocalPlexToken();
  if (!token) return res.json({ found: false });
  try {
    const info = await testPlexConnection('http://127.0.0.1:32400', token);
    return res.json({
      found: true,
      plexUrl: 'http://127.0.0.1:32400',
      serverName: info.serverName,
      libraries: info.libraries,
    });
  } catch (err) {
    return res.json({ found: false, error: err.message });
  }
});

router.get('/status', (_req, res) => {
  const setupComplete = isSetupComplete();
  res.json({
    setupComplete,
    defaultPlexUrl: getSetting('plex_url', 'http://127.0.0.1:32400') || 'http://127.0.0.1:32400',
  });
});

router.post('/test-plex', async (req, res) => {
  const { plexUrl, plexToken } = req.body || {};
  // Allow testing before setup is complete, or by an admin after setup
  if (isSetupComplete() && (!req.user || req.user.role !== 'admin')) {
    return res.status(403).json({ error: 'Admin permission required' });
  }

  const tokenToUse =
    String(plexToken || '').trim() ||
    (isSetupComplete() ? getSetting('plex_token', '') : '');

  if (!tokenToUse) {
    return res.status(400).json({ error: 'Please enter a Plex token.' });
  }

  try {
    const info = await testPlexConnection(plexUrl || 'http://127.0.0.1:32400', tokenToUse);
    return res.json({ ok: true, ...info });
  } catch (err) {
    return res.status(err.status || 502).json({
      ok: false,
      error: err.message || 'Could not reach Plex Media Server.',
    });
  }
});

router.post('/complete', async (req, res) => {
  if (isSetupComplete()) {
    return res.status(400).json({ error: 'Setup is already complete.' });
  }

  const { plexUrl, adminUser, extraUsers = [], useDetectedToken } = req.body || {};
  let { plexToken } = req.body || {};
  if (useDetectedToken && !plexToken) {
    plexToken = await detectLocalPlexToken();
  }

  if (!plexToken || !String(plexToken).trim()) {
    return res.status(400).json({ error: 'Plex token is required.' });
  }
  if (!adminUser?.username || !adminUser?.password) {
    return res.status(400).json({ error: 'Admin username and password are required.' });
  }
  if (String(adminUser.password).length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters.' });
  }

  const normalizedUrl = normalizePlexUrl(plexUrl || 'http://127.0.0.1:32400');
  const trimmedToken = String(plexToken).trim();

  // Verify Plex connection unless explicitly skipped (for offline tests)
  if (!req.body.skipVerify) {
    try {
      await testPlexConnection(normalizedUrl, trimmedToken);
    } catch (err) {
      return res.status(err.status || 502).json({
        error: `Could not connect to Plex: ${err.message}`,
      });
    }
  }

  const db = getDb();
  const now = Date.now();
  const insertUser = db.prepare(`
    INSERT INTO users (username, display_name, avatar_color, avatar_emoji, role, password_hash, pin_hash, has_pin, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  let adminId;
  try {
    db.exec('BEGIN');
    setSetting('plex_url', normalizedUrl);
    setSetting('plex_token', trimmedToken);

    const adminPin = adminUser.pin && /^\d{4}$/.test(String(adminUser.pin)) ? String(adminUser.pin) : null;
    const result = insertUser.run(
      String(adminUser.username).trim(),
      String(adminUser.displayName || adminUser.username).trim(),
      adminUser.avatarColor || '#e5a00d',
      adminUser.avatarEmoji || '🎬',
      'admin',
      hashSecret(adminUser.password),
      adminPin ? hashSecret(adminPin) : null,
      adminPin ? 1 : 0,
      now
    );
    adminId = Number(result.lastInsertRowid);

    for (const extra of extraUsers) {
      if (!extra?.username || !extra?.password) continue;
      const pin = extra.pin && /^\d{4}$/.test(String(extra.pin)) ? String(extra.pin) : null;
      insertUser.run(
        String(extra.username).trim(),
        String(extra.displayName || extra.username).trim(),
        extra.avatarColor || '#ec4899',
        extra.avatarEmoji || '🍿',
        'member',
        hashSecret(extra.password),
        pin ? hashSecret(pin) : null,
        pin ? 1 : 0,
        now
      );
    }
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {}
    return res.status(400).json({ error: err.message || 'Failed to save setup.' });
  }

  const userRow = db.prepare('SELECT * FROM users WHERE id = ?').get(adminId);
  const { token, expiresAt } = createSession(adminId, req.headers['user-agent'] || 'Browser');
  setSessionCookie(res, token, expiresAt);

  return res.json({
    ok: true,
    user: sanitizeUser(userRow),
  });
});

router.get('/plex-settings', requireAdmin, (_req, res) => {
  const token = getSetting('plex_token', '');
  res.json({
    plexUrl: getSetting('plex_url', 'http://127.0.0.1:32400'),
    hasToken: Boolean(token),
    tokenPreview: token ? `${token.slice(0, 4)}••••${token.slice(-4)}` : '',
  });
});

router.put('/plex-settings', requireAdmin, async (req, res) => {
  const { plexUrl, plexToken, useDetectedToken } = req.body || {};
  const nextUrl = normalizePlexUrl(plexUrl || getSetting('plex_url', 'http://127.0.0.1:32400'));
  const detected = useDetectedToken ? await detectLocalPlexToken() : '';
  const nextToken = detected || String(plexToken || '').trim() || getSetting('plex_token', '');

  if (!nextToken) {
    return res.status(400).json({ error: 'Plex token is required.' });
  }

  try {
    const info = await testPlexConnection(nextUrl, nextToken);
    setSetting('plex_url', nextUrl);
    setSetting('plex_token', nextToken);
    return res.json({ ok: true, plexUrl: nextUrl, serverName: info.serverName, libraries: info.libraries });
  } catch (err) {
    return res.status(err.status || 502).json({
      error: `Plex connection failed: ${err.message}`,
    });
  }
});

export default router;
