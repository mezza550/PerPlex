import { apiFetch } from '../api';
import type { MediaItem } from '../types';

// Metadata the server stores alongside watch state so History / Continue Watching
// can render without asking Plex again.
export function watchMeta(item: MediaItem) {
  return {
    ratingKey: item.ratingKey,
    mediaType: item.type === 'episode' ? 'episode' : 'movie',
    title: item.title,
    showTitle: item.grandparentTitle || '',
    showRatingKey: item.grandparentRatingKey || null,
    seasonRatingKey: item.parentRatingKey || null,
    seasonNumber: item.parentIndex ?? null,
    episodeNumber: item.index ?? null,
    year: item.year ?? null,
    thumb: item.thumbPath || '',
    art: item.artPath || '',
    durationMs: item.durationMs || 0,
  };
}

export async function setWatched(item: MediaItem, watched: boolean) {
  if (item.type === 'show') {
    return apiFetch('/api/watch/mark-show', { method: 'POST', json: { showRatingKey: item.ratingKey, watched } });
  }
  if (item.type === 'season') {
    return apiFetch('/api/watch/mark-season', { method: 'POST', json: { seasonRatingKey: item.ratingKey, watched } });
  }
  // Only send metadata when we actually have it (Continue Watching rows don't carry paths).
  const meta = item.thumbPath !== undefined ? watchMeta(item) : { ratingKey: item.ratingKey };
  return apiFetch('/api/watch/toggle', { method: 'POST', json: { ...meta, watched } });
}

export async function markWatchedUpTo(showRatingKey: string, episodeRatingKey: string) {
  return apiFetch('/api/watch/mark-up-to', {
    method: 'POST',
    json: { showRatingKey, episodeRatingKey, includeTarget: true },
  });
}

export async function setInWatchlist(item: MediaItem, inList: boolean) {
  if (!inList) {
    return apiFetch(`/api/watchlist/${item.ratingKey}`, { method: 'DELETE' });
  }
  return apiFetch('/api/watchlist', {
    method: 'POST',
    json: {
      ratingKey: item.ratingKey,
      mediaType: item.type === 'show' ? 'show' : 'movie',
      title: item.title,
      year: item.year ?? null,
      thumb: item.thumbPath || '',
      art: item.artPath || '',
    },
  });
}

export async function removeFromContinue(ratingKey: string) {
  return apiFetch(`/api/watch/continue/${ratingKey}`, { method: 'DELETE' });
}
