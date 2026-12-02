import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Search as SearchIcon } from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import type { MediaItem } from '../types';
import MediaCard from '../components/MediaCard';
import { ErrorBox, Spinner, input } from '../components/ui';
import { setWatched } from '../lib/actions';

const SORTS = [
  { id: 'title', label: 'Title' },
  { id: 'added', label: 'Recently added' },
  { id: 'year', label: 'Newest' },
  { id: 'year-asc', label: 'Oldest' },
  { id: 'rating', label: 'Rating' },
];

const PAGE = 60;

export default function Library() {
  const { sectionId = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const { libraries } = useAuth();
  const { playMedia, dataVersion } = usePlayer();
  const lib = libraries.find((l) => l.key === sectionId);

  const sort = params.get('sort') || 'title';
  const genre = params.get('genre') || '';
  const unwatched = params.get('unwatched') === '1';
  const [filter, setFilter] = useState('');

  const [items, setItems] = useState<MediaItem[] | null>(null);
  const [genres, setGenres] = useState<{ key: string; title: string }[]>([]);
  const [error, setError] = useState('');
  const [shown, setShown] = useState(PAGE);
  const sentinel = useRef<HTMLDivElement>(null);

  const load = useCallback(() => {
    setError('');
    const q = new URLSearchParams({ sort });
    if (genre) q.set('genre', genre);
    if (unwatched) q.set('unwatched', '1');
    apiFetch<{ items: MediaItem[] }>(`/api/libraries/${sectionId}/items?${q}`)
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message));
  }, [sectionId, sort, genre, unwatched]);

  useEffect(() => {
    setItems(null);
    setShown(PAGE);
  }, [sectionId, sort, genre, unwatched]);

  useEffect(load, [load, dataVersion]);

  useEffect(() => {
    apiFetch<{ genres: { key: string; title: string }[] }>(`/api/libraries/${sectionId}/genres`)
      .then((d) => setGenres(d.genres))
      .catch(() => setGenres([]));
  }, [sectionId]);

  const visible = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return (items || []).filter((i) => !f || i.title.toLowerCase().includes(f));
  }, [items, filter]);

  // Render the grid in pages so big libraries stay smooth on phones.
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const obs = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting) setShown((s) => s + PAGE);
    }, { rootMargin: '800px' });
    obs.observe(el);
    return () => obs.disconnect();
  }, [items]);

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const toggleWatched = async (item: MediaItem) => {
    await setWatched(item, !item.watchState?.watched);
    load();
  };

  const select = 'px-3 py-2 rounded-xl bg-white/[0.06] border border-white/10 text-sm text-white focus:outline-none';

  return (
    <div className="px-4 lg:px-8 pt-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">{lib?.title || 'Library'}</h1>
          {items && <div className="text-xs text-zinc-500 mt-0.5">{visible.length} titles</div>}
        </div>
        <div className="flex flex-wrap gap-2">
          <select className={select} value={sort} onChange={(e) => setParam('sort', e.target.value)}>
            {SORTS.map((s) => (
              <option key={s.id} value={s.id}>{s.label}</option>
            ))}
          </select>
          <select className={select} value={genre} onChange={(e) => setParam('genre', e.target.value)}>
            <option value="">All genres</option>
            {genres.map((g) => (
              <option key={g.key} value={g.key}>{g.title}</option>
            ))}
          </select>
          <label className={`${select} flex items-center gap-2 cursor-pointer`}>
            <input type="checkbox" checked={unwatched} onChange={(e) => setParam('unwatched', e.target.checked ? '1' : '')} className="accent-amber-500" />
            Unwatched
          </label>
        </div>
      </div>

      <div className="relative mt-4 max-w-sm">
        <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
        <input className={`${input} pl-9`} placeholder="Filter this library" value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>

      {error && <ErrorBox message={error} onRetry={load} />}
      {!items && !error && <Spinner />}

      {items && (
        <div className="mt-5 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-7 2xl:grid-cols-8 gap-x-3 gap-y-5">
          {visible.slice(0, shown).map((item) => (
            <MediaCard
              key={item.ratingKey}
              item={item}
              onPlay={item.type === 'movie' ? (i) => playMedia({ ratingKey: i.ratingKey }) : undefined}
              onToggleWatched={toggleWatched}
            />
          ))}
        </div>
      )}
      {items && visible.length === 0 && <div className="py-16 text-center text-sm text-zinc-500">Nothing matches.</div>}
      <div ref={sentinel} className="h-4" />
    </div>
  );
}
