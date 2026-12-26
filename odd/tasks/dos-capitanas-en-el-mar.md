# Dos capitanas en el mar: los seis defectos que quedaron abiertos

La auditoría de S199 encontró once defectos en el código que controla dos capitanas a flote. Cinco se cerraron con S199-A/B y S200. Quedan seis, todos de la misma familia: una regla escrita para la escuadra que lleva el timón, aplicada como si fuera la única. El jugador pidió arreglarlos (verbatim): "aregla los seis defecto que que encontrastes".

## Specs

S201. **El arranque del mar respeta la capitana que llevaba el timón.** El jugador cambió de capitana, guardó y recargó: al volver, la capitana de la flota aparecía en la posición de la otra y la otra ya no existía.

- **S201-A, el timón lo dice el guardado.** `boot()` toma la capitana de `captainShip(fleet)`, que es siempre la capitana de la flota, mientras el mundo guardado y `withAfloatSquadrons` siguen `world.activeId`. Cuando la capitana al timón no es la de la flota, el arranque la sustituye por la equivocada: la activa queda sin registro vivo, sin combatiente y sin dibujar, y la de la flota aparece en el agua de la otra. El arranque toma la capitana de `world.activeId` cuando nombra un casco de la flota que está a flote, y sólo cae a la capitana de la flota cuando no hay tal.
- **S201-B, la escuadra activa es la de su mando.** `state.escorts` se arma con `shipsSailingAtSea(fleet)` filtrada sólo por «no es la capitana», así que mete en la formación de la capitana activa los cascos a flote de **cualquier** mando. El modelo ya resuelve esto con `ownCommand` (`world.js:659-661`). La pantalla usa la misma regla.

S202. **Los pertrechos y el combate de una capitana no activa se leen y se escriben en su clave.** Rearmar o reparar en el astillero a una capitana que no lleva el timón no se guarda, y el daño vuelve al zarpar.

- **S202-A, los pertrechos.** `readLiveCombat` y `writeRackedRounds` (`app.js`) deciden `isCaptain = fleet.captainId === shipId` y buscan en `combat.player` o en `combat.escorts[id]`. El mar guarda a las capitanas no activas bajo `combat.squadrons[id]` (`sea.js:474-505` escribe, `sea.js:4026-4046` lee). Una capitana que no es la de la flota no es ninguna de las dos cosas: el botón de rearmar no ve lo que debe y lo que se compra no llega.
- **S202-B, la reparación.** `savePurse` (`app.js`) parchea `combat.player` o `combat.escorts[id]` por el mismo criterio. La condición reparada tiene que aterrizar donde el mar la lee, o vuelve dañada.
- **S202-C, una sola regla para las tres claves.** Qué clave del guardado corresponde a un casco es una sola pregunta con tres respuestas posibles (`player`, `escorts`, `squadrons`). Vive en un solo lugar, y las dos pantallas la leen de ahí.

S203. **El daño de una capitana no activa llega a la hoja de la flota.** `writeFleetSave` (`sea.js:355-360`) vuelca `withLiveCondition` con la capitana activa y sus escorts, y nada más. El astillero cotiza y lista la condición vieja de toda capitana que no lleva el timón.

- **S203-A, todas las escuadras aportan su condición viva.** La lista que alimenta `withLiveCondition` incluye a la capitana activa, sus escorts, y la capitana y los escorts de cada escuadra aparcada, cada uno con su combatiente.

S204. **Amarra cualquier capitana que atraca, no sólo la del timón.** Una segunda capitana que llega a un astillero se queda en `yardId: null`, no la lista ningún astillero y no se la puede reparar ni volver a zarpar.

- **S204-A, la recalada es de la capitana que llega.** `moorAtQuay` (`sea.js`) mira `state.world.ship`, que es la capitana del timón. Una escuadra aparcada que cruza el anillo de un puerto no se amarra nunca. La regla tiene que amarrar a la escuadra cuyo casco está dentro del radio, con su propia capitana y sus propios escorts.
- **S204-B, la llegada no se dispara por la capitana equivocada.** `updatePortArrival` abre el astillero con `inHomePort()`, que lee la capitana activa. Se conserva: la pantalla la abre la capitana que el jugador gobierna. Lo que cambia es el amarre, que es un hecho de cada escuadra.

S205. **Las pérdidas y el relevo de mando cubren todas las escuadras.**

- **S205-A, una capitana o un escort hundido de una escuadra aparcada sale de la flota.** `pruneLostEscorts` sólo poda `state.escorts`. Un casco perdido de una escuadra aparcada se queda en la hoja y se sigue dibujando como fantasma. La poda recorre todas las escuadras.
- **S205-B, el relevo mira a todos los cascos a flote.** `handOverCommand` usa `nextCommandShip(allies())`, que sólo ve la escuadra activa. Si la escuadra activa se pierde entera mientras otra capitana sigue a flote, no hay relevo y no hay pantalla de fin, pero tampoco timón. El relevo busca en todas las escuadras a flote.

S206. **El combate no se corta porque una capitana no tenga combatiente.** `processCombat` sale en seco si `state.playerCombat` es nulo, y `chooseSquadron` puede dejar ese campo nulo. Cambiar a una capitana sin combatiente construido congela el fuego, las recargas y el combate de **todas** las escuadras.

- **S206-A, la guarda es por combate, no por la capitana activa.** Lo que se salta es el combatiente que no existe, no el cuadro entero. Sin capitana activa con combatiente, las demás escuadras siguen combatiendo.

## Tasks

- T157 — S407: `watcherStand` pregunta si hay alguna escuadra a flote (`seaSquadrons`) antes de decidir que el mar se vigila, `captainAtHelm` nunca devuelve un casco amarrado, `moorSavedYard`/`departSavedYard` sólo tocan la capitana del timón, y el arranque escribe `world.activeId` con la capitana que realmente navega. `test/sea-watcher-afloat.test.js` (3 tests) y `scripts/smoke-sea-watcher-afloat.mjs`. Ruta: inline, test-first. Hecho. Commit: `pendiente`.

- T107 — S202-C: una sola regla de «qué clave del guardado es este casco» en `src/model/` (puro y testeable), usada por `readLiveCombat`, `writeRackedRounds` y `savePurse`. Ruta: inline.
- T108 — S202-A/B: las tres pantallas leen y escriben por esa regla. Ruta: inline.
- T109 — S201-A/B: `boot()` resuelve la capitana activa desde `world.activeId` y arma `state.escorts` con el mando de esa capitana. Ruta: writer.
- T110 — S203-A: `writeFleetSave` vuelca la condición viva de todas las escuadras. Ruta: inline.
- T111 — S204-A: el amarre recorre las escuadras a flote. Ruta: writer.
- T112 — S205-A/B: la poda y el relevo cubren todas las escuadras. Ruta: writer.
- T113 — S206-A: la guarda de `processCombat` es por combatiente. Ruta: inline.
- T114 — tests y smokes de S201-S206, con RED medido para cada uno. Ruta: inline + writer.

## Log

L1. Pedido (verbatim): "aregla los seis defecto que que encontrastes".

L2. Origen: la auditoría de S199 (handoff de `gentle-ai-explore`, tarea `mwzdmpbe-2-k9nn`) listó once defectos con `path:line`. S199-A/B y S200 cerraron cinco. Estos seis son el resto, anotados como L10 en `odd/tasks/reparar-no-mueve-la-nave.md`.

L3. Evidencia de la auditoría, por defecto:
1. `sea.js:3911` `state.runtimeShip = captainShip(state.fleet)` contra `world.js:403,435` (`withAfloatSquadrons` sigue `activeId`) y `sea.js:3972-3973` (`state.escorts` sin filtrar por mando, contra `world.js:659-661`).
2. `app.js:2314` y `app.js:2336` (`isCaptain = fleet.captainId === shipId`) contra `sea.js:474-505` y `sea.js:4026-4046` (`combat.squadrons`).
3. `sea.js:357-360` (`withLiveCondition` sólo con la escuadra activa).
4. `sea.js:695-707` y `sea.js:722-736` (`inHomePort`/`moorAtQuay` leen `state.world.ship`).
5. `sea.js:2977-2996` (`pruneLostEscorts` sólo `state.escorts`) y `sea.js:2940-2949` (`handOverCommand` con `allies()`).
6. `sea.js:2785` (`if (!state.playerCombat || state.gameOver) return;`) y `sea.js:2532` (`state.playerCombat = ... ?? null`).

L4 (arreglos). Los seis se cerraron en el árbol de trabajo, sin commit. `npm test` **1214/1214**.

1. **S201-A/B.** Reglas nuevas y puras en `src/model/fleet.js`: `captainAtHelm(fleet, activeId)` (el timón que nombra el guardado, con caída a la capitana de la flota para los guardados viejos) y `commandSailingWith(fleet, captainId)` (la formación de un mando, que delega en `squadronOf`/`shipsSailingAtSea` en vez de re-derivar la regla de `world.js`). `boot()` resuelve el timón con la primera y arma `state.escorts` con la segunda; además filtra a la capitana del timón fuera de `state.squadrons`/`state.captainCombat`. Cuatro tests en `test/sea-active-captain.test.js`.
2. **S202-A/B/C.** Módulo puro nuevo `src/model/sea-combat-record.js`: `combatSlotOf`, `combatRecordOf`, `withCombatRecord`. Las tres claves del guardado del mar (`player`, `escorts[id]`, `squadrons[id]`) se deciden en un solo lugar, y un registro que ya lleva al casco manda sobre la deducción por ids, que es lo que mantiene legibles los guardados viejos. `readLiveCombat`, `writeRackedRounds` y `savePurse` lo usan; nueve tests en `test/sea-combat-record.test.js`.
   - **Defecto adicional encontrado al probar S202:** el mar escribe los escorts de una escuadra aparcada en `squadrons.escorts[id]` (`sea.js:474-505`) pero el arranque los leía de `squadrons[id]`, una clave que el guardado no tiene. Su daño, su tripulación y sus rondas se perdían en cada recarga. Corregido en la lectura.
3. **S203-A.** `writeFleetSave` alimenta `withLiveCondition` con todas las escuadras a flote, capitanas y escorts incluidos. Seis tests en `test/sea-squadrons-sheet.test.js`.
4. **S204-A.** `moorAtQuay` recorre todas las escuadras a flote y amarra la que tiene su casco dentro del anillo de un puerto, con su capitana y sus propios escorts.
5. **S205-A/B.** `pruneLostEscorts` poda todas las escuadras; `leaveWreck` encuentra el sitio de un casco de cualquier escuadra; y el arranque refresca siempre el estado del escort aparcado, que era lo que dejaba a un muerto `fighting` para siempre. `handOverCommand` pasa el timón a otra capitana a flote cuando la escuadra del timón se pierde entera.
6. **S206-A.** `processCombat` ya no sale en seco cuando `state.playerCombat` es nulo: la guarda es por combatiente. `allies()` devuelve vacío sin capitán, `playerMaxRangeM` devuelve 0 sin piezas, el guardado tolera `player: null` y el restore de piezas no toca un combatiente nulo.

L5 (un error mío, y cómo lo cacé). Mi primer S205-B enterraba a la capitana activa en el arranque cuando sólo le faltaba el combatiente, que es un estado transitorio: el mar abría con un casco de menos en la hoja. Lo encontró una traza de `Storage.setItem` en el navegador, no un test. Corregido exigiendo que el estado sea realmente `sunk` o `surrendered`.

L6 (verificación). `npm test` **1214/1214**. Smokes en 0: `smoke-two-captains` (nuevo), `smoke-repair-mooring`, `smoke-inactive-captain`, `smoke-sea-squadrons`, `smoke-fleet-squadrons`, `smoke-yard-mooring`, `smoke-seaworthy`, `smoke-fleet`, `smoke-dock`. RED medidos en `smoke-two-captains` revirtiendo el arreglo: sin S201-A el HUD abre con la capitana equivocada, sin S203 la hoja de la capitana aparcada lee `hull 100`, sin S205 el escort muerto sigue en la flota.

L7 (límites de la verificación). El cableado de `boot()` no tiene test unitario: `sea.js` es un módulo de pantalla y no hay arnés para él, así que S201-A/B sólo se miden en el navegador. La respuesta al fuego de una capitana no activa (S200) no se pudo medir en `smoke-two-captains` porque el mar reconstruye el combatiente del timón en el arranque y el enemigo sembrado quedaba fuera del alcance de la capitana aparcada; esa mitad ya está cubierta por `smoke-inactive-captain` (4/4, con RED medido), y `smoke-two-captains` mide en su lugar S203. `smoke-dock` y `smoke-fleet` pasan corridos de a uno; en una corrida encadenada el servidor se cayó a mitad y no son comparables.

S407. **Con una capitana amarrada y otra a flote, el mar se navega, no se vigila.** Reporte del jugador (verbatim): "tengo varias capitanas en el mar, con la capitana seleccionada entro en un astillero, dejo la capitana en el astillero, y clico en ir al mar, veo el mar con las capitanas que tenia en el mar, pero no puedo selleccionarlas, ni con la tecla C ni con el raton, vuelvo a entrar al astillero, doy a zarpar a la flota que tenia, y en el mar ya puedo seleccionar cualquier capitana".
- **Causa**: el mar decidía una sola vez, en el arranque, si la visita era de vigilancia (`watcherStand`), y lo decidía con UN casco: la capitana que nombraba el guardado, cayendo a la capitana de la flota. Con la capitana de la flota amarrada en un astillero y otra a flote, `captainAtHelm` caía en esa capitana amarrada, `watcherStand` contestaba `watcher: true`, y `chooseSquadron` (`src/ui/sea.js:4198`) tragaba en silencio todo clic y toda `C` — es la misma guarda para el ratón y el teclado. Los cascos se dibujaban en el agua porque `withAfloatSquadrons` sí los colocaba. Al volver a zarpar, `writeHelmAfloat` reescribía `activeId` con una capitana a flote y el arranque ya no veía vigilancia.
- **La regla**: la pregunta es "¿hay alguna escuadra que timonear?", y la flota ya sabe contestarla (`seaSquadrons`). Un mar con alguien a flote se navega siempre; `watcher: true` queda sólo para cuando no hay nadie a flote (S207 intacta).
- **El timón nunca es un casco amarrado**: `captainAtHelm` no devuelve una capitana en un astillero, ni por el nombre del guardado ni por el respaldo.
- **El arranque no mueve a la capitana que el jugador dejó**: `moorSavedYard` y `departSavedYard` sólo tocan la capitana del timón, porque la posición guardada es la del timón y no la de la capitana de la flota. Y `world.activeId` se escribe con la capitana que de verdad navega, no con el nombre viejo del guardado.

L8 (S407, cierre). Rojo medido en `test/sea-watcher-afloat.test.js` (`watcher: true` con `seaSquadrons` no vacío; `captainAtHelm` devolviendo la amarrada) y en `scripts/smoke-sea-watcher-afloat.mjs` contra el código base en un worktree aparte: el mar abría en "Santa Ana" (la capitana del astillero) y la `C` no cambiaba nada. Verde después: abre en la capitana a flote y la `C` pasa de Numancia a Trinidad. `npm test` **1889/1889**. Versión 0.20.2.

S412. **Un casco que el mar está navegando se puede podar aunque la hoja diga que está amarrado.** Lo destapó `smoke-two-captains`, que llevaba tiempo rojo por una razón que no era la que su aserción decía.
- **La cadena medida**: entrar a un astillero amarra la escuadra entera (`enterYard`, `src/model/fleet.js:930`): la capitana **y sus escoltas**. Una escolta que estaba navegando queda con `yardId` de ese puerto sin haber atracado nunca. Cuando después se hunde, el mar la saca de la escuadra pero `seaMayTakeHull` (`src/model/loss.js:224`) se niega a borrarla de la hoja porque la hoja dice que está amarrada (S400). Queda en la lista de flota de ese astillero con el casco a 0 %, para siempre: no se la puede hundir de nuevo ni reparar de verdad.
- **La regla**: S400 protege a un casco que NO navegó — el de otra capitana esperando en un puerto. No debe proteger a uno que esta travesía estaba navegando de verdad. Quien lo sabe es el mar, que es el único que lo tiene en su escuadra, y lo dice: `seaMayTakeHull(fleet, id, { sailed: true })`. Sin ese dato explícito la guarda de S400 queda exactamente como estaba.
- **Lo que NO cambia**: la escolta amarrada de OTRA capitana sigue intocable (su test de S400 pasa sin tocarlo). El `sailed` es opt-in y nunca inventa un casco que la hoja no tiene.

L9 (S412, verificación). RED medido en `test/flota-que-desaparece.test.js` antes del cambio. Después: `npm test` **1901/1901** y `smoke-two-captains` en verde por primera vez. `smoke-sea-squadrons` también estaba rojo por un motivo distinto y ajeno: su aserción seguía pidiendo la redacción anterior a S377 ("bolas amarillas") cuando el juego ya dice "bolas y pecios"; actualizada la cadena, y ahora la rama de abandonar con la segunda G vuelve a ejecutarse. `smoke-sea-panels` estaba rojo de verdad: «Ordenar paneles» no lograba su efecto en el panel de combate (ver S272-A). Los tres en verde.
