import crypto from 'node:crypto';
import { getSetting } from './db.js';

const CLIENT_IDENTIFIER = 'perplex-pwa-server-v1';
const CLIENT_PRODUCT = 'PerPlex';
const CLIENT_VERSION = '1.0.0';

export const QUALITY_PRESETS = {
  original: { label: 'Original (Direct)', resolution: null, bitrate: null, videoQuality: 100 },
  '1080p': { label: '1080p HD (12 Mbps)', resolution: '1920x1080', bitrate: 12000, videoQuality: 100 },
  '720p': { label: '720p HD (4 Mbps)', resolution: '1280x720', bitrate: 4000, videoQuality: 75 },
  '480p': { label: '480p SD (1.5 Mbps)', resolution: '854x480', bitrate: 1500, videoQuality: 60 },
};

export function normalizePlexUrl(raw) {
  let url = String(raw || '').trim();
  if (!url) url = 'http://127.0.0.1:32400';
  if (!/^https?:\/\//i.test(url)) {
    url = `http://${url}`;
  }
  return url.replace(/\/+$/, '');
}

// True when a Plex URL points at this machine (127.x.x.x, localhost, or ::1).
export function isLoopbackUrl(raw) {
  try {
    const host = new URL(normalizePlexUrl(raw)).hostname.toLowerCase();
    return host === 'localhost' || host === '[::1]' || /^127\.\d+\.\d+\.\d+$/.test(host);
  } catch {
    return false;
  }
}

export function getPlexConfig() {
  return {
    baseUrl: normalizePlexUrl(getSetting('plex_url', 'http://127.0.0.1:32400')),
    token: getSetting('plex_token', '').trim(),
  };
}

export function plexHeaders(token, extra = {}) {
  return {
    Accept: 'application/json',
    'X-Plex-Token': token,
    'X-Plex-Product': CLIENT_PRODUCT,
    'X-Plex-Version': CLIENT_VERSION,
    'X-Plex-Client-Identifier': CLIENT_IDENTIFIER,
    'X-Plex-Platform': 'Web',
    'X-Plex-Device': 'PerPlex',
    ...extra,
  };
}

export async function plexFetchJson(endpoint, opts = {}) {
  const cfg = opts.config || getPlexConfig();
  if (!cfg.token) {
    const err = new Error('Plex token is not configured.');
    err.status = 503;
    throw err;
  }

  const url = buildPlexUrl(cfg.baseUrl, endpoint, opts.params);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts.timeoutMs || 15000);

  try {
    const response = await fetch(url, {
      method: opts.method || 'GET',
      headers: plexHeaders(cfg.token, opts.headers),
      signal: controller.signal,
    });

    if (!response.ok) {
      const err = new Error(
        response.status === 401
          ? 'Plex rejected the token (HTTP 401).'
          : `Plex returned HTTP ${response.status}`
      );
      err.status = response.status === 401 ? 401 : 502;
      throw err;
    }

    const contentType = response.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
      return await response.json();
    }
    return await response.text();
  } catch (err) {
    if (err.name === 'AbortError') {
      const timeoutErr = new Error('Timed out connecting to Plex Media Server.');
      timeoutErr.status = 504;
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timeout);
  }
}

export function buildPlexUrl(baseUrl, endpoint, params = {}) {
  const cleanBase = normalizePlexUrl(baseUrl);
  const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
  const url = new URL(`${cleanBase}${cleanEndpoint}`);
  for (const [k, v] of Object.entries(params || {})) {
    if (v !== undefined && v !== null && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  return url.toString();
}

export async function testPlexConnection(baseUrl, token) {
  const config = { baseUrl: normalizePlexUrl(baseUrl), token: String(token || '').trim() };
  const [root, sectionsData] = await Promise.all([
    plexFetchJson('/', { config, timeoutMs: 10000 }),
    plexFetchJson('/library/sections', { config, timeoutMs: 10000 }),
  ]);

  const container = root?.MediaContainer || {};
  const sections = (sectionsData?.MediaContainer?.Directory || [])
    .filter((d) => d.type === 'movie' || d.type === 'show')
    .map((d) => ({
      key: String(d.key),
      title: d.title,
      type: d.type,
    }));

  return {
    serverName: container.friendlyName || 'Plex Media Server',
    version: container.version || '',
    platform: container.platform || '',
    machineIdentifier: container.machineIdentifier || '',
    libraries: sections,
  };
}

export function proxyImageUrl(plexPath, width = 400, height = 600) {
  if (!plexPath) return '';
  const params = new URLSearchParams({
    path: plexPath,
    w: String(width),
    h: String(height),
  });
  return `/api/stream/image?${params.toString()}`;
}

export function normalizeMediaItem(raw) {
  if (!raw) return null;
  const type = raw.type || '';
  const ratingKey = String(raw.ratingKey || '');
  const media = Array.isArray(raw.Media) ? raw.Media[0] : null;
  const part = media && Array.isArray(media.Part) ? media.Part[0] : null;
  const streams = Array.isArray(part?.Stream) ? part.Stream : [];

  const videoStreams = streams
    .filter((s) => s.streamType === 1)
    .map((s) => ({
      id: s.id,
      codec: s.codec || '',
      width: s.width || media?.width || 0,
      height: s.height || media?.height || 0,
      bitrate: s.bitrate || media?.bitrate || 0,
      displayTitle: s.displayTitle || `${media?.videoResolution || ''} ${s.codec || ''}`.trim(),
    }));

  const audioStreams = streams
    .filter((s) => s.streamType === 2)
    .map((s) => ({
      id: s.id,
      codec: s.codec || '',
      channels: s.channels || 2,
      language: s.language || 'Unknown',
      languageCode: s.languageCode || '',
      title: s.title || '',
      displayTitle: s.extendedDisplayTitle || s.displayTitle || s.language || 'Audio',
      selected: Boolean(s.selected),
    }));

  const subtitleStreams = streams
    .filter((s) => s.streamType === 3)
    .map((s) => {
      const codec = (s.codec || '').toLowerCase();
      const isText = ['srt', 'subrip', 'vtt', 'webvtt', 'ass', 'ssa', 'mov_text', 'tx3g'].includes(codec);
      return {
        id: s.id,
        codec,
        language: s.language || 'Unknown',
        languageCode: s.languageCode || '',
        title: s.title || '',
        displayTitle: s.extendedDisplayTitle || s.displayTitle || s.language || 'Subtitles',
        forced: Boolean(s.forced),
        selected: Boolean(s.selected),
        key: s.key || '',
        isText,
      };
    });

  const markers = Array.isArray(raw.Marker)
    ? raw.Marker.map((m) => ({
        type: m.type, // 'intro' | 'credits'
        startMs: m.startTimeOffset || 0,
        endMs: m.endTimeOffset || 0,
      }))
    : [];

  const chapters = Array.isArray(raw.Chapter)
    ? raw.Chapter.map((c) => ({
        id: c.id,
        title: c.tag || `Chapter ${c.index || ''}`,
        startMs: c.startTimeOffset || 0,
        endMs: c.endTimeOffset || 0,
        thumb: c.thumb ? proxyImageUrl(c.thumb, 320, 180) : '',
      }))
    : [];

  const thumbPath = raw.thumb || '';
  const artPath = raw.art || raw.grandparentArt || '';
  const parentThumbPath = raw.parentThumb || '';
  const grandparentThumbPath = raw.grandparentThumb || '';

  return {
    ratingKey,
    key: raw.key || '',
    type,
    title: raw.title || 'Untitled',
    originalTitle: raw.originalTitle || '',
    tagline: raw.tagline || '',
    summary: raw.summary || '',
    year: raw.year || null,
    originallyAvailableAt: raw.originallyAvailableAt || '',
    contentRating: raw.contentRating || '',
    rating: raw.audienceRating || raw.rating || null,
    studio: raw.studio || '',
    durationMs: raw.duration || media?.duration || 0,
    addedAt: raw.addedAt ? raw.addedAt * 1000 : null,
    // Hierarchy for TV
    index: raw.index ?? null,
    parentIndex: raw.parentIndex ?? null,
    parentRatingKey: raw.parentRatingKey ? String(raw.parentRatingKey) : null,
    parentTitle: raw.parentTitle || '',
    grandparentRatingKey: raw.grandparentRatingKey ? String(raw.grandparentRatingKey) : null,
    grandparentTitle: raw.grandparentTitle || '',
    leafCount: raw.leafCount ?? null,
    childCount: raw.childCount ?? null,
    // Artwork
    thumbPath,
    artPath,
    thumb: thumbPath ? proxyImageUrl(thumbPath, type === 'episode' ? 480 : 340, type === 'episode' ? 270 : 510) : '',
    art: artPath ? proxyImageUrl(artPath, 1280, 720) : '',
    parentThumb: parentThumbPath ? proxyImageUrl(parentThumbPath, 340, 510) : '',
    grandparentThumb: grandparentThumbPath ? proxyImageUrl(grandparentThumbPath, 340, 510) : '',
    // Tags
    genres: (raw.Genre || []).map((g) => g.tag).filter(Boolean),
    directors: (raw.Director || []).map((d) => d.tag).filter(Boolean),
    writers: (raw.Writer || []).map((w) => w.tag).filter(Boolean),
    cast: (raw.Role || []).slice(0, 14).map((r) => ({
      name: r.tag,
      role: r.role || '',
      thumb: r.thumb || '',
    })),
    // Playback details
    media: media
      ? {
          id: media.id,
          container: (media.container || '').toLowerCase(),
          videoCodec: (media.videoCodec || '').toLowerCase(),
          audioCodec: (media.audioCodec || '').toLowerCase(),
          audioChannels: media.audioChannels || 2,
          videoResolution: media.videoResolution || '',
          bitrate: media.bitrate || 0,
          width: media.width || 0,
          height: media.height || 0,
          partId: part?.id || null,
          partKey: part?.key || '',
          fileSize: part?.size || 0,
          directPlayCompatible: isBrowserDirectPlayable(media),
          videoStreams,
          audioStreams,
          subtitleStreams,
        }
      : null,
    markers,
    chapters,
  };
}

export function isBrowserDirectPlayable(media) {
  if (!media) return false;
  const container = (media.container || '').toLowerCase();
  const vcodec = (media.videoCodec || '').toLowerCase();
  const acodec = (media.audioCodec || '').toLowerCase();
  const okContainer = container === 'mp4' || container === 'mov' || container === 'm4v';
  const okVideo = vcodec === 'h264' || vcodec === 'avc1';
  const okAudio = acodec === 'aac' || acodec === 'mp3';
  const okChannels = (media.audioChannels || 2) <= 2;
  return okContainer && okVideo && okAudio && okChannels;
}

export function generateSessionId() {
  return `perplex-${crypto.randomBytes(10).toString('hex')}`;
}

export function buildHlsStartUrl({
  baseUrl,
  token,
  ratingKey,
  sessionId,
  quality = 'original',
  offsetSec = 0,
  burnSubtitles = false,
  platform = 'Chrome',
}) {
  const preset = QUALITY_PRESETS[quality] || QUALITY_PRESETS.original;
  const directStream = quality === 'original' && !burnSubtitles;

  const params = {
    hasMDE: '1',
    path: `/library/metadata/${ratingKey}`,
    mediaIndex: '0',
    partIndex: '0',
    protocol: 'hls',
    fastSeek: '1',
    directPlay: '0',
    directStream: directStream ? '1' : '0',
    directStreamAudio: '1',
    copyts: '1',
    autoAdjustQuality: '0',
    location: 'lan',
    subtitles: burnSubtitles ? 'burn' : 'none',
    subtitleSize: '100',
    audioBoost: '100',
    session: sessionId,
    'X-Plex-Session-Identifier': sessionId,
    'X-Plex-Client-Identifier': CLIENT_IDENTIFIER,
    'X-Plex-Product': CLIENT_PRODUCT,
    'X-Plex-Version': CLIENT_VERSION,
    'X-Plex-Platform': platform,
    'X-Plex-Platform-Version': '120.0',
    'X-Plex-Device': 'PerPlex Web',
    'X-Plex-Token': token,
  };

  if (offsetSec > 0) {
    params.offset = String(Math.floor(offsetSec));
  }
  if (preset.resolution) {
    params.videoResolution = preset.resolution;
  }
  if (preset.bitrate) {
    params.maxVideoBitrate = String(preset.bitrate);
  }
  params.videoQuality = String(preset.videoQuality || 100);

  return buildPlexUrl(baseUrl, '/video/:/transcode/universal/start.m3u8', params);
}

export async function selectPlexPartStreams(partId, { audioStreamId, subtitleStreamId }) {
  if (!partId) return;
  const params = { allParts: '1' };
  if (audioStreamId !== undefined && audioStreamId !== null && audioStreamId !== '') {
    params.audioStreamID = String(audioStreamId);
  }
  if (subtitleStreamId !== undefined && subtitleStreamId !== null) {
    params.subtitleStreamID = String(subtitleStreamId);
  }
  try {
    await plexFetchJson(`/library/parts/${partId}`, {
      method: 'PUT',
      params,
      timeoutMs: 8000,
    });
  } catch {
    // Non-fatal if Plex rejects stream selection on read-only or edge cases
  }
}

export async function stopPlexTranscodeSession(sessionId) {
  if (!sessionId) return;
  try {
    await plexFetchJson('/video/:/transcode/universal/stop', {
      params: { session: sessionId },
      timeoutMs: 5000,
    });
  } catch {
    // Session may already be stopped
  }
}

export function srtToVtt(rawText) {
  if (!rawText) return 'WEBVTT\n\n';
  const cleaned = rawText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  if (cleaned.trimStart().startsWith('WEBVTT')) {
    return cleaned;
  }

  // Handle ASS/SSA basic dialogue extraction if needed
  if (cleaned.includes('[Events]') && cleaned.includes('Dialogue:')) {
    const lines = cleaned.split('\n');
    const cues = ['WEBVTT\n'];
    for (const line of lines) {
      if (!line.startsWith('Dialogue:')) continue;
      const parts = line.slice(9).split(',');
      if (parts.length < 10) continue;
      const start = formatAssTime(parts[1].trim());
      const end = formatAssTime(parts[2].trim());
      const text = parts
        .slice(9)
        .join(',')
        .replace(/\{[^}]*\}/g, '')
        .replace(/\\N/g, '\n')
        .replace(/\\n/g, '\n')
        .trim();
      if (start && end && text) {
        cues.push(`${start} --> ${end}\n${text}\n`);
      }
    }
    return cues.join('\n');
  }

  // Standard SRT -> VTT
  const vttBody = cleaned.replace(
    /(\d{2}:\d{2}:\d{2}),(\d{3})\s*-->\s*(\d{2}:\d{2}:\d{2}),(\d{3})/g,
    '$1.$2 --> $3.$4'
  );
  return `WEBVTT\n\n${vttBody}`;
}

function formatAssTime(t) {
  // H:MM:SS.cc -> HH:MM:SS.cc0
  const m = t.match(/^(\d+):(\d{2}):(\d{2})\.(\d{2})$/);
  if (!m) return null;
  const hh = m[1].padStart(2, '0');
  return `${hh}:${m[2]}:${m[3]}.${m[4]}0`;
}
