# Juego de barcos

Browser game: build a fleet from a budget, sail it and fight. The naval model (masses, draft,
sail and oar propulsion) is the engine; there is no bundler, only ES modules.

## Requirements

- Node 20 or newer (the tests use `node --test`).
- For the smoke scripts only: `npm install`, then `npx playwright install chromium`.

## Run it

```sh
node scripts/serve.mjs          # http://127.0.0.1:8765/index.html  (optional port as argument)
```

The server sends `Cache-Control: no-store`, listens on the loopback interface only and serves
just `index.html`, `sea.html`, `config.html`, `src/` and `assets/`.

## Mercado

Select a hull in the Mercado tab. **Vender todo** sells its goods that the yard buys,
except commodities containing trade-mission cargo and fish while a fishing mission is
active. Other cargo stays aboard; the notice shows the total earned.

## Tests

```sh
npm test                        # unit tests: node --test test/*.test.js
node scripts/smoke-<name>.mjs   # browser smoke (Playwright); needs the server above running
```

## Layout

- `src/model/` — pure game rules, no DOM.
- `src/ui/` — the shipyard screen (`app.js`) and the sea (`sea.js`).
- `src/i18n/` — Spanish and English strings (both must keep the same keys).
- `src/data/` — the naval data tables.
- `test/` — unit tests; `scripts/` — smoke, measure and probe scripts.
