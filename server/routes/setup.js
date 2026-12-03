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
  isLocalSetupAllowed,
  localSetupMessage,
  requireAdmin,
  requireLocalSetup,
  setSessionCookie,
} from '../auth.js';
import { isLoopbackUrl, normalizePlexUrl, testPlexConnection } from '../plex.js';
import { detectLocalPlexToken } from '../localPlex.js';

const router = express.Router();

// Token rules: the saved Plex token is only ever sent to the saved Plex address, and a token read
// from this PC's Plex install is only sent to an address on this PC. A typed-in URL therefore
// can't be used to collect a token. To point PerPlex at a different server, enter that server's token.
const DETECTED_TOKEN_LOCAL_ONLY =
  'The token found on this PC can only be used with a Plex address on this PC (http://127.0.0.1:32400). Enter a token to use another address.';
const NEW_URL_NEEDS_TOKEN = 'Enter the Plex token for this server address.';

function savedPlexUrl() {
  return normalizePlexUrl(getSetting('plex_url', 'http://127.0.0.1:32400'));
}

// Before setup only: is there a Plex server on this PC whose token we can read?
router.get('/detect', requireLocalSetup, async (_req, res) => {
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
  // Allowed during first-run setup from this PC, or by an admin after setup
  const setupDone = isSetupComplete();
  if (setupDone && (!req.user || req.user.role !== 'admin')) {
    return res.status(403).json({ error: 'Admin permission required' });
  }
  if (!setupDone && !isLocalSetupAllowed(req)) {
    return res.status(403).json({ error: localSetupMessage(req) });
  }

  const targetUrl = normalizePlexUrl(plexUrl);
  let tokenToUse = String(plexToken || '').trim();
  if (!tokenToUse && setupDone) {
    if (targetUrl !== savedPlexUrl()) {
      return res.status(400).json({ error: NEW_URL_NEEDS_TOKEN });
    }
    tokenToUse = getSetting('plex_token', '');
  }

  if (!tokenToUse) {
    return res.status(400).json({ error: 'Please enter a Plex token.' });
  }

  try {
    const info = await testPlexConnection(targetUrl, tokenToUse);
    return res.json({ ok: true, ...info });
  } catch (err) {
    return res.status(err.status || 502).json({
      ok: false,
      error: err.message || 'Could not reach Plex Media Server.',
    });
  }
});

router.post('/complete', requireLocalSetup, async (req, res) => {
  if (isSetupComplete()) {
    return res.status(400).json({ error: 'Setup is already complete.' });
  }

  const { plexUrl, adminUser, extraUsers = [], useDetectedToken } = req.body || {};
  const normalizedUrl = normalizePlexUrl(plexUrl);
  let { plexToken } = req.body || {};
  if (useDetectedToken && !plexToken) {
    if (!isLoopbackUrl(normalizedUrl)) {
      return res.status(400).json({ error: DETECTED_TOKEN_LOCAL_ONLY });
    }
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
  let nextToken = '';
  if (useDetectedToken) {
    if (!isLoopbackUrl(nextUrl)) {
      return res.status(400).json({ error: DETECTED_TOKEN_LOCAL_ONLY });
    }
    nextToken = (await detectLocalPlexToken()) || '';
  }
  nextToken = nextToken || String(plexToken || '').trim();
  if (!nextToken) {
    if (nextUrl !== savedPlexUrl()) {
      return res.status(400).json({ error: NEW_URL_NEEDS_TOKEN });
    }
    nextToken = getSetting('plex_token', '');
  }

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
