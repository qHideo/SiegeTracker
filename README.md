# Siege Tracker

A native desktop tracker for Rainbow Six Siege, built with **Rust + Tauri 2** and a
small vanilla TypeScript frontend. It shows player stats, recent matches, operator
breakdowns, side-by-side comparisons, ranked leaderboards and ban checks, and can
notify you when a tracked player finishes a match.

Data comes from the [stats.cc](https://stats.cc) Siege API through a proxy hosted
alongside the Discord bot, so the stats.cc key never leaves the server. Every
screen carries the required `Powered by stats.cc` credit.

![Siege Tracker leaderboard](docs/screenshot.png)

## Architecture

```
src/                 TypeScript UI (Vite)
src-tauri/src/lib.rs Rust commands: proxy client, tracked players, notifications
                     Tauri plugins: opener, notification
```

The app never talks to stats.cc directly. Rust calls the proxy's read-only API:

```
GET /api/profile/{platform}/{username}
GET /api/profile/{id}/matches?limit=8
GET /api/profile/{id}/operators
GET /api/compare?platform=pc&a=Name&b=Name
GET /api/leaderboard?stat=rp&platform=all
GET /api/config
```

The proxy is part of the `R6StatsBot` project (`API_ENABLED=true`) and caches
profiles for 60 s, matches for 45 s, operators for 5 minutes and leaderboards for
2 minutes, with a per-IP limit of 60 requests a minute.

## Requirements

- Node.js 22+
- Rust (stable) with the MSVC toolchain
- WebView2 (already present on Windows 11)

## Development

```bash
npm install
npm run tauri dev
```

The window opens with the default proxy at `http://172.255.203.137:19325`.
Change it in **Settings** if the proxy moves.

## Build

```bash
npm run tauri build
```

The NSIS installer is written under `src-tauri/target/release/bundle/nsis/`.

## Features

- **Dashboard** — search a player and get season KPI cards (matches, win rate,
  K/D, kills) with last-season comparisons, ranked-point progression, a K/D
  trend chart, tabbed Overview / Matches / Operators / Maps views, and
  season, playlist and map filters.
- **Last session recap** — groups recent matches into play sessions and shows
  W/L, RP change, K/D and best/worst map for the latest one.
- **Most played operators** — attackers and defenders split by rounds, win
  rate and K/D, plus side filters and full operator tables.
- **Top maps** — win rate and K/D per map from your recent matches.
- **Match detail** — click a match for the scoreboard, round results and kill feed.
- **Compare** — two players side by side for the current season.
- **Leaderboard** — top 10 by rank points, wins, kills, deaths, losses or abandons.
- **Ban check** — active Ubisoft bans, third-party bans and cheat flags.
- **Tracked players** — stored locally; checked every minute for a finished match,
  with a desktop notification and an in-app toast.
- **In-game overlay** — `Ctrl+Shift+S` toggles a click-through panel over the
  game with your rank, season record and a squad list built from Tracked
  players. It refreshes when shown. Set your own platform and username under
  Settings. The overlay is a separate always-on-top window: no injection, no
  game memory reads, no input automation.
- **Settings** — proxy URL and overlay profile, stored in the app data directory.

## Notes

- Tracked players are polled through the proxy every 60 s while the app is open.
  For a handful of players that is fine on stats.cc's Free plan; for wider use,
  move the stats.cc application to Paid or switch the proxy to webhook-backed
  events (stats.cc `match.ended` → proxy → app).
- Ubisoft has no official public API for Siege stats; stats.cc is the data source.
  The proxy isolates that choice, so switching upstream later touches one file.
- stats.cc attribution is required on Free/sandbox plans. Do not remove the
  "Powered by stats.cc" footer or use the stats.cc name/logo in the app's name,
  icon or advertising.
- The overlay draws a normal always-on-top window. Run Siege in borderless or
  windowed mode; exclusive fullscreen hides it. Third-party overlays can still
  run into anti-cheat or competitive-integrity rules — stats.cc is whitelisted
  and this app is not. Treat it as a casual tool and check Ubisoft's current
  policy before using it in ranked.
