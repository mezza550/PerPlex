// Run with: npm test (Node 22.18+ runs TypeScript directly)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMediaMenu, detailPath, showPath } from '../src/lib/mediaMenu.ts';
import type { MediaItem } from '../src/types.ts';

const base = { thumb: '', art: '', durationMs: 0 };
const ids = (item: MediaItem, path = '') => buildMediaMenu(item, path).groups.flat().map((e) => e.id);
const labels = (item: MediaItem, path = '') => buildMediaMenu(item, path).groups.flat().map((e) => e.label);
const state = (positionMs: number, watched = false) => ({
  positionMs,
  durationMs: 3_600_000,
  watched,
  progress: positionMs / 3_600_000,
  watchedAt: null,
  playCount: 0,
});

const movie: MediaItem = { ...base, ratingKey: 'm1', type: 'movie', title: 'Heat', year: 1995, durationMs: 3_600_000 };
const show: MediaItem = { ...base, ratingKey: 's1', type: 'show', title: 'Severance', leafCount: 19, watchedEpisodeCount: 4 };
const season: MediaItem = {
  ...base,
  ratingKey: 'se2',
  type: 'season',
  title: 'Season 2',
  parentTitle: 'Severance',
  parentRatingKey: 's1',
  leafCount: 10,
  watchedEpisodeCount: 0,
};
const episode: MediaItem = {
  ...base,
  ratingKey: 'e5',
  type: 'episode',
  title: 'Trojan’s Horse',
  grandparentTitle: 'Severance',
  grandparentRatingKey: 's1',
  parentRatingKey: 'se2',
  parentIndex: 2,
  index: 5,
  durationMs: 3_600_000,
};

test('movie: play, watched, My List, playlist, details', () => {
  assert.deepEqual(ids(movie), ['play', 'markWatched', 'addToMyList', 'addToPlaylist', 'openDetails']);
  assert.equal(buildMediaMenu(movie).subtitle, 'Movie · 1995');
});

test('a movie part-way through offers resume, start over, and leaving Continue Watching', () => {
  const m = { ...movie, watchState: state(1_200_000), inWatchlist: true };
  assert.deepEqual(ids(m), [
    'resume',
    'playFromStart',
    'markWatched',
    'removeFromContinue',
    'removeFromMyList',
    'addToPlaylist',
    'openDetails',
  ]);
  assert.equal(buildMediaMenu(m).groups[0][0].hint, '40m left');
});

test('a watched movie offers mark unwatched', () => {
  assert.ok(ids({ ...movie, watchState: state(0, true) }).includes('markUnwatched'));
});

test('show: next episode, both bulk choices when part-watched, My List', () => {
  assert.deepEqual(ids(show), ['playNextEpisode', 'markWatched', 'markUnwatched', 'addToMyList', 'openDetails']);
  assert.equal(labels(show)[0], 'Play next episode');
  assert.equal(buildMediaMenu(show).subtitle, 'TV show · 4 of 19 episodes watched');
});

test('an unstarted show only offers mark watched; a finished one only unwatched', () => {
  const fresh = { ...show, watchedEpisodeCount: 0 };
  assert.deepEqual(labels(fresh).slice(0, 2), ['Play first episode', 'Mark show watched']);
  assert.ok(!ids(fresh).includes('markUnwatched'));
  const done = { ...show, watchedEpisodeCount: 19 };
  assert.ok(!ids(done).includes('markWatched'));
  assert.ok(ids(done).includes('markUnwatched'));
});

test('season: play, mark, add the whole season to a playlist, go to show', () => {
  assert.deepEqual(ids(season), ['playSeason', 'markWatched', 'addSeasonToPlaylist', 'openShow']);
  assert.equal(buildMediaMenu(season).subtitle, 'Severance · 10 episodes');
  assert.equal(labels({ ...season, watchedEpisodeCount: 3 })[0], 'Continue season');
});

test('episode: play, watched, up to here, playlist, episode and show pages', () => {
  assert.deepEqual(ids(episode), ['play', 'markWatched', 'markUpToHere', 'addToPlaylist', 'openDetails', 'openShow']);
  const m = buildMediaMenu(episode);
  assert.equal(m.title, 'Severance');
  assert.equal(m.subtitle, 'S02E05 · Trojan’s Horse');
});

test('"Go to" entries for the page already open are left out', () => {
  assert.ok(!ids(episode, '/episode/e5').includes('openDetails'));
  assert.ok(!ids(episode, '/show/s1').includes('openShow'));
  assert.ok(!ids(season, '/show/s1').includes('openShow'));
  assert.ok(!ids(show, '/show/s1').includes('openDetails'));
  assert.ok(ids(movie, '/').includes('openDetails'));
});

test('paths open seasons on the show page with that season selected', () => {
  assert.equal(detailPath(movie), '/movie/m1');
  assert.equal(detailPath(season), '/show/s1?season=se2');
  assert.equal(showPath(episode), '/show/s1?season=se2');
  assert.equal(showPath(movie), '');
});

test('an episode with no show key skips the show-only actions', () => {
  const lone = { ...episode, grandparentRatingKey: null, parentRatingKey: null };
  assert.deepEqual(ids(lone), ['play', 'markWatched', 'addToPlaylist', 'openDetails']);
});
