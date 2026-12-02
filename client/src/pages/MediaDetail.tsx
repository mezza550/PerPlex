import React, { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Check, ChevronLeft, ChevronRight, ListPlus, Play, RotateCcw } from 'lucide-react';
import { apiFetch } from '../api';
import { usePlayer } from '../context/PlayerContext';
import type { MediaItem } from '../types';
import PlaylistModal from '../components/PlaylistModal';
import { useMediaMenu } from '../components/MediaMenu';
import { ErrorBox, ProgressBar, Spinner, btn } from '../components/ui';
import { setInWatchlist, setWatched } from '../lib/actions';
import { formatDuration, formatEpisodeCode, formatTimeLeft } from '../utils/format';

interface Detail {
  item: MediaItem;
  nextEpisode: MediaItem | null;
  prevEpisode: MediaItem | null;
}

export default function MediaDetail() {
  const { ratingKey = '' } = useParams();
  const { playMedia, dataVersion } = usePlayer();
  const menu = useMediaMenu();
  const [data, setData] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [playlistOpen, setPlaylistOpen] = useState(false);

  const load = useCallback(() => {
    setError('');
    apiFetch<Detail>(`/api/media/${ratingKey}`)
      .then(setData)
      .catch((e) => setError(e.message));
  }, [ratingKey]);

  useEffect(() => {
    setData(null);
  }, [ratingKey]);
  useEffect(load, [load, dataVersion]);

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!data) return <Spinner />;

  const { item, nextEpisode, prevEpisode } = data;
  const isEpisode = item.type === 'episode';
  const ws = item.watchState;
  const resumable = (ws?.positionMs || 0) > 10000 && !ws?.watched;
  const media = item.media;

  return (
    <div onContextMenu={(e) => menu.open(e, item)}>
      <div className="relative h-[42vh] min-h-[260px] max-h-[520px] overflow-hidden">
        {(item.art || item.thumb) && (
          <img src={isEpisode ? item.thumb || item.art : item.art || item.thumb} alt="" className="absolute inset-0 w-full h-full object-cover" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d12] via-[#0b0d12]/40 to-black/20" />
      </div>

      <div className="relative -mt-36 px-4 lg:px-8 flex flex-col md:flex-row gap-6">
        {!isEpisode && item.thumb && (
          <img src={item.thumb} alt="" className="hidden md:block w-52 rounded-xl shadow-2xl border border-white/10 self-start" />
        )}
        <div className="flex-1 min-w-0">
          {isEpisode && item.grandparentRatingKey && (
            <Link to={`/show/${item.grandparentRatingKey}`} className="text-sm font-semibold text-amber-400 hover:underline">
              {item.grandparentTitle}
            </Link>
          )}
          <h1 className="text-3xl sm:text-4xl font-black text-white leading-tight">{item.title}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-zinc-300">
            {isEpisode && <span>{item.parentTitle || `Season ${item.parentIndex}`} · Episode {item.index}</span>}
            {item.year && <span>{item.year}</span>}
            {item.contentRating && <span className="px-1.5 py-0.5 rounded border border-white/20 text-xs">{item.contentRating}</span>}
            {item.durationMs > 0 && <span>{formatDuration(item.durationMs)}</span>}
            {item.rating ? <span>★ {Number(item.rating).toFixed(1)}</span> : null}
            {media?.videoResolution && <span className="text-xs text-zinc-400 uppercase">{media.videoResolution === '4k' ? '4K' : `${media.videoResolution}p`}</span>}
            {ws?.watched && (
              <span className="inline-flex items-center gap-1 text-emerald-300 text-xs font-semibold">
                <Check className="w-3.5 h-3.5" /> Watched
              </span>
            )}
          </div>

          {resumable && ws && (
            <div className="mt-4 max-w-sm">
              <ProgressBar value={ws.progress} />
              <div className="mt-1 text-xs text-zinc-400">{formatTimeLeft(ws.positionMs, item.durationMs)}</div>
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-2">
            <button className={btn.primary} onClick={() => playMedia({ ratingKey: item.ratingKey })}>
              <Play className="w-4 h-4 fill-black" /> {resumable ? 'Resume' : 'Play'}
            </button>
            {resumable && (
              <button className={btn.secondary} onClick={() => playMedia({ ratingKey: item.ratingKey, startFromBeginning: true })}>
                <RotateCcw className="w-4 h-4" /> From the start
              </button>
            )}
            <button
              className={btn.secondary}
              onClick={async () => {
                await setWatched(item, !ws?.watched);
                load();
              }}
            >
              <Check className="w-4 h-4" /> {ws?.watched ? 'Mark unwatched' : 'Mark watched'}
            </button>
            {!isEpisode && (
              <button
                className={btn.secondary}
                onClick={async () => {
                  await setInWatchlist(item, !item.inWatchlist);
                  load();
                }}
              >
                {item.inWatchlist ? <BookmarkCheck className="w-4 h-4 text-amber-400" /> : <Bookmark className="w-4 h-4" />}
                My List
              </button>
            )}
            <button className={btn.secondary} onClick={() => setPlaylistOpen(true)}>
              <ListPlus className="w-4 h-4" /> Playlist
            </button>
          </div>

          {item.tagline && <p className="mt-5 text-sm italic text-zinc-400">{item.tagline}</p>}
          {item.summary && <p className="mt-3 text-[15px] leading-relaxed text-zinc-200 max-w-3xl">{item.summary}</p>}

          <dl className="mt-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm max-w-3xl">
            {item.genres && item.genres.length > 0 && (
              <>
                <dt className="text-zinc-500">Genre</dt>
                <dd className="text-zinc-300">{item.genres.join(', ')}</dd>
              </>
            )}
            {item.directors && item.directors.length > 0 && (
              <>
                <dt className="text-zinc-500">Director</dt>
                <dd className="text-zinc-300">{item.directors.join(', ')}</dd>
              </>
            )}
            {item.studio && (
              <>
                <dt className="text-zinc-500">Studio</dt>
                <dd className="text-zinc-300">{item.studio}</dd>
              </>
            )}
            {media && (
              <>
                <dt className="text-zinc-500">File</dt>
                <dd className="text-zinc-400 text-xs pt-0.5 uppercase">
                  {media.container} · {media.videoCodec} · {media.audioCodec} {media.audioChannels}ch
                  {media.subtitleStreams.length > 0 && ` · ${media.subtitleStreams.length} subtitle tracks`}
                </dd>
              </>
            )}
          </dl>

          {item.cast && item.cast.length > 0 && (
            <div className="mt-6">
              <h2 className="text-sm font-semibold text-white mb-2">Cast</h2>
              <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
                {item.cast.map((c) => (
                  <div key={c.name + c.role}>
                    <span className="text-zinc-200">{c.name}</span>
                    {c.role && <span className="text-zinc-500"> as {c.role}</span>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {isEpisode && (prevEpisode || nextEpisode) && (
            <div className="mt-8 flex justify-between gap-3 max-w-3xl">
              {prevEpisode ? (
                <Link to={`/episode/${prevEpisode.ratingKey}`} className={btn.ghost}>
                  <ChevronLeft className="w-4 h-4" /> {formatEpisodeCode(prevEpisode.parentIndex, prevEpisode.index)} {prevEpisode.title}
                </Link>
              ) : <span />}
              {nextEpisode && (
                <Link to={`/episode/${nextEpisode.ratingKey}`} className={btn.ghost}>
                  {formatEpisodeCode(nextEpisode.parentIndex, nextEpisode.index)} {nextEpisode.title} <ChevronRight className="w-4 h-4" />
                </Link>
              )}
            </div>
          )}
        </div>
      </div>
      {playlistOpen && <PlaylistModal item={item} onClose={() => setPlaylistOpen(false)} />}
    </div>
  );
}
