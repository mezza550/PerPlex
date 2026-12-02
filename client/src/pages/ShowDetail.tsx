import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  Bookmark,
  BookmarkCheck,
  Check,
  CheckCheck,
  EyeOff,
  MoreVertical,
  Play,
} from 'lucide-react';
import { apiFetch } from '../api';
import { usePlayer } from '../context/PlayerContext';
import type { MediaItem } from '../types';
import { useMediaMenu } from '../components/MediaMenu';
import { ErrorBox, ProgressBar, Spinner, Toast, btn } from '../components/ui';
import { setInWatchlist, setWatched } from '../lib/actions';
import { formatDuration, formatEpisodeCode, formatTimeLeft } from '../utils/format';

interface ShowData {
  show: MediaItem;
  seasons: MediaItem[];
  episodesBySeason: Record<string, MediaItem[]>;
  nextEpisode: MediaItem | null;
}

export default function ShowDetail() {
  const { ratingKey = '' } = useParams();
  const { playMedia, dataVersion } = usePlayer();
  const menu = useMediaMenu();
  const [searchParams] = useSearchParams();
  const wantedSeason = searchParams.get('season') || '';
  const [data, setData] = useState<ShowData | null>(null);
  const [error, setError] = useState('');
  const [seasonKey, setSeasonKey] = useState<string>('');
  const [toast, setToast] = useState('');

  const load = useCallback(() => {
    setError('');
    apiFetch<ShowData>(`/api/shows/${ratingKey}`)
      .then((d) => {
        setData(d);
        setSeasonKey((current) => {
          if (current && d.seasons.some((s) => s.ratingKey === current)) return current;
          const fromNext = d.nextEpisode?.parentRatingKey;
          if (fromNext && d.seasons.some((s) => s.ratingKey === fromNext)) return fromNext;
          const firstRegular = d.seasons.find((s) => (s.index ?? 0) > 0) || d.seasons[0];
          return firstRegular?.ratingKey || '';
        });
      })
      .catch((e) => setError(e.message));
  }, [ratingKey]);

  useEffect(() => {
    setData(null);
    setSeasonKey('');
  }, [ratingKey]);
  // /show/:key?season=:seasonKey opens on that season ("Go to show" from an episode or season menu).
  useEffect(() => {
    if (wantedSeason) setSeasonKey(wantedSeason);
  }, [ratingKey, wantedSeason]);
  useEffect(load, [load, dataVersion]);

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!data) return <Spinner />;

  const { show, seasons, episodesBySeason, nextEpisode } = data;
  const season = seasons.find((s) => s.ratingKey === seasonKey);
  const episodes = episodesBySeason[seasonKey] || [];
  const total = show.totalEpisodeCount || 0;
  const watchedCount = show.watchedEpisodeCount || 0;
  const nextResumable = nextEpisode && (nextEpisode.watchState?.positionMs || 0) > 10000;

  const run = async (fn: () => Promise<unknown>, message: string) => {
    await fn();
    setToast(message);
    load();
  };

  // Queue the rest of the show after the chosen episode so autoplay keeps going.
  const playEpisode = (ep: MediaItem, fromStart = false) => playMedia({ ratingKey: ep.ratingKey, startFromBeginning: fromStart });
  // Seasons and episodes from this page always know their show, even if Plex left the field out.
  const withShow = (it: MediaItem): MediaItem =>
    it.type === 'season'
      ? { ...it, parentRatingKey: it.parentRatingKey || show.ratingKey, parentTitle: it.parentTitle || show.title }
      : { ...it, grandparentRatingKey: it.grandparentRatingKey || show.ratingKey, grandparentTitle: it.grandparentTitle || show.title };

  return (
    <div>
      <div className="relative h-[42vh] min-h-[260px] max-h-[520px] overflow-hidden" onContextMenu={(e) => menu.open(e, show)}>
        {show.art && <img src={show.art} alt="" className="absolute inset-0 w-full h-full object-cover" />}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d12] via-[#0b0d12]/40 to-black/20" />
      </div>

      <div className="relative -mt-36 px-4 lg:px-8 flex flex-col md:flex-row gap-6" onContextMenu={(e) => menu.open(e, show)}>
        {show.thumb && <img src={show.thumb} alt="" className="hidden md:block w-52 rounded-xl shadow-2xl border border-white/10 self-start" />}
        <div className="flex-1 min-w-0">
          <h1 className="text-3xl sm:text-4xl font-black text-white leading-tight">{show.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-zinc-300">
            {show.year && <span>{show.year}</span>}
            {show.contentRating && <span className="px-1.5 py-0.5 rounded border border-white/20 text-xs">{show.contentRating}</span>}
            <span>{seasons.filter((s) => (s.index ?? 0) > 0).length} seasons</span>
            {show.studio && <span>· {show.studio}</span>}
          </div>

          <div className="mt-4 max-w-sm">
            <ProgressBar value={total ? watchedCount / total : 0} />
            <div className="mt-1 text-xs text-zinc-400">
              {watchedCount} of {total} episodes watched
            </div>
          </div>

          <div className="mt-5 flex flex-wrap gap-2">
            {nextEpisode && (
              <button className={btn.primary} onClick={() => playEpisode(nextEpisode)}>
                <Play className="w-4 h-4 fill-black" />
                {nextResumable ? 'Resume' : watchedCount > 0 ? 'Play next' : 'Play'}{' '}
                {formatEpisodeCode(nextEpisode.parentIndex, nextEpisode.index)}
              </button>
            )}
            <button
              className={btn.secondary}
              onClick={() =>
                run(() => setWatched(show, !show.watchState?.watched), show.watchState?.watched ? 'Show marked unwatched' : 'Show marked watched')
              }
            >
              <CheckCheck className="w-4 h-4" /> {show.watchState?.watched ? 'Mark show unwatched' : 'Mark show watched'}
            </button>
            <button className={btn.secondary} onClick={() => run(() => setInWatchlist(show, !show.inWatchlist), show.inWatchlist ? 'Removed from My List' : 'Added to My List')}>
              {show.inWatchlist ? <BookmarkCheck className="w-4 h-4 text-amber-400" /> : <Bookmark className="w-4 h-4" />}
              My List
            </button>
          </div>

          {show.summary && <p className="mt-5 text-[15px] leading-relaxed text-zinc-200 max-w-3xl line-clamp-5">{show.summary}</p>}
          {show.genres && show.genres.length > 0 && <div className="mt-2 text-sm text-zinc-500">{show.genres.join(', ')}</div>}
        </div>
      </div>

      <div className="mt-8 px-4 lg:px-8">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
          {seasons.map((s) => {
            const done = s.watchState?.watched;
            return (
              <button
                key={s.ratingKey}
                onClick={() => setSeasonKey(s.ratingKey)}
                onContextMenu={(e) => menu.open(e, withShow(s))}
                className={`shrink-0 px-4 py-2 rounded-full text-sm font-medium transition flex items-center gap-1.5 ${
                  s.ratingKey === seasonKey ? 'bg-white text-black' : 'bg-white/[0.07] text-zinc-300 hover:bg-white/[0.12]'
                }`}
              >
                {s.title}
                {done && <Check className="w-3.5 h-3.5 text-emerald-500" />}
              </button>
            );
          })}
        </div>

        {season && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="text-sm text-zinc-400">
              {season.watchedEpisodeCount || 0} of {season.totalEpisodeCount || episodes.length} watched
            </div>
            <button
              className={btn.ghost}
              onClick={() =>
                run(
                  () => setWatched(season, !season.watchState?.watched),
                  season.watchState?.watched ? `${season.title} marked unwatched` : `${season.title} marked watched`
                )
              }
            >
              {season.watchState?.watched ? <EyeOff className="w-4 h-4" /> : <CheckCheck className="w-4 h-4" />}
              {season.watchState?.watched ? 'Mark season unwatched' : 'Mark season watched'}
            </button>
          </div>
        )}

        <div className="mt-3 divide-y divide-white/[0.06]">
          {episodes.map((ep) => {
            const ws = ep.watchState;
            const inProgress = (ws?.positionMs || 0) > 10000 && !ws?.watched;
            return (
              <div key={ep.ratingKey} className="py-4 flex gap-3 sm:gap-4" onContextMenu={(e) => menu.open(e, withShow(ep))}>
                <button onClick={() => playEpisode(ep)} className="relative shrink-0 w-36 sm:w-56 aspect-video rounded-lg overflow-hidden bg-white/[0.05] group">
                  {ep.thumb && <img src={ep.thumb} alt="" loading="lazy" className="w-full h-full object-cover" />}
                  <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/40 transition">
                    <Play className="w-8 h-8 fill-white text-white opacity-0 group-hover:opacity-100 transition" />
                  </div>
                  {ws?.watched && (
                    <span className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-emerald-500 flex items-center justify-center">
                      <Check className="w-3 h-3 text-black stroke-[3]" />
                    </span>
                  )}
                  {inProgress && (
                    <div className="absolute bottom-0 inset-x-0 h-1 bg-black/60">
                      <div className="h-full bg-amber-400" style={{ width: `${(ws?.progress || 0) * 100}%` }} />
                    </div>
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={`/episode/${ep.ratingKey}`} className="min-w-0">
                      <div className="text-xs text-zinc-500">
                        Episode {ep.index}
                        {ep.durationMs > 0 && ` · ${inProgress && ws ? formatTimeLeft(ws.positionMs, ep.durationMs) : formatDuration(ep.durationMs)}`}
                      </div>
                      <div className={`text-sm sm:text-base font-semibold truncate ${ws?.watched ? 'text-zinc-400' : 'text-white'}`}>{ep.title}</div>
                    </Link>
                    <button
                      type="button"
                      onClick={(e) => menu.open(e, withShow(ep))}
                      className="p-2 rounded-full text-zinc-400 hover:text-white hover:bg-white/10"
                      aria-label={`More actions for ${ep.title}`}
                      aria-haspopup="menu"
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                  </div>
                  {ep.summary && <p className="mt-1 text-xs sm:text-sm text-zinc-400 line-clamp-2 sm:line-clamp-3">{ep.summary}</p>}
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </div>
  );
}
