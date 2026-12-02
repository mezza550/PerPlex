export interface User {
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarEmoji: string;
  role: 'admin' | 'member';
  hasPin: boolean;
  defaultQuality: 'original' | '1080p' | '720p' | '480p';
  autoplayNext: boolean;
  subtitleLang: string;
  audioLang: string;
  createdAt?: number;
}

export interface ProfileSummary {
  id: number;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarEmoji: string;
  role: 'admin' | 'member';
  hasPin: boolean;
}

export interface WatchState {
  positionMs: number;
  durationMs: number;
  watched: boolean;
  progress: number;
  watchedAt: number | null;
  playCount: number;
}

export interface AudioStream {
  id: number;
  codec: string;
  channels: number;
  language: string;
  languageCode: string;
  title: string;
  displayTitle: string;
  selected: boolean;
}

export interface SubtitleStream {
  id: number;
  codec: string;
  language: string;
  languageCode: string;
  title: string;
  displayTitle: string;
  forced: boolean;
  selected: boolean;
  key: string;
  isText: boolean;
  vttUrl?: string | null;
}

export interface MediaMarker {
  type: 'intro' | 'credits' | string;
  startMs: number;
  endMs: number;
}

export interface MediaItem {
  ratingKey: string;
  key?: string;
  type: 'movie' | 'show' | 'season' | 'episode' | string;
  title: string;
  originalTitle?: string;
  tagline?: string;
  summary?: string;
  year?: number | null;
  originallyAvailableAt?: string;
  contentRating?: string;
  rating?: number | null;
  studio?: string;
  durationMs: number;
  addedAt?: number | null;
  index?: number | null;
  parentIndex?: number | null;
  parentRatingKey?: string | null;
  parentTitle?: string;
  grandparentRatingKey?: string | null;
  grandparentTitle?: string;
  leafCount?: number | null;
  childCount?: number | null;
  totalEpisodeCount?: number;
  watchedEpisodeCount?: number;
  thumbPath?: string;
  artPath?: string;
  thumb: string;
  art: string;
  parentThumb?: string;
  grandparentThumb?: string;
  genres?: string[];
  directors?: string[];
  writers?: string[];
  cast?: { name: string; role: string; thumb: string }[];
  media?: {
    id: number;
    container: string;
    videoCodec: string;
    audioCodec: string;
    audioChannels: number;
    videoResolution: string;
    bitrate: number;
    width: number;
    height: number;
    partId: number | null;
    partKey: string;
    fileSize: number;
    directPlayCompatible: boolean;
    audioStreams: AudioStream[];
    subtitleStreams: SubtitleStream[];
  } | null;
  markers?: MediaMarker[];
  watchState?: WatchState;
  inWatchlist?: boolean;
}

export interface LibrarySection {
  key: string;
  title: string;
  type: 'movie' | 'show';
  art?: string;
}

export interface PlaylistSummary {
  id: number;
  name: string;
  description: string;
  itemCount: number;
  coverThumb: string;
  createdAt: number;
  updatedAt: number;
}

export interface PlaylistItem {
  id: number;
  ratingKey: string;
  mediaType: 'movie' | 'episode';
  title: string;
  subtitle: string;
  showRatingKey: string | null;
  seasonNumber: number | null;
  episodeNumber: number | null;
  thumb: string;
  durationMs: number;
  position: number;
  addedAt: number;
  watchState: WatchState;
}

export interface PlaylistDetail {
  id: number;
  name: string;
  description: string;
  createdAt: number;
  updatedAt: number;
  items: PlaylistItem[];
}

export interface StreamSessionResponse {
  mode: 'direct' | 'hls';
  sessionId: string | null;
  streamUrl: string;
  item: MediaItem;
  audioStreams: AudioStream[];
  subtitleStreams: SubtitleStream[];
  activeAudioStreamId: number | null;
  activeSubtitleStreamId: number | null;
  burnSubtitles: boolean;
  qualities: { id: string; label: string }[];
}

export interface HistoryItem {
  ratingKey: string;
  mediaType: 'movie' | 'episode';
  showRatingKey: string | null;
  seasonRatingKey: string | null;
  title: string;
  showTitle: string;
  seasonNumber: number | null;
  episodeNumber: number | null;
  year: number | null;
  thumb: string;
  positionMs: number;
  durationMs: number;
  watched: boolean;
  watchedAt: number;
  playCount: number;
}
