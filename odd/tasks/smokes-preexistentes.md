# Smokes que fallan de antes

Estado: informativo. Rama: `pesca`.

Corrida completa de los 136 smokes el 2026-12-28 sobre `94c884e`: **95 verdes, 41 rojos**.

## Lo que se midió

Once de los cuarenta y uno se corrieron contra el árbol base (`git worktree` de `94c884e`, servidor en
8766) y **los once fallan idéntico ahí**:

`smoke-buy-hull`, `smoke-tabs`, `smoke-combat`, `smoke-sale`, `smoke-oars`, `smoke-levels`,
`smoke-settings`, `smoke-turning`, `smoke-fog`, `smoke-flags`, `smoke-handover`.

O sea: **son preexistentes, no regresiones de esta rama**. Los otros treinta no se verificaron uno por
uno contra base; se asume el mismo estado porque ninguno toca el código que esta rama cambió
(`fleet.js`, `records.js`, `orders.js`, `trade-mission.js`, `sea-camera.js`, `sea.js`), pero eso es una
inferencia y no una medición.

## Los patrones que aparecen

- **`Timeout` esperando un elemento "not visible"** (`smoke-buy-hull`): el elemento existe y resuelve,
  pero Playwright lo considera no visible. Apunta a un cambio de layout que dejó pestañas ocultas.
- **Conteos exactos de UI** (`smoke-tabs`: "the settings tab mounts every block, got 27"): el número
  esperado quedó viejo cuando se agregaron bloques de configuración (por ejemplo el radio de patrulla
  de S422).
- Varios son de combate/daño/presas y de pantallas del astillero que no se tocaron en esta rama.

## Por qué no se arreglan ahora

Arreglar 41 smokes es un trabajo propio y grande, y mezclarlo con la pesca o con el refactor haría
imposible revisar cualquiera de los dos. Quedan **anotados con su medición** para que una sesión
dedicada los tome sabiendo cuáles son reales y cuáles son deuda de fixture.

Lo que sí quedó garantizado: **`npm test` en 1977/1977**, y los smokes que cubren todo lo que esta rama
cambió están verdes (`smoke-sea`, `smoke-sea-zoom`, `smoke-sea-frame-guard`, `smoke-moored-companion`,
`smoke-two-captains`, `smoke-anchor-yard`, `smoke-repair-mooring`, `smoke-quay-moored`, `smoke-fleet`,
`smoke-trade-mission`, `smoke-trade-tab`, `smoke-shipyard-from-sea`, `smoke-yard-captains`,
`smoke-missions-level-change`, `smoke-fort-garrison`, `smoke-purse`, `smoke-sea-squadrons`,
`smoke-minimap-camera`, `smoke-sea-save-merge`).
