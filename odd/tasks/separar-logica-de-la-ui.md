# Juego de barcos — separar la lógica de la UI (Lote G)

Estado: planificado, sin empezar. Se ejecuta DESPUÉS de T6b (refactor de `sea.js`, worker myatxohn). Sin commitear código.

## Specs

G0. Regla de frontera (objetivo, no descripción de lo actual): `src/model/` no usa `document`, `window` ni `localStorage`; sus funciones reciben valores explícitos y devuelven valores nuevos y eventos; los adaptadores de `src/ui/` aplican los efectos (DOM, canvas, navegación, relojes, semillas aleatorias, E/S de almacenamiento). No se mueve: dibujo, cámara, entrada de puntero/teclado, DOM, navegación.
G1. Persistencia y liquidación → `src/model/sea-save.js`: `prepareSave(live, stored, claims) -> { payload, fleet, settled }`. El adaptador conserva lecturas, escrituras, confirmación tras éxito y rollback. Primer test: una escritura de partida fallida seguida de reintento acredita una venta de pesca UNA vez; fijar la forma del payload (heredado y de combate). Smokes: `smoke-sea-purse-holds.mjs` (los cuatro escenarios), `smoke-sea-save-merge.mjs`. Toca: módulo/test nuevos y `src/ui/sea.js`.
G2. Orquestación de misiones → `src/model/mission-step.js`: paso puro POR CAPITANA `stepCaptainMission(input, dt)` y `resumeCaptainTrade(input)` (decisión L5: un paso sobre todas las capitanas no ve la escritura de flota de cada salida autónoma; los bucles y esa escritura se quedan en `sea.js`). Contrato original descartado: `stepMissions(snapshot, dt) -> { snapshot, events, holdClaims }`. Primer test: dos capitanas, una aparcada y otra vendiendo; sólo cambian el monedero y la bodega de la que vende. Smokes: `smoke-sea-purse-holds`, `smoke-fishing`, `smoke-trade-mission`. Depende del contrato de liquidación y reclamos de G1.
G3. Amarre y suministros → `src/model/sea-port-step.js`: `stepPort(snapshot, dt) -> { snapshot, events, navigation }`. Primer test: una escuadra con misión pasa por un atraque mientras el timón seco llega a su refugio ordenado. Smokes: `smoke-supply-recall`, `smoke-yard-entry-from-sea`. Coordinar la representación de órdenes con G2.
G4. Combate, pérdidas y botín → `src/model/sea-battle-step.js`: `stepBattle(snapshot, dt, rngState) -> { snapshot, rngState, events, claims }`. Primer test: un intercambio escolta/fuerte con semilla fija no muta la entrada y conserva el orden de disparos. Smokes: `smoke-fort-combat`, `smoke-handover`, `smoke-own-wreck`. Puede tocar `sea-combat.js` (ayudantes que mutan). Depende del contrato de reclamos de G1. NOTA: `smoke-handover` ya falla antes de la revisión: usar la tabla de smokes de referencia.
G5. Restauración y victoria → `src/model/sea-restore.js` y `sea-transition.js`: `restoreSea(saved, fleet, seed) -> snapshot`; `transitionVictory(snapshot, seed) -> { snapshot, effects }`. Primer test: precedencia heredada de reservas/combate y de la restauración del observador; luego victoria única y reembolso de presupuestos de misión. Smokes: `smoke-victory`, `smoke-refit-boot`. Depende de la forma de guardado de G1 y del snapshot de G2-G4.
G6. Decisiones del astillero → `src/model/yard-actions.js`: `purchase(input, id)`, `trade(input)`, `selectSailingCaptain(input) -> result` (inyectar el id, porque `toRuntimeShip` usa reloj y azar). Primer test: una compra asequible selecciona la capitana local sin mutar la entrada; luego una operación del mercado actualiza la bodega correcta. Smokes: `smoke-launch-selects`, `smoke-refit`, `smoke-market`. Toca `src/ui/app.js`.
G7. Reubicar `src/model/catalogue-storage.js` y `src/model/settings-storage.js` a `src/storage/` (ajustar imports en `app.js`, `sea.js`, `settings-tab.js`). HECHO (autorizado por el usuario: solo cambia la ruta de import en `test/catalogue.test.js` y `test/review-f4.test.js`). `test/storage-boundary.test.js` fija que `src/model/` no toca `localStorage` ni importa de `src/storage/`.

## Tasks

- T1 (G1) persistencia y liquidación — route: worker — commit: —
- T2 (G2) misiones — route: worker, tras G1 — commit: —
- T3 (G3) amarre y suministros — route: worker, tras G2 (órdenes) — commit: —
- T4 (G4) combate, pérdidas y botín — route: worker, tras G1 — commit: —
- T5 (G5) restauración y victoria — route: worker, tras G1-G4 — commit: —
- T6 (G6) decisiones del astillero — route: worker, en paralelo con T1-T5 (toca `app.js`, no `sea.js`) — commit: —
- T7 (G7) reubicación del almacenamiento — HECHA — commit: ver `git log -- src/storage`
- T8 verificación independiente final (guardado, misiones, combate) — commit: —

## Log

L1. Usuario: "tenemos separado los graficos de la logica?" Respuesta: el modelo (81 archivos) es puro salvo dos módulos de almacenamiento; la UI (`sea.js` 7.3k, `app.js` 4.3k) mezcla guardado, misiones y combate con el dibujo.
L2. Usuario: "si, plantealo y lo hacemos despues del T6b".
L3. Plan tomado de un inventario de solo lectura (explorador myau52ne). Los nombres de función son más estables que las líneas mientras T6b mueve `sea.js`.
L4. Reglas heredadas: cada unidad empieza por un test rojo; la liquidación del monedero nunca mueve `goldSynced` al acreditar (`src/model/purse.js`); un test EXISTENTE que falle por un cambio nuevo se reporta y no se edita. Decisiones cerradas: dureza de fuertes de conquista = 1; bucle de oro del mercado conocido; modelo de viaje eliminado; S8b y S14 siguen bloqueadas por el usuario.
L5. Decisión técnica (agente): G2 va por capitana porque `sea.js` escribe la flota en cada salida autónoma y puede reemplazar `state.fleet`/limpiar reclamos; un paso sobre todas las capitanas no lo observaría y un cursor de reanudación sería más frágil. Primer intento del worker parado sin cambios por esto.
