# Behavior-preserving cleanup of Barcos
Branch: `refactor/limpieza-gradual` (base `0cb0ae2`); delivery: `ask-on-risk`, local commits only. Runner: `npm test`; browser checks use the development server on port 8765 and fresh Playwright contexts.
Objective: carry out the approved incremental cleanup, preserving gameplay, presentation and saved games.

## Specs

S1. User request: "estamos con los barcos un juego en html5 investiga el codigo y planteame formas de mejorarlo, no quiero cambiar el funcionamiento, quiero mejorar y  limpiar el codigo".
S2. Behavior constraint: "no quiero cambiar el funcionamiento". Verify the affected public UI and saved records; do not change rules, balance, controls, appearance, storage keys or formats.
S3. Implementation approval: "ok, dale". This accepts the preceding staged recommendation: functional checks and proven small duplication first, incremental view extraction next, persistence last. No framework migration or unrelated feature work.

## Tasks

T1 | S1-S3 | Add asserting browser cleanup guard for startup, controls, watcher and reload; establish baseline including computed banner styles | route: parent | done | evidence: job-3 exit 0; cleanup/throttle/watcher/merge smokes pass, 1291 tests pass | commit: 81bbeb0.
T2 | S1-S2 | Remove only proven duplicate banner declarations after cascade equivalence check | route: parent | done | evidence: job-4 exit 0, computed banner styles identical, 1291 tests pass, diff check clean | commit: fae5f18.
T3 | S1-S2 | Document and characterize late sea-state initialization/lifetimes, preserving absent-property semantics | route: parent | done | evidence: 8 focused and 1293 suite tests pass, no runtime semantics changed | commit: pending.
T4 | S1-S2 | Extract two independent views: sea duel panel (worker sea) and shipyard canvas (worker yard), preserving drawing/DOM, redraw signature and effects | route: two parallel gentle-ai-workers, disjoint surfaces | in_progress | commit: pending for each slice.
T5 | S1-S2 | Separate shipyard task merged into T4 to track the parallel view unit together | route: none | dropped (scope retained in T4) | commit: N/A.
T6 | S1-S2 | Deduplicate the proven fort-shot calculation and assess persistence boundaries; keep persistence unchanged unless a small equivalence-proven extraction is justified | route: parent | pending | commit: pending.
T7 | S1-S3 | Run independent risk verification and final unit/browser seam checks; close reviewable local commits | route: parent + gentle-ai-verify | pending | commit: pending.

## Log

L1 (verbatim): "estamos con los barcos un juego en html5 investiga el codigo y planteame formas de mejorarlo, no quiero cambiar el funcionamiento, quiero mejorar y  limpiar el codigo".
L2 (verbatim, implementation approval): "ok, dale".
L3. Current audit: sea.js 4664 lines, app.js 3628, styles.css 2897. createSeaState is already wired; old cleanup notes are stale. CSS banner declarations repeat but are dynamically used. Baseline before writes: npm test exit 0, 1291 pass, 0 fail/skip; git clean. Browser checks not yet observed.
L4. Forecast: about 1000-1400 authored added/deleted lines, mostly moving view code. Each behavior-preserving unit gets its own local commit; no publishing requested. Slice boundaries are local work-unit commits. The ~400-line guideline is advisory, not a code-golf gate.
L5. Test-first exception for mechanical extraction/CSS deduplication: no meaningful failing behavioral test should exist on the original code, because behavior must stay unchanged. Add characterization checks first and compare before/after; any new helper/factory rule with a meaningful failing assertion uses RED/GREEN. Never weaken or silently edit an existing failing test. Existing test failures require investigation and human confirmation per project policy.
L6. Risk: item 3 (shared view/helpers consumed by existing behaviors); item 4 (cross-tab persistence ownership, if changed). Storage semantics stay intact by default. One independent verifier will check the final affected interactions. Browser contexts are ephemeral; no player profile or external database is touched.
L8. First new cleanup guard failed (job-2, exit 1) at its startup assertion after a 30s Playwright timeout. Diagnostic on the unchanged game returned the real HUD string `Cleanup captain — Galeón pequeño`, not the guard's assumed bare name. Corrected only the new guard to assert the full existing label; no game bug or existing-test failure found. Also avoid forcing a second save when checking reload persistence, since natural simulation frames may move a hull. The corrected check is running as job-3; downstream commands in job-2 did not execute.
L7. Explorer confirmed two independent several-minute slices: shipyard canvas app.js:871-1015 (145 lines) and sea duel panel sea.js:3692-3813 (122 lines), with disjoint source/new tests. These fire the parallel Writer rule; launch together after baseline. T3 will keep yards/activeYardId absent until initialized, since explicit undefined would change object shape unnecessarily. An anomalous font literal in sea.js is an unverified separate bug and is deliberately not corrected here. Existing server on 8765 responds; session does not own or stop it.
