import express from 'express';
import { getDb } from '../db.js';
import { requireAuth } from '../auth.js';
import { normalizeMediaItem, plexFetchJson, proxyImageUrl } from '../plex.js';
import { formatWatchState } from './watch.js';

const router = express.Router();
router.use(requireAuth);

function getUserWatchMap(userId) {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM watch_state WHERE user_id = ?').all(userId);
  const byKey = new Map();
  const watchedByShow = new Map();
  const watchedBySeason = new Map();

  for (const r of rows) {
    byKey.set(r.rating_key, r);
    if (r.media_type === 'episode' && r.watched) {
      if (r.show_rating_key) {
        watchedByShow.set(r.show_rating_key, (watchedByShow.get(r.show_rating_key) || 0) + 1);
      }
      if (r.season_rating_key) {
        watchedBySeason.set(r.season_rating_key, (watchedBySeason.get(r.season_rating_key) || 0) + 1);
      }
    }
  }
  return { byKey, watchedByShow, watchedBySeason };
}

function getUserWatchlistSet(userId) {
  const db = getDb();
  const rows = db.prepare('SELECT rating_key FROM watchlist WHERE user_id = ?').all(userId);
  return new Set(rows.map((r) => r.rating_key));
}

function enrichItem(item, watchMaps, watchlistSet) {
  const stateRow = watchMaps.byKey.get(item.ratingKey);
  const enriched = {
    ...item,
    watchState: formatWatchState(stateRow),
    inWatchlist: watchlistSet ? watchlistSet.has(item.ratingKey) : false,
  };
  if (item.type === 'show') {
    const watchedCount = watchMaps.watchedByShow.get(item.ratingKey) || 0;
    const total = item.leafCount || 0;
    enriched.watchedEpisodeCount = watchedCount;
    enriched.watchState = {
      ...enriched.watchState,
      watched: total > 0 && watchedCount >= total,
      progress: total > 0 ? Math.min(1, watchedCount / total) : 0,
    };
  } else if (item.type === 'season') {
    const watchedCount = watchMaps.watchedBySeason.get(item.ratingKey) || 0;
    const total = item.leafCount || 0;
    enriched.watchedEpisodeCount = watchedCount;
    enriched.watchState = {
      ...enriched.watchState,
      watched: total > 0 && watchedCount >= total,
      progress: total > 0 ? Math.min(1, watchedCount / total) : 0,
    };
  }
  return enriched;
}

// List video libraries (Movies & TV Shows)
router.get('/libraries', async (_req, res) => {
  try {
    const data = await plexFetchJson('/library/sections');
    const sections = (data?.MediaContainer?.Directory || [])
      .filter((d) => d.type === 'movie' || d.type === 'show')
      .map((d) => ({
        key: String(d.key),
        title: d.title,
        type: d.type,
        art: d.art ? proxyImageUrl(d.art, 800, 450) : '',
      }));
    return res.json({ libraries: sections });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

// Home dashboard: Continue Watching, Up Next, Recently Added Movies & TV, Watchlist
router.get('/home', async (req, res) => {
  const db = getDb();
  const userId = req.user.id;
  const watchMaps = getUserWatchMap(userId);
  const watchlistSet = getUserWatchlistSet(userId);

  // 1. Continue Watching (in-progress movies & episodes)
  const inProgressRows = db
    .prepare(
      `SELECT * FROM watch_state
       WHERE user_id = ? AND watched = 0 AND position_ms > 10000
       ORDER BY updated_at DESC
       LIMIT 20`
    )
    .all(userId);

  const continueWatching = inProgressRows.map((r) => ({
    ratingKey: r.rating_key,
    type: r.media_type,
    title: r.title,
    grandparentTitle: r.show_title,
    grandparentRatingKey: r.show_rating_key,
    parentRatingKey: r.season_rating_key,
    parentIndex: r.season_number,
    index: r.episode_number,
    year: r.year,
    thumb: r.thumb
      ? proxyImageUrl(r.thumb, r.media_type === 'episode' ? 480 : 340, r.media_type === 'episode' ? 270 : 510)
      : '',
    art: r.art ? proxyImageUrl(r.art, 960, 540) : '',
    durationMs: r.duration_ms,
    watchState: formatWatchState(r),
  }));

  const inProgressShowKeys = new Set(
    inProgressRows.filter((r) => r.media_type === 'episode' && r.show_rating_key).map((r) => r.show_rating_key)
  );

  // 2. Up Next (next unwatched episode for recently watched shows not already in Continue Watching)
  const recentShowRows = db
    .prepare(
      `SELECT show_rating_key, MAX(COALESCE(watched_at, updated_at)) AS last_ts
       FROM watch_state
       WHERE user_id = ? AND media_type = 'episode' AND watched = 1 AND show_rating_key IS NOT NULL
       GROUP BY show_rating_key
       ORDER BY last_ts DESC
       LIMIT 8`
    )
    .all(userId);

  const upNext = [];
  await Promise.all(
    recentShowRows
      .filter((r) => !inProgressShowKeys.has(r.show_rating_key))
      .map(async (row) => {
        try {
          const leavesData = await plexFetchJson(`/library/metadata/${row.show_rating_key}/allLeaves`, {
            timeoutMs: 8000,
          });
          const episodes = (leavesData?.MediaContainer?.Metadata || [])
            .filter((m) => m.type === 'episode' && (m.parentIndex ?? 1) > 0)
            .map(normalizeMediaItem)
            .sort((a, b) => (a.parentIndex - b.parentIndex) || (a.index - b.index));

          // Find the latest watched episode index, then take the next unwatched episode after it
          let lastWatchedIdx = -1;
          for (let i = 0; i < episodes.length; i++) {
            const st = watchMaps.byKey.get(episodes[i].ratingKey);
            if (st?.watched) lastWatchedIdx = i;
          }
          const candidate =
            episodes.slice(lastWatchedIdx + 1).find((ep) => !watchMaps.byKey.get(ep.ratingKey)?.watched) ||
            null;
          if (candidate) {
            upNext.push({
              ...enrichItem(candidate, watchMaps, watchlistSet),
              _sortTs: row.last_ts,
            });
          }
        } catch {
          // Skip unavailable show
        }
      })
  );
  upNext.sort((a, b) => b._sortTs - a._sortTs);

  // 3. Watchlist
  const watchlistRows = db
    .prepare('SELECT * FROM watchlist WHERE user_id = ? ORDER BY added_at DESC LIMIT 20')
    .all(userId);
  const watchlist = watchlistRows.map((w) => ({
    ratingKey: w.rating_key,
    type: w.media_type,
    title: w.title,
    year: w.year,
    thumb: w.thumb ? proxyImageUrl(w.thumb, 340, 510) : '',
    art: w.art ? proxyImageUrl(w.art, 960, 540) : '',
    inWatchlist: true,
    watchState: formatWatchState(watchMaps.byKey.get(w.rating_key)),
  }));

  // 4. Libraries & Recently Added from Plex
  let libraries = [];
  let recentlyAddedMovies = [];
  let recentlyAddedShows = [];
  let plexError = null;

  try {
    const sectionsData = await plexFetchJson('/library/sections');
    libraries = (sectionsData?.MediaContainer?.Directory || [])
      .filter((d) => d.type === 'movie' || d.type === 'show')
      .map((d) => ({ key: String(d.key), title: d.title, type: d.type }));

    const movieLibs = libraries.filter((l) => l.type === 'movie');
    const showLibs = libraries.filter((l) => l.type === 'show');

    const [movieResults, showResults] = await Promise.all([
      Promise.all(
        movieLibs.map((lib) =>
          plexFetchJson(`/library/sections/${lib.key}/all`, {
            params: { sort: 'addedAt:desc', 'X-Plex-Container-Start': 0, 'X-Plex-Container-Size': 18 },
          }).catch(() => null)
        )
      ),
      Promise.all(
        showLibs.map((lib) =>
          plexFetchJson(`/library/sections/${lib.key}/all`, {
            params: { sort: 'addedAt:desc', 'X-Plex-Container-Start': 0, 'X-Plex-Container-Size': 18 },
          }).catch(() => null)
        )
      ),
    ]);

    recentlyAddedMovies = movieResults
      .flatMap((r) => r?.MediaContainer?.Metadata || [])
      .map(normalizeMediaItem)
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
      .slice(0, 18)
      .map((item) => enrichItem(item, watchMaps, watchlistSet));

    recentlyAddedShows = showResults
      .flatMap((r) => r?.MediaContainer?.Metadata || [])
      .map(normalizeMediaItem)
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
      .slice(0, 18)
      .map((item) => enrichItem(item, watchMaps, watchlistSet));
  } catch (err) {
    plexError = err.message;
  }

  // Pick a featured hero item (Continue Watching -> Recently Added Movie -> Recently Added Show)
  const hero =
    recentlyAddedMovies[0] ||
    recentlyAddedShows[0] ||
    continueWatching[0] ||
    null;

  return res.json({
    libraries,
    hero,
    continueWatching,
    upNext: upNext.map(({ _sortTs, ...rest }) => rest),
    watchlist,
    recentlyAddedMovies,
    recentlyAddedShows,
    plexError,
  });
});

// Browse a specific library section with sorting & filters
router.get('/libraries/:sectionId/items', async (req, res) => {
  const { sectionId } = req.params;
  const sortParam = req.query.sort || 'title';
  const genre = req.query.genre || '';
  const unwatchedOnly = req.query.unwatched === '1' || req.query.unwatched === 'true';
  const query = String(req.query.q || '').trim().toLowerCase();

  const sortMap = {
    title: 'titleSort:asc',
    'title-desc': 'titleSort:desc',
    added: 'addedAt:desc',
    year: 'year:desc',
    'year-asc': 'year:asc',
    rating: 'audienceRating:desc',
  };

  try {
    const params = {
      sort: sortMap[sortParam] || 'titleSort:asc',
    };
    if (genre) {
      params.genre = genre;
    }

    const data = await plexFetchJson(`/library/sections/${sectionId}/all`, { params });
    const container = data?.MediaContainer || {};
    const watchMaps = getUserWatchMap(req.user.id);
    const watchlistSet = getUserWatchlistSet(req.user.id);

    let items = (container.Metadata || [])
      .map(normalizeMediaItem)
      .map((item) => enrichItem(item, watchMaps, watchlistSet));

    if (query) {
      items = items.filter(
        (i) =>
          i.title.toLowerCase().includes(query) ||
          String(i.year || '').includes(query)
      );
    }

    if (unwatchedOnly) {
      items = items.filter((i) => !i.watchState?.watched);
    }

    return res.json({
      sectionTitle: container.librarySectionTitle || container.title1 || 'Library',
      viewGroup: container.viewGroup || '',
      total: items.length,
      items,
    });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

router.get('/libraries/:sectionId/genres', async (req, res) => {
  try {
    const data = await plexFetchJson(`/library/sections/${req.params.sectionId}/genre`);
    const genres = (data?.MediaContainer?.Directory || []).map((g) => ({
      key: String(g.key),
      title: g.title,
    }));
    return res.json({ genres });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

// Movie or Episode full metadata
router.get('/media/:ratingKey', async (req, res) => {
  const { ratingKey } = req.params;
  try {
    const data = await plexFetchJson(`/library/metadata/${ratingKey}`, {
      params: { includeChapters: 1, includeMarkers: 1, includeConventions: 1 },
    });
    const raw = data?.MediaContainer?.Metadata?.[0];
    if (!raw) {
      return res.status(404).json({ error: 'Media item not found.' });
    }

    const watchMaps = getUserWatchMap(req.user.id);
    const watchlistSet = getUserWatchlistSet(req.user.id);
    const item = enrichItem(normalizeMediaItem(raw), watchMaps, watchlistSet);

    let nextEpisode = null;
    let prevEpisode = null;

    if (item.type === 'episode' && item.grandparentRatingKey) {
      try {
        const leaves = await plexFetchJson(`/library/metadata/${item.grandparentRatingKey}/allLeaves`);
        const allEps = (leaves?.MediaContainer?.Metadata || [])
          .filter((m) => m.type === 'episode')
          .map(normalizeMediaItem)
          .sort((a, b) => ((a.parentIndex ?? 0) - (b.parentIndex ?? 0)) || ((a.index ?? 0) - (b.index ?? 0)));

        const idx = allEps.findIndex((e) => e.ratingKey === item.ratingKey);
        if (idx > 0) prevEpisode = enrichItem(allEps[idx - 1], watchMaps, watchlistSet);
        if (idx >= 0 && idx < allEps.length - 1) {
          nextEpisode = enrichItem(allEps[idx + 1], watchMaps, watchlistSet);
        }
      } catch {
        // Non-fatal
      }
    }

    return res.json({ item, nextEpisode, prevEpisode });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

// TV Show detail + seasons + smart next episode
router.get('/shows/:ratingKey', async (req, res) => {
  const { ratingKey } = req.params;
  try {
    const [showData, seasonsData, allLeavesData] = await Promise.all([
      plexFetchJson(`/library/metadata/${ratingKey}`),
      plexFetchJson(`/library/metadata/${ratingKey}/children`),
      plexFetchJson(`/library/metadata/${ratingKey}/allLeaves`),
    ]);

    const rawShow = showData?.MediaContainer?.Metadata?.[0];
    if (!rawShow) {
      return res.status(404).json({ error: 'Show not found.' });
    }

    const watchMaps = getUserWatchMap(req.user.id);
    const watchlistSet = getUserWatchlistSet(req.user.id);

    const show = enrichItem(normalizeMediaItem(rawShow), watchMaps, watchlistSet);
    const seasons = (seasonsData?.MediaContainer?.Metadata || [])
      .filter((m) => m.type === 'season')
      .map(normalizeMediaItem)
      .map((s) => enrichItem(s, watchMaps, watchlistSet))
      .sort((a, b) => (a.index ?? 0) - (b.index ?? 0));

    const allEpisodes = (allLeavesData?.MediaContainer?.Metadata || [])
      .filter((m) => m.type === 'episode')
      .map(normalizeMediaItem)
      .map((e) => enrichItem(e, watchMaps, watchlistSet))
      .sort((a, b) => ((a.parentIndex ?? 0) - (b.parentIndex ?? 0)) || ((a.index ?? 0) - (b.index ?? 0)));

    // Recalculate exact watched counts from actual episodes
    const regularEpisodes = allEpisodes.filter((e) => (e.parentIndex ?? 1) > 0);
    const pool = regularEpisodes.length > 0 ? regularEpisodes : allEpisodes;
    const totalEpisodes = pool.length;
    const watchedEpisodes = pool.filter((e) => e.watchState.watched).length;

    show.totalEpisodeCount = totalEpisodes;
    show.watchedEpisodeCount = watchedEpisodes;
    show.watchState = {
      ...show.watchState,
      watched: totalEpisodes > 0 && watchedEpisodes >= totalEpisodes,
      progress: totalEpisodes > 0 ? watchedEpisodes / totalEpisodes : 0,
    };

    // Determine the best "Play / Resume Next" episode:
    // 1. Most recently in-progress episode
    const inProgress = pool
      .filter((e) => !e.watchState.watched && e.watchState.positionMs > 10000)
      .sort((a, b) => {
        const ra = watchMaps.byKey.get(a.ratingKey)?.updated_at || 0;
        const rb = watchMaps.byKey.get(b.ratingKey)?.updated_at || 0;
        return rb - ra;
      })[0];

    // 2. Otherwise first unwatched episode after the last watched episode (or S1E1)
    let nextEpisode = inProgress || null;
    if (!nextEpisode) {
      let lastWatchedIdx = -1;
      for (let i = 0; i < pool.length; i++) {
        if (pool[i].watchState.watched) lastWatchedIdx = i;
      }
      nextEpisode =
        pool.slice(lastWatchedIdx + 1).find((e) => !e.watchState.watched) ||
        pool.find((e) => !e.watchState.watched) ||
        pool[0] ||
        null;
    }

    // Group episodes by season key for instant UI rendering
    const episodesBySeason = {};
    for (const ep of allEpisodes) {
      const sk = ep.parentRatingKey || 'unknown';
      if (!episodesBySeason[sk]) episodesBySeason[sk] = [];
      episodesBySeason[sk].push(ep);
    }

    for (const season of seasons) {
      const eps = episodesBySeason[season.ratingKey] || [];
      season.totalEpisodeCount = eps.length;
      season.watchedEpisodeCount = eps.filter((e) => e.watchState.watched).length;
      season.watchState = {
        ...season.watchState,
        watched: eps.length > 0 && season.watchedEpisodeCount >= eps.length,
        progress: eps.length > 0 ? season.watchedEpisodeCount / eps.length : 0,
      };
    }

    return res.json({
      show,
      seasons,
      episodesBySeason,
      nextEpisode,
    });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

router.get('/seasons/:ratingKey/episodes', async (req, res) => {
  try {
    const data = await plexFetchJson(`/library/metadata/${req.params.ratingKey}/children`);
    const watchMaps = getUserWatchMap(req.user.id);
    const watchlistSet = getUserWatchlistSet(req.user.id);
    const episodes = (data?.MediaContainer?.Metadata || [])
      .filter((m) => m.type === 'episode')
      .map(normalizeMediaItem)
      .map((e) => enrichItem(e, watchMaps, watchlistSet));
    return res.json({ episodes });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

// Global search across Movies, Shows, Episodes
router.get('/search', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (!q) {
    return res.json({ movies: [], shows: [], episodes: [] });
  }

  try {
    const data = await plexFetchJson('/hubs/search', {
      params: { query: q, limit: 20, includeCollections: 0 },
    });
    const hubs = data?.MediaContainer?.Hub || [];
    const watchMaps = getUserWatchMap(req.user.id);
    const watchlistSet = getUserWatchlistSet(req.user.id);

    const movies = [];
    const shows = [];
    const episodes = [];

    for (const hub of hubs) {
      const list = (hub.Metadata || []).map(normalizeMediaItem).map((i) => enrichItem(i, watchMaps, watchlistSet));
      if (hub.type === 'movie') movies.push(...list);
      else if (hub.type === 'show') shows.push(...list);
      else if (hub.type === 'episode') episodes.push(...list);
    }

    return res.json({ movies, shows, episodes });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

export default router;
