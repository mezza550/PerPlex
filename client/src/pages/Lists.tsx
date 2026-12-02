import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ListVideo, Plus } from 'lucide-react';
import { apiFetch } from '../api';
import { usePlayer } from '../context/PlayerContext';
import type { MediaItem, PlaylistSummary } from '../types';
import MediaCard from '../components/MediaCard';
import { ErrorBox, Spinner, btn, input } from '../components/ui';

export default function Lists() {
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') === 'playlists' ? 'playlists' : 'mylist';
  const { dataVersion } = usePlayer();
  const [watchlist, setWatchlist] = useState<MediaItem[] | null>(null);
  const [playlists, setPlaylists] = useState<PlaylistSummary[] | null>(null);
  const [error, setError] = useState('');
  const [newName, setNewName] = useState('');

  const load = useCallback(() => {
    setError('');
    apiFetch<{ items: MediaItem[] }>('/api/watchlist')
      .then((d) => setWatchlist(d.items))
      .catch((e) => setError(e.message));
    apiFetch<{ playlists: PlaylistSummary[] }>('/api/playlists')
      .then((d) => setPlaylists(d.playlists))
      .catch((e) => setError(e.message));
  }, []);

  useEffect(load, [load, dataVersion]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await apiFetch('/api/playlists', { method: 'POST', json: { name: newName.trim() } });
    setNewName('');
    load();
  };

  return (
    <div className="px-4 lg:px-8 pt-5">
      <div className="flex gap-2">
        {[
          { id: 'mylist', label: 'My List' },
          { id: 'playlists', label: 'Playlists' },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setParams(t.id === 'playlists' ? { tab: 'playlists' } : {}, { replace: true })}
            className={`px-4 py-1.5 rounded-full text-sm ${tab === t.id ? 'bg-white text-black font-semibold' : 'bg-white/[0.07] text-zinc-300'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}

      {tab === 'mylist' && (
        <>
          {!watchlist && <Spinner />}
          {watchlist && watchlist.length === 0 && (
            <div className="py-16 text-center text-sm text-zinc-500">
              Nothing saved yet. Use “My List” on a movie or show to save it here.
            </div>
          )}
          {watchlist && watchlist.length > 0 && (
            <div className="mt-5 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-x-3 gap-y-5">
              {watchlist.map((item) => (
                <MediaCard key={item.ratingKey} item={item} />
              ))}
            </div>
          )}
        </>
      )}

      {tab === 'playlists' && (
        <>
          <form onSubmit={create} className="mt-5 flex gap-2 max-w-md">
            <input className={input} placeholder="New playlist name" value={newName} onChange={(e) => setNewName(e.target.value)} />
            <button className={btn.primary} disabled={!newName.trim()}>
              <Plus className="w-4 h-4" /> Create
            </button>
          </form>
          {!playlists && <Spinner />}
          {playlists && playlists.length === 0 && (
            <div className="py-16 text-center text-sm text-zinc-500">No playlists yet.</div>
          )}
          <div className="mt-5 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {(playlists || []).map((p) => (
              <Link key={p.id} to={`/playlist/${p.id}`} className="group">
                <div className="aspect-square rounded-xl overflow-hidden bg-white/[0.05] border border-white/[0.06] group-hover:border-amber-500/40 flex items-center justify-center">
                  {p.coverThumb ? (
                    <img src={p.coverThumb} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <ListVideo className="w-10 h-10 text-zinc-600" />
                  )}
                </div>
                <div className="mt-2 text-sm font-semibold text-white truncate group-hover:text-amber-400">{p.name}</div>
                <div className="text-xs text-zinc-500">{p.itemCount} items</div>
              </Link>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
