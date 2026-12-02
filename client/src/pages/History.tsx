import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, EyeOff, MoreVertical, Play, Trash2 } from 'lucide-react';
import { apiFetch } from '../api';
import { useMediaMenu } from '../components/MediaMenu';
import { usePlayer } from '../context/PlayerContext';
import type { HistoryItem, MediaItem } from '../types';
import { ErrorBox, Menu, ProgressBar, Spinner } from '../components/ui';
import { formatEpisodeCode, formatTimeLeft } from '../utils/format';

const FILTERS = [
  { id: '', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'episode', label: 'Episodes' },
];

function dayLabel(ts: number) {
  const d = new Date(ts);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', year: d.getFullYear() !== today.getFullYear() ? 'numeric' : undefined });
}

export default function History() {
  const { playMedia, dataVersion } = usePlayer();
  const [filter, setFilter] = useState('');
  const [items, setItems] = useState<HistoryItem[] | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    apiFetch<{ items: HistoryItem[] }>(`/api/watch/history?limit=200${filter ? `&type=${filter}` : ''}`)
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message));
  }, [filter]);

  useEffect(load, [load, dataVersion]);

  const groups = useMemo(() => {
    const out: { label: string; items: HistoryItem[] }[] = [];
    for (const it of items || []) {
      const label = dayLabel(it.watchedAt);
      const last = out[out.length - 1];
      if (last && last.label === label) last.items.push(it);
      else out.push({ label, items: [it] });
    }
    return out;
  }, [items]);

  const menu = useMediaMenu();
  // History rows carry enough to build the same right-click menu as a card.
  const asMedia = (it: HistoryItem): MediaItem => ({
    ratingKey: it.ratingKey,
    type: it.mediaType,
    title: it.title,
    year: it.year,
    grandparentTitle: it.showTitle || undefined,
    grandparentRatingKey: it.showRatingKey,
    parentRatingKey: it.seasonRatingKey,
    parentIndex: it.seasonNumber,
    index: it.episodeNumber,
    thumb: it.thumb,
    art: '',
    durationMs: it.durationMs,
    watchState: {
      positionMs: it.positionMs,
      durationMs: it.durationMs,
      watched: it.watched,
      progress: it.durationMs ? it.positionMs / it.durationMs : 0,
      watchedAt: it.watchedAt,
      playCount: it.playCount,
    },
  });

  const toggle = async (it: HistoryItem) => {
    await apiFetch('/api/watch/toggle', { method: 'POST', json: { ratingKey: it.ratingKey, watched: !it.watched } });
    load();
  };
  const remove = async (it: HistoryItem) => {
    await apiFetch(`/api/watch/history/${it.ratingKey}`, { method: 'DELETE' });
    load();
  };

  return (
    <div className="px-4 lg:px-8 pt-5 max-w-4xl">
      <h1 className="text-2xl font-bold text-white">Watch History</h1>
      <div className="mt-4 flex gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`px-4 py-1.5 rounded-full text-sm ${filter === f.id ? 'bg-white text-black font-semibold' : 'bg-white/[0.07] text-zinc-300'}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!items && !error && <Spinner />}
      {items && items.length === 0 && (
        <div className="py-16 text-center text-sm text-zinc-500">Nothing here yet. Things you watch will show up here.</div>
      )}

      {groups.map((g) => (
        <section key={g.label} className="mt-6">
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2">{g.label}</h2>
          <div className="divide-y divide-white/[0.06]">
            {g.items.map((it) => {
              const link = it.mediaType === 'episode' ? `/episode/${it.ratingKey}` : `/movie/${it.ratingKey}`;
              const inProgress = !it.watched && it.positionMs > 0;
              return (
                <div key={it.ratingKey} className="py-3 flex items-center gap-3" onContextMenu={(e) => menu.open(e, asMedia(it))}>
                  <button
                    onClick={() => playMedia({ ratingKey: it.ratingKey })}
                    className={`relative shrink-0 rounded-md overflow-hidden bg-white/[0.05] group ${it.mediaType === 'episode' ? 'w-28 aspect-video' : 'w-14 aspect-[2/3]'}`}
                  >
                    {it.thumb && <img src={it.thumb} alt="" loading="lazy" className="w-full h-full object-cover" />}
                    <div className="absolute inset-0 flex items-center justify-center bg-black/0 group-hover:bg-black/50">
                      <Play className="w-5 h-5 fill-white text-white opacity-0 group-hover:opacity-100" />
                    </div>
                  </button>
                  <Link to={link} className="flex-1 min-w-0">
                    {it.mediaType === 'episode' ? (
                      <>
                        <div className="text-sm font-semibold text-white truncate">{it.showTitle}</div>
                        <div className="text-xs text-zinc-400 truncate">
                          {formatEpisodeCode(it.seasonNumber, it.episodeNumber)} · {it.title}
                        </div>
                      </>
                    ) : (
                      <>
                        <div className="text-sm font-semibold text-white truncate">{it.title}</div>
                        <div className="text-xs text-zinc-400">{it.year}</div>
                      </>
                    )}
                    {inProgress ? (
                      <div className="mt-1.5 max-w-48">
                        <ProgressBar value={it.durationMs ? it.positionMs / it.durationMs : 0} />
                        <div className="text-[11px] text-zinc-500 mt-0.5">{formatTimeLeft(it.positionMs, it.durationMs)}</div>
                      </div>
                    ) : (
                      <div className="mt-0.5 text-[11px] text-emerald-400/80 flex items-center gap-1">
                        <Check className="w-3 h-3" /> Watched{it.playCount > 1 ? ` · ${it.playCount} times` : ''}
                      </div>
                    )}
                  </Link>
                  <Menu
                    trigger={<MoreVertical className="w-4 h-4" />}
                    items={[
                      {
                        label: it.watched ? 'Mark unwatched' : 'Mark watched',
                        icon: it.watched ? <EyeOff className="w-4 h-4" /> : <Check className="w-4 h-4" />,
                        onClick: () => toggle(it),
                      },
                      { label: 'Remove from history', icon: <Trash2 className="w-4 h-4" />, onClick: () => remove(it), danger: true },
                    ]}
                  />
                </div>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
