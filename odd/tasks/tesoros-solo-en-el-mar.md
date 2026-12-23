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
- [ ] T2 — S376: la carga reubica el tesoro que quedó en tierra. Ruta: inline.

## Log

L1 (pedido, verbatim): "otra tarea, los tesoros solo pueden estar en el mar"

L2 (el defecto, medido). `spawnOne` (`src/model/world.js:699`) coloca un punto al azar y, solo para
`type === "enemy"`, lo pasa por `nearestWater` (`depth-rule.js:133`). El tesoro sale antes de ese paso
(`:713`), así que se queda donde cayó. Medido sobre 40 semillas: **47 de 280 tesoros (17 %) sobre
tierra** con el calado más generoso del catálogo. Peor: el jugador puede verlos en el mapa y no puede
llegar a ellos, porque el agua baja es una pared (S339/S340).
