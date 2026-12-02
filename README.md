# PerPlex

PerPlex is a self-hosted web/PWA client for watching the movies and TV shows on your Plex Media Server without the official Plex apps. It runs on the same machine as Plex Media Server (or anywhere on your LAN), and phones, tablets, TVs, and browsers open it over home Wi-Fi. Each person gets their own profile with separate watch history, resume points, My List, and playlists.

> **Note:** This repository also includes the earlier standalone Android prototype (`app/` and Gradle files) for reference, though the web/PWA app (`server/` + `client/`) is the main app.

## Requirements

- **Node.js 22.18+** (uses built-in `node:sqlite`)
- A running **Plex Media Server** (on the same machine or reachable over your local network)

## Quick start

### Windows (PowerShell)

From the project folder:

```powershell
.\start-perplex.ps1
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

- Install or update the task: `.\scripts\install-autostart.ps1`
- Remove it: `.\scripts\install-autostart.ps1 -Remove`
- Stop the running server: `Get-NetTCPConnection -LocalPort 32410 -State Listen | % { Stop-Process -Id $_.OwningProcess }`

### Firewall & VPN notes (Windows)

Windows Firewall may block phones on your LAN until port `32410` is allowed. In PowerShell opened with **Run as administrator**:

```powershell
New-NetFirewallRule -DisplayName "PerPlex" -Direction Inbound -Protocol TCP -LocalPort 32410 -Profile Private -Action Allow
```

This only opens port `32410` on private (home) networks.

If you run a desktop VPN client on the host PC, it may block LAN devices from reaching PerPlex even with the firewall rule. Add `node.exe` (e.g., `C:\Program Files\nodejs\node.exe`) to your VPN's split-tunnel / bypass list and reconnect.

## First-time setup

Open `http://localhost:32410` on the host machine.

1. PerPlex attempts to detect a local Plex Media Server and read its token automatically (Windows Registry, macOS `Preferences.xml`, Linux `Preferences.xml`, or `PLEX_TOKEN`). If your Plex server is on another machine or auto-detection fails, enter the server URL and an `X-Plex-Token`.
2. Create a profile for each person. The first one is the admin. A 4-digit PIN is optional; profiles without one open with a tap.

The Plex token stays on the PerPlex server (`data/perplex.db`). Client devices never see it.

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
```

- **Server:** Node.js + Express + built-in `node:sqlite` (`server/`)
- **Client:** React + Vite + Tailwind CSS + hls.js (`client/`)
- **Environment variables:**
  - `PORT` (default `32410`)
  - `PERPLEX_DB_PATH` (default `data/perplex.db`)
  - `PLEX_TOKEN` (overrides local Plex token detection)

## Legacy Android prototype (`app/`)

The `app/` directory contains an earlier standalone Android prototype (`com.perplex.app`) that talks directly to a Plex server using a server URL and `X-Plex-Token`. To build it with Android Studio or Gradle, create a local `local.properties` pointing to your Android SDK (`sdk.dir=...`).

## License

MIT — see [LICENSE](LICENSE).
