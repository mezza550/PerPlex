// Security behavior around the Plex token, admin sign-in, and first-run setup.
// Runs the real Express app against an in-memory database and two fake HTTP servers:
// a "Plex" server (the saved address) and an "other" server that must never receive a token.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import { getDb, getSetting, resetDbForTests, setSetting } from '../db.js';
import { hashSecret, isLoopbackRequest, requireLocalSetup } from '../auth.js';
import { isLoopbackUrl } from '../plex.js';
import { rewriteHlsManifest } from '../routes/stream.js';
import { createApp } from '../index.js';

const SAVED_TOKEN = 'saved-token-for-tests';

function startFakeServer(handler) {
  return new Promise((resolve) => {
    const requests = [];
    const server = http.createServer((req, res) => {
      const url = new URL(req.url, 'http://x');
      requests.push({
        path: url.pathname,
        token: req.headers['x-plex-token'] || url.searchParams.get('X-Plex-Token') || '',
      });
      handler(req, res, url);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, requests, url: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

function fakePlexHandler(_req, res, url) {
  res.setHeader('Content-Type', 'application/json');
  if (url.pathname === '/') {
    return res.end(JSON.stringify({ MediaContainer: { friendlyName: 'Test Plex', version: '1' } }));
  }
  if (url.pathname === '/library/sections') {
    return res.end(JSON.stringify({ MediaContainer: { Directory: [{ key: '1', title: 'Movies', type: 'movie' }] } }));
  }
  res.statusCode = 404;
  return res.end('{}');
}

let plex;
let other;
let app;
let base;
let adminCookie;

async function api(path, { method = 'GET', json, cookie } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: {
      ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: json !== undefined ? JSON.stringify(json) : undefined,
  });
  const body = await res.json().catch(() => ({}));
  const setCookie = res.headers.getSetCookie?.()[0]?.split(';')[0] || '';
  return { status: res.status, body, setCookie };
}

before(async () => {
  resetDbForTests(getDb(':memory:'));
  plex = await startFakeServer(fakePlexHandler);
  other = await startFakeServer((_req, res) => res.end('{}'));

  setSetting('plex_url', plex.url);
  setSetting('plex_token', SAVED_TOKEN);
  const insert = getDb().prepare(
    `INSERT INTO users (username, display_name, role, password_hash, pin_hash, has_pin, created_at)
     VALUES (?, ?, ?, ?, NULL, 0, ?)`
  );
  insert.run('admin', 'Admin', 'admin', hashSecret('admin-pass'), Date.now());
  insert.run('kid', 'Kid', 'member', hashSecret('kid-pass'), Date.now());

  await new Promise((resolve) => {
    app = createApp().listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${app.address().port}`;

  const login = await api('/api/auth/login', { method: 'POST', json: { username: 'admin', password: 'admin-pass' } });
  assert.equal(login.status, 200);
  adminCookie = login.setCookie;
});

after(() => {
  app?.close();
  plex?.server.close();
  other?.server.close();
});

describe('profile sign-in', () => {
  test('an admin profile without a PIN cannot sign in with a tap', async () => {
    const r = await api('/api/auth/profile-login', { method: 'POST', json: { userId: 1 } });
    assert.equal(r.status, 401);
    assert.equal(r.setCookie, '');
  });

  test('an admin profile signs in with its password', async () => {
    const r = await api('/api/auth/profile-login', { method: 'POST', json: { userId: 1, password: 'admin-pass' } });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.role, 'admin');
  });

  test('an admin profile rejects a wrong password', async () => {
    const r = await api('/api/auth/profile-login', { method: 'POST', json: { userId: 1, password: 'nope' } });
    assert.equal(r.status, 401);
  });

  test('a member profile without a PIN still signs in with a tap', async () => {
    const r = await api('/api/auth/profile-login', { method: 'POST', json: { userId: 2 } });
    assert.equal(r.status, 200);
    assert.equal(r.body.user.role, 'member');
  });
});

describe('Plex token stays with the saved server', () => {
  test('testing a different address without a token is refused and contacts nothing', async () => {
    const before = other.requests.length;
    const r = await api('/api/setup/test-plex', { method: 'POST', cookie: adminCookie, json: { plexUrl: other.url } });
    assert.equal(r.status, 400);
    assert.equal(other.requests.length, before);
  });

  test('testing the saved address reuses the saved token', async () => {
    const r = await api('/api/setup/test-plex', { method: 'POST', cookie: adminCookie, json: { plexUrl: plex.url } });
    assert.equal(r.status, 200);
    assert.equal(r.body.serverName, 'Test Plex');
    assert.ok(plex.requests.some((q) => q.token === SAVED_TOKEN));
  });

  test('saving a different address without a token is refused and keeps the old settings', async () => {
    const before = other.requests.length;
    const r = await api('/api/setup/plex-settings', { method: 'PUT', cookie: adminCookie, json: { plexUrl: other.url } });
    assert.equal(r.status, 400);
    assert.equal(other.requests.length, before);
    assert.equal(getSetting('plex_url'), plex.url);
    assert.equal(getSetting('plex_token'), SAVED_TOKEN);
  });

  test('the token detected on this PC is only used with an address on this PC', async () => {
    const r = await api('/api/setup/plex-settings', {
      method: 'PUT',
      cookie: adminCookie,
      json: { plexUrl: 'http://192.0.2.10:32400', useDetectedToken: true },
    });
    assert.equal(r.status, 400);
    assert.equal(getSetting('plex_url'), plex.url);
  });

  test('members cannot test or change the Plex connection', async () => {
    const member = await api('/api/auth/profile-login', { method: 'POST', json: { userId: 2 } });
    const test1 = await api('/api/setup/test-plex', { method: 'POST', cookie: member.setCookie, json: { plexUrl: plex.url } });
    const save = await api('/api/setup/plex-settings', { method: 'PUT', cookie: member.setCookie, json: { plexUrl: plex.url } });
    assert.equal(test1.status, 403);
    assert.equal(save.status, 403);
  });

  test('HLS playlists sent to clients never include the token', () => {
    const manifest = `#EXTM3U\n#EXT-X-MAP:URI="/video/init.mp4?X-Plex-Token=${SAVED_TOKEN}"\nsegment1.ts?X-Plex-Token=${SAVED_TOKEN}\nhttps://cdn.example.com/x.ts`;
    const out = rewriteHlsManifest(manifest, `${plex.url}/video/start.m3u8`, 'sess1', plex.url);
    assert.ok(!out.includes(SAVED_TOKEN));
    assert.ok(out.includes('/api/stream/hls/sess1/proxy?u='));
    assert.ok(out.includes('https://cdn.example.com/x.ts'));
  });
});

describe('first-run setup is limited to the PerPlex computer', () => {
  function runMiddleware(remoteAddress) {
    let status = 200;
    let nextCalled = false;
    const req = { socket: { remoteAddress, localPort: 32410 } };
    const res = { status: (s) => ((status = s), res), json: () => res };
    requireLocalSetup(req, res, () => (nextCalled = true));
    return { status, nextCalled };
  }

  test('requests from this machine are allowed', () => {
    for (const addr of ['127.0.0.1', '::1', '::ffff:127.0.0.1']) {
      assert.equal(runMiddleware(addr).nextCalled, true, addr);
    }
  });

  test('requests from other devices are refused', () => {
    for (const addr of ['192.168.1.50', '::ffff:10.0.0.4', 'fe80::1']) {
      const r = runMiddleware(addr);
      assert.equal(r.nextCalled, false, addr);
      assert.equal(r.status, 403, addr);
    }
  });

  test('PERPLEX_ALLOW_REMOTE_SETUP=1 allows other devices', () => {
    process.env.PERPLEX_ALLOW_REMOTE_SETUP = '1';
    try {
      assert.equal(runMiddleware('192.168.1.50').nextCalled, true);
    } finally {
      delete process.env.PERPLEX_ALLOW_REMOTE_SETUP;
    }
  });

  test('loopback helpers recognize this machine only', () => {
    assert.equal(isLoopbackRequest({ socket: { remoteAddress: '127.0.0.1' } }), true);
    assert.equal(isLoopbackRequest({ socket: { remoteAddress: '192.168.1.5' } }), false);
    assert.equal(isLoopbackUrl('http://127.0.0.1:32400'), true);
    assert.equal(isLoopbackUrl('localhost:32400'), true);
    assert.equal(isLoopbackUrl('http://[::1]:32400'), true);
    assert.equal(isLoopbackUrl('http://192.168.1.100:32400'), false);
    assert.equal(isLoopbackUrl('http://127.0.0.1.evil.example:32400'), false);
  });
});
