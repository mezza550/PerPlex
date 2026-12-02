import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowDown, ArrowUp, Check, Pencil, Play, Shuffle, Trash2, X } from 'lucide-react';
import { apiFetch } from '../api';
import { usePlayer } from '../context/PlayerContext';
import type { PlaylistDetail as Detail, PlaylistItem } from '../types';
import { ErrorBox, ProgressBar, Spinner, btn, input } from '../components/ui';
import { formatDuration } from '../utils/format';

export default function PlaylistDetail() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const { playMedia, dataVersion } = usePlayer();
  const [pl, setPl] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');

  const load = useCallback(() => {
    setError('');
    apiFetch<{ playlist: Detail }>(`/api/playlists/${id}`)
      .then((d) => {
        setPl(d.playlist);
        setName(d.playlist.name);
      })
      .catch((e) => setError(e.message));
  }, [id]);

  useEffect(load, [load, dataVersion]);

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!pl) return <Spinner />;

  const queue = (items: PlaylistItem[]) => items.map((i) => ({ ratingKey: i.ratingKey, title: i.title, subtitle: i.subtitle }));

  const playFrom = (index: number, items = pl.items) => {
    if (!items.length) return;
    playMedia({ ratingKey: items[index].ratingKey, queue: queue(items), queueIndex: index, startFromBeginning: false });
  };

  const shuffle = () => {
    const items = [...pl.items];
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [items[i], items[j]] = [items[j], items[i]];
    }
    playFrom(0, items);
  };

  const move = async (index: number, dir: -1 | 1) => {
    const items = [...pl.items];
    const target = index + dir;
    if (target < 0 || target >= items.length) return;
    [items[index], items[target]] = [items[target], items[index]];
    setPl({ ...pl, items });
    await apiFetch(`/api/playlists/${pl.id}/reorder`, { method: 'PUT', json: { itemIds: items.map((i) => i.id) } });
  };

  const removeItem = async (item: PlaylistItem) => {
    await apiFetch(`/api/playlists/${pl.id}/items/${item.id}`, { method: 'DELETE' });
    load();
  };

  const rename = async () => {
    await apiFetch(`/api/playlists/${pl.id}`, { method: 'PUT', json: { name } });
    setEditing(false);
    load();
  };

  const deletePlaylist = async () => {
    if (!window.confirm(`Delete the playlist “${pl.name}”? The movies and episodes themselves are not affected.`)) return;
    await apiFetch(`/api/playlists/${pl.id}`, { method: 'DELETE' });
    navigate('/lists?tab=playlists');
  };

  const totalMs = pl.items.reduce((sum, i) => sum + (i.durationMs || 0), 0);

  return (
    <div className="px-4 lg:px-8 pt-5 max-w-4xl">
      {editing ? (
        <div className="flex gap-2 max-w-md">
          <input className={input} value={name} onChange={(e) => setName(e.target.value)} autoFocus />
          <button className={btn.icon} onClick={rename} aria-label="Save name">
            <Check className="w-4 h-4" />
          </button>
          <button className={btn.icon} onClick={() => setEditing(false)} aria-label="Cancel">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold text-white">{pl.name}</h1>
          <button onClick={() => setEditing(true)} className="p-2 text-zinc-500 hover:text-white" aria-label="Rename">
            <Pencil className="w-4 h-4" />
          </button>
        </div>
      )}
      <div className="text-xs text-zinc-500 mt-1">
        {pl.items.length} items{totalMs > 0 && ` · ${formatDuration(totalMs)}`}
      </div>

      <div className="mt-4 flex flex-wrap gap-2">
        <button className={btn.primary} onClick={() => playFrom(0)} disabled={!pl.items.length}>
          <Play className="w-4 h-4 fill-black" /> Play all
        </button>
        <button className={btn.secondary} onClick={shuffle} disabled={pl.items.length < 2}>
          <Shuffle className="w-4 h-4" /> Shuffle
        </button>
        <button className={btn.secondary} onClick={deletePlaylist}>
          <Trash2 className="w-4 h-4" /> Delete
        </button>
      </div>

      {pl.items.length === 0 && (
        <div className="py-16 text-center text-sm text-zinc-500">Empty. Use “Playlist” on any movie or episode to add it.</div>
      )}

      <div className="mt-5 divide-y divide-white/[0.06]">
        {pl.items.map((it, idx) => (
          <div key={it.id} className="py-3 flex items-center gap-3">
            <div className="w-5 text-xs text-zinc-500 text-right">{idx + 1}</div>
            <button
              onClick={() => playFrom(idx)}
              className={`relative shrink-0 rounded-md overflow-hidden bg-white/[0.05] ${it.mediaType === 'episode' ? 'w-28 aspect-video' : 'w-14 aspect-[2/3]'}`}
            >
              {it.thumb && <img src={it.thumb} alt="" loading="lazy" className="w-full h-full object-cover" />}
              {it.watchState.watched && (
                <span className="absolute top-1 right-1 w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center">
                  <Check className="w-2.5 h-2.5 text-black stroke-[3]" />
                </span>
              )}
            </button>
            <Link to={it.mediaType === 'episode' ? `/episode/${it.ratingKey}` : `/movie/${it.ratingKey}`} className="flex-1 min-w-0">
              <div className="text-sm font-semibold text-white truncate">{it.title}</div>
              <div className="text-xs text-zinc-400 truncate">{it.subtitle}</div>
              {!it.watchState.watched && it.watchState.progress > 0 && <ProgressBar value={it.watchState.progress} className="mt-1.5 max-w-40" />}
            </Link>
            <div className="flex items-center">
              <button onClick={() => move(idx, -1)} disabled={idx === 0} className="p-2 text-zinc-500 hover:text-white disabled:opacity-20" aria-label="Move up">
                <ArrowUp className="w-4 h-4" />
              </button>
              <button onClick={() => move(idx, 1)} disabled={idx === pl.items.length - 1} className="p-2 text-zinc-500 hover:text-white disabled:opacity-20" aria-label="Move down">
                <ArrowDown className="w-4 h-4" />
              </button>
              <button onClick={() => removeItem(it)} className="p-2 text-zinc-500 hover:text-red-300" aria-label="Remove">
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
