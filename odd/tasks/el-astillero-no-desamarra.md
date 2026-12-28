# El astillero no desamarra a quien no zarpó

Estado: cerrada (S419). Rama: `multimap`. Versión: **0.22.3**.

El astillero aplicaba la posición del mar a la capitana propia de la flota en vez de a la que
timonea: con una capitana amarrada y otra navegando, la amarrada perdía su atraque y desaparecía del
mar. Es el mismo defecto que S407 arregló dentro del mar, sin arreglar en el astillero.

## Specs

S419. **La posición del mar es de la capitana que timonea, no de la capitana propia de la flota.** Reporte del jugador (verbatim): "selecciono capitana en el astillero, le doy a zarpar, aparecen los barcos como amarrados y despues de un segundo desaparecen del mar, si vuelvo a entrar al astillero ahí estan".
- `reconcileCaptainPosition` acepta `helmId` y ajusta ESA capitana; sin `helmId` mantiene la regla anterior (la capitana propia de la flota), porque adivinar sería peor que el defecto.
- Una capitana amarrada cuyo `yardId` no es el astillero que la posición del mar nombra no se mueve: la posición habla de la timonel, no de ella.
- La capitana que sí zarpó sigue entrando a puerto por su posición (S163-E), y una recién zarpada sigue sin desamarrarse por estar dentro del radio de su astillero de salida (S255, `stationYardId`).

## Tasks

- T1 — S419: `helmId` en `reconcileCaptainPosition` (`src/model/fleet.js`) y el astillero lo lee de `world.activeId`. Ruta: inline, test-first.
- T2 — S419: `test/captain-mooring-helm.test.js` (nuevo, 3 tests). Ruta: inline, test-first.
- T3 — S419: `scripts/smoke-moored-companion.mjs` (nuevo): reproduce el flujo real (astillero → elegir capitana → Zarpar → mar → volver al astillero → zarpar la otra).
- T4 — Verificación: `npm test`, el smoke nuevo, `smoke-two-captains`, `smoke-two-captains-fleet`, `smoke-sea-squadrons`, `smoke-anchor-yard`.
- T5 — `scripts/smoke-two-captains.mjs`: la semilla pone la timonel exactamente sobre el atraque de `puerto-casa` (seed 4242, anillo de 110 m), que bajo S419 es una capitana amarrada y no una que navega. Se mueve a `(0, 4000)`. Aprobado por el jugador ("ok").

## Log

L1 (pedido original, verbatim): "tengo un bug, selecciono capitana en el astillero, le doy a zarpar, aparecen los barcos como amarrados y despues de un segundo desaparecen del mar, si vuelvo a entrar al astillero ahí estan".

## Cierre

Versión **0.22.3** (arreglo sin cambio de formato de save).

RED medido dos veces, y la segunda es la que vale:
1. **Modelo**: los 3 tests de `test/captain-mooring-helm.test.js` fallan sin el arreglo — `capA@puerto-casa` pasa a `capA@null` al reconciliar con la posición de la timonel en mar abierto.
2. **Navegador**: `smoke-moored-companion` da 4 fallos contra el árbol sin arreglar, con el síntoma textual del jugador (`capA@sea` en la hoja del astillero, y el HUD nombrando a la capitana anterior).

Un falso positivo propio, que costó una vuelta: la primera versión del smoke leía el guardado 2,5 s después de abrir el mar, antes del autoguardado de 3 s, así que medía la semilla del astillero y no la travesía. Parecía que el timón seguía en la capitana anterior cuando ya estaba bien. Se corrigió la espera, no el código.

**Un defecto propio, y fue el que costó la vuelta larga**: al cablear S420 (`writeHelmAfloat` cambiando el escuadrón entero) importé `withActiveSquadron` desde `fleet.js`, donde no vive — está en `world.js:349`. Un import nombrado que no existe es un error de enlace del módulo: `app.js` entero dejaba de evaluar, así que la pantalla del astillero no arrancaba y dos smokes morían por falta de DOM. Yo lo había diagnosticado como "el `helmId` rompe `smoke-anchor-yard`" y era falso: era mi import. Medido al aislarlo, con el import quitado y `helmId` puesto, `smoke-anchor-yard` y `smoke-moored-companion` están verdes a la vez. S420 quedó fuera de este commit: sin esa pieza, `writeHelmAfloat` sigue escribiendo solo `activeId`, que es la regla que este arreglo no necesita cambiar.

`npm test` **1918/1918** (1915 previos + 3 nuevos). Smokes en verde: `smoke-moored-companion` (nuevo), `smoke-two-captains`, `smoke-two-captains-fleet`, `smoke-sea-squadrons`, `smoke-anchor-yard`, `smoke-sea`.
