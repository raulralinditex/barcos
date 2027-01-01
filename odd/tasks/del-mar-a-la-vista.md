# Del mar: la misión a la vista, el nombre del puerto, la mercante que zarpa sola y el panel de combate de la capitana

Estado: cerrada (S408-S411). Rama: `multimap`.

Cuatro pedidos del jugador sobre lo que el mar muestra y sobre quién manda a una mercante. Los tres primeros son visibilidad y autonomía de las misiones de comercio (S387-S407); el cuarto es el panel de combate.

## Specs

S408. **El panel de detalle del mar dice en qué misión está la capitana, de dónde a dónde y cuánto ganó.** Pedido (verbatim): "cuando estas en el mar, en el panel de detalle tiene que poner en que mision esta desde donde a donde y cuanto ha ganado".
- El panel es el `.hud-ship` (`sea.html:12-40`), que hoy sólo muestra la capitana del timón y ninguna misión.
- La fila se ve sólo cuando la capitana del timón tiene misión; sin misión queda oculta (mismo patrón que `#hud-oars-row` y `#hud-census-row`).
- Dice: la fase (`market.mission.phase.*`), de qué astillero a qué astillero, y lo ganado.
- Los nombres de los astilleros son los que ve el jugador (`yardDisplayName`), no los ids.

S409. **Al pasar el ratón por un astillero, el mar dice su nombre.** Pedido (verbatim): "cuando pase el raton por un astillero me tiene que decir el nombre de ese astillero".
- El mar ya resuelve el astillero bajo el puntero (`yardAtPointer`) y ya lo ilumina; no escribe su nombre en ningún lado.
- El nombre se dice con la misma regla que el resto del juego (`yardNameOfId`: el del jugador si lo renombró, si no el traducido), y desaparece cuando el puntero sale del astillero.

S410. **Una mercante en misión zarpa sola del astillero.** Pedido (verbatim): "los barcos en mision de comercio no tienen que depender de donde estoy yo, si yo estoy en un astillero, y el entra en el astillero, yo no tengo que decirle que zarpe, el zarpara sin que yo tenga que hacer nada".
- La mercante que atraca y opera en un astillero **no queda amarrada** en la hoja de la flota: sigue en el agua, navegando su ronda, sin que el jugador pulse nada.
- Vale igual si el jugador está en el astillero o no: el estado de la hoja no depende de dónde esté el jugador.
- Decisión del jugador sobre el alcance (verbatim de la opción elegida): "Solo el zarpe automático". El mar **no** simula mientras el astillero está abierto; al volver al mar, la mercante sigue donde estaba, ya libre de la quita.
- Lo que no cambia: una capitana que **no** tiene misión y atraca sigue amarrada como siempre (S192).

S411. **El panel de combate muestra siempre los barcos de la capitana seleccionada.** Pedido (verbatim): "en el mar, en el panel de combate, vamos a mostrar siempre los barcos de la capitana seleccionada".
- Hoy el panel arma la lista con `state.playerCombat` y `state.escorts`: sólo la escuadra del timón, y nada de las otras capitanas.
- La capitana seleccionada es la del timón (`chooseSquadron` cambia las dos cosas a la vez), así que la lista es la suya: capitana y sus escoltas, con sus tres barras.
- El panel sigue mostrando la pelea cuando la hay: el enemigo no desaparece de la lista por esto.

## Tasks

- T158 — S408: `src/model/mission-hud.js` (`missionHud`, 5 tests en `test/mission-hud.test.js`), la fila `#hud-mission-row` en `sea.html`, en `els` y en `updateHud` (oculta sin misión; fase, ruta y ganado con ella), más i18n es/en. Ruta: inline, test-first.
- T159 — S409: etiqueta DOM `#yard-label` sobre el mismo `mousemove` que ya ilumina el ancla (`showYardLabel`), con el nombre del jugador (`yardNameOfId`) y su placa en `styles.css`. `scripts/smoke-yard-hover-label.mjs` lo mide en el navegador. Ruta: inline.
- T160 — S410: `src/model/mission-mooring.js` (`moorableSquadrons`, 4 tests en `test/trade-autonomous-departure.test.js`), el amarre del mar ya no toca a una mercante, y `sailMerchantIfMoored` la saca del atraque con el `departYard` del modelo. Ruta: inline, test-first.
- T161 — S411: el roster del panel ya era el de la capitana del timón, y la capitana seleccionada ES la del timón (S155-E); se fija con 2 tests en `test/duel-panel-view.test.js` para que nadie mezcle dos comandos. Ruta: inline, test-first.
- T162 — Verificación: `npm test` **1900/1900**. Smokes en verde: `smoke-yard-hover-label` (nuevo), `smoke-sea`, `smoke-trade-mission`, `smoke-duel-panel`, `smoke-yard-entry-from-sea`, `smoke-anchor-yard`. Rojos preexistentes, sin tocar y confirmados contra el código base: `smoke-two-captains` (S205-A) y `smoke-sea-squadrons` (S155-G). `smoke-sea-panels` también estaba rojo antes de estos cambios.

## Log

L1 (pedido original, verbatim): "varias cosas, relacionadas con las misiones de comercio, cuando estas en el mar, en el panel de detalle tiene que poner en que mision esta desde donde a donde y cuanto ha ganado, ademas, cuando pase el raton por un astillero me tiene que decir el nombre de ese astillero, los barcos en mision de comercio no tienen que depender de donde estoy yo, si yo estoy en un astillero, y el entra en el astillero, yo no tengo que decirle que zarpe, el zarpara sin que yo tenga que hacer nada".

L2 (verbatim): "en el mar, en el panel de combate, vamos a mostrar siempre los barcos de la capitana seleccionada".

L3 (decisión del jugador sobre el alcance de S410, verbatim de la opción elegida): "Solo el zarpe automático". El mar sigue sin simular mientras el astillero está abierto; no hay simulación en segundo plano ni puesta al día del tiempo real.

L4 (cierre). Las cuatro reglas hechas en un solo commit, versión **0.21.0** (comportamiento nuevo, sin romper saves).

RED medido en cada una: S408 y S410 por módulo nuevo (rojo por `ERR_MODULE_NOT_FOUND` y luego por aserción), S409 por el smoke contra el árbol sin los cambios, S411 por los dos tests nuevos de `duel-panel-view` (que pasan desde el principio: la regla ya se cumplía y los tests la fijan).

Dos cosas que cambié de idea durante el trabajo:
1. **El nombre del astillero se pinta en DOM, no en el canvas.** Lo escribí primero como `fillText` sobre el agua y lo descarté: el texto del canvas no lo lee un lector de pantalla, no lo puede medir un test y se repinta a la resolución que toque. La etiqueta `#yard-label` sigue al puntero y es lo que el smoke mide de verdad.
2. **`smoke-sea-panels` ya estaba rojo.** Lo corrí con `git stash` sobre el árbol limpio y falla igual ("ordering the panels must unfold every one of them"). No es mío y no lo toqué.

Lo que no se hizo, a propósito: el mar no simula mientras el astillero está abierto (decisión del jugador, L3). Una mercante que atraca y opera ya no queda amarrada, pero el tiempo que el jugador pasa mirando el astillero no corre para ella.
