# Juego de barcos — la flota que desaparece

Estado: cerrada S400-S403, sin pendientes. Rama: `multimap`. Commit: `43bf10d`.

Dos capitanas, cada una con su escuadra. Al zarpar una, la otra desaparece de la hoja de flota del astillero. Y después, mientras se hunden los cascos de la que sí zarpó, van reapareciendo los de la desaparecida, uno a uno.

## Specs

S400. **Una pérdida pertenece a la escuadra que la sufrió, nunca a otra.** Reporte (verbatim): "cree dos capitanas con sus flotas, cuando le di a zarpar, desalarece una flota y cuando pierdo la otra van apareciendo los barcos de la flota desaparecida uno a uno segun me los van hundiendo, rarisimo".
- **Causa raíz**: `lostHullIds` (`src/ui/sea.js:470`) es un `Set` de módulo que **nunca se vacía**, y `writeFleetSave` lo entrega como `removed` a `mergeSeaFleet` (`src/ui/sea.js:526`), que borra exactamente esos ids de `barcos:fleet:v1` (`src/model/fleet.js:749-757`). Se llena en `loseHull` (`src/ui/sea.js:4777`), y `pruneLostEscorts` lo llama para las escorts de **todas** las escuadras (`src/ui/sea.js:4737-4751`), no sólo de la que combatió.
- **El disparador**: al arrancar el mar, las escorts de las escuadras aparcadas se reconstruyen desde el mundo guardado y se resuelven contra la hoja **entera** (`src/ui/sea.js:6129-6164`), y a cada una se le llama `refreshStatus` (`:6163`). Un casco que ya estaba tocado en su ficha se marca `sunk`/`surrendered` y se poda en el primer frame — borrando de la hoja un barco de la **otra** capitana, que estaba amarrado en un astillero y nunca entró al agua.
- **La regla**: sólo se puede podar de la hoja un casco que la escuadra del timón haya perdido **en esta travesía**. Un casco amarrado en un astillero no se hunde por arrancar el mar: su ficha no cambia por abrir la pantalla.
- **La reaparición, uno a uno**: `mergeSeaFleet` vuelve a agregar todo casco de `live` que falte en la hoja guardada (`src/model/fleet.js:761-765`), y `live` es la foto que la página tiene en memoria. Un casco borrado por otra escritura y todavía presente en esa foto se reinserta en el siguiente autoguardado.
- **Lo que NO es la causa**: no es `withPrize` (crea un id nuevo, `prize-…`, no resucita ninguno), ni el filtro de arranque (el mar carga la hoja entera: `src/ui/sea.js:408`).

S401. **Arrancar el mar no cambia el estado de un casco que no zarpó.** Derivado de S400.
- `refreshStatus` sigue derivando el estado de un casco que **está** en el agua, porque de eso depende que un pecio se dibuje y se cobre.
- Un casco que la hoja tiene amarrado en un astillero no recibe estado nuevo al abrir el mar: se conserva su ficha tal cual, y es el astillero el que decide si está hundido, en dique o a flote.
- Si el jugador quiere ver hundido un casco amarrado, lo hunde el astillero, no el arranque de la pantalla del mar.

S402. **El registro de pérdidas se vacía cuando se aplica.** Derivado de S400.
- `lostHullIds` es lo que esta travesía sacó de la flota. Una vez que `writeFleetSave` lo aplicó a la hoja guardada, se vacía: la próxima escritura no vuelve a borrar por una pérdida vieja.
- Un registro que crece para siempre convierte un borrado puntual en un borrado permanente, y ése es el segundo defecto que hace reaparecer cascos: una hoja borrada y una foto en memoria que los devuelve.

S403. **Un casco no cambia de escuadra por una pérdida ajena.** Derivado de S400.
- `setCaptain`/`loseHull` no re-parentan un casco de una escuadra a otra por el hecho de que la otra pierda un barco.
- Con dos capitanas, el `captainId` de la hoja y el mando de cada casco se mantienen estables salvo que el jugador los cambie a mano.

## Tasks

- T153 — S400, S401, S402, S403: `isMoored` en `src/model/fleet.js`; `seaMayTakeHull`, `derivesStatusAtBoot` y `createLossRegister` en `src/model/loss.js`; el registro de bajas que se gasta al aplicarse, `loseHull` que rechaza un casco amarrado y el arranque que sólo deriva estado de un casco que zarpó, en `src/ui/sea.js`; `test/flota-que-desaparece.test.js` (4 tests) y `scripts/smoke-two-captains-fleet.mjs`. Ruta: worker con contrato cerrado. Hecho. Commit: `43bf10d`.

## Allowed edit surfaces
src/ui/sea.js
src/model/fleet.js
src/model/loss.js
test/flota-que-desaparece.test.js
scripts/smoke-two-captains-fleet.mjs

## Log

L1 (reporte, verbatim): "otro bug he encontrado, cree dos capitanas con sus flotas, cuando le di a zarpar, desalarece una flota y cuando pierdo la otra van apareciendo los barcos de la flota desaparecida uno a uno segun me los van hundiendo, rarisimo"

L2 (causa raíz, exploración read-only con evidencia). `lostHullIds` es un `Set` de módulo sin `clear` en todo `src/`, entregado como `removed` a `mergeSeaFleet`; se llena con las pérdidas de **todas** las escuadras (`pruneLostEscorts`, `src/ui/sea.js:4737-4751`); y al arrancar el mar se le llama `refreshStatus` a las escorts aparcadas resueltas contra la hoja entera (`src/ui/sea.js:6129-6164`), marcando `sunk` un casco que estaba amarrado. La reaparición es el espejo: `mergeSeaFleet` re-agrega desde la foto en memoria todo casco ausente de la hoja (`src/model/fleet.js:761-765`).

L3 (cierre). Rojo medido con el smoke sobre el código base: la hoja quedaba en [capA, capB, escB] — el casco de la capitana amarrada desaparece. Verde tras el arreglo: la hoja conserva [capA, escA, capB, escB]. `npm test` **1875/1875** (1871 antes de T153; 4 nuevos). Smokes en verde: `smoke-two-captains-fleet` (nuevo), `smoke-two-captains`, `smoke-own-wreck`, `smoke-inactive-captain`, `smoke-fleet-squadrons`, `smoke-fleet-hold`, `smoke-quay-moored`, `smoke-repair-mooring`, `smoke-sea-fleet-yard`, `smoke-yard-mooring`.

Nota del worker que vale registrar: el smoke pasaba sobre el código base con su primera semilla (la capitana A ausente del guardado del mar). Tuvo que resembrar con la escuadra de A todavía presente en `world.squadrons`, que es el estado donde el arranque resuelve sus escorts contra la hoja y las poda. El rojo de arriba es de esa semilla corregida: la primera no reproducía el defecto.
