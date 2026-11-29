# UI boundaries for behavior-preserving changes

Keep screen coordination in `app.js` and `sea.js`; move narrow presentation units into modules with explicit dependencies. The extracted views preserve the original drawing and DOM operations, not a new design.

## Where to work

| Module | Responsibility |
| --- | --- |
| `app.js` | Shipyard actions, state, persistence and view coordination |
| `ship-canvas.js` | Ship silhouette drawing; reads canvas width and display scale on each draw |
| `sea.js` | Sea lifecycle, input, simulation coordination and persistence |
| `sea-state.js` | Initial live state; documents late yard fields and save-ownership lifetimes |
| `duel-panel-view.js` | Duel DOM rendering and private redraw signature; reads live combat settings |
| `settings-tab.js` | Existing settings presentation boundary |

## Saved-game ownership stays in the screens

Do not replace the sea's merge with a write of its entire in-memory fleet. The yard can buy, refit or load a hull while the sea page is open, so sea writes must reconcile against the latest stored fleet. Losses remain known throughout the voyage; hold claims are consumed when published. These are different lifetimes, not interchangeable caches.

Preserve the shared purse/market reconciliation, per-hull supplies, legacy save adoption and storage keys/formats. Watcher mode must not rewrite a moored fleet. Yard actions must keep their existing order of state changes, writes and redraws. Persistence was intentionally not extracted in this cleanup.

## Check before and after

Start the development server once:

```sh
node scripts/serve.mjs
```

In another terminal:

```sh
npm test
node scripts/smoke-cleanup.mjs
node scripts/smoke-throttle-time.mjs
node scripts/smoke-go-to-sea.mjs
node scripts/smoke-sea-save-merge.mjs
```

The cleanup guard asserts startup, W/S controls, reload and a moored watcher in fresh browser contexts. For CSS changes, capture and compare the same browser's computed banner styles:

```sh
BANNER_SNAPSHOT=/tmp/barcos-banners.json node scripts/smoke-cleanup.mjs
# Make the CSS change, then compare against that snapshot.
BANNER_BASELINE=/tmp/barcos-banners.json node scripts/smoke-cleanup.mjs
```

Canvas tests pin ordered drawing traces. Duel-view tests check DOM columns, bars, signature reuse and live readings. Browser smoke scripts that only print observations are not asserting proof; inspect their error output. A pre-existing failing test must be investigated and left unchanged unless its correction is explicitly authorized.
