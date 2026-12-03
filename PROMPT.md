# Build Your Own Custom Plex App (Plain-English Prompt)

You don't need to be a software engineer to build software tailored to how you actually want to use it.

Copy the prompt below into an empty folder and hand it to a frontier AI model (**Gemini Neon**, **Claude Opus / Fable**, or **GPT Astra**) inside a **coding agent** like Codex, Claude Code, or Antigravity (not a regular chat window). Tweak the preferences section first if you want it to look or behave differently. If you hit a snag or want to change something, just tell the agent to fix it.

Prefer to skip building it yourself? The finished **PerPlex** app is right here in this repo (see [README.md](README.md) or the step-by-step [SETUP.md](SETUP.md)).

---

## Copy-Paste Prompt

```text
I want to build my own clean, simple app for watching the movies and TV shows on my home Plex Media Server, without using the official Plex mobile apps.

I'm not a software engineer, so please keep the setup simple, explain things in plain English, and handle the technical choices for me.

### What I want it to do
- Connect to the Plex Media Server already running on my home computer (read-only: never change or delete my media files).
- Run locally on that computer so phones, tablets, and laptops on my home Wi-Fi can open it in a browser and save it to the home screen like an app.
- Give me a clean, dark, theater-style interface focused only on my own library.
- Support separate profiles for everyone in my household (with an optional quick PIN), each with their own watch progress, watch history, "My List," and custom playlists.
- Let me browse my Movies and TV Shows with simple sorting, genre filters, an "unwatched" filter, and search.
- Sync where I left off across devices automatically, show "Continue Watching" and "Up Next" on the home screen, and let me mark an episode, season, or whole show as watched.
- Include a smooth video player with direct playback when supported, automatic transcoding through Plex when needed, Skip Intro (when available), next-episode autoplay, quality/audio/subtitle controls, fullscreen, and Picture-in-Picture (plus AirPlay on Apple devices).

### A few guardrails
- Keep my Plex login/token strictly on my home computer. Phones and browsers should never see it.
- Keep watch history, profiles, and playlists stored locally in this app, separate from Plex's own watched status.
- Make first-time setup easy: detect my local Plex server automatically if possible, or walk me through connecting it.
- Give me a simple way to start it up (and optionally start it automatically when my computer turns on), plus plain-English notes if my firewall or VPN blocks my phone from connecting over Wi-Fi.

### My preferences (edit these to make it yours)
- App name: PerPlex (or pick your own)
- Look and feel: Dark background, clean posters, warm gold accent color
- Devices I mostly watch on: [e.g., Android phone, iPhone, iPad, laptop]
- Anything else I want added or removed: [e.g., a simple kids mode, bigger buttons, hide ratings]

### How I want to work together
1. Before building, ask me any quick questions you need (like what operating system my Plex computer runs) and give me a short, plain-English plan.
2. Pick a simple, lightweight setup that doesn't require installing complicated extra services.
3. Build it step by step and test your work as you go (including checking that my Plex token is never exposed to browsers).
4. Once it's ready, walk me through launching it on my computer and opening it on my phone over home Wi-Fi.
```
