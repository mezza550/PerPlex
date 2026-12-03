import express from 'express';
import { getDb, isSetupComplete, sanitizeUser } from '../db.js';
import {
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  createSession,
  deleteSession,
  hashSecret,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  verifySecret,
} from '../auth.js';

const router = express.Router();

// Public profile chooser list (safe fields only — no password/pin hashes)
router.get('/profiles', (_req, res) => {
  if (!isSetupComplete()) {
    return res.json({ setupComplete: false, profiles: [] });
  }
  const db = getDb();
  const rows = db
    .prepare(
      'SELECT id, username, display_name, avatar_color, avatar_emoji, role, has_pin FROM users ORDER BY id ASC'
    )
    .all();

  res.json({
    setupComplete: true,
    profiles: rows.map((r) => ({
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      avatarColor: r.avatar_color,
      avatarEmoji: r.avatar_emoji,
      role: r.role,
      hasPin: Boolean(r.has_pin),
    })),
  });
});

// Username + password login
router.post('/login', (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }

  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE username = ?').get(String(username).trim());
  if (!row || !verifySecret(password, row.password_hash)) {
    return res.status(401).json({ error: 'Invalid username or password.' });
  }

  const { token, expiresAt } = createSession(row.id, req.headers['user-agent'] || '');
  setSessionCookie(res, token, expiresAt);
  return res.json({ user: sanitizeUser(row) });
});

// Quick household profile sign-in / switch (uses 4-digit PIN if set, or password)
router.post('/profile-login', (req, res) => {
  const { userId, pin, password } = req.body || {};
  if (!userId) {
    return res.status(400).json({ error: 'Profile ID is required.' });
  }

  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(userId));
  if (!row) {
    return res.status(404).json({ error: 'Profile not found.' });
  }

  if (row.has_pin) {
    const validPin = pin && verifySecret(String(pin), row.pin_hash);
    const validPass = password && verifySecret(String(password), row.password_hash);
    if (!validPin && !validPass) {
      return res.status(401).json({ error: 'Incorrect PIN or password.' });
    }
  } else if (password) {
    if (!verifySecret(String(password), row.password_hash)) {
      return res.status(401).json({ error: 'Incorrect password.' });
    }
  } else if (row.role === 'admin') {
    // Admins manage the Plex connection and other profiles, so they always need a PIN or password.
    return res.status(401).json({ error: 'Enter the password for this admin profile.' });
  }
  // A member profile with no PIN signs in with one tap, like a household profile picker.

  const oldToken = req.cookies?.[SESSION_COOKIE_NAME];
  if (oldToken) deleteSession(oldToken);

  const { token, expiresAt } = createSession(row.id, req.headers['user-agent'] || '');
  setSessionCookie(res, token, expiresAt);
  return res.json({ user: sanitizeUser(row) });
});

router.post('/logout', (req, res) => {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (token) deleteSession(token);
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  res.json({
    setupComplete: isSetupComplete(),
    user: req.user || null,
  });
});

router.put('/me/preferences', requireAuth, (req, res) => {
  const {
    displayName,
    avatarColor,
    avatarEmoji,
    defaultQuality,
    autoplayNext,
    subtitleLang,
    audioLang,
  } = req.body || {};

  const db = getDb();
  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!current) return res.status(404).json({ error: 'User not found.' });

  const allowedQualities = new Set(['original', '1080p', '720p', '480p']);
  const quality = allowedQualities.has(defaultQuality) ? defaultQuality : current.default_quality;

  db.prepare(
    `UPDATE users
     SET display_name = ?, avatar_color = ?, avatar_emoji = ?,
         default_quality = ?, autoplay_next = ?, subtitle_lang = ?, audio_lang = ?
     WHERE id = ?`
  ).run(
    displayName ? String(displayName).trim() : current.display_name,
    avatarColor || current.avatar_color,
    avatarEmoji || current.avatar_emoji,
    quality,
    autoplayNext === undefined ? current.autoplay_next : autoplayNext ? 1 : 0,
    subtitleLang !== undefined ? String(subtitleLang) : current.subtitle_lang,
    audioLang !== undefined ? String(audioLang) : current.audio_lang,
    req.user.id
  );

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({ user: sanitizeUser(updated) });
});

router.put('/me/security', requireAuth, (req, res) => {
  const { currentPassword, newPassword, pin, removePin } = req.body || {};
  const db = getDb();
  const current = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!current) return res.status(404).json({ error: 'User not found.' });

  if (newPassword) {
    if (!currentPassword || !verifySecret(currentPassword, current.password_hash)) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }
    if (String(newPassword).length < 4) {
      return res.status(400).json({ error: 'New password must be at least 4 characters.' });
    }
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
      hashSecret(newPassword),
      req.user.id
    );
  }

  if (removePin) {
    db.prepare('UPDATE users SET pin_hash = NULL, has_pin = 0 WHERE id = ?').run(req.user.id);
  } else if (pin !== undefined && pin !== '') {
    if (!/^\d{4}$/.test(String(pin))) {
      return res.status(400).json({ error: 'PIN must be exactly 4 digits.' });
    }
    db.prepare('UPDATE users SET pin_hash = ?, has_pin = 1 WHERE id = ?').run(
      hashSecret(String(pin)),
      req.user.id
    );
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  return res.json({ user: sanitizeUser(updated) });
});

// Admin user management
router.get('/users', requireAdmin, (_req, res) => {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM users ORDER BY id ASC').all();
  res.json({ users: rows.map(sanitizeUser) });
});

router.post('/users', requireAdmin, (req, res) => {
  const { username, displayName, password, pin, role, avatarColor, avatarEmoji } = req.body || {};
  if (!username || !password) {
    return res.status(400).json({ error: 'Username and password are required.' });
  }
  if (String(password).length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters.' });
  }
  const cleanPin = pin && /^\d{4}$/.test(String(pin)) ? String(pin) : null;
  const userRole = role === 'admin' ? 'admin' : 'member';

  const db = getDb();
  try {
    const result = db
      .prepare(
        `INSERT INTO users (username, display_name, avatar_color, avatar_emoji, role, password_hash, pin_hash, has_pin, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        String(username).trim(),
        String(displayName || username).trim(),
        avatarColor || '#3b82f6',
        avatarEmoji || '🍿',
        userRole,
        hashSecret(password),
        cleanPin ? hashSecret(cleanPin) : null,
        cleanPin ? 1 : 0,
        Date.now()
      );
    const created = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(result.lastInsertRowid));
    return res.status(201).json({ user: sanitizeUser(created) });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'That username already exists.' });
    }
    return res.status(400).json({ error: err.message });
  }
});

router.put('/users/:id', requireAdmin, (req, res) => {
  const targetId = Number(req.params.id);
  const { displayName, role, password, pin, removePin, avatarColor, avatarEmoji } = req.body || {};
  const db = getDb();
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  if (!existing) return res.status(404).json({ error: 'User not found.' });

  const nextRole = role === 'admin' || role === 'member' ? role : existing.role;
  // Prevent removing the last admin
  if (existing.role === 'admin' && nextRole !== 'admin') {
    const adminCount = db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin'").get().c;
    if (adminCount <= 1) {
      return res.status(400).json({ error: 'Cannot demote the only admin.' });
    }
  }

  db.prepare(
    'UPDATE users SET display_name = ?, role = ?, avatar_color = ?, avatar_emoji = ? WHERE id = ?'
  ).run(
    displayName ? String(displayName).trim() : existing.display_name,
    nextRole,
    avatarColor || existing.avatar_color,
    avatarEmoji || existing.avatar_emoji,
    targetId
  );

  if (password && String(password).length >= 4) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashSecret(password), targetId);
  }
  if (removePin) {
    db.prepare('UPDATE users SET pin_hash = NULL, has_pin = 0 WHERE id = ?').run(targetId);
  } else if (pin && /^\d{4}$/.test(String(pin))) {
    db.prepare('UPDATE users SET pin_hash = ?, has_pin = 1 WHERE id = ?').run(hashSecret(String(pin)), targetId);
  }

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  return res.json({ user: sanitizeUser(updated) });
});

router.delete('/users/:id', requireAdmin, (req, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'You cannot delete your own active profile.' });
  }
  const db = getDb();
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(targetId);
  if (!existing) return res.status(404).json({ error: 'User not found.' });

  db.prepare('DELETE FROM users WHERE id = ?').run(targetId);
  return res.json({ ok: true });
});

export default router;
