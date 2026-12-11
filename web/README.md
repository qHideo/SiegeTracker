# SiegeTracker Web

A browser dashboard for the same stats.cc proxy the desktop app uses. It is a
single self-contained page: no framework, no build step beyond the wrapper
script, and no runtime dependencies. Sample data renders immediately; connect a
proxy to search live players.

## Files

- `dashboard.html` — the artifact-ready source. Starts with `<title>`, meta and
  `<style>` and has no document wrapper, because artifact publishers supply the
  head and body.
- `build.mjs` — wraps `dashboard.html` in a doctype, charset and viewport meta
  and writes `index.html`. Run it from the repository root:

  ```bash
  node web/build.mjs
  ```

- `index.html` — the generated standalone page for browsers and static hosting.
  Edit `dashboard.html`, then rerun the build. Do not edit `index.html` by hand.

## Running it

Open `index.html` directly for the sample dashboard, or serve the folder:

```bash
npx serve web
```

The live proxy (`http://172.255.203.137:19325`) is HTTP and sends
`access-control-allow-origin: *`, so the page must also be served over HTTP.
A page served over HTTPS cannot call the HTTP proxy; browsers block the request
as mixed content. The connect panel reports that case instead of failing
silently.

## Live data

Use the gear button in the top bar, enter the proxy URL, choose the platform,
and connect. Then search a username. The page uses these read-only routes:

```
GET /api/health
GET /api/config
GET /api/profile/{platform}/{username}
GET /api/profile/{id}/matches?limit=20
GET /api/profile/{id}/operators
GET /api/profile/{id}/sessions?playlist=ranked
```

Stats.cc requires the "Powered by stats.cc" credit; the footer links to it.
