export function formatDuration(ms?: number | null): string {
  if (!ms || ms <= 0) return '';
  const totalMinutes = Math.round(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  if (hours > 0) {
    return `${hours}h ${mins}m`;
  }
  return `${mins}m`;
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
  const s = Math.floor(seconds);
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatTimeLeft(positionMs: number, durationMs: number): string {
  const leftMs = Math.max(0, durationMs - positionMs);
  const mins = Math.ceil(leftMs / 60000);
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return `${h}h ${m}m left`;
  }
  return `${mins}m left`;
}

export function formatEpisodeCode(season?: number | null, episode?: number | null): string {
  if (season == null && episode == null) return '';
  const s = season != null ? `S${String(season).padStart(2, '0')}` : '';
  const e = episode != null ? `E${String(episode).padStart(2, '0')}` : '';
  return `${s}${e}`;
}

export function formatRelativeDate(ts?: number | null): string {
  if (!ts) return '';
  const diffMs = Date.now() - ts;
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return 'Just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: days > 300 ? 'numeric' : undefined,
  });
}

export const AVATAR_COLORS = [
  '#e5a00d',
  '#ec4899',
  '#3b82f6',
  '#10b981',
  '#8b5cf6',
  '#ef4444',
  '#06b6d4',
  '#f97316',
];

export const AVATAR_EMOJIS = ['🎬', '🍿', '🎥', '🌟', '🦊', '🐱', '🐶', '🎧', '🚀', '🌙', '☕', '💜'];
