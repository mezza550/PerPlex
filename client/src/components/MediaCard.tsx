import React from 'react';
import { Link } from 'react-router-dom';
import { Check, Film, Play, Tv, X } from 'lucide-react';
import type { MediaItem } from '../types';
import { useMediaMenu } from './MediaMenu';
import { formatEpisodeCode, formatTimeLeft } from '../utils/format';

interface MediaCardProps {
  item: MediaItem;
  variant?: 'poster' | 'landscape';
  onPlay?: (item: MediaItem) => void;
  onRemoveContinue?: (item: MediaItem) => void;
  onToggleWatched?: (item: MediaItem) => void;
}

export default function MediaCard({
  item,
  variant = 'poster',
  onPlay,
  onRemoveContinue,
  onToggleWatched,
}: MediaCardProps) {
  const menu = useMediaMenu();
  const isEpisode = item.type === 'episode';
  const isShow = item.type === 'show';
  const watchState = item.watchState;
  const progress = watchState?.progress || 0;
  const isWatched = Boolean(watchState?.watched);

  const destination = isShow
    ? `/show/${item.ratingKey}`
    : isEpisode
      ? `/episode/${item.ratingKey}`
      : `/movie/${item.ratingKey}`;

  const unwatchedEpisodes =
    isShow && item.leafCount != null
      ? Math.max(0, item.leafCount - (item.watchedEpisodeCount || 0))
      : null;

  const imageSrc = variant === 'landscape' ? item.art || item.thumb : item.thumb || item.art;

  const primaryTitle = isEpisode ? item.grandparentTitle || item.title : item.title;
  const secondaryText = isEpisode
    ? `${formatEpisodeCode(item.parentIndex, item.index)} · ${item.title}`
    : watchState && watchState.positionMs > 10000 && !isWatched && item.durationMs > 0
      ? formatTimeLeft(watchState.positionMs, item.durationMs)
      : item.year
        ? String(item.year)
        : '';

  return (
    <div className="group relative flex flex-col" onContextMenu={(e) => menu.open(e, item)}>
      <div
        className={`relative overflow-hidden rounded-xl bg-[#161b26] border border-white/[0.06] shadow-lg transition duration-200 group-hover:border-amber-500/40 ${
          variant === 'landscape' ? 'aspect-video' : 'aspect-[2/3]'
        }`}
      >
        <Link to={destination} className="block w-full h-full">
          {imageSrc ? (
            <img
              src={imageSrc}
              alt={item.title}
              loading="lazy"
              className="w-full h-full object-cover transition duration-300 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center text-zinc-600 p-4 text-center">
              {isShow || isEpisode ? <Tv className="w-8 h-8 mb-2" /> : <Film className="w-8 h-8 mb-2" />}
              <span className="text-xs text-zinc-500 line-clamp-2">{item.title}</span>
            </div>
          )}

          <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/20 opacity-70 group-hover:opacity-90 transition" />
        </Link>

        {/* Top-Right Badge */}
        <div className="absolute top-2 right-2 flex items-center gap-1.5 z-10">
          {onRemoveContinue && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onRemoveContinue(item);
              }}
              title="Remove from Continue Watching"
              className="w-7 h-7 rounded-full bg-black/70 backdrop-blur text-zinc-300 hover:text-white hover:bg-red-500/80 flex items-center justify-center transition opacity-90 sm:opacity-0 sm:group-hover:opacity-100"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {isWatched ? (
            <button
              type="button"
              onClick={(e) => {
                if (!onToggleWatched) return;
                e.preventDefault();
                e.stopPropagation();
                onToggleWatched(item);
              }}
              title="Watched"
              className="w-6 h-6 rounded-full bg-emerald-500 text-black flex items-center justify-center shadow"
            >
              <Check className="w-3.5 h-3.5 stroke-[3]" />
            </button>
          ) : isShow && unwatchedEpisodes !== null && unwatchedEpisodes > 0 ? (
            <span className="px-2 py-0.5 rounded-full bg-amber-500 text-black text-[11px] font-bold shadow">
              {unwatchedEpisodes}
            </span>
          ) : null}
        </div>

        {/* Center Quick Play */}
        {onPlay && (item.type === 'movie' || item.type === 'episode') && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onPlay(item);
            }}
            aria-label={`Play ${item.title}`}
            className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-amber-500/95 text-black flex items-center justify-center shadow-xl shadow-black/50 transition transform scale-95 opacity-90 sm:opacity-0 sm:group-hover:opacity-100 sm:group-hover:scale-100 active:scale-95"
          >
            <Play className="w-5 h-5 fill-black ml-0.5" />
          </button>
        )}

        {/* Progress Bar */}
        {progress > 0.01 && !isWatched && (
          <div className="absolute bottom-0 inset-x-0 h-1.5 bg-black/60">
            <div
              className="h-full bg-amber-400 transition-all"
              style={{ width: `${Math.min(100, Math.round(progress * 100))}%` }}
            />
          </div>
        )}
      </div>

      <Link to={destination} className="mt-2 px-0.5">
        <div className="text-sm font-semibold text-zinc-100 truncate group-hover:text-amber-400 transition">
          {primaryTitle}
        </div>
        {secondaryText && (
          <div className="text-xs text-zinc-400 truncate mt-0.5">{secondaryText}</div>
        )}
      </Link>
    </div>
  );
}
