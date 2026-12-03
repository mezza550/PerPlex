# PerPlex

PerPlex is a self-hosted web/PWA client for watching the movies and TV shows on your Plex Media Server without the official Plex apps. It runs on the same machine as Plex Media Server (or anywhere on your LAN), and phones, tablets, TVs, and browsers open it over home Wi-Fi. Each person gets their own profile with separate watch history, resume points, My List, and playlists.

> **Note:** This repository also includes the earlier standalone Android prototype (`app/` and Gradle files) for reference, though the web/PWA app (`server/` + `client/`) is the main app.

**Status:** PerPlex works end to end on a home network and is shared as a starting point for others to build on. Read [Known gaps](#known-gaps) before relying on it, and don't expose it to the internet.

*PerPlex is an independent, unofficial project and is not affiliated with or endorsed by Plex, Inc.*

## Requirements

- **Node.js 22.18+** (uses built-in `node:sqlite`)
- A running **Plex Media Server** (on the same machine or reachable over your local network)

## Quick start

**New to PerPlex? Follow the step-by-step [setup guide](SETUP.md).** It covers Plex requirements, installing on Windows, macOS, or Linux, connecting phones, and building and installing the Android app. The commands below are the short version.

### Windows (PowerShell)

From the project folder:

```powershell
powershell -ExecutionPolicy Bypass -File .\start-perplex.ps1
```

### macOS / Linux (or manual start on Windows)

```bash
npm run install:all
npm run build
npm start
```

The first run installs packages and builds the frontend, which takes a minute. When it's ready it prints addresses like:

```text
Local PC:   http://localhost:32410
Phones/TV:  http://192.168.1.100:32410  (Wi-Fi)
```

### Auto-start on Windows sign-in (optional)

You can register a Windows scheduled task named **PerPlex** that starts the server hidden whenever you sign in, logging output to `data\perplex.log`:

- Install or update the task: `powershell -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1`
- Remove it: `powershell -ExecutionPolicy Bypass -File .\scripts\install-autostart.ps1 -Remove`
- Stop the running server: `Get-NetTCPConnection -LocalPort 32410 -State Listen | % { Stop-Process -Id $_.OwningProcess }`

### Firewall & VPN notes (Windows)

Windows Firewall may block phones on your LAN until port `32410` is allowed. In PowerShell opened with **Run as administrator**:

```powershell
New-NetFirewallRule -DisplayName "PerPlex" -Direction Inbound -Protocol TCP -LocalPort 32410 -Profile Private -Action Allow
```

This only opens port `32410` on private (home) networks.

If you run a desktop VPN client on the host PC, it may block LAN devices from reaching PerPlex even with the firewall rule. Add `node.exe` (e.g., `C:\Program Files\nodejs\node.exe`) to your VPN's split-tunnel / bypass list and reconnect.

## First-time setup

Open `http://localhost:32410` on the host machine. Until setup is finished, PerPlex only accepts setup requests from that machine, because setup can read the local Plex token and creates the admin profile. (If PerPlex runs somewhere you can't open a local browser, such as a Docker container, set `PERPLEX_ALLOW_REMOTE_SETUP=1` for the first run.)

1. PerPlex attempts to detect a local Plex Media Server and read its token automatically (Windows Registry, macOS `Preferences.xml`, Linux `Preferences.xml`, or `PLEX_TOKEN`). If your Plex server is on another machine or auto-detection fails, enter the server URL and an `X-Plex-Token`.
2. Create a profile for each person. The first one is the admin, and it always signs in with its PIN or password. For other profiles a 4-digit PIN is optional; profiles without one open with a tap.

The Plex token stays on the PerPlex server (`data/perplex.db`). Client devices never see it, and PerPlex only sends it to the saved Plex address. Changing the server address in Settings requires that server's token.

## Install as an app on a phone or tablet

- **iPhone / iPad:** open the "Phones/TV" address in Safari, tap Share, then **Add to Home Screen**.
- **Android:** open the address in Chrome, tap the menu, then **Add to Home screen**.

Reserving the host PC's local IP address in your router's DHCP settings keeps the address from changing.

## Features

- **Home:** Continue Watching, Up Next, My List, recently added movies and TV.
- **Browse & Search:** Library views with sort, genre, and unwatched filters, plus global search.
- **Cross-device Resume:** Progress saves every 10 seconds and on pause/close.
- **Watch Tracking:** Mark a movie, episode, season, show, or "watched up to here" as watched. Playing past 90% (or into end credits) marks items watched automatically.
- **History & Lists:** Watch history grouped by day, plus My List and custom playlists (play all, shuffle, reorder).
- **Player:** Skip intro (when Plex has intro markers), next-episode countdown, quality/audio/subtitle selection, Picture-in-Picture, fullscreen, and AirPlay on Apple devices.
- **Direct Play & Transcoding:** Direct-plays compatible files and proxies Plex's HLS transcoder for everything else.

History and watch progress live in PerPlex's own SQLite database (`data/perplex.db`), separate from Plex's watched status.

## Development

```bash
npm run install:all
npm run dev:server        # API on :32410, restarts on changes
npm run dev:client        # Vite on :5173, proxies /api to :32410
npm run build             # production build into client/dist
npm run test:server       # server tests (sign-in, Plex token handling, setup limits)
npm --prefix client test  # client tests (media action menu)
```

- **Server:** Node.js + Express + built-in `node:sqlite` (`server/`)
- **Client:** React + Vite + Tailwind CSS + hls.js (`client/`)
- **Environment variables:**
  - `PORT` (default `32410`)
  - `HOST` (default `0.0.0.0`, all network interfaces)
  - `PERPLEX_DB_PATH` (default `data/perplex.db`)
  - `PLEX_TOKEN` (overrides local Plex token detection)
  - `PERPLEX_ALLOW_REMOTE_SETUP` (set to `1` to allow first-run setup from another device)

### Code map

- `server/index.js`: Express app, route mounting, and the startup banner.
- `server/db.js`: SQLite schema and settings. `server/auth.js`: password hashing, sessions, and access checks.
- `server/plex.js`: Plex API calls and media normalization. `server/localPlex.js`: reads the local Plex token.
- `server/routes/`: `setup` (first run and Plex connection), `auth` (profiles), `library`, `watch` (progress and history), `lists` (My List and playlists), `stream` (playback, HLS proxy, artwork, subtitles).
- `client/src/pages/`: one file per screen. `client/src/components/Player.tsx` is the video player.

## Known gaps

- **Home network only.** PerPlex serves plain HTTP and is built for a trusted LAN. Put it behind HTTPS and a proper login before exposing it anywhere else.
- **No sign-in attempt limits.** PINs are 4 digits and there's no lockout after repeated wrong guesses.
- **Watch status isn't synced with Plex.** PerPlex keeps its own history and progress; marking something watched in PerPlex doesn't change Plex, and the reverse.
- **Movies and TV only.** Music and photo libraries are skipped.
- **Playback sessions live in memory.** Restarting the server interrupts anything currently playing.
- **One Plex server per PerPlex install.**
- **Limited tests.** Server tests cover sign-in, Plex token handling, and setup limits; client tests cover the media action menu. There are no end-to-end or player tests.
- **One large client bundle** (about 900 KB before compression). Splitting pages with `import()` would speed up the first load on phones.

## Legacy Android prototype (`app/`)

The `app/` directory contains an earlier standalone Android prototype (`com.perplex.app`) that talks directly to a Plex server using a server URL and `X-Plex-Token`. It doesn't use PerPlex profiles or history. To build and install it, see [The Android app](SETUP.md#5-the-android-app-optional) in the setup guide.

## License

MIT — see [LICENSE](LICENSE).
