# El tamaño del dibujo dice lo que vale el casco

Los barcos nuestros se dibujaban por su eslora y los enemigos con un polígono fijo: una patache y un navío de línea salían igual de grandes.

## Specs

S186. **El dibujo de un casco es proporcional a su tamaño, y la misma regla sirve para los dos bandos.** Pedido (verbatim): "vamos a hacer que los barcos enemigos, el tamaño del dibujo que sale en el mar, sea relativamente proporcional al valor de combate, como pasa en los barcos nuestros".

- **S186-A, una sola regla de escala.** `shipDrawScale(hull)` en `src/model/sea-hud.js` devuelve la escala del casco a partir de su eslora: `eslora / 25`, acotada a 0.7..1.5. Es exactamente la fórmula que la UI tenía escrita **tres veces** a mano (`min(1.5, max(0.7, hull.lengthM / 25))`), movida al modelo para que el enemigo pueda alcanzarla.
- **S186-B, el tamaño sale de la misma regla en los tres sitios.** `drawHullShape`, `drawPlayerShip` y `drawEscortShip` usan `shipDrawSize(hull)` y dejan de repetir la fórmula.
- **S186-C, el enemigo se dibuja con el tamaño de su casco.** `drawEnemySail` toma la eslora y la manga de `shipDrawSize(hullById(encounter.hullId))` y conserva la silueta anterior expresada como proporciones del casco de referencia (46 px de proa, 46 de popa, 20 de costado, 26 de mástil sobre 70 × 26).
- **S186-D, un casco mayor nunca se dibuja menor que uno chico.** Medido en el catálogo: la barca costera (12 m) da 0.7 y el gran buque real (55 m) da 1.5.
- **S186-E, un casco sin eslora legible se dibuja al tamaño de referencia.** `null`, `undefined`, `NaN`, 0, negativo o texto dan escala 1: el barco no desaparece ni lanza.

**La medida es la eslora, no el arqueo.** El catálogo tiene un caso donde discrepan: el `jacht` mide 24 m y tiene 60 de arqueo, el `patache` mide 18 m y tiene 70. Un test que ordenaba por arqueo exigía que el patache fuese mayor que el jacht, y eso no es lo que la regla afirma. La eslora es la medida que el jugador ya ve en sus barcos; el arqueo es otra cosa (el aguante, S59) y mezclarlas fue un error mío en la primera versión del test.

## Tasks

| ID | Specs | Qué | Estado |
| --- | --- | --- | --- |
| T1 | S186-A, E | `SHIP_DRAW`, `shipDrawScale`, `shipDrawSize` en `src/model/sea-hud.js` | hecho |
| T2 | S186-B | Las tres copias de la fórmula en `src/ui/sea.js` pasan a `shipDrawSize` | hecho |
| T3 | S186-C | `drawEnemySail` escala por el casco del enemigo | hecho |
| T4 | S186-A..E | `test/ship-draw-scale.test.js` con RED observado | hecho |
| T5 | S186-A..D | `scripts/smoke-enemy-size.mjs` medido en el navegador | hecho |

## Log

L1 (verbatim): "vamos a hacer que los barcos enemigos, el tamaño del dibujo que sale en el mar, sea relativamente proporcional al valor de combate, como pasa en los barcos nuestros".

L2. Evidencia.

- **T4, modelo**: `test/ship-draw-scale.test.js`, 7 tests. RED observado antes de escribirlo: `sea-hud.js` no exportaba `SHIP_DRAW` (`SyntaxError: does not provide an export named 'SHIP_DRAW'`). Un test mío estaba mal y lo corregí: ordenaba por arqueo y el catálogo lo desmiente (jacht 24 m / 60 de arqueo vs patache 18 m / 70). El test ahora ordena por eslora, que es la medida que la regla lee.
- **T5, navegador**: `scripts/smoke-enemy-size.mjs`. Pinta un solo enemigo por escenario, lejos de todo, y cuenta los píxeles de su relleno `#20242c` (un color que el mar no usa). Medido: **barca costera 244 px, zabra 370, gran buque real 656**.
- **T5, RED honesto**: con el polígono fijo de antes, los tres cascos dan **254, 245 y 252 px** — el mismo tamaño, que es exactamente el defecto. `sea.js` restaurado y verificado con `cmp`.
- **Regresión**: `npm test` **1159/1159** (1152 + los 7 nuevos).
