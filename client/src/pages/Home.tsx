import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Info, Play } from 'lucide-react';
import { apiFetch } from '../api';
import { usePlayer } from '../context/PlayerContext';
import type { MediaItem } from '../types';
import MediaCard from '../components/MediaCard';
import { useMediaMenu } from '../components/MediaMenu';
import { ErrorBox, Row, RowItem, Spinner, btn } from '../components/ui';
import { removeFromContinue, setWatched } from '../lib/actions';
import { formatDuration, formatEpisodeCode } from '../utils/format';

interface HomeData {
  hero: MediaItem | null;
  continueWatching: MediaItem[];
  upNext: MediaItem[];
  watchlist: MediaItem[];
  recentlyAddedMovies: MediaItem[];
  recentlyAddedShows: MediaItem[];
  plexError: string | null;
}

export default function Home() {
  const { playMedia, dataVersion } = usePlayer();
  const [data, setData] = useState<HomeData | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setError('');
    apiFetch<HomeData>('/api/home')
      .then(setData)
      .catch((e) => setError(e.message));
  }, []);

  useEffect(load, [load, dataVersion]);

  if (error) return <ErrorBox message={error} onRetry={load} />;
  if (!data) return <Spinner />;

  const play = (item: MediaItem) => playMedia({ ratingKey: item.ratingKey });
  const toggleWatched = async (item: MediaItem) => {
    await setWatched(item, !item.watchState?.watched);
    load();
  };

  const hero = data.continueWatching[0] && !data.hero ? data.continueWatching[0] : data.hero;

  return (
    <div>
      {hero && <Hero item={hero} onPlay={play} />}
      {data.plexError && <ErrorBox message={`Plex: ${data.plexError}`} onRetry={load} />}

      {data.continueWatching.length > 0 && (
        <Row title="Continue Watching">
          {data.continueWatching.map((item) => (
            <RowItem key={item.ratingKey} wide>
              <MediaCard
                item={item}
                variant="landscape"
                onPlay={play}
                onRemoveContinue={async (it) => {
                  await removeFromContinue(it.ratingKey);
                  load();
                }}
              />
            </RowItem>
          ))}
        </Row>
      )}

      {data.upNext.length > 0 && (
        <Row title="Up Next">
          {data.upNext.map((item) => (
            <RowItem key={item.ratingKey} wide>
              <MediaCard item={item} variant="landscape" onPlay={play} onToggleWatched={toggleWatched} />
            </RowItem>
          ))}
        </Row>
      )}

      {data.watchlist.length > 0 && (
        <Row title="My List" action={<Link to="/lists" className="text-xs text-zinc-400 hover:text-white">See all</Link>}>
          {data.watchlist.map((item) => (
            <RowItem key={item.ratingKey}>
              <MediaCard item={item} />
            </RowItem>
          ))}
        </Row>
      )}

      {data.recentlyAddedMovies.length > 0 && (
        <Row title="Recently Added Movies">
          {data.recentlyAddedMovies.map((item) => (
            <RowItem key={item.ratingKey}>
              <MediaCard item={item} onPlay={play} onToggleWatched={toggleWatched} />
            </RowItem>
          ))}
        </Row>
      )}

      {data.recentlyAddedShows.length > 0 && (
        <Row title="Recently Added TV">
          {data.recentlyAddedShows.map((item) => (
            <RowItem key={item.ratingKey}>
              <MediaCard item={item} />
            </RowItem>
          ))}
        </Row>
      )}
    </div>
  );
}

function Hero({ item, onPlay }: { item: MediaItem; onPlay: (i: MediaItem) => void }) {
  const isShow = item.type === 'show';
  const isEpisode = item.type === 'episode';
  const detail = isShow ? `/show/${item.ratingKey}` : isEpisode ? `/episode/${item.ratingKey}` : `/movie/${item.ratingKey}`;
  const resumable = (item.watchState?.positionMs || 0) > 10000 && !item.watchState?.watched;
  const menu = useMediaMenu();

  return (
    <div className="relative h-[52vh] min-h-[340px] max-h-[620px] overflow-hidden" onContextMenu={(e) => menu.open(e, item)}>
      {item.art && <img src={item.art} alt="" className="absolute inset-0 w-full h-full object-cover" />}
      <div className="absolute inset-0 bg-gradient-to-t from-[#0b0d12] via-[#0b0d12]/50 to-transparent" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#0b0d12]/90 via-[#0b0d12]/30 to-transparent" />
      <div className="absolute bottom-0 inset-x-0 px-4 lg:px-8 pb-6 max-w-2xl">
        <div className="text-[11px] font-semibold uppercase tracking-widest text-amber-400">
          {resumable ? 'Continue watching' : isShow ? 'New on TV' : 'Recently added'}
        </div>
        <h1 className="mt-1.5 text-3xl sm:text-4xl font-black text-white leading-tight">
          {isEpisode ? item.grandparentTitle : item.title}
        </h1>
        <div className="mt-2 text-sm text-zinc-300 flex flex-wrap gap-x-2">
          {isEpisode && <span>{formatEpisodeCode(item.parentIndex, item.index)} · {item.title}</span>}
          {item.year && !isEpisode && <span>{item.year}</span>}
          {item.contentRating && <span>· {item.contentRating}</span>}
          {item.durationMs > 0 && !isShow && <span>· {formatDuration(item.durationMs)}</span>}
        </div>
        {item.summary && <p className="mt-3 text-sm text-zinc-300 line-clamp-2 sm:line-clamp-3">{item.summary}</p>}
        <div className="mt-4 flex gap-2">
          {!isShow && (
            <button className={btn.primary} onClick={() => onPlay(item)}>
              <Play className="w-4 h-4 fill-black" /> {resumable ? 'Resume' : 'Play'}
            </button>
          )}
          <Link to={detail} className={btn.secondary}>
            <Info className="w-4 h-4" /> Details
          </Link>
        </div>
      </div>
    </div>
  );
}
