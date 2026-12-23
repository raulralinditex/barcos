# Los tesoros solo pueden estar en el mar

Rama `map`. Un tesoro aparecía sobre la isla y el jugador no podía recogerlo: hay que llegar
navegando.

## Specs

S375. **Un tesoro nace en agua navegable, nunca en tierra.** Pedido (verbatim): "los tesoros solo
pueden estar en el mar". Un tesoro es una cosa que flota: se coloca en el agua que puede alcanzar
cualquier casco del catálogo, y si el punto que le tocó es arena o bajío se mueve al agua más cercana,
igual que ya hace un velero enemigo (S339).

S376. **El tesoro que ya está en tierra, cuando el mar se abre, se mueve al agua.** Un guardado viejo
puede tener tesoros sobre la isla. Al cargar, se reubican; no se borran, porque borrar el oro del
jugador es peor que moverlo.

## Tasks

- [x] T1 — S375: `spawnOne` pasa el tesoro por `nearestWater`, con `test/treasure-in-the-sea.test.js`. Ruta: inline.
- [x] T2 — S376: la carga reubica el tesoro que quedó en tierra. Ruta: inline.

## Log

L3 (S376, hecho). `withFloatingTreasures(world)` en `src/model/world.js`: recorre los encuentros, y
todo tesoro que `runsAgroundAt` (calado de la barca costera) declara en tierra se mueve con
`nearestWater`. Solo el tesoro: un pecio no se toca, porque es la tumba de un casco y moverla sería
ponerla donde nunca se hundió. Se llama en `deserializeWorld` —"el mar se abre" ES esa función, y un
loader que lo olvide devolvería oro inalcanzable— y también en el arranque de `src/ui/sea.js`, junto a
`withPlacedYards`. No borra nada: el jugador conserva el oro.

Medido en el navegador con un guardado que tiene un tesoro de 777 doblones en el centro de una isla
(2170, 142): el mar lo levanta a (2347, −440), en agua, y el oro sigue siendo 777. Dos tests nuevos:
el que arranca en tierra y vuelve a flote conservando el valor, y el que se asegura de que un tesoro
que ya estaba en el agua NO se mueve ni un metro.


L1 (pedido, verbatim): "otra tarea, los tesoros solo pueden estar en el mar"

L2 (el defecto, medido). `spawnOne` (`src/model/world.js:699`) coloca un punto al azar y, solo para
`type === "enemy"`, lo pasa por `nearestWater` (`depth-rule.js:133`). El tesoro sale antes de ese paso
(`:713`), así que se queda donde cayó. Medido sobre 40 semillas: **47 de 280 tesoros (17 %) sobre
tierra** con el calado más generoso del catálogo. Peor: el jugador puede verlos en el mapa y no puede
llegar a ellos, porque el agua baja es una pared (S339/S340).
