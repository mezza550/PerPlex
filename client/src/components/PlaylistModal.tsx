import React, { useEffect, useState } from 'react';
import { Check, ListPlus, Loader2, Plus, X } from 'lucide-react';
import { apiFetch } from '../api';
import type { MediaItem, PlaylistSummary } from '../types';
import { formatEpisodeCode } from '../utils/format';

interface PlaylistModalProps {
  /** One movie or episode. */
  item?: MediaItem;
  /** Several at once (a whole season), added in this order. */
  items?: MediaItem[];
  /** What to call [items] in the header, like "Severance Season 2 (10 episodes)". */
  label?: string;
  onClose: () => void;
}

export default function PlaylistModal({ item, items, label, onClose }: PlaylistModalProps) {
  const list = items ?? (item ? [item] : []);
  const first = list[0];
  const [adding, setAdding] = useState<number | null>(null);
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState('');
  const [addedIds, setAddedIds] = useState<Set<number>>(new Set());
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch<{ playlists: PlaylistSummary[] }>('/api/playlists')
      .then((d) => setPlaylists(d.playlists || []))
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const addToPlaylist = async (playlistId: number) => {
    if (adding !== null || list.length === 0) return;
    setError('');
    setAdding(playlistId);
    let added = 0;
    try {
      // One at a time so the playlist keeps the episodes in order.
      for (const it of list) {
        const subtitle =
          it.type === 'episode'
            ? `${it.grandparentTitle || ''} ${formatEpisodeCode(it.parentIndex, it.index)}`.trim()
            : it.year
              ? String(it.year)
              : '';

        await apiFetch(`/api/playlists/${playlistId}/items`, {
          method: 'POST',
          json: {
            ratingKey: it.ratingKey,
            mediaType: it.type === 'episode' ? 'episode' : 'movie',
            title: it.title,
            subtitle,
            showRatingKey: it.grandparentRatingKey || null,
            seasonNumber: it.parentIndex ?? null,
            episodeNumber: it.index ?? null,
            thumb: it.thumbPath || '',
            durationMs: it.durationMs || 0,
          },
        });
        added += 1;
      }
      setAddedIds((prev) => new Set(prev).add(playlistId));
    } catch (e: unknown) {
      const why = e instanceof Error ? e.message : 'Failed to add item.';
      setError(added > 0 ? `Added ${added} of ${list.length}, then: ${why}` : why);
    } finally {
      setPlaylists((prev) =>
        prev.map((p) => (p.id === playlistId ? { ...p, itemCount: p.itemCount + added } : p))
      );
      setAdding(null);
    }
  };

  const handleCreateAndAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setError('');
    try {
      const { playlist } = await apiFetch<{ playlist: PlaylistSummary }>('/api/playlists', {
        method: 'POST',
        json: { name: newName.trim() },
      });
      setPlaylists((prev) => [playlist, ...prev]);
      setNewName('');
      await addToPlaylist(playlist.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not create playlist.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md bg-[#141822] border border-white/10 rounded-t-3xl sm:rounded-2xl p-5 shadow-2xl safe-bottom"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <ListPlus className="w-5 h-5 text-amber-400" />
            <h3 className="text-base font-bold text-white">Add to Playlist</h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-zinc-400 mb-4 truncate">
          {list.length > 1 || !first
            ? label || `${list.length} items`
            : first.type === 'episode'
              ? `${first.grandparentTitle} - ${formatEpisodeCode(first.parentIndex, first.index)} - ${first.title}`
              : first.title}
        </p>

        {error && (
          <div className="mb-3 px-3 py-2 rounded-lg bg-red-500/15 border border-red-500/30 text-red-300 text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleCreateAndAdd} className="flex gap-2 mb-4">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="New playlist name..."
            className="flex-1 bg-white/[0.06] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-amber-500"
          />
          <button
            type="submit"
            disabled={!newName.trim()}
            className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-black font-semibold text-sm flex items-center gap-1.5 transition"
          >
            <Plus className="w-4 h-4" />
            Create
          </button>
        </form>

        <div className="max-h-64 overflow-y-auto space-y-2">
          {loading ? (
            <div className="text-center py-6 text-sm text-zinc-500">Loading playlists...</div>
          ) : playlists.length === 0 ? (
            <div className="text-center py-6 text-sm text-zinc-500">
              No playlists yet. Create your first one above!
            </div>
          ) : (
            playlists.map((pl) => {
              const added = addedIds.has(pl.id);
              return (
                <button
                  key={pl.id}
                  onClick={() => addToPlaylist(pl.id)}
                  disabled={adding !== null}
                  className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.06] transition text-left"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{pl.name}</div>
                    <div className="text-xs text-zinc-400">
                      {pl.itemCount} {pl.itemCount === 1 ? 'item' : 'items'}
                    </div>
                  </div>
                  <div
                    className={`w-7 h-7 rounded-full flex items-center justify-center ${
                      added ? 'bg-emerald-500 text-black' : 'bg-white/10 text-zinc-300'
                    }`}
                  >
                    {adding === pl.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : added ? (
                      <Check className="w-4 h-4" />
                    ) : (
                      <Plus className="w-4 h-4" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
