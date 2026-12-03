# PerPlex build prompt

This file is a complete prompt for an AI coding agent (for example Claude Code). Given to an agent in an empty folder, it builds both parts of PerPlex from scratch:

- **The desktop app:** a Node.js server plus a React web app (PWA) that runs on the computer next to Plex Media Server. Phones, tablets, and browsers on the home network open it.
- **The Android app:** a small native Android client that talks to Plex directly.

Every phase ends with a **verification gate**: commands to run and results to expect. The agent must pass each gate before moving on.

**How to use it:** copy everything below the line into your agent, in an empty folder. Have these ready:

- Node.js 22.18 or newer
- For the Android app: JDK 17 and the Android SDK (Android Studio installs both)
- A running Plex Media Server with at least one Movies or TV library
- Its address and an `X-Plex-Token` (see [SETUP.md](SETUP.md#your-plex-token-only-if-perplex-cant-find-it))

Give the agent the Plex address and token as environment variables (`PLEX_URL`, `PLEX_TOKEN`) rather than pasting the token into the chat.

---

## Prompt

You are building **PerPlex**, a self-hosted client for Plex Media Server, in this empty folder. Build it in the phases below, in order. Each phase lists what to build, then a **Gate**. Run every command in the gate, compare against the expected result, and fix problems before continuing. If a gate can't be run (for example, there's no Plex server available), say so plainly in your report; don't skip it silently or mark it passed.

### Ground rules

1. **Never expose the Plex token.** It gives full access to the owner's Plex account. It must never reach a browser (not in JSON, HTML, URLs, or playlists), never be logged, and never be committed. Read it from the environment (`PLEX_TOKEN`) or the local database only.
2. **Use only the Plex endpoints listed in this prompt.** Don't guess at other Plex APIs.
3. **Pin the versions given here.** Don't upgrade major versions on your own.
4. **Cross-platform server code.** Use `node:path` for file paths, and don't rely on shell-specific syntax inside npm scripts beyond what's given.
5. **No personal data in code.** Use `192.168.1.100` as the example LAN address and "Alex" and "Sam" as example names.
6. **Line endings.** Create `.gitattributes` first:

   ```gitattributes
   * text=auto eol=lf
   *.bat text eol=crlf
   *.png binary
   *.jar binary
   ```

7. **Report honestly.** At the end, list every gate with pass, fail, or not run, plus the command output that shows it.

### What you are building

```text
Phone / tablet / browser --Wi-Fi--> PerPlex server :32410 --> Plex Media Server :32400
                                      (Node + Express + SQLite,
                                       serves the React PWA)

Android app --Wi-Fi--> Plex Media Server :32400   (separate, talks to Plex directly)
```

The PerPlex server stores its own users ("profiles"), watch progress, history, My List, and playlists in SQLite. It proxies every Plex request, including artwork, video, and subtitles, so client devices never see the Plex token. It is meant for a trusted home network over plain HTTP.

### Final layout

```text
.gitattributes  .gitignore  LICENSE (MIT)  README.md  SETUP.md
package.json  package-lock.json
start-perplex.ps1  build-local.ps1
scripts/install-autostart.ps1  scripts/perplex-autostart.vbs
server/index.js  server/db.js  server/auth.js  server/plex.js  server/localPlex.js
server/routes/setup.js  auth.js  library.js  watch.js  lists.js  stream.js
server/test/security.test.js  server/test/plex.test.js
client/package.json  client/package-lock.json  client/index.html  client/tsconfig.json  client/vite.config.ts
client/public/manifest.webmanifest  sw.js  icon.svg  icon-192.png  icon-512.png  icon-maskable-512.png  apple-touch-icon.png  favicon-32.png
client/src/main.tsx  App.tsx  api.ts  types.ts  index.css  vite-env.d.ts
client/src/context/AuthContext.tsx  PlayerContext.tsx
client/src/components/Layout.tsx  Logo.tsx  MediaCard.tsx  MediaMenu.tsx  Player.tsx  PlaylistModal.tsx  ui.tsx
client/src/lib/actions.ts  mediaMenu.ts
client/src/utils/format.ts
client/src/pages/Setup.tsx  Login.tsx  Home.tsx  Library.tsx  MediaDetail.tsx  ShowDetail.tsx  Search.tsx  History.tsx  Lists.tsx  PlaylistDetail.tsx  Settings.tsx
client/test/mediaMenu.test.ts
settings.gradle  build.gradle  gradle.properties  gradlew  gradlew.bat  gradle/wrapper/*
app/build.gradle  app/src/main/AndroidManifest.xml
app/src/main/java/com/perplex/app/MainActivity.java  PlexClient.java  PlexItem.java  PlexItemAdapter.java  PlexTranscode.java
app/src/main/res/values/strings.xml  colors.xml  styles.xml
app/src/main/res/xml/network_security_config.xml
app/src/main/res/drawable/ic_launcher_background.xml  ic_launcher_foreground.xml  ic_launcher_monochrome.xml
app/src/main/res/mipmap-anydpi/ic_launcher.xml  ic_launcher_round.xml
```

`.gitignore` must contain: `node_modules/`, `client/node_modules/`, `client/dist/`, `client/tsconfig.tsbuildinfo`, `dist/`, `data/`, `.env`, `.env.*`, `.gradle/`, `.idea/`, `.toolchain/`, `build/`, `app/build/`, `local.properties`, `*.iml`, `*.apk`, `.claude/`.

---

## Phase 0: Check the environment

Run these and record the output.

```bash
node -v          # must be v22.18.0 or newer (node:sqlite and TypeScript type stripping)
npm -v
git --version
```

If `PLEX_URL` and `PLEX_TOKEN` are set, confirm Plex is reachable and the token works. Never echo the token itself.

```bash
curl -s -o /dev/null -w "%{http_code}\n" "$PLEX_URL/identity"                                   # expect 200
curl -s -o /dev/null -w "%{http_code}\n" -H "X-Plex-Token: $PLEX_TOKEN" "$PLEX_URL/library/sections"  # expect 200
```

PowerShell equivalent:

```powershell
(Invoke-WebRequest -UseBasicParsing "$env:PLEX_URL/identity").StatusCode
(Invoke-WebRequest -UseBasicParsing -Headers @{ 'X-Plex-Token' = $env:PLEX_TOKEN } "$env:PLEX_URL/library/sections").StatusCode
```

For the Android phase: `java -version` must report 17, and `ANDROID_HOME` (or `sdk.dir` in `local.properties`) must point to an SDK.

**Gate 0:** Node is new enough. Plex returns 200 for both requests, or you've recorded that live Plex checks will be skipped.

---

## Phase 1: Server foundation

### `package.json` (root)

```json
{
  "name": "perplex",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "description": "Self-hosted Plex Web/PWA client with multi-user profiles, watch history, resume playback, and playlists.",
  "scripts": {
    "install:all": "npm install && npm --prefix client install",
    "dev:server": "node --watch server/index.js",
    "dev:client": "npm --prefix client run dev",
    "build": "npm --prefix client run build",
    "start": "node server/index.js",
    "test:server": "node --test server/test/*.test.js"
  },
  "dependencies": {
    "cookie-parser": "^1.4.7",
    "express": "^4.21.2"
  }
}
```

There are no other server dependencies. SQLite comes from `node:sqlite` and password hashing from `node:crypto`.

### `server/db.js`

- `getDb(dbPath?)` opens `DatabaseSync` at `dbPath`, else `process.env.PERPLEX_DB_PATH`, else `<repo>/data/perplex.db`. It creates the folder unless the path is `:memory:`, and caches the instance when no `dbPath` is passed. Run `PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;`, then migrate.
- `resetDbForTests(db)` replaces the cached instance.
- `getSetting(key, fallback)`, `setSetting(key, value)` (upsert), `isSetupComplete()` (at least one user, plus non-empty `plex_url` and `plex_token` settings), and `sanitizeUser(row)`, which returns `{ id, username, displayName, avatarColor, avatarEmoji, role, hasPin, defaultQuality, autoplayNext, subtitleLang, audioLang, createdAt }` and **never** the hashes.
- Schema (create with `IF NOT EXISTS`):

```sql
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  display_name TEXT NOT NULL,
  avatar_color TEXT NOT NULL DEFAULT '#e5a00d',
  avatar_emoji TEXT NOT NULL DEFAULT '🎬',
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('admin','member')),
  password_hash TEXT NOT NULL,
  pin_hash TEXT,
  has_pin INTEGER NOT NULL DEFAULT 0,
  default_quality TEXT NOT NULL DEFAULT 'original',
  autoplay_next INTEGER NOT NULL DEFAULT 1,
  subtitle_lang TEXT NOT NULL DEFAULT 'eng',
  audio_lang TEXT NOT NULL DEFAULT 'eng',
  created_at INTEGER NOT NULL
);
CREATE TABLE sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  device_name TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);
CREATE TABLE watch_state (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating_key TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('movie','episode')),
  show_rating_key TEXT, season_rating_key TEXT,
  title TEXT NOT NULL DEFAULT '', show_title TEXT NOT NULL DEFAULT '',
  season_number INTEGER, episode_number INTEGER, year INTEGER,
  thumb TEXT NOT NULL DEFAULT '', art TEXT NOT NULL DEFAULT '',
  position_ms INTEGER NOT NULL DEFAULT 0, duration_ms INTEGER NOT NULL DEFAULT 0,
  watched INTEGER NOT NULL DEFAULT 0, watched_at INTEGER,
  updated_at INTEGER NOT NULL, play_count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, rating_key)
);
CREATE INDEX idx_watch_state_user_updated ON watch_state(user_id, updated_at DESC);
CREATE INDEX idx_watch_state_user_show ON watch_state(user_id, show_rating_key);
CREATE INDEX idx_watch_state_user_season ON watch_state(user_id, season_rating_key);
CREATE TABLE watch_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating_key TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('movie','episode')),
  show_rating_key TEXT, season_rating_key TEXT,
  title TEXT NOT NULL DEFAULT '', show_title TEXT NOT NULL DEFAULT '',
  season_number INTEGER, episode_number INTEGER, year INTEGER,
  thumb TEXT NOT NULL DEFAULT '', duration_ms INTEGER NOT NULL DEFAULT 0,
  watched_at INTEGER NOT NULL
);
CREATE INDEX idx_watch_events_user_time ON watch_events(user_id, watched_at DESC);
CREATE TABLE watchlist (
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating_key TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('movie','show')),
  title TEXT NOT NULL DEFAULT '', year INTEGER,
  thumb TEXT NOT NULL DEFAULT '', art TEXT NOT NULL DEFAULT '',
  added_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, rating_key)
);
CREATE INDEX idx_watchlist_user_added ON watchlist(user_id, added_at DESC);
CREATE TABLE playlists (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX idx_playlists_user ON playlists(user_id, updated_at DESC);
CREATE TABLE playlist_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  playlist_id INTEGER NOT NULL REFERENCES playlists(id) ON DELETE CASCADE,
  rating_key TEXT NOT NULL,
  media_type TEXT NOT NULL CHECK (media_type IN ('movie','episode')),
  title TEXT NOT NULL DEFAULT '', subtitle TEXT NOT NULL DEFAULT '',
  show_rating_key TEXT, season_number INTEGER, episode_number INTEGER,
  thumb TEXT NOT NULL DEFAULT '', duration_ms INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0, added_at INTEGER NOT NULL
);
CREATE INDEX idx_playlist_items_playlist ON playlist_items(playlist_id, position ASC);
```

### `server/auth.js`

- `hashSecret(plain)`: 16 random bytes of salt (hex), then `scryptSync(plain, salt, 64)`, stored as `salt:hexHash`. `verifySecret(plain, stored)` recomputes the hash and compares with `crypto.timingSafeEqual`, returning `false` for malformed input instead of throwing.
- Sessions: a 32-byte random hex token in table `sessions`, valid for 90 days. Cookie `perplex_session` with `httpOnly`, `sameSite: 'lax'`, `path: '/'`, and a matching `expires`. `createSession`, `deleteSession`, `setSessionCookie`, `clearSessionCookie`, and `getUserFromRequest`, which joins sessions to users where `expires_at > now`.
- Middleware: `attachUser` (sets `req.user` or `null`), `requireAuth` (401), and `requireAdmin` (401 when signed out, 403 for members).
- `isLoopbackRequest(req)`: true only when `req.socket.remoteAddress` is `::1`, starts with `127.`, or starts with `::ffff:127.`. **Never** trust `X-Forwarded-For`.
- `isLocalSetupAllowed(req)`: `process.env.PERPLEX_ALLOW_REMOTE_SETUP === '1' || isLoopbackRequest(req)`. `requireLocalSetup` responds 403 with `{ error: "Finish setup on the computer running PerPlex: open http://localhost:<port> there." }` (the port comes from `req.socket.localPort`). Export `localSetupMessage(req)` as well.

### `server/index.js`

- Export `createApp()`. It calls `getDb()`, disables `x-powered-by`, and uses `express.json({ limit: '2mb', type: ['application/json', 'text/plain'] })`. **`text/plain` is required** because the player sends progress with `navigator.sendBeacon` as `text/plain`. Then `cookieParser()` and `attachUser`.
- Routes, mounted **in this order**: `GET /api/health` returns `{ ok: true, name: 'PerPlex', time }`; `/api/setup`, then `/api/auth`, then `/api/stream`, then `/api/watch`, then `/api` (library router), then `/api` (lists router). `/api/stream` must come before the routers mounted at `/api`, because those require a login and the media URLs authorize by session id instead.
- If `client/dist` exists, serve it statically with `index: false`, setting `Cache-Control: no-cache` for `sw.js` and `manifest.webmanifest`. Add a catch-all `GET *` that serves `index.html` for any path not starting with `/api/`.
- Error handler: log with a `[PerPlex Error]` prefix and respond with `{ error }` and `err.status || 500`.
- Only listen when the file is run directly: compare `path.resolve(process.argv[1])` with `fileURLToPath(import.meta.url)`. Port is `PORT` (default 32410), host is `HOST` (default `0.0.0.0`). Print a banner with `Local PC: http://localhost:<port>` and one `Phones/TV: http://<ip>:<port>  (<adapter>)` line per IPv4, non-internal, non-`169.254.` address. Skip adapters whose name matches `/loopback|wsl|vethernet|docker|vpn|wireguard|tailscale|zerotier|\btap\b|\btun\b/i`.

**Gate 1:**

```bash
npm install
node --check server/index.js server/db.js server/auth.js
PERPLEX_DB_PATH=./data/gate1.db PORT=32499 node server/index.js &   # PowerShell: set $env:PERPLEX_DB_PATH and $env:PORT, then Start-Process node server/index.js
curl -s http://127.0.0.1:32499/api/health      # expect {"ok":true,"name":"PerPlex",...}
curl -s http://127.0.0.1:32499/api/auth/me     # expect {"setupComplete":false,"user":null}
```

Stop the server and delete `data/gate1.db*` afterward.

---

## Phase 2: Plex client

### `server/plex.js`

- Client constants: `X-Plex-Client-Identifier: perplex-pwa-server-v1`, `X-Plex-Product: PerPlex`, `X-Plex-Version: 1.0.0`.
- `QUALITY_PRESETS`:

  | id | label | resolution | bitrate (kbps) | videoQuality |
  | --- | --- | --- | --- | --- |
  | `original` | Original (Direct) | none | none | 100 |
  | `1080p` | 1080p HD (12 Mbps) | 1920x1080 | 12000 | 100 |
  | `720p` | 720p HD (4 Mbps) | 1280x720 | 4000 | 75 |
  | `480p` | 480p SD (1.5 Mbps) | 854x480 | 1500 | 60 |

- `normalizePlexUrl(raw)`: trims the value, defaults to `http://127.0.0.1:32400`, adds `http://` when no scheme is given, and strips trailing slashes.
- `isLoopbackUrl(raw)`: true for hostnames `localhost`, `[::1]`, or matching `^127\.\d+\.\d+\.\d+$`. So `http://127.0.0.1.evil.example` must be **false**.
- `getPlexConfig()`: `{ baseUrl, token }` from settings.
- `plexHeaders(token, extra)`: `Accept: application/json`, `X-Plex-Token`, the product/version/client id, `X-Plex-Platform: Web`, and `X-Plex-Device: PerPlex`.
- `buildPlexUrl(baseUrl, endpoint, params)`: **concatenate** `normalizePlexUrl(baseUrl) + endpoint` (adding a leading `/` if missing), then parse that with `new URL(...)` and set the params. Do **not** use `new URL(endpoint, base)`: a value like `//evil.example/x` would then resolve to another host and leak the token.
- `plexFetchJson(endpoint, { config, params, method, headers, timeoutMs = 15000 })`: throws status 503 when no token is configured. Uses an `AbortController` timeout, which becomes status 504 "Timed out connecting to Plex Media Server.". A 401 becomes "Plex rejected the token (HTTP 401)." with status 401. Other failures become status 502. Parse JSON, treating an empty body as `{}`.
- `testPlexConnection(baseUrl, token)`: fetch `/` and `/library/sections` in parallel and return `{ serverName (friendlyName), version, platform, machineIdentifier, libraries: [{ key, title, type }] }`, keeping only `movie` and `show` sections.
- `proxyImageUrl(path, w, h)` returns `/api/stream/image?path=…&w=…&h=…`.
- `normalizeMediaItem(raw)` turns Plex metadata into the client's item shape:
  - Identity: `ratingKey`, `key`, `type`, `title`, `originalTitle`, `tagline`, `summary`, `year`, `originallyAvailableAt`, `contentRating`, `rating` (`audienceRating` or `rating`), `studio`, `durationMs`, `addedAt` (×1000).
  - TV hierarchy: `index`, `parentIndex`, `parentRatingKey`, `parentTitle`, `grandparentRatingKey`, `grandparentTitle`, `leafCount`, `childCount`.
  - Artwork: proxied `thumb` (480×270 for episodes, 340×510 otherwise), `art` (1280×720), `parentThumb`, `grandparentThumb`, plus the raw `thumbPath` and `artPath`.
  - Tags and people: `genres`, `directors`, `writers`, `cast` (first 14).
  - `markers` from `raw.Marker`: `{ type: 'intro'|'credits', startMs, endMs }`. `chapters` from `raw.Chapter`.
  - `media` from `Media[0]` and `Part[0]`: `{ id, container, videoCodec, audioCodec, audioChannels, videoResolution, bitrate, width, height, partId, partKey, fileSize, directPlayCompatible, videoStreams, audioStreams, subtitleStreams }`. Streams come from `Part.Stream` by `streamType` (1 = video, 2 = audio, 3 = subtitle). Subtitles get `isText = codec in [srt, subrip, vtt, webvtt, ass, ssa, mov_text, tx3g]` and keep `key`.
- `isBrowserDirectPlayable(media)`: container `mp4`, `mov`, or `m4v`; video `h264` or `avc1`; audio `aac` or `mp3`; and at most 2 audio channels.
- `generateSessionId()` returns `perplex-` followed by 20 hex characters.
- `buildHlsStartUrl({ baseUrl, token, ratingKey, sessionId, quality, offsetSec, burnSubtitles, platform = 'Chrome' })` builds `/video/:/transcode/universal/start.m3u8` with these params:
  - `hasMDE=1`, `path=/library/metadata/<ratingKey>`, `mediaIndex=0`, `partIndex=0`, `protocol=hls`, `fastSeek=1`, `directPlay=0`
  - `directStream=1` only when quality is `original` and subtitles aren't burned; otherwise `0`
  - `directStreamAudio=1`, `copyts=1`, `autoAdjustQuality=0`, `location=lan`, `subtitles=burn|none`, `subtitleSize=100`, `audioBoost=100`
  - `session=<id>`, `X-Plex-Session-Identifier=<id>`, the client id, product, and version
  - `X-Plex-Platform=<platform>`, `X-Plex-Platform-Version=120.0`, `X-Plex-Device=PerPlex Web`, `X-Plex-Token`
  - `offset` when greater than 0; `videoResolution` and `maxVideoBitrate` from the preset; `videoQuality` from the preset
- `selectPlexPartStreams(partId, { audioStreamId, subtitleStreamId })`: `PUT /library/parts/<partId>` with `allParts=1`, `audioStreamID`, and `subtitleStreamID` (0 turns subtitles off). Failures are non-fatal.
- `stopPlexTranscodeSession(id)`: `GET /video/:/transcode/universal/stop?session=<id>`, ignoring errors.
- `srtToVtt(text)`: strips a BOM and normalizes newlines. If the text is already WebVTT, return it unchanged. Convert ASS/SSA `Dialogue:` lines (fields 1 and 2 are the times, text starts at field 9, strip `{…}` tags, turn `\N` into a newline). Otherwise convert SRT times `00:00:01,000` to `00:00:01.000` and add a `WEBVTT` header.

### `server/localPlex.js`

`detectLocalPlexToken()` checks these in order:

1. `process.env.PLEX_TOKEN`
2. On Windows: `reg query "HKCU\Software\Plex, Inc.\Plex Media Server" /v PlexOnlineToken` via `execFile`, with `windowsHide` and a 5-second timeout. Parse `PlexOnlineToken REG_SZ <value>`.
3. Elsewhere: the `PlexOnlineToken="…"` attribute in `~/Library/Application Support/Plex Media Server/Preferences.xml` or `/var/lib/plexmediaserver/Library/Application Support/Plex Media Server/Preferences.xml`.

Return `''` when nothing is found. Never log the value.

### Plex HLS rules (verified against Plex Media Server 1.43.6)

- **Start the HLS timeline at 0**, so `offset=0` when creating a session. The player seeks to the resume position afterward. Starting at an offset breaks scrubbing.
- **Each session is two requests: `decision`, then `start.m3u8`.** Request `/video/:/transcode/universal/decision` with **exactly the same query string** as `start.m3u8`, plus the header `X-Plex-Session-Identifier`. Plex returns HTTP 400 for `start.m3u8` on a new session until that session has a decision. If the decision isn't 2xx, return 502 "Plex could not prepare this video (HTTP n)."
- **Every transcode request carries `X-Plex-Platform`.** Plex returns HTTP 400 for `decision` and `start.m3u8` without it.

**Gate 2:** add `server/test/plex.test.js` (Node's built-in test runner) with unit tests for:

- `normalizePlexUrl`
- `isLoopbackUrl`, including the `127.0.0.1.evil.example` case
- `buildPlexUrl`: `'//evil.example/x'` must stay on the base host
- `isBrowserDirectPlayable`: an mp4/h264/aac 2-channel file is true; mkv and 6-channel audio are false
- `srtToVtt`: an SRT sample and an ASS sample
- `buildHlsStartUrl`: it contains `X-Plex-Platform`, `session`, and `directStream=1` for `original`, and `directStream=0` for `720p`

Then run `npm run test:server` and expect all tests to pass. If Plex is available, also run a throwaway script that calls `testPlexConnection(process.env.PLEX_URL, process.env.PLEX_TOKEN)` and prints only `serverName` and the number of libraries.

---

## Phase 3: Setup and auth routes (security-critical)

### `server/routes/setup.js` (mounted at `/api/setup`)

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /detect` | `requireLocalSetup`, before setup only (403 afterward) | Detect the local token and test `http://127.0.0.1:32400`. Return `{ found, plexUrl, serverName, libraries }` or `{ found: false }`. Never return the token. |
| `GET /status` | anyone | `{ setupComplete, defaultPlexUrl }` |
| `POST /test-plex` `{ plexUrl, plexToken }` | Before setup: local only. After setup: admin only. | Test the connection. See the token rules below. |
| `POST /complete` `{ plexUrl, plexToken?, useDetectedToken?, adminUser, extraUsers[] }` | `requireLocalSetup` | 400 if setup is already complete. Require an admin username and a password of at least 4 characters. PINs must match `^\d{4}$` or are ignored. Verify the Plex connection, then insert settings and users in a single `BEGIN … COMMIT` (roll back on error). The first user is the `admin`, extra users are `member`s. Create a session and set the cookie. Return `{ ok, user }`. |
| `GET /plex-settings` | admin | `{ plexUrl, hasToken, tokenPreview }`, where the preview is the first 4 characters + `••••` + the last 4. Never the full token. |
| `PUT /plex-settings` `{ plexUrl, plexToken?, useDetectedToken? }` | admin | Test the connection, then save. See the token rules below. |

**Token rules (must be enforced in code and covered by tests):**

1. The **saved** token is only ever sent to the **saved** Plex address. If a request has no typed token and the target URL (after `normalizePlexUrl`) differs from the saved one, respond 400 "Enter the Plex token for this server address." **without contacting the target.**
2. A token **detected on this PC** is only used when the target URL is a loopback address (`isLoopbackUrl`). Otherwise respond 400: "The token found on this PC can only be used with a Plex address on this PC (http://127.0.0.1:32400). Enter a token to use another address."
3. A token the admin typed may go to the address they typed.

### `server/routes/auth.js` (mounted at `/api/auth`)

| Method and path | Access | Behavior |
| --- | --- | --- |
| `GET /profiles` | anyone | `{ setupComplete, profiles: [{ id, username, displayName, avatarColor, avatarEmoji, role, hasPin }] }`. No hashes. |
| `POST /login` `{ username, password }` | anyone | Generic "Invalid username or password." on failure |
| `POST /profile-login` `{ userId, pin?, password? }` | anyone | If the profile has a PIN: require a valid PIN or password. If not: a supplied password must be valid; **an `admin` with no PIN and no password gets 401 "Enter the password for this admin profile."**; a `member` with no PIN signs in with a tap. Replace any existing session cookie. |
| `POST /logout` | anyone | Delete the session and clear the cookie |
| `GET /me` | anyone | `{ setupComplete, user | null }` |
| `PUT /me/preferences` | signed in | displayName, avatarColor, avatarEmoji, `defaultQuality` (one of the preset ids), autoplayNext, subtitleLang, audioLang |
| `PUT /me/security` `{ currentPassword, newPassword, pin, removePin }` | signed in | A new password requires the current password and at least 4 characters. PINs are 4 digits. |
| `GET/POST /users`, `PUT/DELETE /users/:id` | admin | Manage profiles. Admins can't delete themselves. |

**Gate 3:** write `server/test/security.test.js`. It starts the real app with `createApp().listen(0, '127.0.0.1')`, uses `resetDbForTests(getDb(':memory:'))`, and runs two fake HTTP servers on `127.0.0.1`: a "Plex" server that answers `/` and `/library/sections` with JSON, and an "other" server that records every request. Seed `plex_url` with the fake Plex server and `plex_token` with a known test value. Required tests:

1. An admin without a PIN can't sign in with a tap (401, no cookie).
2. The admin signs in with the correct password, and a wrong password is rejected.
3. A member without a PIN signs in with a tap.
4. `test-plex` with a different URL and no token returns 400, and the "other" server received **zero** requests.
5. `test-plex` with the saved URL reuses the saved token, and the fake Plex server saw it.
6. `PUT plex-settings` with a different URL and no token returns 400, contacts nothing, and leaves the settings unchanged.
7. `useDetectedToken` with `http://192.0.2.10:32400` returns 400.
8. Members get 403 from `test-plex` and `plex-settings`.
9. `rewriteHlsManifest` (Phase 5) strips `X-Plex-Token` and leaves other origins alone. Add this test once Phase 5 exists.
10. `requireLocalSetup` (called directly with fake `req`/`res`) allows `127.0.0.1`, `::1`, and `::ffff:127.0.0.1`; refuses `192.168.1.50`, `::ffff:10.0.0.4`, and `fe80::1` with 403; and allows all of them when `PERPLEX_ALLOW_REMOTE_SETUP=1`.

`npm run test:server` must pass all of them. **Mutation check:** temporarily remove the token-rule check from `test-plex`, confirm tests 4 and 6 fail, then restore it. Report this check.

---

## Phase 4: Library, watch, and list routes

Everything under `/api/watch` and the `/api` library and list routers uses `requireAuth`, and each user only sees their own rows.

### Library (`server/routes/library.js`)

- `GET /libraries`: the movie and show sections.
- `GET /home` returns `{ continueWatching, upNext, watchlist, libraries, recentlyAddedMovies, recentlyAddedShows, hero, plexError }`:
  - **Continue Watching:** `watch_state` rows with `watched = 0` and `position_ms > 10000`, newest first, at most 20.
  - **Up Next:** for the 8 shows with the most recently watched episodes that aren't already in Continue Watching, fetch `/library/metadata/<show>/allLeaves`. Skip season 0 (specials), sort by season and then episode, find the last watched episode, and take the next unwatched one after it.
  - **Recently added:** `/library/sections/<key>/all?sort=addedAt:desc&X-Plex-Container-Start=0&X-Plex-Container-Size=18` for each library.
  - **Hero:** the first Continue Watching item, else the first recently added movie, else the first recently added show, else `null`.
  - If Plex fails, still return the local rows and set `plexError`.
- `GET /libraries/:sectionId/items?sort=title|title-desc|added|year|year-asc|rating&genre=&unwatched=1&q=` maps to Plex sorts `titleSort:asc`, `titleSort:desc`, `addedAt:desc`, `year:desc`, `year:asc`, and `audienceRating:desc`, plus `genre=<id>`. Filter by `q` (title or year) and unwatched status on the server.
- `GET /libraries/:sectionId/genres`: from `/library/sections/<id>/genre`.
- `GET /media/:ratingKey`: from `/library/metadata/<key>?includeChapters=1&includeMarkers=1`. For episodes, also return the previous and next episode from the show's `allLeaves`. Returns `{ item, nextEpisode, prevEpisode }`.
- `GET /shows/:ratingKey`: the show, its seasons (`/children`), and episodes grouped by season (`/allLeaves`).
- `GET /seasons/:ratingKey/episodes` and `GET /search?q=`.
- Every item includes the user's `watchState` (`positionMs`, `durationMs`, `watched`, `watchedAt`, `playCount`) and `inWatchlist`.

### Watch (`server/routes/watch.js`)

- `upsertWatchState` rules:
  - Clamp the position to the duration.
  - With `autoComplete` set (the `/progress` route always sets it), a position of **at least 90%** of the duration marks the item watched: position resets to 0, `watched_at` is set to now, and `play_count` goes up by one if it wasn't already watched.
  - `watched: true` does the same. `watched: false` clears `watched` and resets the position unless `resetPosition` is false.
  - When an item becomes **newly** watched, insert a `watch_events` row unless the same user and item already has an event in the last 10 minutes.
- `POST /progress`: requires `ratingKey`. The body may include `mediaType`, `positionMs`, `durationMs`, `title`, `showTitle`, `showRatingKey`, `seasonRatingKey`, `seasonNumber`, `episodeNumber`, `year`, `thumb`, `art`, and `watched`.
- `POST /toggle` `{ ratingKey, watched? }`: if metadata is missing, fetch `/library/metadata/<key>` to fill it in.
- `POST /mark-season` `{ seasonRatingKey, watched }` uses `/children`. `POST /mark-show` `{ showRatingKey, watched }` uses `/allLeaves`.
- `POST /mark-up-to` `{ showRatingKey, episodeRatingKey, includeTarget = true }`: sort all episodes by season and episode, then mark everything before the target (and the target, if `includeTarget`) as watched. Return 404 if the target isn't in the show.
- `DELETE /continue/:ratingKey`: reset the position to 0 without marking the item watched.
- `GET /history?limit=10..200&type=movie|episode` and `DELETE /history/:ratingKey`.

### Lists (`server/routes/lists.js`)

- `GET/POST /watchlist` `{ ratingKey, mediaType, title, year, thumb, art }` and `DELETE /watchlist/:ratingKey`.
- `GET/POST /playlists`, `GET/PUT/DELETE /playlists/:id`, `POST /playlists/:id/items` (one item or a list), `DELETE /playlists/:id/items/:itemId`, and `PUT /playlists/:id/reorder` `{ itemIds }`.
- Return 404 for another user's playlist.

**Gate 4:** `npm run test:server` still passes. With Plex available, create a temporary database, complete setup through the API from localhost, sign in, and call `/api/home`, `/api/libraries`, one `/api/libraries/<id>/items`, and one `/api/media/<ratingKey>`. Each must return 200. Then `grep` every response body for the token value: **zero matches** allowed.

---

## Phase 5: Streaming routes (`server/routes/stream.js`)

Keep active playback sessions in a `Map`. A timer every 15 minutes (`.unref()`) removes sessions idle for more than 6 hours and stops their Plex transcodes.

- `GET /image?path=&w=&h=` (`requireAuth`): `path` must start with `/`. Clamp `w` to 60–1920 and `h` to 60–1080. Fetch `/photo/:/transcode?width&height&minSize=1&upscale=1&url=<path>` and stream it back with `Cache-Control: private, max-age=86400`.
- `POST /session` (`requireAuth`) `{ ratingKey, quality='original', audioStreamId, subtitleStreamId, forceTranscode, platform }`:
  - Load the metadata and normalize it. A subtitle is "burned" when the selected one isn't text.
  - **Direct play** when `!forceTranscode && quality === 'original' && media.directPlayCompatible && !burn && default audio`. Store `{ direct: true, partKey }` and return `streamUrl: /api/stream/direct/<id>`.
  - Otherwise: `selectPlexPartStreams`, then `buildHlsStartUrl` with `offset 0`, then the **decision request**, then store the session and return `streamUrl: /api/stream/hls/<id>/master.m3u8`.
  - Both responses include `{ mode, sessionId, streamUrl, item, audioStreams, subtitleStreams (each text subtitle with vttUrl /api/stream/subtitle/<id>.vtt?key=<key>), activeAudioStreamId, activeSubtitleStreamId, burnSubtitles, qualities }`.
- `POST /session/:id/ping` (`requireAuth`): update `lastAccess` and call Plex `/video/:/transcode/universal/ping?session=<id>`, ignoring errors.
- `DELETE /session/:id` (`requireAuth`): remove the session and stop the transcode.
- `GET /direct/:id` (**no cookie required**; the random session id authorizes it): proxy the part with `Range` support, forwarding the `content-type`, `content-length`, `content-range`, and `accept-ranges` headers, and destroying the upstream stream when the client disconnects.
- `GET /hls/:id/master.m3u8` and `GET /hls/:id/proxy?u=` (no cookie required, because iOS native HLS doesn't send cookies):
  - Resolve `u` against the Plex base URL and **refuse it unless the resolved origin equals the Plex origin** (SSRF protection). Add the token on the server side.
  - Rewrite every playlist URI, including `URI="…"` attributes in tags, that points at the Plex origin to `/api/stream/hls/<id>/proxy?u=<encoded path+query>`, **after deleting `X-Plex-Token`** from it. URIs on other origins stay unchanged. Export `rewriteHlsManifest(text, currentUrl, sessionId, plexBaseUrl)`.
- `GET /subtitle/:streamId.vtt?key=` (`requireAuth`): `key` must start with `/`. Return `srtToVtt` output as `text/vtt`.

**Gate 5:** `npm run test:server` passes, including test 9. With Plex available and signed in:

1. Create a session for a movie with `quality=720p`. Expect `mode: "hls"`.
2. Fetch `master.m3u8` (200). The body contains `/api/stream/hls/` and does **not** contain `X-Plex-Token`.
3. Follow the first variant playlist and the first segment. Both return 200.
4. `GET /api/stream/hls/<id>/proxy?u=//example.com/x` returns 400.
5. Delete the session.

---

## Phase 6: Web client

### `client/package.json`

```json
{
  "name": "perplex-client",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "vite --host",
    "build": "tsc -b && vite build",
    "preview": "vite preview --host",
    "test": "node --test test/"
  },
  "dependencies": {
    "hls.js": "^1.5.18",
    "lucide-react": "^0.468.0",
    "react": "^18.3.1",
    "react-dom": "^18.3.1",
    "react-router-dom": "^7.18.7"
  },
  "devDependencies": {
    "@tailwindcss/vite": "^4.0.0",
    "@types/react": "^18.3.18",
    "@types/react-dom": "^18.3.5",
    "@vitejs/plugin-react": "^4.3.4",
    "tailwindcss": "^4.0.0",
    "typescript": "^5.7.2",
    "vite": "^6.0.5"
  }
}
```

### Build configuration

- **`vite.config.ts`:** plugins `react()` and `tailwindcss()`. Dev server on port 5173 proxying `/api` to `http://127.0.0.1:32410`. `build.outDir = 'dist'`.
- **`tsconfig.json`:** `target ES2022`, `module ESNext`, `moduleResolution bundler`, `jsx react-jsx`, `strict true`, `noEmit true`, `allowImportingTsExtensions true`, `isolatedModules true`, `skipLibCheck true`, `include ["src"]`.
- **`src/index.css`:** starts with `@import "tailwindcss";` (Tailwind v4, no config file). Dark background `#0b0d12`, text `#f4f4f5`, accent amber (`#e5a00d` / Tailwind `amber-400`).
- **`index.html`:** `theme-color #0b0d12`, `apple-mobile-web-app-capable yes`, `apple-mobile-web-app-status-bar-style black-translucent`, `apple-mobile-web-app-title PerPlex`, links to `manifest.webmanifest`, `icon.svg`, `favicon-32.png`, and `apple-touch-icon.png`, and a viewport with `viewport-fit=cover`.
- **`public/manifest.webmanifest`:** name and short_name "PerPlex", `display: standalone`, `start_url: /`, background and theme color `#0b0d12`, and the icons 192, 512, maskable 512, and SVG.
- **Icons:** draw `icon.svg` yourself (an amber play triangle on `#0b0d12`). Generate the PNGs (192, 512, maskable 512 with a 10% safe margin, 180 apple-touch, 32 favicon) with a small Node script that uses only `node:zlib` to write PNG files. Don't add an image library as a dependency, and don't commit the script output folder anywhere except `client/public`.
- **`public/sw.js`:** cache name `perplex-shell-v3`. Pre-cache `/`, `/manifest.webmanifest`, and `/icon.svg`. Use `skipWaiting` and `clients.claim`, and delete old caches. **Never intercept non-GET requests or anything under `/api/`.** Use network first and fall back to the cache. Register it in `main.tsx` only when `import.meta.env.PROD`.

### Core modules

- **`api.ts`:** `class ApiError extends Error { status }` and `apiFetch<T>(path, { json, ...init })`, which always sends `credentials: 'include'`, JSON-encodes `json`, and throws `ApiError(serverError || 'Request failed (HTTP n)', status)`.
- **`types.ts`:** `User`, `ProfileSummary` (with `role` and `hasPin`), `MediaItem` (the normalized shape plus `watchState` and `inWatchlist`), `WatchState`, `StreamSessionResponse`, `Playlist`, and so on.
- **`AuthContext`:** loads `/api/auth/me` and exposes `loading`, `setupComplete`, `user`, `setUser`, `setSetupComplete`, `libraries`, and `refreshLibraries`.
- **`PlayerContext`:** `activePlayback` and `play(request)`, where a request has `ratingKey`, an optional queue for playlists, season, or shuffle, and `startFromBeginning`.
- **`main.tsx`:** `BrowserRouter > AuthProvider > PlayerProvider > App`.

### Routes (`App.tsx`)

- While loading: a spinner. If setup isn't complete: every path shows `<Setup/>`. If no one is signed in: every path shows `<Login/>`.
- Otherwise, inside `MediaMenuProvider` and the `<Layout/>` route:
  - `index` → Home
  - `library/:sectionId` → Library
  - `movie/:ratingKey` and `episode/:ratingKey` → MediaDetail
  - `show/:ratingKey` → ShowDetail
  - `search` → Search
  - `history` → History
  - `lists` → Lists
  - `playlist/:id` → PlaylistDetail
  - `settings` → Settings
  - `*` → `<Navigate to="/" replace/>`
- The `<Player/>` is rendered over everything while `activePlayback` is set, keyed by ratingKey plus queue index.
- Use **absolute** paths in every `Link` and `navigate` call. React Router 7 resolves relative paths in splat routes differently.

### Pages

- **Layout:** a sidebar on wide screens (Home, Search, Libraries from `libraries`, My List and Playlists, Watch History, Settings, and the current profile with a "Switch Profile" button that logs out and navigates to `/login`, the profile picker) and compact navigation on phones. Respect the iOS safe area.
- **Setup:** calls `/api/setup/detect`.
  - Found: show "Found on this PC" with the server name and libraries, and a "Use a different server or token" button.
  - Not found: a manual form (URL defaulting to `http://127.0.0.1:32400`, a password-type token field with `autoComplete="off"`) and a "Test connection" button.
  - If detect returns **403**, show the server's message, since setup is local only.
  - Profiles: the first is "Admin profile", then "Profile 2" and so on, each with name, username, password (at least 4 characters), an optional 4-digit PIN, an emoji, and a color. "Add another profile" adds one. Help text: the admin always signs in with a PIN or password; for other profiles a PIN is optional and profiles without one open with a tap.
  - "Finish setup" posts to `/complete`, using `useDetectedToken: true` in found mode.
- **Login ("Who's watching?"):** profile tiles with a lock badge when `hasPin || (role === 'admin' && !hasPin)`. A member without a PIN signs in on tap. A profile with a PIN gets a 4-digit keypad that submits on the 4th digit, plus "Use password instead". **An admin without a PIN goes straight to the password form** with the note "Admin profiles sign in with a password."
- **Home:** the hero item from `/api/home` (with Play and Details), then rows for Continue Watching (with progress bars), Up Next, My List, Recently Added Movies, and Recently Added TV. Rows scroll horizontally with left and right buttons.
- **Library:** a grid with sort, genre, and Unwatched filters plus a text filter, all kept in the URL query.
- **MediaDetail:** art, title, year, rating, runtime, and resolution. Buttons: Play/Resume, Mark watched, My List, and Playlist. Also tagline, summary, genre, director, studio, file info, and cast.
- **ShowDetail:** season tabs (`?season=` in the URL), an episode list with watched and progress state, and actions to mark a season or show watched, mark up to an episode, and play a season.
- **Search:** debounced `q` kept in the URL.
- **History:** grouped by day, with mark unwatched and remove.
- **Lists and PlaylistDetail:** play all, shuffle, reorder, and remove.
- **Settings:**
  - For everyone: display name, avatar, default quality, autoplay next, subtitle and audio language, change password, and set or remove PIN.
  - For admins only: the Profiles card (add, edit, change role, delete) and the Plex connection card. That card shows `tokenPreview` in the placeholder and the description "A new server address needs that server's token.", and has "Save and test" and "Re-read token from this PC" buttons.

### Media menu (`lib/mediaMenu.ts`)

`buildMediaMenu(item, currentPath)` returns grouped entries. The action ids are: `play`, `resume`, `playFromStart`, `playNextEpisode`, `playSeason`, `markWatched`, `markUnwatched`, `markUpToHere`, `removeFromContinue`, `addToMyList`, `removeFromMyList`, `addToPlaylist`, `addSeasonToPlaylist`, `openDetails`, and `openShow`.

- In-progress items offer Resume, Play from start, and Remove from Continue Watching.
- Episodes offer "Watched up to here" and Go to show or season.
- "Go to" entries for the page that's already open are left out.
- An episode with no show key skips the show-only actions.

Export `detailPath(item)` and `showPath(item)` too. **Any module that `client/test` imports must use explicit `.ts` extensions on runtime imports** (for example `import { formatTimeLeft } from '../utils/format.ts'`). Node runs these tests with type stripping and doesn't resolve extensionless paths. Type-only imports can omit the extension.

### Player (`components/Player.tsx`)

- **Session:** call `POST /api/stream/session`. With `hls.js`, use it when `!isIOS && Hls.isSupported()`. `isIOS` is `/iPad|iPhone|iPod/` in the user agent, **or** `navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1` (iPadOS). On iOS, set `video.src` to the HLS URL directly.
- **Resume:** when the item isn't watched, `positionMs > 10000`, and the request isn't `startFromBeginning`, seek to the saved position after the manifest or metadata loads.
- **Saving progress:** every 10 seconds while playing, save progress (`POST /api/watch/progress`) and ping the session. Also save on pause, and use `navigator.sendBeacon('/api/watch/progress', new Blob([json], { type: 'text/plain' }))` on `pagehide` and when `visibilitychange` makes the page hidden. Don't save positions under 1 second.
- **Closing:** close saves progress and calls `DELETE /api/stream/session/<id>` with `keepalive: true`.
- **Skip intro:** show a "Skip intro" button while the time is inside an `intro` marker (until 1 second before its end). It seeks to the marker's end.
- **Final credits:** when a `credits` marker ends within 15 seconds of the video's end and the time is past its start, mark the item watched once. If there's a next episode and the user has `autoplayNext`, show a "Play in N" countdown from 10 that goes to the next episode, which the user can dismiss.
- **On `ended`:** mark watched, then go to the next episode (if `autoplayNext` and not dismissed) or close.
- **Playback settings:** quality, audio track, and subtitles. Changing any of them creates a new session and seeks back to the current time.
  - Text subtitles render as `<track kind="subtitles" src=vttUrl>`, with one shown and the rest disabled.
  - Image subtitles (PGS, VobSub) need a new HLS session with burned-in subtitles.
- **Controls:** back 10 seconds, forward 30 seconds, Next, Picture in picture, Fullscreen, and AirPlay through `webkitShowPlaybackTargetPicker` where it exists. Controls hide while playing and reappear on pointer movement. Give every icon button an `aria-label`: "Close player", "Playback settings", "Back 10 seconds", "Forward 30 seconds", "Next", "Picture in picture", "Fullscreen".
- **Errors:** for `hls.js` `MEDIA_ERROR`s, call `recoverMediaError()`. For network errors or a stalled stream, restart the session at the current time (switching a direct-play session to a transcode) at most 3 times. After that, show "Playback stopped. Plex may have ended the stream.".

**Gate 6:**

```bash
npm --prefix client install
npm run build                 # tsc -b && vite build: zero TypeScript errors, client/dist/index.html exists
npm --prefix client test      # mediaMenu tests: at least 8 cases covering the rules above, all pass
npm --prefix client audit     # report the result; fix any high or critical advisory with a compatible upgrade
```

Write `client/test/mediaMenu.test.ts` before running this gate. The Vite warning about a chunk over 500 kB is acceptable. Record it.

---

## Phase 7: Windows helper scripts and docs

- **`start-perplex.ps1`:** `$ErrorActionPreference = 'Stop'` and `Set-Location $PSScriptRoot`. Run `npm install` if `node_modules` is missing, `npm --prefix client install` if `client\node_modules` is missing, and `npm run build` if `client\dist\index.html` is missing. Then `node server/index.js`.
- **`scripts/install-autostart.ps1 [-Remove]`:** registers a scheduled task named `PerPlex` that runs `wscript.exe "<scripts>\perplex-autostart.vbs"` at logon for the current user, with `-RunLevel Limited`, `-ExecutionTimeLimit 0`, and `-MultipleInstances IgnoreNew`. It builds first if needed. `-Remove` unregisters the task.
- **`scripts/perplex-autostart.vbs`:** creates `data\` if needed and runs `cmd /c "node server\index.js >> data\perplex.log 2>&1"` hidden (window style 0) from the repo root.
- **`build-local.ps1`:** uses `.toolchain\jdk17\<first folder>` as `JAVA_HOME` when present, otherwise the existing `JAVA_HOME`. If `bin\java.exe` doesn't exist, it throws "No JDK found. Install JDK 17 and set JAVA_HOME, or unpack one into .toolchain\jdk17.". Then it runs `gradlew.bat assembleDebug`.
- **Docs:** `README.md` and `SETUP.md`, the user-facing guides. Tell users to run scripts with `powershell -ExecutionPolicy Bypass -File …`, because Windows blocks downloaded scripts by default. Include the firewall rule `New-NetFirewallRule -DisplayName "PerPlex" -Direction Inbound -Protocol TCP -LocalPort 32410 -Profile Private -Action Allow`, and a "Known gaps" section (HTTP only, no sign-in attempt limits, watch status not synced back to Plex, movies and TV only, in-memory playback sessions, one Plex server).

**Gate 7:** parse-check every `.ps1` file without running it:

```powershell
Get-ChildItem -Recurse -Filter *.ps1 | Where-Object FullName -notmatch '\\node_modules\\' | ForEach-Object { $e = $null; [void][System.Management.Automation.Language.Parser]::ParseFile($_.FullName, [ref]$null, [ref]$e); if ($e) { "$($_.Name): $e" } else { "$($_.Name): ok" } }
```

Then make a fresh clone of your own repo into a temporary folder, set `PORT=32430` and `PERPLEX_DB_PATH` to a temporary file, run `powershell -NoProfile -ExecutionPolicy Bypass -File .\start-perplex.ps1`, wait for `/api/health` to return 200, and stop the process. Skip this on non-Windows systems and say so.

---

## Phase 8: End-to-end check in a real browser

Start the built server with a **temporary** database and drive it with a browser. If you have browser automation, use it; otherwise list the steps for the user to perform. Check each item and report the result:

1. `http://localhost:<port>` shows **Set up PerPlex**, and detection works (or the manual form appears).
2. Finish setup with test profiles "Alex" (admin, no PIN) and "Sam" (member, no PIN). Generate random passwords, never reuse a real one, and don't print them in the report.
3. Home shows libraries and recently added rows. Library, a movie page, search, and the browser Back button all work.
4. Play a movie. The `<video>` element's `currentTime` advances past 3 seconds. Close the player.
5. Reload the movie page. It offers Resume, and Resume starts near the saved time.
6. Mark watched and unwatched. Add to My List. Create a playlist and add the movie. History shows the watched entry.
7. In Settings, set the Plex address to `http://192.0.2.10:32400` with no token and click "Save and test". You get "Enter the Plex token for this server address.". "Re-read token from this PC" gives the local-only message. `GET /api/setup/plex-settings` still shows the original address.
8. Switch Profile: tapping Alex opens the password form and does **not** sign in. The password signs in. Tapping Sam signs in immediately.
9. **Token leak check:** in the browser's network log, search every request URL and response body for the token value. Zero matches.
10. From another device on the LAN (or by calling the middleware test from Phase 3), confirm that setup is refused before it's complete.

Delete the temporary database afterward. It contains the Plex token.

---

## Phase 9: Android app

A single-activity Java app with **no AndroidX and no third-party libraries**. It talks to Plex directly over the LAN.

### Gradle files

**`settings.gradle`:**

```groovy
pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories { google(); mavenCentral() }
}
rootProject.name = "PerPlex"
include ":app"
```

**`build.gradle`** (root):

```groovy
plugins { id "com.android.application" version "8.5.2" apply false }
```

**`app/build.gradle`:**

```groovy
plugins { id "com.android.application" }
android {
    namespace "com.perplex.app"
    compileSdk 36
    defaultConfig {
        applicationId "com.perplex.app"
        minSdk 26
        targetSdk 36
        versionCode 1
        versionName "0.1.0"
    }
}
```

**`gradle.properties`:**

```properties
org.gradle.jvmargs=-Xmx2048m -Dfile.encoding=UTF-8
android.useAndroidX=false
android.nonTransitiveRClass=true
android.suppressUnsupportedCompileSdk=36
```

**Gradle wrapper:** Gradle **8.7**, with `distributionUrl=https\://services.gradle.org/distributions/gradle-8.7-bin.zip`. Generate it with `gradle wrapper --gradle-version 8.7` if Gradle is installed. Otherwise copy a standard wrapper (`gradlew`, `gradlew.bat`, `gradle/wrapper/gradle-wrapper.jar`, `gradle-wrapper.properties`).

**`gradlew` must be committed as executable:** `git update-index --chmod=+x gradlew`. Without that, `./gradlew` fails on macOS and Linux with "permission denied".

### Manifest and resources

- **`AndroidManifest.xml`:** the `INTERNET` permission. The application has `android:usesCleartextTraffic="true"`, `android:networkSecurityConfig="@xml/network_security_config"`, an icon and round icon from `@mipmap/ic_launcher`/`_round`, the label `@string/app_name`, and the theme `@style/AppTheme`. One exported `.MainActivity` with the MAIN/LAUNCHER intent filter.
- **`res/xml/network_security_config.xml`:** `<base-config cleartextTrafficPermitted="true" tools:ignore="InsecureBaseConfiguration"/>`. Plex on a LAN is plain HTTP.
- **`values/strings.xml`:** `app_name` = PerPlex.
- **`values/colors.xml`:** `perplex_background #101820`, `perplex_accent #3AD29F`.
- **`values/styles.xml`:** `AppTheme` with parent `@android:style/Theme.Material.NoActionBar`, the background color as `windowBackground`, and the accent color as `colorAccent`.
- **Icons:** an adaptive icon in `mipmap-anydpi/ic_launcher.xml` and `ic_launcher_round.xml`, built from background, foreground, and monochrome vector drawables (a play triangle).

### Java classes (`package com.perplex.app`)

**`PlexItem`:** an immutable class.

- `enum Kind { SECTION, DIRECTORY, VIDEO }` and the fields `kind`, `title` (defaults to "Untitled"), `subtitle`, `key`, `type`, `partKey`.
- `isPlayable()` is true when `kind == VIDEO`.
- `toString()` returns `title`, or `title + "\n" + subtitle` when there's a subtitle.

**`PlexClient(baseUrl, token)`:**

- **Base URL:** normalize it (default `http://192.168.1.100:32400`, add `http://` when no scheme is given, strip trailing slashes).
- **Requests:** `HttpURLConnection` with a 12-second connect timeout, a 30-second read timeout, `Accept: application/xml`, and the headers `X-Plex-Product`, `X-Plex-Version`, `X-Plex-Client-Identifier`, and `X-Plex-Platform`, taken from the `PlexTranscode` constants. Add the token as the `X-Plex-Token` query parameter, and append `PlexTranscode.identityQuery()` to every URL.
- **Errors:** a non-2xx response throws an `IOException` with "Plex rejected the request. Check the token." for 401, or "Plex returned HTTP n." otherwise.
- **Parsing:** use `android.util.Xml.newPullParser()`.
  - `<Directory>` in `/library/sections` becomes a SECTION whose key is `/library/sections/<key>/all` and whose subtitle is "<Type> library".
  - Other `<Directory>` elements become a DIRECTORY using the element's `key`.
  - `<Video>` becomes a VIDEO whose `partKey` comes from the first nested `<Part key>`. Its subtitle is "Show - S1 E2 | 42 min", "2019 | 104 min", or the type.
- **Methods:**
  - `fetchSections()` and `fetchChildren(key)`. Keys that start with `/` are absolute, and relative keys are joined to the base URL.
  - `fetchPlayableDetails(item)` fetches `item.key` when there's no `partKey` and returns the first VIDEO.
  - `buildDirectPlayUri(item)` returns the absolute `partKey` URL plus the token.
  - `startTranscode(item)` calls `PlexTranscode.create(baseUrl, token, item.key)`, then `prepare()`, and returns the session. It makes a network call, so it runs on the executor, never on the main thread.

**`PlexTranscode`:** one Plex HLS transcode session. It uses plain Java only (no `android.*` imports), so Gate 9 can compile and run it on a desktop JVM.

- Constants: `PRODUCT = "PerPlex"`, `VERSION = "0.1.0"`, `CLIENT_ID = "perplex-private-android"`, `PLATFORM = "Android"`.
- Fields: `sessionId` and `startUrl` (package-visible, final), plus private `decisionUrl` and `stopUrl`.
- `static create(baseUrl, token, metadataKey)`: `sessionId = "perplex-android-" + UUID`. The query string is `path=<metadataKey>`, `mediaIndex=0`, `partIndex=0`, `protocol=hls`, `fastSeek=1`, `directPlay=0`, `directStream=1`, `subtitleSize=100`, `audioBoost=100`, `location=lan`, `session=<id>`, `X-Plex-Session-Identifier=<id>`, `X-Plex-Token`, then `identityQuery()`. `startUrl` and `decisionUrl` use that same query string under `/video/:/transcode/universal/start.m3u8` and `/decision`. `stopUrl` is `/video/:/transcode/universal/stop?session=<id>` with the token and `identityQuery()`. Every value is URL-encoded.
- `prepare()`: requests `decisionUrl` and throws `IOException("Plex could not prepare this video (HTTP n).")` on a non-2xx status.
- `stop()`: requests `stopUrl` and ignores errors.
- `static identityQuery()`: `&X-Plex-Product=PerPlex&X-Plex-Version=0.1.0&X-Plex-Client-Identifier=perplex-private-android&X-Plex-Platform=Android`.
- `static encode(value)`: `URLEncoder` with UTF-8, treating `null` as an empty string.
- Requests use `HttpURLConnection` with a 12-second connect timeout, a 30-second read timeout, and the header `X-Plex-Session-Identifier: <sessionId>`.

**`PlexItemAdapter extends ArrayAdapter<PlexItem>`:** two-line rows with 14dp horizontal and 10dp vertical padding. The title is white at 17sp; the subtitle is `#A9B7C2` at 13sp with 4dp top padding. It reuses `convertView`.

**`MainActivity extends Activity`:** the UI is built in code, with no XML layouts.

- **Layout:** a vertical `LinearLayout` with 12dp horizontal and 10dp vertical padding containing:
  - a title `TextView` ("PerPlex", 26sp)
  - a "Plex server URL" `EditText` (URI input)
  - a "Plex token" `EditText` (`TYPE_TEXT_VARIATION_VISIBLE_PASSWORD`)
  - a row with **Connect**, **Back** (disabled at first), and **Stop** (disabled at first)
  - a **Transcode** `Switch` (on by default)
  - a status `TextView` and an indeterminate `ProgressBar` (4dp, hidden by default)
  - a black `FrameLayout` holding a `VideoView` with a `MediaController` (hidden until playback)
  - a `ListView` with the adapter
- **Settings:** stored in `SharedPreferences "perplex"` under the keys `serverUrl`, `token`, and `transcode`. Load them in `onCreate`; save them on Connect and when the switch changes. Use `http://192.168.1.100:32400` as the default URL.
- **Threading:** one `ExecutorService` (single thread) for network work and a main-thread `Handler` for UI updates. `onDestroy` calls `endTranscode()` and then `executor.shutdown()`, so the queued stop request still runs.
- **Connect:** with no token, show "Paste your Plex token, then tap Connect." and stop. Otherwise create the client, clear the history, show "Connecting to <url>", load the sections, and show "Libraries" with "Loaded n libraries.".
- **Navigation:** tapping a non-playable item pushes `(title, items)` onto a history stack and loads its key. If that fails, pop the stack and show the error. Back (the button or the system back gesture) first stops playback if a video is showing; otherwise it pops the stack and restores the previous list; with an empty stack it exits the activity. The Back button is enabled only while the stack isn't empty.
- **Transcode session:** a `currentTranscode` field holds the active `PlexTranscode`. `endTranscode()` takes it, sets the field to null, and runs `session.stop()` on the executor.
- **Play:** call `endTranscode()` and read the Transcode switch on the main thread. On the executor, call `fetchPlayableDetails`, then either `client.startTranscode(item)` (Transcode on) or `buildDirectPlayUri` (off). On the main thread, store the session in `currentTranscode`, show the video frame, set the URI (`session.startUrl` or the direct-play URI), request focus, start playback, and enable Stop. **Stop** stops playback, hides the frame, calls `endTranscode()`, and shows "Playback stopped.".
- **Errors:** errors show their message in the status line. Never show or log the token.

**Gate 9:**

```bash
# local.properties: sdk.dir=<path to Android SDK>   (or set ANDROID_HOME)
./gradlew assembleDebug                 # Windows: .\gradlew.bat assembleDebug, or build-local.ps1
```

1. The build ends with `BUILD SUCCESSFUL`, and `app/build/outputs/apk/debug/app-debug.apk` exists.
2. `git ls-files -s gradlew` shows mode `100755`.
3. **Protocol check without a phone:** with Plex available, write a small `CheckTranscode` class in a scratch folder (not in `app/`), in `package com.perplex.app`. Compile it together with the app's own `PlexTranscode.java` using `javac` from JDK 17, and run it with the Plex URL and token in environment variables and a video's metadata key as the argument. It runs these checks in this order and exits non-zero if any fails:
   1. A new session's `startUrl` requested **without** `prepare()` returns 400.
   2. A new session's decision URL with `&X-Plex-Platform=Android` removed returns 400.
   3. `create`, `prepare()`, then `startUrl` returns a body starting with `#EXTM3U`; the first variant playlist it lists returns 200; then `stop()`.

   Run the checks that expect 400 first: a session created right after a successful `prepare()` from the same client id can return 200 without its own decision, which would hide a missing `prepare()`. Print status codes only, never the token.
4. If a phone or emulator is available, run `adb install -r app/build/outputs/apk/debug/app-debug.apk` (expect `Success`). Enter the Plex URL and token, tap Connect, open a library, and play one video with Transcode on and one with it off.

---

## Final report

Finish with:

1. A table of gates 0 through 9, each marked **pass**, **fail**, or **not run**, with the evidence (command and the key output lines).
2. Test counts: server and client.
3. `npm audit` results for both packages.
4. Anything you couldn't verify, and why.
5. Confirmation that `git status` is clean and that no database, APK, `local.properties`, `.env`, or token is committed: `git ls-files | grep -Ei "\.db|\.apk|local\.properties|\.env"` must print nothing.
