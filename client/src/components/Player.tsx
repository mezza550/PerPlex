import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Hls from 'hls.js';
import {
  ArrowLeft,
  Check,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Settings2,
  SkipForward,
} from 'lucide-react';
import { apiFetch } from '../api';
import { useAuth } from '../context/AuthContext';
import { usePlayer } from '../context/PlayerContext';
import type { MediaItem, StreamSessionResponse } from '../types';
import { watchMeta } from '../lib/actions';
import { formatEpisodeCode, formatTimecode } from '../utils/format';

const isIOS =
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
// iOS can only play HLS natively; elsewhere hls.js gives better control.
const useHlsJs = !isIOS && Hls.isSupported();

const QUALITIES = [
  { id: 'original', label: 'Original' },
  { id: '1080p', label: '1080p (12 Mbps)' },
  { id: '720p', label: '720p (4 Mbps)' },
  { id: '480p', label: '480p (1.5 Mbps)' },
];

interface Detail {
  item: MediaItem;
  nextEpisode: MediaItem | null;
}

type Panel = null | 'settings';

export default function Player() {
  const { user } = useAuth();
  const { activePlayback, playMedia, closePlayer } = usePlayer();
  const req = activePlayback!;

  const videoRef = useRef<HTMLVideoElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const hlsRef = useRef<Hls | null>(null);
  const sessionRef = useRef<StreamSessionResponse | null>(null);
  const itemRef = useRef<MediaItem | null>(null);
  const lastSavedRef = useRef(0);
  const recoverCountRef = useRef(0);
  const hideTimer = useRef<number | undefined>(undefined);

  const [detail, setDetail] = useState<Detail | null>(null);
  const [session, setSession] = useState<StreamSessionResponse | null>(null);
  const [error, setError] = useState('');
  const [buffering, setBuffering] = useState(true);
  const [paused, setPaused] = useState(true);
  const [needsTap, setNeedsTap] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [panel, setPanel] = useState<Panel>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [quality, setQuality] = useState<string>(user?.defaultQuality || 'original');
  const [audioId, setAudioId] = useState<number | null>(null);
  const [subtitleId, setSubtitleId] = useState<number | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [nextDismissed, setNextDismissed] = useState(false);

  const item = detail?.item || null;
  itemRef.current = item;

  // What plays after this one: the explicit queue first, otherwise the next episode.
  const nextUp = useMemo(() => {
    if (req.queue && req.queueIndex != null && req.queueIndex + 1 < req.queue.length) {
      const q = req.queue[req.queueIndex + 1];
      return { ratingKey: q.ratingKey, label: q.title || 'Next', queueIndex: req.queueIndex + 1 };
    }
    const ne = detail?.nextEpisode;
    if (ne) {
      return {
        ratingKey: ne.ratingKey,
        label: `${formatEpisodeCode(ne.parentIndex, ne.index)} · ${ne.title}`,
        queueIndex: undefined,
      };
    }
    return null;
  }, [req, detail]);

  // ---------- progress saving ----------
  const progressBody = useCallback((watched?: boolean) => {
    const it = itemRef.current;
    const v = videoRef.current;
    if (!it || !v) return null;
    const positionMs = Math.round((v.currentTime || 0) * 1000);
    if (positionMs < 1000 && !watched) return null;
    const durationMs = it.durationMs || Math.round((v.duration || 0) * 1000);
    return { ...watchMeta(it), positionMs, durationMs, ...(watched ? { watched: true } : {}) };
  }, []);

  const saveProgress = useCallback(
    (opts: { beacon?: boolean; watched?: boolean } = {}) => {
      const body = progressBody(opts.watched);
      if (!body) return;
      lastSavedRef.current = Date.now();
      const json = JSON.stringify(body);
      if (opts.beacon && navigator.sendBeacon) {
        navigator.sendBeacon('/api/watch/progress', new Blob([json], { type: 'text/plain' }));
      } else {
        fetch('/api/watch/progress', {
          method: 'POST',
          credentials: 'include',
          keepalive: true,
          headers: { 'Content-Type': 'application/json' },
          body: json,
        }).catch(() => {});
      }
    },
    [progressBody]
  );

  // ---------- session management ----------
  const stopSession = useCallback((s: StreamSessionResponse | null) => {
    if (s?.sessionId) {
      fetch(`/api/stream/session/${s.sessionId}`, { method: 'DELETE', credentials: 'include', keepalive: true }).catch(() => {});
    }
  }, []);

  const attach = useCallback((s: StreamSessionResponse, startSec: number) => {
    const video = videoRef.current;
    if (!video) return;
    hlsRef.current?.destroy();
    hlsRef.current = null;
    setBuffering(true);

    const onReady = () => {
      if (startSec > 0 && Math.abs(video.currentTime - startSec) > 2) {
        video.currentTime = startSec;
      }
      video.play().then(
        () => setNeedsTap(false),
        () => setNeedsTap(true)
      );
    };

    if (s.mode === 'hls' && useHlsJs) {
      const hls = new Hls({ startPosition: startSec > 0 ? startSec : -1, maxBufferLength: 60, backBufferLength: 90 });
      hlsRef.current = hls;
      hls.on(Hls.Events.MANIFEST_PARSED, onReady);
      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (!data.fatal) return;
        if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          recoverRef.current?.();
        }
      });
      hls.loadSource(s.streamUrl);
      hls.attachMedia(video);
    } else {
      video.src = s.streamUrl;
      video.addEventListener('loadedmetadata', onReady, { once: true });
      video.load();
    }
  }, []);

  const startSession = useCallback(
    async (opts: { startSec: number; quality: string; audioId: number | null; subtitleId: number | null; forceTranscode?: boolean }) => {
      setError('');
      const old = sessionRef.current;
      try {
        const s = await apiFetch<StreamSessionResponse>('/api/stream/session', {
          method: 'POST',
          json: {
            ratingKey: req.ratingKey,
            quality: opts.quality,
            audioStreamId: opts.audioId,
            subtitleStreamId: opts.subtitleId,
            forceTranscode: Boolean(opts.forceTranscode),
            offsetSec: opts.startSec,
            platform: isIOS || isSafari ? 'Safari' : 'Chrome',
          },
        });
        stopSession(old);
        sessionRef.current = s;
        setSession(s);
        attach(s, opts.startSec);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not start playback.');
        setBuffering(false);
      }
    },
    [req.ratingKey, attach, stopSession]
  );

  // Restart the stream at the current position (used after network errors / stalled transcodes).
  const recoverRef = useRef<() => void>();
  recoverRef.current = () => {
    if (recoverCountRef.current >= 3) {
      setError('Playback stopped. Plex may have ended the stream.');
      return;
    }
    recoverCountRef.current += 1;
    const pos = videoRef.current?.currentTime || 0;
    startSession({ startSec: pos, quality, audioId, subtitleId, forceTranscode: sessionRef.current?.mode === 'direct' });
  };

  // ---------- initial load ----------
  useEffect(() => {
    let cancelled = false;
    apiFetch<Detail>(`/api/media/${req.ratingKey}`)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        const ws = d.item.watchState;
        const resume = !req.startFromBeginning && ws && !ws.watched && ws.positionMs > 10000 ? ws.positionMs / 1000 : 0;
        const streams = d.item.media;
        const defaultAudio = streams?.audioStreams.find((a) => a.selected)?.id ?? null;
        const defaultSub =
          streams?.subtitleStreams.find((s) => s.selected)?.id ??
          streams?.subtitleStreams.find((s) => s.forced && s.languageCode === user?.subtitleLang)?.id ??
          null;
        setAudioId(defaultAudio);
        setSubtitleId(defaultSub);
        startSession({ startSec: resume, quality, audioId: defaultAudio, subtitleId: defaultSub });
      })
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [req.ratingKey]);

  // ---------- cleanup on close ----------
  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') saveProgress({ beacon: true });
    };
    const onPageHide = () => saveProgress({ beacon: true });
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onPageHide);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onPageHide);
      document.body.style.overflow = '';
      saveProgress();
      hlsRef.current?.destroy();
      stopSession(sessionRef.current);
    };
  }, [saveProgress, stopSession]);

  // ---------- periodic save + keep the Plex transcode alive ----------
  useEffect(() => {
    const t = window.setInterval(() => {
      const v = videoRef.current;
      if (!v || v.paused) return;
      saveProgress();
      const sid = sessionRef.current?.sessionId;
      if (sid) fetch(`/api/stream/session/${sid}/ping`, { method: 'POST', credentials: 'include' }).catch(() => {});
    }, 10000);
    return () => window.clearInterval(t);
  }, [saveProgress]);

  // ---------- subtitle tracks (text subs render client-side) ----------
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !session) return;
    const apply = () => {
      for (let i = 0; i < v.textTracks.length; i++) {
        const tt = v.textTracks[i];
        tt.mode = tt.id === `sub-${subtitleId}` && !session.burnSubtitles ? 'showing' : 'disabled';
      }
    };
    apply();
    v.textTracks.addEventListener?.('addtrack', apply);
    return () => v.textTracks.removeEventListener?.('addtrack', apply);
  }, [session, subtitleId]);

  // ---------- controls visibility ----------
  const poke = useCallback(() => {
    setControlsVisible(true);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => {
      if (!videoRef.current?.paused) setControlsVisible(false);
    }, 3500);
  }, []);

  useEffect(() => {
    if (paused) setControlsVisible(true);
    else poke();
  }, [paused, poke]);

  // ---------- markers ----------
  const markers = item?.markers || [];
  const introMarker = markers.find((m) => m.type === 'intro' && current * 1000 >= m.startMs && current * 1000 < m.endMs - 1000);
  const creditsMarker = markers
    .filter((m) => m.type === 'credits')
    .sort((a, b) => b.startMs - a.startMs)[0];
  const inFinalCredits = Boolean(creditsMarker && current * 1000 >= creditsMarker.startMs && duration > 0 && creditsMarker.endMs >= (duration * 1000) - 15000);
  const markedWatchedRef = useRef(false);

  useEffect(() => {
    if (inFinalCredits && !markedWatchedRef.current) {
      markedWatchedRef.current = true;
      saveProgress({ watched: true });
    }
  }, [inFinalCredits, saveProgress]);

  // ---------- next-up countdown ----------
  const goNext = useCallback(() => {
    if (!nextUp) return;
    saveProgress({ watched: inFinalCredits });
    playMedia({ ratingKey: nextUp.ratingKey, queue: req.queue, queueIndex: nextUp.queueIndex, startFromBeginning: Boolean(req.queue) });
  }, [nextUp, playMedia, req.queue, saveProgress, inFinalCredits]);

  useEffect(() => {
    if (!nextUp || nextDismissed || !user?.autoplayNext) return;
    if (inFinalCredits && countdown === null) setCountdown(10);
  }, [inFinalCredits, nextUp, nextDismissed, countdown, user?.autoplayNext]);

  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      goNext();
      return;
    }
    const t = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdown, goNext]);

  // ---------- actions ----------
  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setNeedsTap(false)).catch(() => setNeedsTap(true));
    } else {
      v.pause();
    }
  };

  const seekTo = (sec: number) => {
    const v = videoRef.current;
    if (!v) return;
    v.currentTime = Math.max(0, Math.min(sec, (v.duration || duration) - 1));
    poke();
  };

  const close = () => {
    closePlayer();
  };

  const toggleFullscreen = async () => {
    const el = containerRef.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => {});
      return;
    }
    if (el?.requestFullscreen) {
      await el.requestFullscreen().catch(() => {});
      try {
        await (screen.orientation as unknown as { lock?: (o: string) => Promise<void> }).lock?.('landscape');
      } catch {
        // not supported
      }
    } else if (v?.webkitEnterFullscreen) {
      v.webkitEnterFullscreen();
    }
  };

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Keyboard shortcuts for desktop browsers
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const v = videoRef.current;
      if (!v) return;
      if (e.key === ' ' || e.key === 'k') {
        e.preventDefault();
        togglePlay();
      } else if (e.key === 'ArrowLeft') seekTo(v.currentTime - 10);
      else if (e.key === 'ArrowRight') seekTo(v.currentTime + 30);
      else if (e.key === 'f') toggleFullscreen();
      else if (e.key === 'Escape' && !document.fullscreenElement) close();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const changeQuality = (q: string) => {
    setQuality(q);
    setPanel(null);
    startSession({ startSec: videoRef.current?.currentTime || 0, quality: q, audioId, subtitleId });
  };

  const changeAudio = (id: number) => {
    setAudioId(id);
    setPanel(null);
    startSession({ startSec: videoRef.current?.currentTime || 0, quality, audioId: id, subtitleId });
  };

  const changeSubtitle = (id: number | null) => {
    setSubtitleId(id);
    setPanel(null);
    const target = session?.subtitleStreams.find((s) => s.id === id);
    const needsBurn = Boolean(target && !target.isText);
    // Text subs switch instantly; image subs (PGS/VobSub) must be burned in by Plex.
    if (needsBurn || session?.burnSubtitles) {
      startSession({ startSec: videoRef.current?.currentTime || 0, quality, audioId, subtitleId: id });
    }
  };

  const title = item ? (item.type === 'episode' ? item.grandparentTitle : item.title) : '';
  const subtitle = item?.type === 'episode' ? `${formatEpisodeCode(item.parentIndex, item.index)} · ${item.title}` : item?.year ? String(item.year) : '';
  const total = duration || (item?.durationMs || 0) / 1000;
  const canPip = typeof document !== 'undefined' && 'pictureInPictureEnabled' in document && document.pictureInPictureEnabled;

  return (
    <div
      ref={containerRef}
      className="fixed inset-0 z-[60] bg-black select-none"
      onMouseMove={poke}
      onTouchStart={poke}
      style={{ cursor: controlsVisible ? 'default' : 'none' }}
    >
      <video
        ref={videoRef}
        className="absolute inset-0 w-full h-full object-contain"
        playsInline
        x-webkit-airplay="allow"
        onClick={() => (controlsVisible ? togglePlay() : poke())}
        onPlay={() => setPaused(false)}
        onPause={() => {
          setPaused(true);
          saveProgress();
        }}
        onWaiting={() => setBuffering(true)}
        onPlaying={() => {
          setBuffering(false);
          recoverCountRef.current = 0;
        }}
        onCanPlay={() => setBuffering(false)}
        onTimeUpdate={(e) => setCurrent(e.currentTarget.currentTime)}
        onDurationChange={(e) => Number.isFinite(e.currentTarget.duration) && setDuration(e.currentTarget.duration)}
        onEnded={() => {
          saveProgress({ watched: true });
          if (nextUp && user?.autoplayNext && !nextDismissed) goNext();
          else close();
        }}
        onError={() => {
          if (sessionRef.current?.mode === 'direct' || !useHlsJs) recoverRef.current?.();
        }}
      >
        {session &&
          !session.burnSubtitles &&
          session.subtitleStreams
            .filter((s) => s.isText && s.vttUrl)
            .map((s) => (
              <track key={`${session.sessionId}-${s.id}`} id={`sub-${s.id}`} kind="subtitles" src={s.vttUrl!} srcLang={s.languageCode || 'und'} label={s.displayTitle} />
            ))}
      </video>

      {(buffering || !session) && !error && !needsTap && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <Loader2 className="w-12 h-12 text-white/80 animate-spin" />
        </div>
      )}

      {needsTap && !error && (
        <button onClick={togglePlay} className="absolute inset-0 m-auto w-20 h-20 rounded-full bg-amber-500 text-black flex items-center justify-center shadow-2xl">
          <Play className="w-9 h-9 fill-black ml-1" />
        </button>
      )}

      {error && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
          <div className="text-white text-base max-w-md">{error}</div>
          <div className="flex gap-2">
            <button
              className="px-4 py-2 rounded-full bg-amber-500 text-black text-sm font-semibold"
              onClick={() => {
                recoverCountRef.current = 0;
                startSession({ startSec: videoRef.current?.currentTime || 0, quality: '720p', audioId, subtitleId, forceTranscode: true });
                setQuality('720p');
              }}
            >
              Retry at 720p
            </button>
            <button className="px-4 py-2 rounded-full bg-white/15 text-white text-sm" onClick={close}>
              Close
            </button>
          </div>
        </div>
      )}

      {/* Skip intro */}
      {introMarker && (
        <button
          onClick={() => seekTo(introMarker.endMs / 1000)}
          className="absolute right-4 sm:right-8 bottom-28 z-20 px-5 py-2.5 rounded-lg bg-white/90 text-black font-semibold text-sm shadow-xl"
        >
          Skip Intro
        </button>
      )}

      {/* Next up card during final credits */}
      {nextUp && inFinalCredits && !nextDismissed && (
        <div className="absolute right-4 sm:right-8 bottom-28 z-20 w-72 rounded-xl bg-black/85 border border-white/15 p-4 shadow-2xl">
          <div className="text-xs text-zinc-400">Up next</div>
          <div className="text-sm font-semibold text-white truncate">{nextUp.label}</div>
          <div className="mt-3 flex gap-2">
            <button onClick={goNext} className="flex-1 px-3 py-2 rounded-lg bg-amber-500 text-black text-sm font-semibold flex items-center justify-center gap-1.5">
              <SkipForward className="w-4 h-4" /> {countdown !== null ? `Play in ${countdown}` : 'Play now'}
            </button>
            <button
              onClick={() => {
                setNextDismissed(true);
                setCountdown(null);
              }}
              className="px-3 py-2 rounded-lg bg-white/10 text-white text-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Controls overlay */}
      <div className={`absolute inset-0 transition-opacity duration-300 pointer-events-none ${controlsVisible ? 'opacity-100' : 'opacity-0'}`}>
        <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/80 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/90 to-transparent" />

        <div className={`absolute top-0 inset-x-0 safe-top px-3 sm:px-6 pt-3 flex items-center gap-3 ${controlsVisible ? 'pointer-events-auto' : ''}`}>
          <button onClick={close} className="p-2 rounded-full hover:bg-white/10 text-white" aria-label="Close player">
            <ArrowLeft className="w-6 h-6" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="text-white font-semibold truncate">{title}</div>
            {subtitle && <div className="text-xs text-zinc-300 truncate">{subtitle}</div>}
          </div>
          <button onClick={() => setPanel(panel ? null : 'settings')} className="p-2 rounded-full hover:bg-white/10 text-white" aria-label="Playback settings">
            <Settings2 className="w-6 h-6" />
          </button>
        </div>

        <div className={`absolute inset-0 flex items-center justify-center gap-10 sm:gap-16 ${controlsVisible && !needsTap && !error ? '' : 'hidden'}`}>
          <button onClick={() => seekTo(current - 10)} className="pointer-events-auto p-3 rounded-full text-white hover:bg-white/10" aria-label="Back 10 seconds">
            <RotateCcw className="w-8 h-8" />
            <span className="sr-only">-10</span>
          </button>
          <button onClick={togglePlay} className="pointer-events-auto w-16 h-16 rounded-full bg-white/15 backdrop-blur text-white flex items-center justify-center hover:bg-white/25" aria-label={paused ? 'Play' : 'Pause'}>
            {paused ? <Play className="w-8 h-8 fill-white ml-1" /> : <Pause className="w-8 h-8 fill-white" />}
          </button>
          <button onClick={() => seekTo(current + 30)} className="pointer-events-auto p-3 rounded-full text-white hover:bg-white/10" aria-label="Forward 30 seconds">
            <RotateCw className="w-8 h-8" />
            <span className="sr-only">+30</span>
          </button>
        </div>

        <div className={`absolute bottom-0 inset-x-0 safe-bottom px-4 sm:px-8 pb-4 ${controlsVisible ? 'pointer-events-auto' : ''}`}>
          <Scrubber current={current} total={total} markers={markers} onSeek={seekTo} />
          <div className="mt-2 flex items-center gap-3 text-white">
            <span className="text-xs tabular-nums text-zinc-300">{formatTimecode(current)}</span>
            <span className="text-xs tabular-nums text-zinc-500">/ {formatTimecode(total)}</span>
            <div className="flex-1" />
            {session && <span className="hidden sm:inline text-[11px] text-zinc-500 uppercase">{session.mode === 'direct' ? 'Direct play' : quality === 'original' ? 'Direct stream' : quality}</span>}
            {nextUp && (
              <button onClick={goNext} className="p-2 rounded-full hover:bg-white/10" aria-label="Next">
                <SkipForward className="w-5 h-5" />
              </button>
            )}
            {canPip && (
              <button
                onClick={() => {
                  const v = videoRef.current;
                  if (!v) return;
                  if (document.pictureInPictureElement) document.exitPictureInPicture().catch(() => {});
                  else v.requestPictureInPicture().catch(() => {});
                }}
                className="p-2 rounded-full hover:bg-white/10"
                aria-label="Picture in picture"
              >
                <PictureInPicture2 className="w-5 h-5" />
              </button>
            )}
            <button onClick={toggleFullscreen} className="p-2 rounded-full hover:bg-white/10" aria-label="Fullscreen">
              {isFullscreen ? <Minimize className="w-5 h-5" /> : <Maximize className="w-5 h-5" />}
            </button>
          </div>
        </div>
      </div>

      {panel === 'settings' && session && (
        <div className="absolute inset-0 z-30" onClick={() => setPanel(null)}>
          <div
            className="absolute right-2 sm:right-6 top-16 w-[min(22rem,calc(100vw-1rem))] max-h-[75vh] overflow-y-auto rounded-2xl bg-[#14171f]/95 backdrop-blur border border-white/10 shadow-2xl p-2 text-sm"
            onClick={(e) => e.stopPropagation()}
          >
            <PanelSection title="Quality">
              {QUALITIES.map((q) => (
                <PanelOption key={q.id} active={quality === q.id} onClick={() => changeQuality(q.id)} label={q.label} />
              ))}
            </PanelSection>
            {session.audioStreams.length > 1 && (
              <PanelSection title="Audio">
                {session.audioStreams.map((a) => (
                  <PanelOption key={a.id} active={audioId === a.id} onClick={() => changeAudio(a.id)} label={a.displayTitle} />
                ))}
              </PanelSection>
            )}
            <PanelSection title="Subtitles">
              <PanelOption active={subtitleId === null} onClick={() => changeSubtitle(null)} label="Off" />
              {session.subtitleStreams.map((s) => (
                <PanelOption
                  key={s.id}
                  active={subtitleId === s.id}
                  onClick={() => changeSubtitle(s.id)}
                  label={`${s.displayTitle}${s.forced ? ' (forced)' : ''}`}
                  hint={s.isText ? undefined : 'burned in'}
                />
              ))}
            </PanelSection>
          </div>
        </div>
      )}
    </div>
  );
}

function Scrubber({
  current,
  total,
  markers,
  onSeek,
}: {
  current: number;
  total: number;
  markers: { type: string; startMs: number; endMs: number }[];
  onSeek: (sec: number) => void;
}) {
  const [dragValue, setDragValue] = useState<number | null>(null);
  const shown = dragValue ?? current;
  const pct = total > 0 ? (shown / total) * 100 : 0;
  return (
    <div className="relative h-6 flex items-center group">
      <div className="absolute inset-x-0 h-1.5 rounded-full bg-white/20 overflow-hidden">
        {markers
          .filter((m) => m.type === 'intro' || m.type === 'credits')
          .map((m, i) => (
            <div
              key={i}
              className="absolute top-0 bottom-0 bg-white/25"
              style={{ left: `${(m.startMs / 1000 / (total || 1)) * 100}%`, width: `${((m.endMs - m.startMs) / 1000 / (total || 1)) * 100}%` }}
            />
          ))}
        <div className="absolute top-0 bottom-0 left-0 bg-amber-400" style={{ width: `${pct}%` }} />
      </div>
      <div className="absolute w-4 h-4 rounded-full bg-amber-400 shadow -translate-x-1/2 pointer-events-none" style={{ left: `${pct}%` }} />
      {dragValue !== null && (
        <div className="absolute -top-8 -translate-x-1/2 px-2 py-0.5 rounded bg-black/80 text-xs text-white tabular-nums" style={{ left: `${pct}%` }}>
          {formatTimecode(dragValue)}
        </div>
      )}
      <input
        type="range"
        min={0}
        max={total || 1}
        step={1}
        value={shown}
        onChange={(e) => setDragValue(Number(e.target.value))}
        onPointerUp={() => {
          if (dragValue !== null) onSeek(dragValue);
          setDragValue(null);
        }}
        onTouchEnd={() => {
          if (dragValue !== null) onSeek(dragValue);
          setDragValue(null);
        }}
        onKeyUp={() => {
          if (dragValue !== null) onSeek(dragValue);
          setDragValue(null);
        }}
        className="absolute inset-0 w-full opacity-0 cursor-pointer"
        aria-label="Seek"
      />
    </div>
  );
}

function PanelSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="py-1.5">
      <div className="px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{title}</div>
      {children}
    </div>
  );
}

function PanelOption({ active, label, hint, onClick }: { active: boolean; label: string; hint?: string; onClick: () => void }) {
  return (
    <button onClick={onClick} className={`w-full flex items-center gap-2 px-3 py-2 rounded-lg text-left hover:bg-white/[0.07] ${active ? 'text-amber-400' : 'text-zinc-200'}`}>
      <span className="w-4">{active && <Check className="w-4 h-4" />}</span>
      <span className="flex-1 truncate">{label}</span>
      {hint && <span className="text-[11px] text-zinc-500">{hint}</span>}
    </button>
  );
}
