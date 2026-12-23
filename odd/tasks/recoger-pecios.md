# La tecla G recoge también los pecios

Rama `map`. La orden de recogida iba solo por las bolas amarillas: un mar con pecios y sin bolas
contestaba "no queda ninguna bola amarilla".

## Specs

S377. **La orden de recogida trabaja todo lo que se cobra navegando encima: bolas amarillas y pecios
hundidos.** Pedido (verbatim): "cuando le das a la tecla G ademas de buscar tesoros, busca pecios
hundidos". El mundo ya paga los dos igual (S128), así que la orden no tiene por qué distinguirlos.

- El blanco es **lo más cercano** de los dos, no un tipo antes que el otro. Decisión del jugador
  (verbatim, entre dos opciones): "Lo más cercano, sea bola o pecio".
- Un enemigo no es salvage: navegar hacia ella es pelear, no recoger.
- La ronda cuenta las dos clases: no termina al recoger las bolas si queda un pecio de los que nombró.

## Tasks

- [x] T1 — S377: `isSalvage` en `src/model/orders.js` y las cuatro puertas de la orden (el blanco, el
  actual, los que siguen a flote y los candidatos), con `test/pickup-wrecks.test.js`. Ruta: inline.
- [x] T2 — S377: los textos del aviso en es y en, que ya no nombran solo las bolas. Ruta: inline.

## Log

L1 (pedido, verbatim): "otra tarea, cuando le das a la tecla G ademas de buscar tesoros, busca pecios
hundidos"

L2 (decisión del jugador, verbatim, entre dos opciones): "Lo más cercano, sea bola o pecio".

L3 (el defecto). `pickUpOrder` y `orderProgress` (`src/model/orders.js`) filtraban
`type === "treasure"` en cuatro lugares: el blanco, el que se está persiguiendo, los ids que siguen a
flote y los candidatos. Un pecio nunca era blanco, así que un mar con pecios contestaba "no queda
ninguna bola amarilla".

L4 (el test viejo que cambió, con permiso del jugador). `test/orders.test.js`, "S155-G: the pick-up
order chases the nearest golden buoy", afirmaba que con un pecio a 30 m y una bola a 120 m el blanco
es la bola — literalmente "el tesoro más cercano, no lo más cercano del mar". Esa es la regla que el
pedido cambia. El jugador eligió lo más cercano, así que el test pasa a afirmar el pecio y se le
agregó la mitad que conserva la regla vieja (sin pecio, la bola más cercana). No se relajó: se le
cambió la regla que pinneaba, con la decisión del jugador escrita al lado.

L5 (evidencia). `npm test` **1796/0** (4 tests nuevos en `test/pickup-wrecks.test.js`, RED observado
antes del arreglo: 3 de 4 en rojo).
