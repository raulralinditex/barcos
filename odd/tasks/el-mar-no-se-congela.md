# El mar no se congela

Estado: cerrada (S418). Rama: `multimap`. Versión: **0.22.2**.

Un tiro dentro de un frame mataba el `requestAnimationFrame`: el mapa se quedaba quieto y solo una
recarga lo devolvía. Ahora un frame malo se reporta y el mar sigue navegando.

## Specs

S418. **Un frame que falla no congela el mar.** Reporte del jugador (verbatim): "ahora, cuando hay misiones de comercio cada cierto tiempo se queda bloqueado el mapa y cuando se recarga la pagina vuelve a funcionar".
- El cuerpo entero del frame corre bajo la red (`runGuarded`), no solo `updateWorld`: el tiro real estaba en el bucle de comercio (`savePurse`, función que el mar no tiene) y en los paneles.
- Un tiro se reporta una vez por mensaje (banner + consola) y el frame siguiente se agenda igual: el jugador no pierde la travesía por un tick malo.
- La única salida que corta el bucle es la llegada a puerto, que entrega al jugador al astillero: `frameOnce` contesta `false` y `frame` no agenda otro frame, exactamente como el `return` temprano anterior al cambio.

## Tasks

- T1 — S418: `frame` envuelve el cuerpo entero y agenda el siguiente frame salvo llegada a puerto; `frameOnce` devuelve si hay que seguir. Ruta: inline.
- T2 — S418: la venta de una misión de comercio deja de llamar a `savePurse` y sincroniza la bolsa con `goldSynced`, que es lo que `saveGame` reconcilia. Ruta: inline.
- T3 — S418: `scripts/smoke-sea-frame-guard.mjs` (nuevo): cuenta frames con `requestAnimationFrame` envuelto antes de cargar la página, rompe un frame a propósito lanzando desde `clearRect` (dentro de `drawWindRose`, ya pasado el guard de `updateWorld`) y exige que el mar siga dibujando.
- T4 — Verificación: `npm test`, el smoke nuevo, `smoke-sea`, `smoke-trade-mission`, `smoke-trade-tab`.
- T5 — `scripts/smoke-trade-mission.mjs` vuelve a apuntar a la pestaña `comercio` y al botón de cancelar por capitana (roto por S413 en `5d4480b`). Ruta: inline, aprobado por el jugador.

## Log

L1 (pedido original, verbatim): "ahora, cuando hay misiones de comercio cada cierto tiempo se queda bloqueado el mapa y cuando se recarga la pagina vuelve a funcionar".

L2 (causa, medida): `workTradeMissions` llamaba a `savePurse()` al vender con `returnToPurse` encendido (S414). El mar no tiene esa función: `ReferenceError` dentro del frame, fuera del guard de `updateWorld`, y `requestAnimationFrame` no se volvía a agendar. La recarga "arreglaba" el mapa porque descartaba el estado que había lanzado.

## Cierre

Un solo commit, versión **0.22.1** (arreglo sin cambio de comportamiento ni de save).

RED medido con el smoke nuevo: sin el cambio, `S418: the sea must keep drawing after a frame threw (169 -> 169)` — los frames dejan de correr en el tiro y el `pageerror: savePurse is not defined` llega a la página. Con el cambio: el contador sigue subiendo y el fallo se reporta una vez.

Dos cosas que el trabajo dejó a la vista:
1. El primer intento del smoke medía el reloj del mundo guardado y daba `0 -> 0` en verde falso: un `ReferenceError` en el bucle de comercio ocurre ANTES de `saveGame`, así que la evidencia tenía que ser el número de frames, no el reloj. Se reescribió con `requestAnimationFrame` envuelto.
2. La primera versión del arreglo resucitaba el `return` temprano de la llegada a puerto como "nada más que dibujar", lo que dejaba el bucle agendado y la página cambiando de pantalla. Ahora ese frame contesta `false` y `frame` no agenda otro.

`npm test` **1915/1915**. Smokes en verde: `smoke-sea-frame-guard` (nuevo), `smoke-sea`, `smoke-trade-mission`, `smoke-trade-tab`.

L3 (pedido del jugador, verbatim): "commitea" — sobre el arreglo de `smoke-trade-mission`, que quedaba fuera del commit anterior por ser un test existente. Va en su propio commit (versión **0.22.2**), sin tocar el arreglo de S418.
