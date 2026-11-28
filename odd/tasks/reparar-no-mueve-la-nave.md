# Reparar no mueve la nave, y la dotación mínima vuelve a bordo

Reparar una nave en un astillero de visita la manda al puerto base, promoverla a capitana la vuelve a mandar allí, y la dotación mínima que el botón dice dejar a bordo no se compra si los hombres están muertos. Además el mar con dos capitanas no va fino: el fuego enemigo no se responde desde la capitana que no lleva el timón.

## Specs

S196. **Reparar en un astillero de visita no cambia de astillero la nave.** Pedido (verbatim): "estando en el astillero \"ensenada abierta\" despues de reparar el barco, este aparecio en otro astillero \"Puerto de casa\"".

- **S196-A, el amarre que la hoja ya resolvió no lo deshace una posición vieja.** La posición guardada del mar sólo puede mover el amarre de la capitana cuando la hoja no la tiene amarrada en ningún astillero. Una capitana cuyo `yardId` resuelve a un astillero real se queda en ese astillero, diga lo que diga la posición del mar: esa posición es de antes de la última recalada y la hoja es el registro más fresco.
- **S196-B, su escuadra la sigue.** La escuadra se amarra en el astillero donde está su capitana, no en el que nombre una posición que ya no vale.
- **S196-C, el caso que la regla vieja existía para cubrir sigue cubierto.** Una capitana que vuelve a casa navegando, o a cualquier otro puerto, sigue quedando amarrada donde llegó cuando la hoja dice que está en el mar.

S197. **Promover una nave a capitana no la devuelve al astillero de origen.** Pedido (verbatim): "siguiendo con el bug, el mismo barco, cuando le hago capitana, vuelvee al astillero origen".

- **S197-A, promover no toca la ubicación.** `setCaptain` cambia quién manda y nada más: el casco sigue amarrado donde estaba.
- **S197-B, una reforma no borra dónde está la nave ni a quién responde.** Pedido (verbatim, mismo hilo): la reforma del aparejo reconstruye el casco y hoy pierde `yardId` y `commandId`, que al recargar se resuelven al puerto base y a la capitana de la flota. La reforma conserva las dos cosas.

S198. **La reparación deja a bordo el mínimo de marinos y artilleros.** Pedido (verbatim): "en la reparacion, añade el minimo de artilleros y marinos a la reparacion".

- **S198-A, el mínimo se mide sobre la dotación viva, no sobre la comprada.** La regla vigente compara el mínimo con `crew`, que es lo que se compró, así que una nave que vuelve del combate con 5 marinos y 0 artilleros de 25 y 4 no compra ninguno: el hueco se mide contra el contrato, no contra los hombres que están a bordo. El plan de la reparación mide contra `crewAlive` y contrata la diferencia.
- **S198-B, reparar también repone a los muertos.** La reparación completa ya devuelve la dotación comprada entera, que es igual o mayor que el mínimo; con la regla de S198-A el caso queda cubierto sin segunda pasada.
- **S198-C, lo que sobra no se recorta.** Una nave con más hombres que el mínimo los conserva.
- **S198-D, los remeros quedan fuera.** El mínimo del astillero es marinos (`hull.crewMin`), artilleros y soldados; la regla no inventa un mínimo de remeros.

S199. **Dos capitanas en el mar se controlan sin pisarse.** Pedido (verbatim): "vamos a optimizar el codigo que controla dos capitanas en el mar, porque no va fino, investiga posibles bugs en el codigo".

- **S199-A, el estado de cada escuadra no se pisa.** Lo que una capitana escribe por cuadro no puede borrar lo que la otra escribió en el mismo cuadro.
- **S199-B, una sola regla por comportamiento.** Lo que hoy está duplicado entre el astillero y el mar se resuelve en el modelo.

S200. **La capitana que no lleva el timón responde al fuego enemigo.** Pedido (verbatim): "cuando tengo dos capitanas, y una no esta activa, no responde al fuego enemigo".

- **S200-A, la capitana no activa dispara.** Hoy sólo disparan sus escorts: el bucle de capitanas no activas de `escortsFire` no encuentra a nadie porque lee una lista sin capitanes. La capitana que no lleva el timón dispara con sus propias piezas, sus propias municiones y su propia recarga.
- **S200-B, dispara a lo que le da el costado, no a lo que tiene más cerca.** El objetivo se elige con la misma regla que la capitana con el timón: el que entra por el costado que se le ofrece.

## Tasks

- T101 — S196-A/B/C: `seaPositionFor` en `src/model/fleet.js` y `syncSeaMooring` en `src/ui/app.js`, llamada desde `saveFleet()`: los dos registros se escriben juntos. `moorSavedSquadron` amarra en el astillero de la capitana. Ruta: inline. Hecho.
- T102 — S197-A/B: `applyRefit` en `src/model/refit.js` conserva `yardId` y `commandId`. Ruta: inline. Hecho.
- T103 — S198-A/B/C/D: `seaworthyPlan` en `src/model/seaworthy.js` mide el mínimo contra `crewAlive` y contrata la diferencia. Ruta: inline. Hecho.
- T104 — S199-A/B y S200: `syncSquadronsFromWorld`, `alliedHulls` desde `captainsAfloat`, y el bucle de cañones de las capitanas no activas. Ruta: inline + worker para el smoke. Hecho.
- T105 — tests y smokes: `test/repair-keeps-mooring.test.js` (8), cinco casos S198 en `test/seaworthy.test.js`, `test/captain-mooring.test.js` actualizado, `scripts/smoke-repair-mooring.mjs` y `scripts/smoke-inactive-captain.mjs`. Ruta: inline + worker. Hecho.
- T106 — S199: los seis defectos restantes de la auditoría (L10). Ruta: sin abrir. Pendiente.

## Log

L1. Pedido (verbatim): "seguimos con los barcos, tengo un bug, estando en el astillero \"ensenada abierta\" despues de reparar el barco, este aparecio en otro astillero \"Puerto de casa\"".

L2. Pedido (verbatim): "en la reparacion, añade el minimo de artilleros y marinos a la reparacion".

L3. Pedido (verbatim): "siguiendo con el bug, el mismo barco, cuando le hago capitana, vuelvee al astillero origen".

L4. Pedido (verbatim): "vamos a optimizar el codigo que controla dos capitanas en el mar, porque no va fino, investiga posibles bugs en el codigo".

L5. Pedido (verbatim): "cuando tengo dos capitanas, y una no esta activa, no responde al fuego enemigo".

L6 (evidencia, reproducido en Node antes de tocar nada). `reconcileCaptainPosition` con la capitana amarrada en `ensenada-abierta` y la posición guardada del mar en `puerto-casa` devuelve `yardId: "puerto-casa"`; `moorSquadron` arrastra a su escuadra allí. `applyRefit` sobre una nave con `yardId: "ensenada-abierta"` y `commandId: "otra"` devuelve `yardId: undefined` y `commandId: undefined`. `seaworthyPlan` sobre una nave con `crew: {marino:25, artillero:4, soldado:6}` y `crewAlive: {marino:5, artillero:0, soldado:0}` pide `{marino:0, artillero:0, soldado:4}`: no contrata ni un artillero ni un marino.

L7 (arreglos, `src/model/fleet.js`, `src/ui/app.js`, `src/model/refit.js`, `src/model/seaworthy.js`, `src/ui/sea.js`).

1. **S196/S197, la raíz.** `reconcileCaptainPosition` deja que la posición del mar settle el amarre de la capitana, y eso es correcto: una capitana que zarpó de verdad tiene una hoja que todavía nombra el astillero del que salió, y la posición es lo que la trae (S163-E). El defecto era el otro lado: el astillero escribía la hoja **sola**. Un `saveFleet()` ahora llama a `syncSeaMooring()`, que mueve la posición del mar al ancla del astillero que la hoja nombra (o no escribe nada si la hoja la deja en el mar), y la regla vive en el modelo: `seaPositionFor(fleet)` en `fleet.js`. Con los dos registros de acuerdo, el `reconcile` no puede devolverla a otro puerto.
2. **S197-B.** `applyRefit` conserva `yardId` y `commandId`: `toRuntimeShip` no los escribe, y al recargar se resolvían al puerto base y a la capitana de la flota.
3. **S198.** `seaworthyPlan` mide el mínimo contra `crewAlive` (lo que está a bordo) y no contra `crew` (lo contratado); `applySeaworthy` contrata a los muertos y topa el contrato sólo hasta lo que la cubierta necesita, sin inflarlo.
4. **S199-A.** `syncSquadronsFromWorld()` en el bucle de cuadro, al lado de `syncEscortsFromWorld()`: la escuadra aparcada se dibujaba congelada mientras el modelo la navegaba, y el cambio de timón reescribía esa foto vieja en el mundo.
5. **S199-B.** `alliedHulls()` se construye desde `captainsAfloat()`: una sola lista de capitanas para toda la pantalla.
6. **S200.** El bucle de cañones de las capitanas no activas leía `alliedHulls()` (que no llevaba capitanas) y trataba el retorno de `targetForSide` —que es `{ target, distance }`— como si fuera el blanco. Ahora lee `captainsAfloat()` y desestructura.

L8 (primer intento descartado, y por qué). Mi primer arreglo hizo ganar a la hoja sobre la posición cuando la posición caía dentro de un astillero. Rompió el caso legítimo —una capitana que navega de casa al abismo y amarra allí con la hoja todavía en casa— y `smoke-yard-mooring` lo cazó (seis fallos, incluido `S130: boot reconciles only the captain`). Verificado contra HEAD en un worktree aparte: allí pasaba. La regla correcta es que los dos registros se escriban juntos, no que uno gane.

L9 (verificación). `npm test` **1195/1195**. Smokes en 0: `smoke-repair-mooring` (nuevo), `smoke-inactive-captain` (nuevo), `smoke-yard-mooring`, `smoke-seaworthy`, `smoke-manual-repair`, `smoke-repair-price`, `smoke-fleet-squadrons`, `smoke-sea-squadrons`, `smoke-fleet`, `smoke-dock`, `smoke-escort-dock`. RED medidos: desconectar `syncSeaMooring` de `saveFleet` hace fallar `smoke-repair-mooring` con «a reload must not move her, her sheet says puerto-casa», que es el bug reportado palabra por palabra; reintroducir el `targetForSide` sin desestructurar hace fallar `smoke-inactive-captain` con «the enemy's hull is 100»; desconectar `syncSquadronsFromWorld` lo hace fallar con «her hull moved 6 px». `smoke-inactive-captain` corrido cuatro veces seguidas: 4/4 en 0, después de cambiar las esperas fijas por esperas por condición.

L10 (pendientes, no tocados). La auditoría de S199 dejó más defectos fuera de este alcance, sin arreglar y sin test: `boot()` ignora `world.activeId` (al recargar con otra capitana al timón se pierde cuál era); `readLiveCombat`/`writeRackedRounds` buscan la capitana no activa en `combat.escorts` en vez de `combat.squadrons`; el daño de las capitanas no activas no llega a la hoja de la flota (`withLiveCondition` sólo cubre la escuadra del timón); amarrar sólo está implementado para la capitana del timón; `pruneLostEscorts` y `handOverCommand` sólo miran la escuadra activa; `processCombat` se corta si `state.playerCombat` es nulo.
