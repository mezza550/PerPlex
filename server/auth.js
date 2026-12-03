import crypto from 'node:crypto';
import { getDb, sanitizeUser } from './db.js';

export const SESSION_COOKIE_NAME = 'perplex_session';
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

export function hashSecret(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(String(plain), salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(plain, stored) {
  if (!stored || !stored.includes(':')) return false;
  const [salt, expectedHex] = stored.split(':');
  const actual = crypto.scryptSync(String(plain), salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

export function createSession(userId, deviceName = '') {
  const db = getDb();
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const expiresAt = now + SESSION_TTL_MS;
  db.prepare(
    'INSERT INTO sessions (token, user_id, device_name, created_at, expires_at) VALUES (?, ?, ?, ?, ?)'
  ).run(token, userId, String(deviceName).slice(0, 120), now, expiresAt);
  return { token, expiresAt };
}

export function deleteSession(token) {
  if (!token) return;
  const db = getDb();
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function setSessionCookie(res, token, expiresAt) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    expires: new Date(expiresAt),
  });
}

export function clearSessionCookie(res) {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export function getUserFromRequest(req) {
  const token = req.cookies?.[SESSION_COOKIE_NAME];
  if (!token) return null;
  const db = getDb();
  const now = Date.now();
  const row = db
    .prepare(
      `SELECT u.* FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > ?`
    )
    .get(token, now);
  if (!row) return null;
  return sanitizeUser(row);
}

export function attachUser(req, _res, next) {
  req.user = getUserFromRequest(req);
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  return next();
}

// True when the request comes from the machine PerPlex runs on.
// Uses the socket address only; proxy headers like X-Forwarded-For are not trusted.
export function isLoopbackRequest(req) {
  const addr = req.socket?.remoteAddress || '';
  return addr === '::1' || addr.startsWith('127.') || addr.startsWith('::ffff:127.');
}

export function isLocalSetupAllowed(req) {
  return process.env.PERPLEX_ALLOW_REMOTE_SETUP === '1' || isLoopbackRequest(req);
}

// First-run setup can read this PC's Plex token and creates the admin profile, so until setup
// is finished it only answers requests from the PerPlex machine itself.
// Set PERPLEX_ALLOW_REMOTE_SETUP=1 to allow setup from another device (for example, Docker).
export function requireLocalSetup(req, res, next) {
  if (isLocalSetupAllowed(req)) return next();
  return res.status(403).json({ error: localSetupMessage(req) });
}

export function localSetupMessage(req) {
  const port = req.socket?.localPort || 32410;
  return `Finish setup on the computer running PerPlex: open http://localhost:${port} there.`;
}

export function requireAdmin(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin permission required' });
  }
  return next();
}
