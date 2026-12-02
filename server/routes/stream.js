import express from 'express';
import { Readable } from 'node:stream';
import { requireAuth } from '../auth.js';
import {
  QUALITY_PRESETS,
  buildHlsStartUrl,
  buildPlexUrl,
  generateSessionId,
  getPlexConfig,
  normalizeMediaItem,
  plexFetchJson,
  plexHeaders,
  selectPlexPartStreams,
  srtToVtt,
  stopPlexTranscodeSession,
} from '../plex.js';

const router = express.Router();
// Media URLs (/hls, /direct) are authorized by their random session id so that
// players that don't send cookies (iOS native HLS) still work. Everything else needs a login.

// Track active HLS sessions in memory so sub-playlist & segment URLs map cleanly to Plex
const activeSessions = new Map();
const SESSION_MAX_AGE_MS = 6 * 60 * 60 * 1000;

setInterval(() => {
  const now = Date.now();
  for (const [id, info] of activeSessions.entries()) {
    if (now - info.lastAccess > SESSION_MAX_AGE_MS) {
      activeSessions.delete(id);
      stopPlexTranscodeSession(id);
    }
  }
}, 15 * 60 * 1000).unref();

// 1. Proxied & resized Plex artwork (keeps X-Plex-Token off client devices!)
router.get('/image', requireAuth, async (req, res) => {
  const imgPath = String(req.query.path || '');
  if (!imgPath || !imgPath.startsWith('/')) {
    return res.status(400).end();
  }

  const width = Math.min(1920, Math.max(60, Number(req.query.w) || 400));
  const height = Math.min(1080, Math.max(60, Number(req.query.h) || 600));
  const cfg = getPlexConfig();
  if (!cfg.token) return res.status(503).end();

  const targetUrl = buildPlexUrl(cfg.baseUrl, '/photo/:/transcode', {
    width,
    height,
    minSize: 1,
    upscale: 1,
    url: imgPath,
    'X-Plex-Token': cfg.token,
  });

  try {
    const upstream = await fetch(targetUrl, {
      headers: plexHeaders(cfg.token, { Accept: 'image/*' }),
    });
    if (!upstream.ok) {
      return res.status(upstream.status).end();
    }
    res.setHeader('Content-Type', upstream.headers.get('content-type') || 'image/jpeg');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    const buf = Buffer.from(await upstream.arrayBuffer());
    return res.send(buf);
  } catch {
    return res.status(502).end();
  }
});

// 2. Create a playback session (Direct Play or HLS Transcode/DirectStream)
router.post('/session', requireAuth, async (req, res) => {
  const {
    ratingKey,
    quality = 'original',
    audioStreamId = null,
    subtitleStreamId = null,
    forceTranscode = false,
    offsetSec = 0,
    platform = 'Chrome',
  } = req.body || {};

  if (!ratingKey) {
    return res.status(400).json({ error: 'ratingKey is required.' });
  }

  try {
    const data = await plexFetchJson(`/library/metadata/${ratingKey}`, {
      params: { includeChapters: 1, includeMarkers: 1 },
    });
    const raw = data?.MediaContainer?.Metadata?.[0];
    if (!raw) return res.status(404).json({ error: 'Media not found.' });

    const item = normalizeMediaItem(raw);
    const media = item.media;
    if (!media || !media.partKey) {
      return res.status(400).json({ error: 'No playable media file found on Plex.' });
    }

    // Check selected subtitle track: if text-based, serve via WebVTT <track>; if image-based (PGS/VOBSUB), burn via HLS
    const selectedSub = subtitleStreamId
      ? media.subtitleStreams.find((s) => String(s.id) === String(subtitleStreamId))
      : null;
    const burnSubtitles = Boolean(selectedSub && !selectedSub.isText);

    const selectedAudio = audioStreamId
      ? media.audioStreams.find((a) => String(a.id) === String(audioStreamId))
      : media.audioStreams.find((a) => a.selected) || media.audioStreams[0] || null;
    const isDefaultAudio = !selectedAudio || selectedAudio.selected || media.audioStreams.length <= 1;

    const canDirectPlay =
      !forceTranscode &&
      quality === 'original' &&
      media.directPlayCompatible &&
      !burnSubtitles &&
      isDefaultAudio;

    const subtitleTracks = media.subtitleStreams.map((s) => ({
      ...s,
      vttUrl: s.isText && s.key ? `/api/stream/subtitle/${s.id}.vtt?key=${encodeURIComponent(s.key)}` : null,
    }));

    if (canDirectPlay) {
      const cfgDirect = getPlexConfig();
      const directId = generateSessionId();
      activeSessions.set(directId, {
        sessionId: directId,
        direct: true,
        ratingKey: String(ratingKey),
        partKey: media.partKey,
        baseUrl: cfgDirect.baseUrl,
        token: cfgDirect.token,
        createdAt: Date.now(),
        lastAccess: Date.now(),
      });
      return res.json({
        mode: 'direct',
        sessionId: directId,
        streamUrl: `/api/stream/direct/${directId}`,
        item,
        audioStreams: media.audioStreams,
        subtitleStreams: subtitleTracks,
        activeAudioStreamId: selectedAudio?.id ?? null,
        activeSubtitleStreamId: selectedSub?.id ?? null,
        burnSubtitles: false,
        qualities: Object.entries(QUALITY_PRESETS).map(([id, p]) => ({ id, label: p.label })),
      });
    }

    // Tell Plex which audio/subtitle stream to use for this part before starting HLS
    await selectPlexPartStreams(media.partId, {
      audioStreamId: selectedAudio?.id ?? null,
      subtitleStreamId: burnSubtitles ? selectedSub.id : 0,
    });

    const cfg = getPlexConfig();
    const sessionId = generateSessionId();
    const startUrl = buildHlsStartUrl({
      baseUrl: cfg.baseUrl,
      token: cfg.token,
      ratingKey,
      sessionId,
      quality,
      offsetSec: 0, // Always start HLS timeline at 0 and seek in player for accurate scrubbing & resume!
      burnSubtitles,
      platform,
    });

    // Newer Plex servers refuse start.m3u8 unless a decision was requested first
    // for the same session ("session lacking decision for transcode").
    const decisionUrl = startUrl.replace(
      '/video/:/transcode/universal/start.m3u8',
      '/video/:/transcode/universal/decision'
    );
    const decision = await fetch(decisionUrl, {
      headers: plexHeaders(cfg.token, { 'X-Plex-Session-Identifier': sessionId }),
    });
    if (!decision.ok) {
      return res.status(502).json({ error: `Plex could not prepare this video (HTTP ${decision.status}).` });
    }

    activeSessions.set(sessionId, {
      sessionId,
      ratingKey: String(ratingKey),
      startUrl,
      baseUrl: cfg.baseUrl,
      token: cfg.token,
      createdAt: Date.now(),
      lastAccess: Date.now(),
      offsetSec: Number(offsetSec) || 0,
    });

    return res.json({
      mode: 'hls',
      sessionId,
      streamUrl: `/api/stream/hls/${sessionId}/master.m3u8`,
      item,
      audioStreams: media.audioStreams,
      subtitleStreams: subtitleTracks,
      activeAudioStreamId: selectedAudio?.id ?? null,
      activeSubtitleStreamId: selectedSub?.id ?? null,
      burnSubtitles,
      qualities: Object.entries(QUALITY_PRESETS).map(([id, p]) => ({ id, label: p.label })),
    });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

// Keep-alive while playing (or paused) so Plex doesn't reap the transcode session.
router.post('/session/:sessionId/ping', requireAuth, async (req, res) => {
  const session = activeSessions.get(req.params.sessionId);
  if (!session) return res.status(404).json({ error: 'Session expired.' });
  session.lastAccess = Date.now();
  try {
    await plexFetchJson('/video/:/transcode/universal/ping', {
      params: { session: session.sessionId },
      headers: { 'X-Plex-Session-Identifier': session.sessionId },
      timeoutMs: 5000,
    });
  } catch {
    // Older/newer servers may not expose ping; segment requests also keep it alive.
  }
  return res.json({ ok: true });
});

// 3. Stop active HLS transcode session cleanly
router.delete('/session/:sessionId', requireAuth, async (req, res) => {
  const { sessionId } = req.params;
  activeSessions.delete(sessionId);
  await stopPlexTranscodeSession(sessionId);
  return res.json({ ok: true });
});

// 4. Direct Play proxy with full HTTP Range support
router.get('/direct/:sessionId', async (req, res) => {
  const session = activeSessions.get(req.params.sessionId);
  if (!session || !session.direct) return res.status(404).end();
  session.lastAccess = Date.now();
  try {
    const cfg = { baseUrl: session.baseUrl, token: session.token };
    const url = buildPlexUrl(cfg.baseUrl, session.partKey, { 'X-Plex-Token': cfg.token });
    const reqHeaders = plexHeaders(cfg.token, { Accept: '*/*' });
    if (req.headers.range) {
      reqHeaders.Range = req.headers.range;
    }

    const upstream = await fetch(url, { headers: reqHeaders });
    if (!upstream.ok && upstream.status !== 206) {
      return res.status(upstream.status).end();
    }

    res.status(upstream.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const val = upstream.headers.get(h);
      if (val) res.setHeader(h, val);
    }

    if (!upstream.body) return res.end();
    const nodeStream = Readable.fromWeb(upstream.body);
    req.on('close', () => nodeStream.destroy());
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) res.status(502).end();
  }
});

// 5. HLS Master Playlist & Sub-playlist / Segment Proxy
router.get('/hls/:sessionId/master.m3u8', async (req, res) => {
  const session = activeSessions.get(req.params.sessionId);
  if (!session) return res.status(404).send('Playback session expired.');
  session.lastAccess = Date.now();

  try {
    const upstream = await fetch(session.startUrl, {
      headers: plexHeaders(session.token, { Accept: '*/*' }),
    });
    if (!upstream.ok) {
      return res.status(upstream.status).send(`Plex transcoder returned HTTP ${upstream.status}`);
    }

    const manifest = await upstream.text();
    const rewritten = rewriteHlsManifest(
      manifest,
      session.startUrl,
      session.sessionId,
      session.baseUrl
    );
    res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(rewritten);
  } catch (err) {
    return res.status(502).send(err.message || 'Failed to load HLS master playlist.');
  }
});

router.get('/hls/:sessionId/proxy', async (req, res) => {
  const session = activeSessions.get(req.params.sessionId);
  if (!session) return res.status(404).send('Playback session expired.');
  session.lastAccess = Date.now();

  const targetPath = String(req.query.u || '');
  if (!targetPath) return res.status(400).send('Missing target path.');

  const resolvedUrl = resolvePlexProxyTarget(targetPath, session.baseUrl, session.token);
  if (!resolvedUrl) return res.status(400).send('Invalid proxy target.');

  try {
    const reqHeaders = plexHeaders(session.token, { Accept: '*/*' });
    if (req.headers.range) reqHeaders.Range = req.headers.range;

    const upstream = await fetch(resolvedUrl, { headers: reqHeaders });
    if (!upstream.ok && upstream.status !== 206) {
      return res.status(upstream.status).end();
    }

    const contentType = upstream.headers.get('content-type') || '';
    const isPlaylist =
      targetPath.includes('.m3u8') ||
      contentType.includes('mpegurl') ||
      contentType.includes('x-mpegURL');

    if (isPlaylist) {
      const text = await upstream.text();
      const rewritten = rewriteHlsManifest(text, resolvedUrl, session.sessionId, session.baseUrl);
      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Cache-Control', 'no-store');
      return res.send(rewritten);
    }

    res.status(upstream.status);
    for (const h of ['content-type', 'content-length', 'content-range', 'accept-ranges']) {
      const val = upstream.headers.get(h);
      if (val) res.setHeader(h, val);
    }
    res.setHeader('Cache-Control', 'private, max-age=3600');

    if (!upstream.body) return res.end();
    const nodeStream = Readable.fromWeb(upstream.body);
    req.on('close', () => nodeStream.destroy());
    nodeStream.pipe(res);
  } catch {
    if (!res.headersSent) res.status(502).end();
  }
});

// 6. Subtitle SRT/ASS -> WebVTT endpoint
router.get('/subtitle/:streamId.vtt', requireAuth, async (req, res) => {
  const key = String(req.query.key || '');
  if (!key || !key.startsWith('/')) {
    return res.status(400).send('WEBVTT\n\n');
  }
  const cfg = getPlexConfig();
  if (!cfg.token) return res.status(503).end();

  try {
    const url = buildPlexUrl(cfg.baseUrl, key, { 'X-Plex-Token': cfg.token });
    const upstream = await fetch(url, {
      headers: plexHeaders(cfg.token, { Accept: '*/*' }),
    });
    if (!upstream.ok) return res.status(upstream.status).end();

    const raw = await upstream.text();
    const vtt = srtToVtt(raw);
    res.setHeader('Content-Type', 'text/vtt; charset=utf-8');
    res.setHeader('Cache-Control', 'private, max-age=86400');
    return res.send(vtt);
  } catch {
    return res.status(502).send('WEBVTT\n\n');
  }
});

function resolvePlexProxyTarget(targetPath, baseUrl, token) {
  try {
    const base = new URL(baseUrl);
    const resolved = new URL(targetPath, base);
    // Restrict proxy strictly to the configured Plex origin (prevent SSRF)
    if (resolved.origin !== base.origin) {
      return null;
    }
    if (!resolved.searchParams.has('X-Plex-Token')) {
      resolved.searchParams.set('X-Plex-Token', token);
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

export function rewriteHlsManifest(manifestText, currentUrl, sessionId, plexBaseUrl) {
  const current = new URL(currentUrl);
  const plexOrigin = new URL(plexBaseUrl).origin;

  const toProxyUrl = (rawRef) => {
    try {
      const abs = new URL(rawRef, current);
      if (abs.origin !== plexOrigin) return rawRef;
      // Strip token from proxied path so token never appears in client URLs
      abs.searchParams.delete('X-Plex-Token');
      const rel = `${abs.pathname}${abs.search}`;
      return `/api/stream/hls/${sessionId}/proxy?u=${encodeURIComponent(rel)}`;
    } catch {
      return rawRef;
    }
  };

  return manifestText
    .split(/\r?\n/)
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (trimmed.startsWith('#')) {
        // Rewrite URI="..." attributes inside tags like #EXT-X-MAP or #EXT-X-MEDIA
        return line.replace(/URI="([^"]+)"/g, (_match, uri) => `URI="${toProxyUrl(uri)}"`);
      }
      return toProxyUrl(trimmed);
    })
    .join('\n');
}

export default router;
