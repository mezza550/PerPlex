import express from 'express';
import { getDb } from '../db.js';
import { requireAuth } from '../auth.js';
import { proxyImageUrl } from '../plex.js';
import { formatWatchState } from './watch.js';

const router = express.Router();
router.use(requireAuth);

// --- Watchlist ("My List") ---
router.get('/watchlist', (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM watchlist WHERE user_id = ? ORDER BY added_at DESC')
    .all(req.user.id);

  const watchRows = db.prepare('SELECT * FROM watch_state WHERE user_id = ?').all(req.user.id);
  const watchMap = new Map(watchRows.map((r) => [r.rating_key, r]));

  res.json({
    items: rows.map((r) => ({
      ratingKey: r.rating_key,
      type: r.media_type,
      title: r.title,
      year: r.year,
      thumb: r.thumb ? proxyImageUrl(r.thumb, 340, 510) : '',
      art: r.art ? proxyImageUrl(r.art, 960, 540) : '',
      addedAt: r.added_at,
      inWatchlist: true,
      watchState: formatWatchState(watchMap.get(r.rating_key)),
    })),
  });
});

router.post('/watchlist', (req, res) => {
  const { ratingKey, mediaType, title, year, thumb, art } = req.body || {};
  if (!ratingKey) return res.status(400).json({ error: 'ratingKey is required.' });

  const type = mediaType === 'show' ? 'show' : 'movie';
  const db = getDb();
  db.prepare(
    `INSERT INTO watchlist (user_id, rating_key, media_type, title, year, thumb, art, added_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, rating_key) DO UPDATE SET
       title = excluded.title,
       year = excluded.year,
       thumb = excluded.thumb,
       art = excluded.art`
  ).run(
    req.user.id,
    String(ratingKey),
    type,
    title || '',
    year || null,
    thumb || '',
    art || '',
    Date.now()
  );

  return res.json({ ok: true, inWatchlist: true });
});

router.delete('/watchlist/:ratingKey', (req, res) => {
  const db = getDb();
  db.prepare('DELETE FROM watchlist WHERE user_id = ? AND rating_key = ?').run(
    req.user.id,
    String(req.params.ratingKey)
  );
  return res.json({ ok: true, inWatchlist: false });
});

// --- Playlists ---
router.get('/playlists', (req, res) => {
  const db = getDb();
  const playlists = db
    .prepare(
      `SELECT p.*,
        (SELECT COUNT(*) FROM playlist_items pi WHERE pi.playlist_id = p.id) AS item_count,
        (SELECT thumb FROM playlist_items pi WHERE pi.playlist_id = p.id AND pi.thumb != '' ORDER BY pi.position ASC LIMIT 1) AS cover_thumb
       FROM playlists p
       WHERE p.user_id = ?
       ORDER BY p.updated_at DESC`
    )
    .all(req.user.id);

  res.json({
    playlists: playlists.map((p) => ({
      id: p.id,
      name: p.name,
      description: p.description,
      itemCount: p.item_count,
      coverThumb: p.cover_thumb ? proxyImageUrl(p.cover_thumb, 400, 400) : '',
      createdAt: p.created_at,
      updatedAt: p.updated_at,
    })),
  });
});

router.post('/playlists', (req, res) => {
  const { name, description = '' } = req.body || {};
  if (!name || !String(name).trim()) {
    return res.status(400).json({ error: 'Playlist name is required.' });
  }
  const db = getDb();
  const now = Date.now();
  const result = db
    .prepare(
      'INSERT INTO playlists (user_id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
    )
    .run(req.user.id, String(name).trim(), String(description).trim(), now, now);

  return res.status(201).json({
    playlist: {
      id: Number(result.lastInsertRowid),
      name: String(name).trim(),
      description: String(description).trim(),
      itemCount: 0,
      coverThumb: '',
      createdAt: now,
      updatedAt: now,
    },
  });
});

router.get('/playlists/:id', (req, res) => {
  const db = getDb();
  const playlist = db
    .prepare('SELECT * FROM playlists WHERE id = ? AND user_id = ?')
    .get(Number(req.params.id), req.user.id);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });

  const items = db
    .prepare('SELECT * FROM playlist_items WHERE playlist_id = ? ORDER BY position ASC, id ASC')
    .all(playlist.id);

  const watchRows = db.prepare('SELECT * FROM watch_state WHERE user_id = ?').all(req.user.id);
  const watchMap = new Map(watchRows.map((r) => [r.rating_key, r]));

  return res.json({
    playlist: {
      id: playlist.id,
      name: playlist.name,
      description: playlist.description,
      createdAt: playlist.created_at,
      updatedAt: playlist.updated_at,
      items: items.map((it) => ({
        id: it.id,
        ratingKey: it.rating_key,
        mediaType: it.media_type,
        title: it.title,
        subtitle: it.subtitle,
        showRatingKey: it.show_rating_key,
        seasonNumber: it.season_number,
        episodeNumber: it.episode_number,
        thumb: it.thumb
          ? proxyImageUrl(it.thumb, it.media_type === 'episode' ? 400 : 280, it.media_type === 'episode' ? 225 : 420)
          : '',
        durationMs: it.duration_ms,
        position: it.position,
        addedAt: it.added_at,
        watchState: formatWatchState(watchMap.get(it.rating_key)),
      })),
    },
  });
});

router.put('/playlists/:id', (req, res) => {
  const { name, description } = req.body || {};
  const db = getDb();
  const playlist = db
    .prepare('SELECT * FROM playlists WHERE id = ? AND user_id = ?')
    .get(Number(req.params.id), req.user.id);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });

  db.prepare('UPDATE playlists SET name = ?, description = ?, updated_at = ? WHERE id = ?').run(
    name !== undefined && String(name).trim() ? String(name).trim() : playlist.name,
    description !== undefined ? String(description).trim() : playlist.description,
    Date.now(),
    playlist.id
  );

  return res.json({ ok: true });
});

router.delete('/playlists/:id', (req, res) => {
  const db = getDb();
  const info = db
    .prepare('DELETE FROM playlists WHERE id = ? AND user_id = ?')
    .run(Number(req.params.id), req.user.id);
  if (!info.changes) return res.status(404).json({ error: 'Playlist not found.' });
  return res.json({ ok: true });
});

router.post('/playlists/:id/items', (req, res) => {
  const db = getDb();
  const playlist = db
    .prepare('SELECT * FROM playlists WHERE id = ? AND user_id = ?')
    .get(Number(req.params.id), req.user.id);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });

  const {
    ratingKey,
    mediaType = 'movie',
    title = '',
    subtitle = '',
    showRatingKey = null,
    seasonNumber = null,
    episodeNumber = null,
    thumb = '',
    durationMs = 0,
  } = req.body || {};

  if (!ratingKey) return res.status(400).json({ error: 'ratingKey is required.' });

  const maxPos = db
    .prepare('SELECT COALESCE(MAX(position), -1) AS maxPos FROM playlist_items WHERE playlist_id = ?')
    .get(playlist.id).maxPos;

  const now = Date.now();
  const result = db
    .prepare(
      `INSERT INTO playlist_items (
        playlist_id, rating_key, media_type, title, subtitle,
        show_rating_key, season_number, episode_number, thumb, duration_ms, position, added_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      playlist.id,
      String(ratingKey),
      mediaType === 'episode' ? 'episode' : 'movie',
      title,
      subtitle,
      showRatingKey ? String(showRatingKey) : null,
      seasonNumber,
      episodeNumber,
      thumb,
      Number(durationMs) || 0,
      maxPos + 1,
      now
    );

  db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(now, playlist.id);

  return res.status(201).json({ ok: true, itemId: Number(result.lastInsertRowid) });
});

router.delete('/playlists/:id/items/:itemId', (req, res) => {
  const db = getDb();
  const playlist = db
    .prepare('SELECT id FROM playlists WHERE id = ? AND user_id = ?')
    .get(Number(req.params.id), req.user.id);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });

  db.prepare('DELETE FROM playlist_items WHERE id = ? AND playlist_id = ?').run(
    Number(req.params.itemId),
    playlist.id
  );
  db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(Date.now(), playlist.id);
  return res.json({ ok: true });
});

router.put('/playlists/:id/reorder', (req, res) => {
  const { itemIds } = req.body || {};
  if (!Array.isArray(itemIds)) {
    return res.status(400).json({ error: 'itemIds array is required.' });
  }
  const db = getDb();
  const playlist = db
    .prepare('SELECT id FROM playlists WHERE id = ? AND user_id = ?')
    .get(Number(req.params.id), req.user.id);
  if (!playlist) return res.status(404).json({ error: 'Playlist not found.' });

  const stmt = db.prepare('UPDATE playlist_items SET position = ? WHERE id = ? AND playlist_id = ?');
  db.exec('BEGIN');
  try {
    itemIds.forEach((itemId, index) => {
      stmt.run(index, Number(itemId), playlist.id);
    });
    db.prepare('UPDATE playlists SET updated_at = ? WHERE id = ?').run(Date.now(), playlist.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    return res.status(500).json({ error: err.message });
  }
  return res.json({ ok: true });
});

export default router;
