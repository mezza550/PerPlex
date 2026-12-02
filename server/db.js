import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DATA_DIR = path.resolve(__dirname, '..', 'data');

let dbInstance = null;

export function getDb(dbPath) {
  if (dbInstance && !dbPath) {
    return dbInstance;
  }

  const targetPath = dbPath || process.env.PERPLEX_DB_PATH || path.join(DEFAULT_DATA_DIR, 'perplex.db');
  if (targetPath !== ':memory:') {
    fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  }

  const db = new DatabaseSync(targetPath);
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA busy_timeout = 5000;');

  migrate(db);

  if (!dbPath) {
    dbInstance = db;
  }
  return db;
}

export function resetDbForTests(customDb) {
  dbInstance = customDb;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      display_name TEXT NOT NULL,
      avatar_color TEXT NOT NULL DEFAULT '#e5a00d',
      avatar_emoji TEXT NOT NULL DEFAULT '🎬',
      role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin', 'member')),
      password_hash TEXT NOT NULL,
      pin_hash TEXT,
      has_pin INTEGER NOT NULL DEFAULT 0,
      default_quality TEXT NOT NULL DEFAULT 'original',
      autoplay_next INTEGER NOT NULL DEFAULT 1,
      subtitle_lang TEXT NOT NULL DEFAULT 'eng',
      audio_lang TEXT NOT NULL DEFAULT 'eng',
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      device_name TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS watch_state (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating_key TEXT NOT NULL,
      media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'episode')),
      show_rating_key TEXT,
      season_rating_key TEXT,
      title TEXT NOT NULL DEFAULT '',
      show_title TEXT NOT NULL DEFAULT '',
      season_number INTEGER,
      episode_number INTEGER,
      year INTEGER,
      thumb TEXT NOT NULL DEFAULT '',
      art TEXT NOT NULL DEFAULT '',
      position_ms INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER NOT NULL DEFAULT 0,
      watched INTEGER NOT NULL DEFAULT 0,
      watched_at INTEGER,
      updated_at INTEGER NOT NULL,
      play_count INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (user_id, rating_key)
    );
    CREATE INDEX IF NOT EXISTS idx_watch_state_user_updated ON watch_state(user_id, updated_at DESC);
    CREATE INDEX IF NOT EXISTS idx_watch_state_user_show ON watch_state(user_id, show_rating_key);
    CREATE INDEX IF NOT EXISTS idx_watch_state_user_season ON watch_state(user_id, season_rating_key);

    CREATE TABLE IF NOT EXISTS watch_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating_key TEXT NOT NULL,
      media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'episode')),
      show_rating_key TEXT,
      season_rating_key TEXT,
      title TEXT NOT NULL DEFAULT '',
      show_title TEXT NOT NULL DEFAULT '',
      season_number INTEGER,
      episode_number INTEGER,
      year INTEGER,
      thumb TEXT NOT NULL DEFAULT '',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      watched_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_watch_events_user_time ON watch_events(user_id, watched_at DESC);

    CREATE TABLE IF NOT EXISTS watchlist (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      rating_key TEXT NOT NULL,
      media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'show')),
      title TEXT NOT NULL DEFAULT '',
      year INTEGER,
      thumb TEXT NOT NULL DEFAULT '',
      art TEXT NOT NULL DEFAULT '',
      added_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, rating_key)
    );
    CREATE INDEX IF NOT EXISTS idx_watchlist_user_added ON watchlist(user_id, added_at DESC);

    CREATE TABLE IF NOT EXISTS playlists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_playlists_user ON playlists(user_id, updated_at DESC);

    CREATE TABLE IF NOT EXISTS playlist_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
      rating_key TEXT NOT NULL,
      media_type TEXT NOT NULL CHECK (media_type IN ('movie', 'episode')),
      title TEXT NOT NULL DEFAULT '',
      subtitle TEXT NOT NULL DEFAULT '',
      show_rating_key TEXT,
      season_number INTEGER,
      episode_number INTEGER,
      thumb TEXT NOT NULL DEFAULT '',
      duration_ms INTEGER NOT NULL DEFAULT 0,
      position INTEGER NOT NULL DEFAULT 0,
      added_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_playlist_items_playlist ON playlist_items(playlist_id, position ASC);
  `);
}

export function getSetting(key, fallback = '') {
  const db = getDb();
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

export function setSetting(key, value) {
  const db = getDb();
  db.prepare(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run(key, String(value ?? ''));
}

export function isSetupComplete() {
  const db = getDb();
  const count = db.prepare('SELECT COUNT(*) AS count FROM users').get().count;
  const plexUrl = getSetting('plex_url', '');
  const plexToken = getSetting('plex_token', '');
  return count > 0 && Boolean(plexUrl) && Boolean(plexToken);
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarColor: row.avatar_color,
    avatarEmoji: row.avatar_emoji,
    role: row.role,
    hasPin: Boolean(row.has_pin),
    defaultQuality: row.default_quality,
    autoplayNext: Boolean(row.autoplay_next),
    subtitleLang: row.subtitle_lang,
    audioLang: row.audio_lang,
    createdAt: row.created_at,
  };
}
