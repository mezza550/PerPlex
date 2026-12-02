import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search as SearchIcon, X } from 'lucide-react';
import { apiFetch } from '../api';
import { usePlayer } from '../context/PlayerContext';
import type { MediaItem } from '../types';
import MediaCard from '../components/MediaCard';
import { Spinner, input } from '../components/ui';

interface Results {
  movies: MediaItem[];
  shows: MediaItem[];
  episodes: MediaItem[];
}

export default function Search() {
  const [params, setParams] = useSearchParams();
  const { playMedia } = usePlayer();
  const [q, setQ] = useState(params.get('q') || '');
  const [results, setResults] = useState<Results | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const term = q.trim();
    setParams(term ? { q: term } : {}, { replace: true });
    if (term.length < 2) {
      setResults(null);
      return;
    }
    setLoading(true);
    const t = setTimeout(() => {
      apiFetch<Results>(`/api/search?q=${encodeURIComponent(term)}`)
        .then(setResults)
        .catch(() => setResults({ movies: [], shows: [], episodes: [] }))
        .finally(() => setLoading(false));
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const play = (i: MediaItem) => playMedia({ ratingKey: i.ratingKey });
  const empty = results && !results.movies.length && !results.shows.length && !results.episodes.length;

  return (
    <div className="px-4 lg:px-8 pt-5">
      <div className="relative max-w-xl">
        <SearchIcon className="absolute left-3.5 top-1/2 -translate-y-1/2 w-5 h-5 text-zinc-500" />
        <input
          className={`${input} pl-11 pr-10 py-3 text-base`}
          placeholder="Search movies, shows, episodes"
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          type="search"
        />
        {q && (
          <button onClick={() => setQ('')} className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-zinc-400" aria-label="Clear">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {loading && !results && <Spinner />}
      {empty && <div className="py-16 text-center text-sm text-zinc-500">No matches for “{q}”.</div>}

      {results && (
        <div className="space-y-8 mt-6">
          {results.movies.length > 0 && (
            <Section title="Movies">
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 gap-3">
                {results.movies.map((m) => (
                  <MediaCard key={m.ratingKey} item={m} onPlay={play} />
                ))}
              </div>
            </Section>
          )}
          {results.shows.length > 0 && (
            <Section title="TV Shows">
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 gap-3">
                {results.shows.map((m) => (
                  <MediaCard key={m.ratingKey} item={m} />
                ))}
              </div>
            </Section>
          )}
          {results.episodes.length > 0 && (
            <Section title="Episodes">
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3">
                {results.episodes.map((m) => (
                  <MediaCard key={m.ratingKey} item={m} variant="landscape" onPlay={play} />
                ))}
              </div>
            </Section>
          )}
        </div>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="text-lg font-bold text-white mb-3">{title}</h2>
      {children}
    </section>
  );
}
