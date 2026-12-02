import express from 'express';
import { getDb } from '../db.js';
import { requireAuth } from '../auth.js';
import { normalizeMediaItem, plexFetchJson, proxyImageUrl } from '../plex.js';

const router = express.Router();
router.use(requireAuth);

const WATCHED_THRESHOLD = 0.9; // 90% watched marks item as completed

function upsertWatchState(db, userId, item) {
  const now = Date.now();
  const existing = db
    .prepare('SELECT * FROM watch_state WHERE user_id = ? AND rating_key = ?')
    .get(userId, String(item.ratingKey));

  const mediaType = item.mediaType === 'episode' ? 'episode' : 'movie';
  const durationMs = Math.max(0, Number(item.durationMs ?? existing?.duration_ms ?? 0));
  let positionMs = Math.max(0, Number(item.positionMs ?? existing?.position_ms ?? 0));
  if (durationMs > 0 && positionMs > durationMs) {
    positionMs = durationMs;
  }

  let watched = item.watched !== undefined ? (item.watched ? 1 : 0) : (existing?.watched ?? 0);
  let playCount = existing?.play_count ?? 0;
  let watchedAt = existing?.watched_at ?? null;
  let newlyCompleted = false;

  // Auto-mark watched when reaching >= 90%
  if (item.autoComplete && durationMs > 0 && positionMs / durationMs >= WATCHED_THRESHOLD) {
    if (!watched) {
      newlyCompleted = true;
    }
    watched = 1;
    positionMs = 0;
    watchedAt = now;
    playCount = Math.max(1, playCount + (newlyCompleted ? 1 : 0));
  } else if (item.watched === true) {
    newlyCompleted = !existing?.watched;
    watched = 1;
    positionMs = 0;
    watchedAt = now;
    playCount = Math.max(1, playCount + (newlyCompleted ? 1 : 0));
  } else if (item.watched === false) {
    watched = 0;
    if (item.resetPosition !== false) {
      positionMs = 0;
    }
    watchedAt = null;
  }

  const title = item.title || existing?.title || '';
  const showTitle = item.showTitle ?? existing?.show_title ?? '';
  const showRatingKey = item.showRatingKey ? String(item.showRatingKey) : (existing?.show_rating_key ?? null);
  const seasonRatingKey = item.seasonRatingKey ? String(item.seasonRatingKey) : (existing?.season_rating_key ?? null);
  const seasonNumber = item.seasonNumber ?? existing?.season_number ?? null;
  const episodeNumber = item.episodeNumber ?? existing?.episode_number ?? null;
  const year = item.year ?? existing?.year ?? null;
  const thumb = item.thumb || existing?.thumb || '';
  const art = item.art || existing?.art || '';

  db.prepare(
    `INSERT INTO watch_state (
      user_id, rating_key, media_type, show_rating_key, season_rating_key,
      title, show_title, season_number, episode_number, year, thumb, art,
      position_ms, duration_ms, watched, watched_at, updated_at, play_count
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id, rating_key) DO UPDATE SET
      media_type = excluded.media_type,
      show_rating_key = COALESCE(excluded.show_rating_key, watch_state.show_rating_key),
      season_rating_key = COALESCE(excluded.season_rating_key, watch_state.season_rating_key),
      title = CASE WHEN excluded.title != '' THEN excluded.title ELSE watch_state.title END,
      show_title = CASE WHEN excluded.show_title != '' THEN excluded.show_title ELSE watch_state.show_title END,
      season_number = COALESCE(excluded.season_number, watch_state.season_number),
      episode_number = COALESCE(excluded.episode_number, watch_state.episode_number),
      year = COALESCE(excluded.year, watch_state.year),
      thumb = CASE WHEN excluded.thumb != '' THEN excluded.thumb ELSE watch_state.thumb END,
      art = CASE WHEN excluded.art != '' THEN excluded.art ELSE watch_state.art END,
      position_ms = excluded.position_ms,
      duration_ms = CASE WHEN excluded.duration_ms > 0 THEN excluded.duration_ms ELSE watch_state.duration_ms END,
      watched = excluded.watched,
      watched_at = excluded.watched_at,
      updated_at = excluded.updated_at,
      play_count = excluded.play_count`
  ).run(
    userId,
    String(item.ratingKey),
    mediaType,
    showRatingKey,
    seasonRatingKey,
    title,
    showTitle,
    seasonNumber,
    episodeNumber,
    year,
    thumb,
    art,
    positionMs,
    durationMs,
    watched,
    watchedAt,
    now,
    playCount
  );

  // Record a chronological history event when completed (debounced within 10 minutes)
  if (newlyCompleted && item.recordEvent !== false) {
    const recent = db
      .prepare(
        'SELECT id FROM watch_events WHERE user_id = ? AND rating_key = ? AND watched_at > ? LIMIT 1'
      )
      .get(userId, String(item.ratingKey), now - 10 * 60 * 1000);

    if (!recent) {
      db.prepare(
        `INSERT INTO watch_events (
          user_id, rating_key, media_type, show_rating_key, season_rating_key,
          title, show_title, season_number, episode_number, year, thumb, duration_ms, watched_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        userId,
        String(item.ratingKey),
        mediaType,
        showRatingKey,
        seasonRatingKey,
        title,
        showTitle,
        seasonNumber,
        episodeNumber,
        year,
        thumb,
        durationMs,
        now
      );
    }
  }

  return db
    .prepare('SELECT * FROM watch_state WHERE user_id = ? AND rating_key = ?')
    .get(userId, String(item.ratingKey));
}

// Save playback progress (called periodically during video playback & via sendBeacon on unload)
router.post('/progress', (req, res) => {
  const body = req.body || {};
  if (!body.ratingKey) {
    return res.status(400).json({ error: 'ratingKey is required.' });
  }
  const db = getDb();
  const state = upsertWatchState(db, req.user.id, {
    ...body,
    autoComplete: true,
  });

  return res.json({
    ok: true,
    watchState: formatWatchState(state),
  });
});

// Toggle single movie or episode watched/unwatched
router.post('/toggle', async (req, res) => {
  const body = req.body || {};
  if (!body.ratingKey) {
    return res.status(400).json({ error: 'ratingKey is required.' });
  }

  const db = getDb();
  const existing = db
    .prepare('SELECT * FROM watch_state WHERE user_id = ? AND rating_key = ?')
    .get(req.user.id, String(body.ratingKey));

  const nextWatched = body.watched !== undefined ? Boolean(body.watched) : !existing?.watched;

  let meta = body;
  // Enrich metadata from Plex if missing (so History & Up Next always look crisp)
  if (!meta.title && nextWatched) {
    try {
      const data = await plexFetchJson(`/library/metadata/${body.ratingKey}`);
      const raw = data?.MediaContainer?.Metadata?.[0];
      if (raw) {
        const norm = normalizeMediaItem(raw);
        meta = {
          ...meta,
          mediaType: norm.type === 'episode' ? 'episode' : 'movie',
          title: norm.title,
          showTitle: norm.grandparentTitle,
          showRatingKey: norm.grandparentRatingKey,
          seasonRatingKey: norm.parentRatingKey,
          seasonNumber: norm.parentIndex,
          episodeNumber: norm.index,
          year: norm.year,
          thumb: norm.thumbPath,
          art: norm.artPath,
          durationMs: norm.durationMs,
        };
      }
    } catch {
      // Proceed with what we have
    }
  }

  const state = upsertWatchState(db, req.user.id, {
    ...meta,
    watched: nextWatched,
    resetPosition: true,
  });

  return res.json({
    ok: true,
    watchState: formatWatchState(state),
  });
});

// Mark an entire season watched or unwatched
router.post('/mark-season', async (req, res) => {
  const { seasonRatingKey, watched = true } = req.body || {};
  if (!seasonRatingKey) {
    return res.status(400).json({ error: 'seasonRatingKey is required.' });
  }

  try {
    const data = await plexFetchJson(`/library/metadata/${seasonRatingKey}/children`);
    const episodes = (data?.MediaContainer?.Metadata || [])
      .filter((m) => m.type === 'episode')
      .map(normalizeMediaItem);

    const db = getDb();
    db.exec('BEGIN');
    try {
      for (const ep of episodes) {
        upsertWatchState(db, req.user.id, {
          ratingKey: ep.ratingKey,
          mediaType: 'episode',
          showRatingKey: ep.grandparentRatingKey,
          seasonRatingKey: ep.parentRatingKey,
          title: ep.title,
          showTitle: ep.grandparentTitle,
          seasonNumber: ep.parentIndex,
          episodeNumber: ep.index,
          year: ep.year,
          thumb: ep.thumbPath,
          art: ep.artPath,
          durationMs: ep.durationMs,
          watched: Boolean(watched),
          resetPosition: true,
          recordEvent: false,
        });
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.json({ ok: true, count: episodes.length, watched: Boolean(watched) });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

// Mark an entire TV show watched or unwatched
router.post('/mark-show', async (req, res) => {
  const { showRatingKey, watched = true } = req.body || {};
  if (!showRatingKey) {
    return res.status(400).json({ error: 'showRatingKey is required.' });
  }

  try {
    const data = await plexFetchJson(`/library/metadata/${showRatingKey}/allLeaves`);
    const episodes = (data?.MediaContainer?.Metadata || [])
      .filter((m) => m.type === 'episode')
      .map(normalizeMediaItem);

    const db = getDb();
    db.exec('BEGIN');
    try {
      for (const ep of episodes) {
        upsertWatchState(db, req.user.id, {
          ratingKey: ep.ratingKey,
          mediaType: 'episode',
          showRatingKey: ep.grandparentRatingKey || String(showRatingKey),
          seasonRatingKey: ep.parentRatingKey,
          title: ep.title,
          showTitle: ep.grandparentTitle,
          seasonNumber: ep.parentIndex,
          episodeNumber: ep.index,
          year: ep.year,
          thumb: ep.thumbPath,
          art: ep.artPath,
          durationMs: ep.durationMs,
          watched: Boolean(watched),
          resetPosition: true,
          recordEvent: false,
        });
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.json({ ok: true, count: episodes.length, watched: Boolean(watched) });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

// "Mark watched up to this episode" — marks every episode in the show up through (S, E) as watched!
router.post('/mark-up-to', async (req, res) => {
  const { showRatingKey, episodeRatingKey, includeTarget = true } = req.body || {};
  if (!showRatingKey || !episodeRatingKey) {
    return res.status(400).json({ error: 'showRatingKey and episodeRatingKey are required.' });
  }

  try {
    const data = await plexFetchJson(`/library/metadata/${showRatingKey}/allLeaves`);
    const episodes = (data?.MediaContainer?.Metadata || [])
      .filter((m) => m.type === 'episode')
      .map(normalizeMediaItem)
      .sort((a, b) => {
        const sDiff = (a.parentIndex ?? 0) - (b.parentIndex ?? 0);
        if (sDiff !== 0) return sDiff;
        return (a.index ?? 0) - (b.index ?? 0);
      });

    const targetIndex = episodes.findIndex((e) => e.ratingKey === String(episodeRatingKey));
    if (targetIndex === -1) {
      return res.status(404).json({ error: 'Target episode not found in show.' });
    }

    const cutoff = includeTarget ? targetIndex + 1 : targetIndex;
    const toMark = episodes.slice(0, cutoff).filter((e) => (e.parentIndex ?? 1) > 0 || e.ratingKey === String(episodeRatingKey));

    const db = getDb();
    db.exec('BEGIN');
    try {
      for (const ep of toMark) {
        upsertWatchState(db, req.user.id, {
          ratingKey: ep.ratingKey,
          mediaType: 'episode',
          showRatingKey: ep.grandparentRatingKey || String(showRatingKey),
          seasonRatingKey: ep.parentRatingKey,
          title: ep.title,
          showTitle: ep.grandparentTitle,
          seasonNumber: ep.parentIndex,
          episodeNumber: ep.index,
          year: ep.year,
          thumb: ep.thumbPath,
          art: ep.artPath,
          durationMs: ep.durationMs,
          watched: true,
          resetPosition: true,
          recordEvent: false,
        });
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }

    return res.json({ ok: true, count: toMark.length });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

// Remove item from Continue Watching (resets position to 0 without changing watched flag)
router.delete('/continue/:ratingKey', (req, res) => {
  const db = getDb();
  db.prepare(
    'UPDATE watch_state SET position_ms = 0, updated_at = ? WHERE user_id = ? AND rating_key = ?'
  ).run(Date.now(), req.user.id, String(req.params.ratingKey));
  return res.json({ ok: true });
});

// Get personal watch history (recent completed events + watched items)
router.get('/history', (req, res) => {
  const limit = Math.min(200, Math.max(10, Number(req.query.limit) || 100));
  const filter = req.query.type; // 'movie' | 'episode' | undefined
  const db = getDb();

  let rows;
  if (filter === 'movie' || filter === 'episode') {
    rows = db
      .prepare(
        `SELECT * FROM watch_state
         WHERE user_id = ? AND (watched = 1 OR position_ms > 10000) AND media_type = ?
         ORDER BY COALESCE(watched_at, updated_at) DESC
         LIMIT ?`
      )
      .all(req.user.id, filter, limit);
  } else {
    rows = db
      .prepare(
        `SELECT * FROM watch_state
         WHERE user_id = ? AND (watched = 1 OR position_ms > 10000)
         ORDER BY COALESCE(watched_at, updated_at) DESC
         LIMIT ?`
      )
      .all(req.user.id, limit);
  }

  res.json({
    items: rows.map((r) => ({
      ratingKey: r.rating_key,
      mediaType: r.media_type,
      showRatingKey: r.show_rating_key,
      seasonRatingKey: r.season_rating_key,
      title: r.title,
      showTitle: r.show_title,
      seasonNumber: r.season_number,
      episodeNumber: r.episode_number,
      year: r.year,
      thumb: r.thumb
        ? proxyImageUrl(r.thumb, r.media_type === 'episode' ? 400 : 280, r.media_type === 'episode' ? 225 : 420)
        : '',
      positionMs: r.position_ms,
      durationMs: r.duration_ms,
      watched: Boolean(r.watched),
      watchedAt: r.watched_at || r.updated_at,
      playCount: r.play_count,
    })),
  });
});

router.delete('/history/:ratingKey', (req, res) => {
  const db = getDb();
  const key = String(req.params.ratingKey);
  db.prepare('DELETE FROM watch_state WHERE user_id = ? AND rating_key = ?').run(req.user.id, key);
  db.prepare('DELETE FROM watch_events WHERE user_id = ? AND rating_key = ?').run(req.user.id, key);
  return res.json({ ok: true });
});

export function formatWatchState(row) {
  if (!row) {
    return {
      positionMs: 0,
      durationMs: 0,
      watched: false,
      progress: 0,
      watchedAt: null,
      playCount: 0,
    };
  }
  const progress =
    row.duration_ms > 0 ? Math.min(1, Math.max(0, row.position_ms / row.duration_ms)) : 0;
  return {
    positionMs: row.position_ms || 0,
    durationMs: row.duration_ms || 0,
    watched: Boolean(row.watched),
    progress,
    watchedAt: row.watched_at || null,
    playCount: row.play_count || 0,
  };
}

export default router;
