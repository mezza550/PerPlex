import type { MediaItem } from '../types';
import { formatEpisodeCode, formatTimeLeft } from '../utils/format.ts';

// Which actions the right-click menu offers for a movie, a show, a season, or an episode.
// Plain data so it can be unit-tested; components/MediaMenu.tsx adds the icons and does the work.

export type MenuActionId =
  | 'play'
  | 'resume'
  | 'playFromStart'
  | 'playNextEpisode'
  | 'playSeason'
  | 'markWatched'
  | 'markUnwatched'
  | 'markUpToHere'
  | 'removeFromContinue'
  | 'addToMyList'
  | 'removeFromMyList'
  | 'addToPlaylist'
  | 'addSeasonToPlaylist'
  | 'openDetails'
  | 'openShow';

export interface MenuEntry {
  id: MenuActionId;
  label: string;
  /** Short grey text on the right, like "12m left". */
  hint?: string;
}

export interface MediaMenuModel {
  title: string;
  subtitle: string;
  /** Drawn with a divider between groups. Empty groups are left out. */
  groups: MenuEntry[][];
}

/** The page for this item. Seasons open their show with that season selected. */
export function detailPath(item: MediaItem): string {
  if (item.type === 'show') return `/show/${item.ratingKey}`;
  if (item.type === 'season') return item.parentRatingKey ? `/show/${item.parentRatingKey}?season=${item.ratingKey}` : '';
  if (item.type === 'episode') return `/episode/${item.ratingKey}`;
  return `/movie/${item.ratingKey}`;
}

/** The show page for a season or an episode, opened on that season. Empty for movies and shows. */
export function showPath(item: MediaItem): string {
  const showKey =
    item.type === 'season' ? item.parentRatingKey : item.type === 'episode' ? item.grandparentRatingKey : null;
  if (!showKey) return '';
  const seasonKey = item.type === 'season' ? item.ratingKey : item.parentRatingKey;
  return seasonKey ? `/show/${showKey}?season=${seasonKey}` : `/show/${showKey}`;
}

export function isInProgress(item: MediaItem): boolean {
  const ws = item.watchState;
  return Boolean(ws && !ws.watched && ws.positionMs > 10000);
}

function episodeCounts(item: MediaItem) {
  const total = item.leafCount ?? item.totalEpisodeCount ?? null;
  const watched = item.watchedEpisodeCount ?? 0;
  const allWatched = Boolean(item.watchState?.watched) || (total != null && total > 0 && watched >= total);
  return { total, watched, allWatched };
}

function playEntries(item: MediaItem): MenuEntry[] {
  if (isInProgress(item) && item.watchState) {
    return [
      {
        id: 'resume',
        label: 'Resume',
        hint: item.durationMs > 0 ? formatTimeLeft(item.watchState.positionMs, item.durationMs) : undefined,
      },
      { id: 'playFromStart', label: 'Play from the start' },
    ];
  }
  return [{ id: 'play', label: 'Play' }];
}

function myListEntry(item: MediaItem): MenuEntry {
  return item.inWatchlist
    ? { id: 'removeFromMyList', label: 'Remove from My List' }
    : { id: 'addToMyList', label: 'Add to My List' };
}

/** Whole-group watched choices. When the counts are unknown, both are offered. */
function bulkWatchedEntries(item: MediaItem, noun: string): MenuEntry[] {
  const { total, watched, allWatched } = episodeCounts(item);
  const out: MenuEntry[] = [];
  if (!allWatched) out.push({ id: 'markWatched', label: `Mark ${noun} watched` });
  if (allWatched || watched > 0 || total == null) out.push({ id: 'markUnwatched', label: `Mark ${noun} unwatched` });
  return out;
}

/**
 * Builds the menu for one item. [currentPath] is the page it was opened on, so "Go to …" is left out
 * when it would go to the page already showing.
 */
export function buildMediaMenu(item: MediaItem, currentPath = ''): MediaMenuModel {
  const here = currentPath.split('?')[0];
  const go = (entries: { entry: MenuEntry; path: string }[]) =>
    entries.filter(({ path }) => path && path.split('?')[0] !== here).map(({ entry }) => entry);
  const watchedToggle = (): MenuEntry =>
    item.watchState?.watched ? { id: 'markUnwatched', label: 'Mark unwatched' } : { id: 'markWatched', label: 'Mark watched' };
  const continueEntry: MenuEntry[] = isInProgress(item)
    ? [{ id: 'removeFromContinue', label: 'Remove from Continue Watching' }]
    : [];

  let model: MediaMenuModel;
  if (item.type === 'show') {
    const { total, watched, allWatched } = episodeCounts(item);
    model = {
      title: item.title,
      subtitle: total ? `TV show · ${watched} of ${total} episodes watched` : 'TV show',
      groups: [
        [{ id: 'playNextEpisode', label: watched > 0 && !allWatched ? 'Play next episode' : 'Play first episode' }],
        bulkWatchedEntries(item, 'show'),
        [myListEntry(item)],
        go([{ entry: { id: 'openDetails', label: 'Go to show' }, path: detailPath(item) }]),
      ],
    };
  } else if (item.type === 'season') {
    const { total, watched, allWatched } = episodeCounts(item);
    model = {
      title: item.title,
      subtitle: [item.parentTitle, total ? `${total} episodes` : ''].filter(Boolean).join(' · '),
      groups: [
        [{ id: 'playSeason', label: watched > 0 && !allWatched ? 'Continue season' : 'Play season' }],
        bulkWatchedEntries(item, 'season'),
        [{ id: 'addSeasonToPlaylist', label: 'Add season to playlist…' }],
        go([{ entry: { id: 'openShow', label: 'Go to show' }, path: showPath(item) }]),
      ],
    };
  } else if (item.type === 'episode') {
    const code = formatEpisodeCode(item.parentIndex, item.index);
    model = {
      title: item.grandparentTitle || item.title,
      subtitle: item.grandparentTitle ? [code, item.title].filter(Boolean).join(' · ') : code,
      groups: [
        playEntries(item),
        [
          watchedToggle(),
          ...(item.grandparentRatingKey ? [{ id: 'markUpToHere' as const, label: 'Mark watched up to here' }] : []),
          ...continueEntry,
        ],
        [{ id: 'addToPlaylist', label: 'Add to playlist…' }],
        go([
          { entry: { id: 'openDetails', label: 'Go to episode' }, path: detailPath(item) },
          { entry: { id: 'openShow', label: 'Go to show' }, path: showPath(item) },
        ]),
      ],
    };
  } else {
    // Movies, and anything else Plex calls playable.
    model = {
      title: item.title,
      subtitle: ['Movie', item.year ? String(item.year) : ''].filter(Boolean).join(' · '),
      groups: [
        playEntries(item),
        [watchedToggle(), ...continueEntry],
        [myListEntry(item), { id: 'addToPlaylist', label: 'Add to playlist…' }],
        go([{ entry: { id: 'openDetails', label: 'Go to movie' }, path: detailPath(item) }]),
      ],
    };
  }
  return { ...model, groups: model.groups.filter((g) => g.length > 0) };
}
