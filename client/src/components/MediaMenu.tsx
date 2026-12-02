import React, { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowUpRight,
  BookmarkMinus,
  BookmarkPlus,
  Check,
  CheckCheck,
  CircleX,
  EyeOff,
  ListPlus,
  ListVideo,
  Play,
  RotateCcw,
  SkipForward,
  Tv,
} from 'lucide-react';
import { apiFetch } from '../api';
import { usePlayer } from '../context/PlayerContext';
import { buildMediaMenu, detailPath, showPath, type MediaMenuModel, type MenuActionId } from '../lib/mediaMenu';
import { markWatchedUpTo, removeFromContinue, setInWatchlist, setWatched } from '../lib/actions';
import type { MediaItem } from '../types';
import { formatEpisodeCode } from '../utils/format';
import PlaylistModal from './PlaylistModal';
import { Toast } from './ui';

const ICON = 'w-4 h-4 shrink-0 text-zinc-400';
const ICONS: Record<MenuActionId, React.ReactNode> = {
  play: <Play className={ICON} />,
  resume: <Play className={ICON} />,
  playFromStart: <RotateCcw className={ICON} />,
  playNextEpisode: <SkipForward className={ICON} />,
  playSeason: <Play className={ICON} />,
  markWatched: <Check className={ICON} />,
  markUnwatched: <EyeOff className={ICON} />,
  markUpToHere: <CheckCheck className={ICON} />,
  removeFromContinue: <CircleX className={ICON} />,
  addToMyList: <BookmarkPlus className={ICON} />,
  removeFromMyList: <BookmarkMinus className={ICON} />,
  addToPlaylist: <ListPlus className={ICON} />,
  addSeasonToPlaylist: <ListVideo className={ICON} />,
  openDetails: <ArrowUpRight className={ICON} />,
  openShow: <Tv className={ICON} />,
};

interface MenuApi {
  /**
   * Opens the menu for [item]. From a right-click it opens at the pointer; from a click (a "⋮" button)
   * or the keyboard's menu key it opens beside the element. Shift + right-click keeps the browser's menu.
   */
  open: (e: React.MouseEvent, item: MediaItem) => void;
}

const MediaMenuContext = createContext<MenuApi | null>(null);
const NO_MENU: MenuApi = { open: () => {} };

export function useMediaMenu(): MenuApi {
  return useContext(MediaMenuContext) ?? NO_MENU;
}

interface OpenState {
  id: number;
  x: number;
  y: number;
  /** Line the menu's right edge up with x (used for "⋮" buttons). */
  alignRight: boolean;
  /** Opened from the keyboard, so the first item takes focus. A mouse open focuses the menu itself. */
  viaKeyboard: boolean;
  item: MediaItem;
  model: MediaMenuModel;
}

function describe(item: MediaItem): string {
  if (item.type === 'episode') return formatEpisodeCode(item.parentIndex, item.index) || item.title;
  if (item.type === 'season' && item.parentTitle) return `${item.parentTitle} ${item.title}`;
  return item.title;
}

export function MediaMenuProvider({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { playMedia, bumpDataVersion } = usePlayer();
  const [menu, setMenu] = useState<OpenState | null>(null);
  const [playlist, setPlaylist] = useState<{ items: MediaItem[]; label?: string } | null>(null);
  const [toast, setToast] = useState('');
  const counter = useRef(0);
  const returnFocus = useRef<HTMLElement | null>(null);

  const close = useCallback((restoreFocus: boolean) => {
    setMenu(null);
    if (restoreFocus) returnFocus.current?.focus?.();
  }, []);

  // A new page closes any open menu.
  useEffect(() => setMenu(null), [location.key]);

  const open = useCallback(
    (e: React.MouseEvent, item: MediaItem) => {
      if (e.type === 'contextmenu' && e.shiftKey) return;
      e.preventDefault();
      e.stopPropagation();
      const fromButton = e.type !== 'contextmenu';
      // Enter or Space on a button reports detail 0; the keyboard's menu key reports a 0,0 position.
      const viaKeyboard = fromButton ? e.detail === 0 : e.clientX === 0 && e.clientY === 0;
      let x = e.clientX;
      let y = e.clientY;
      let alignRight = false;
      if (fromButton || (x === 0 && y === 0)) {
        const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
        if (fromButton) {
          x = r.right;
          y = r.bottom + 4;
          alignRight = true;
        } else {
          x = r.left + 16;
          y = r.top + 16;
        }
      }
      returnFocus.current = document.activeElement as HTMLElement | null;
      counter.current += 1;
      setMenu({ id: counter.current, x, y, alignRight, viaKeyboard, item, model: buildMediaMenu(item, location.pathname) });
    },
    [location.pathname]
  );

  // Continue Watching rows don't carry image paths; fetch the full item when an action needs them.
  const fullItem = async (item: MediaItem) =>
    item.thumbPath !== undefined ? item : (await apiFetch<{ item: MediaItem }>(`/api/media/${item.ratingKey}`)).item;

  const changed = (message: string) => {
    setToast(message);
    bumpDataVersion();
  };

  const run = async (id: MenuActionId, item: MediaItem) => {
    close(false);
    try {
      switch (id) {
        case 'play':
        case 'resume':
          playMedia({ ratingKey: item.ratingKey });
          break;
        case 'playFromStart':
          playMedia({ ratingKey: item.ratingKey, startFromBeginning: true });
          break;
        case 'playNextEpisode': {
          const d = await apiFetch<{
            nextEpisode: MediaItem | null;
            seasons: MediaItem[];
            episodesBySeason: Record<string, MediaItem[]>;
          }>(`/api/shows/${item.ratingKey}`);
          const firstSeason = d.seasons.find((s) => (s.index ?? 0) > 0) || d.seasons[0];
          const target = d.nextEpisode || (firstSeason ? d.episodesBySeason[firstSeason.ratingKey]?.[0] : undefined);
          if (target) playMedia({ ratingKey: target.ratingKey });
          else setToast('No episodes to play.');
          break;
        }
        case 'playSeason': {
          const { episodes } = await apiFetch<{ episodes: MediaItem[] }>(`/api/seasons/${item.ratingKey}/episodes`);
          const target = episodes.find((ep) => !ep.watchState?.watched) || episodes[0];
          if (target) playMedia({ ratingKey: target.ratingKey });
          else setToast('No episodes to play.');
          break;
        }
        case 'markWatched':
        case 'markUnwatched': {
          const watched = id === 'markWatched';
          await setWatched(item, watched);
          changed(`${describe(item)} marked ${watched ? 'watched' : 'unwatched'}`);
          break;
        }
        case 'markUpToHere':
          if (!item.grandparentRatingKey) break;
          await markWatchedUpTo(item.grandparentRatingKey, item.ratingKey);
          changed(`Watched through ${describe(item)}`);
          break;
        case 'removeFromContinue':
          await removeFromContinue(item.ratingKey);
          changed('Removed from Continue Watching');
          break;
        case 'addToMyList':
          await setInWatchlist(await fullItem(item), true);
          changed('Added to My List');
          break;
        case 'removeFromMyList':
          await setInWatchlist(item, false);
          changed('Removed from My List');
          break;
        case 'addToPlaylist':
          setPlaylist({ items: [await fullItem(item)] });
          break;
        case 'addSeasonToPlaylist': {
          const { episodes } = await apiFetch<{ episodes: MediaItem[] }>(`/api/seasons/${item.ratingKey}/episodes`);
          if (episodes.length === 0) setToast('This season has no episodes.');
          else setPlaylist({ items: episodes, label: `${describe(item)} (${episodes.length} episodes)` });
          break;
        }
        case 'openDetails':
          navigate(detailPath(item));
          break;
        case 'openShow':
          navigate(showPath(item));
          break;
      }
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'That didn’t work. Try again.');
    }
  };

  const api = useMemo(() => ({ open }), [open]);

  return (
    <MediaMenuContext.Provider value={api}>
      {children}
      {menu && (
        <MenuPanel
          key={menu.id}
          state={menu}
          onSelect={(id) => run(id, menu.item)}
          onClose={close}
        />
      )}
      {playlist && <PlaylistModal items={playlist.items} label={playlist.label} onClose={() => setPlaylist(null)} />}
      {toast && <Toast message={toast} onDone={() => setToast('')} />}
    </MediaMenuContext.Provider>
  );
}

function MenuPanel({
  state,
  onSelect,
  onClose,
}: {
  state: OpenState;
  onSelect: (id: MenuActionId) => void;
  onClose: (restoreFocus: boolean) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  // Measure, then keep the whole menu on screen: flip above the pointer if it would run off the bottom.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pad = 8;
    const { width, height } = el.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    let left = state.alignRight ? state.x - width : state.x;
    if (left + width > vw - pad) left = state.alignRight ? vw - width - pad : state.x - width;
    left = Math.min(Math.max(pad, left), Math.max(pad, vw - width - pad));
    let top = state.y;
    if (top + height > vh - pad) top = state.y - height >= pad ? state.y - height : vh - height - pad;
    top = Math.max(pad, top);
    setPos({ left, top });
  }, [state]);

  // Focus only once the menu is visible; the browser ignores focus() on a hidden element.
  useEffect(() => {
    const el = ref.current;
    if (!pos || !el) return;
    const first = state.viaKeyboard ? el.querySelector<HTMLButtonElement>('[role="menuitem"]') : null;
    (first ?? el).focus({ preventScroll: true });
  }, [pos, state.viaKeyboard]);

  // Close on a press outside, Escape, scrolling the page, resizing, or leaving the window.
  useEffect(() => {
    const outside = (e: Event) => {
      if (!ref.current?.contains(e.target as Node)) onClose(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose(true);
      }
    };
    const dismiss = () => onClose(false);
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', outside, true);
    document.addEventListener('keydown', key);
    window.addEventListener('resize', dismiss);
    window.addEventListener('blur', dismiss);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', outside, true);
      document.removeEventListener('keydown', key);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('blur', dismiss);
    };
  }, [onClose]);

  const move = (e: React.KeyboardEvent) => {
    const items = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') || []);
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    let next = -1;
    if (e.key === 'ArrowDown') next = (at + 1) % items.length;
    else if (e.key === 'ArrowUp') next = at < 0 ? items.length - 1 : (at - 1 + items.length) % items.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = items.length - 1;
    else if (e.key === 'Tab') {
      e.preventDefault();
      onClose(true);
      return;
    }
    if (next >= 0) {
      e.preventDefault();
      items[next].focus();
    }
  };

  const { model } = state;
  return (
    <div
      ref={ref}
      role="menu"
      aria-label={`${model.title} actions`}
      tabIndex={-1}
      onKeyDown={move}
      onContextMenu={(e) => e.preventDefault()}
      style={{ left: pos?.left ?? state.x, top: pos?.top ?? state.y, visibility: pos ? 'visible' : 'hidden' }}
      className="fixed z-[60] w-64 max-h-[calc(100vh-16px)] overflow-y-auto outline-none rounded-xl bg-[#1a1f2b] border border-white/10 shadow-2xl shadow-black/60 py-1.5 text-sm"
    >
      <div className="px-3.5 pt-1 pb-2">
        <div className="font-semibold text-white truncate">{model.title}</div>
        {model.subtitle && <div className="text-xs text-zinc-400 truncate">{model.subtitle}</div>}
      </div>
      {model.groups.map((group, g) => (
        <div key={g} role="group">
          <div role="separator" className="my-1 h-px bg-white/[0.07]" />
          {group.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="menuitem"
              tabIndex={-1}
              onClick={() => onSelect(entry.id)}
              onMouseEnter={(e) => e.currentTarget.focus({ preventScroll: true })}
              className="w-full flex items-center gap-2.5 px-3.5 py-2 text-left text-zinc-200 hover:bg-white/[0.07] focus:bg-white/[0.07] focus:text-white focus:outline-none"
            >
              {ICONS[entry.id]}
              <span className="flex-1 truncate">{entry.label}</span>
              {entry.hint && <span className="text-xs text-zinc-500">{entry.hint}</span>}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
