# La formación defensa

Estado: abierta (S454-S457). Rama: `pesca`.

Hoy hay dos formaciones: `navegacion` (los escoltas detrás, la capitana lidera a vela plena) y
`combate` (los escoltas adelantados, la capitana acorta vela para que la pasen). Las dos son **una
función de estaciones**: dónde se dibuja y se coloca cada escolta.

El jugador quiere una tercera que además **hace algo**: la capitana en el centro de un círculo de
escoltas; cuando llega un enemigo, todos salen a hundirlo; la capitana no se mueve; y cuando termina,
vuelven a formar el círculo.

## Specs

S454. **El círculo.** Pedido del jugador (verbatim): "vamos a implementar otra formacion que sea defensa, en la cual, la capitana se queda en el centro de un circulo hecho por sus escoltas".
- La formación `defensa` reparte los escoltas **alrededor** de la capitana, a distancias parejas, como un círculo (o el polígono que el número de escoltas permita).
- El radio se dimensiona con el agua que ocupan los cascos, como ya hacen las otras dos (`stationSpacing`, S372): un círculo que solape cascos no es una formación, es una colisión.
- La capitana **no navega**: mantiene su posición y su rumbo. Es el punto fijo del círculo.

S455. **Cuando llega un enemigo, todos salen.** Pedido del jugador (verbatim): "cuando llega un barco enemigo, toda la escolta reaciona para hundirlo".
- Un enemigo dentro del radio de detección que ya usa el juego (`COMBAT.engageRadiusM`) hace que **todos** los escoltas de esa escuadra lo ataquen, no solo el que lo tenga cerca.
- Es una reacción de la **escolta**, no de la capitana: ella sigue sin moverse y sin perseguir.

S456. **Y vuelven al círculo.** Pedido del jugador (verbatim): "pero luego la escolta vuelve a formar un circulo entorno a la capitana".
- Cuando el enemigo ya no está (hundido, rendido o fuera de alcance), cada escolta **vuelve a su estación** en el círculo.
- La vuelta es navegación normal: no teletransporte. Si un escolta quedó lejos, tarda lo que tarde en volver.
- Mientras vuelve, la formación sigue siendo `defensa`: el círculo es su destino, no un estado que se pierde.

S457. **Las otras dos formaciones no cambian.** La `defensa` es una tercera opción; `navegacion` y `combate` siguen exactamente como están, con sus tests.
- El registro del viaje guarda la formación elegida como hoy (`world.formation`), así que un guardado viejo abre con la que tenía.
- Cambiar de formación en el mar recoloca la escuadra con la regla de la formación nueva, sin perder la posición de la capitana.

## Tasks

- T1 — S454: la formación `defensa` en `FORMATIONS`: estaciones en círculo, radio desde el agua que ocupan los cascos, `captainSpeedShare` en 0 (no navega). Test del reparto y del radio.
- T2 — S455: la reacción: un enemigo dentro del radio hace que todos los escoltas de la escuadra lo tomen como blanco. Test del modelo puro.
- T3 — S456: la vuelta a la estación cuando no hay enemigo, con la navegación normal. Test de que vuelven y de que no se teletransportan.
- T4 — S457: las dos formaciones existentes intactas, y el guardado del viaje sigue leyendo la elegida.
- T5 — Verificación: `npm test`, `smoke-sea`, `smoke-fleet-squadrons`, `smoke-sea-squadrons`, y un smoke nuevo del círculo.

## Log

L1 (pedido, verbatim): "tenemos ahora dos formaciones de la flota, navegacion y combate, vamos a implementar otra formacion que sea defensa, en la cual, la capitana se queda en el centro de un circulo hecho por sus escoltas, cuando llega un barco enemigo, toda la escolta reaciona para hundirlo, la capitana no se mueve, pero luego la escolta vuelve a formar un circulo entorno a la capitana".

L2 (el estado que se extiende): `FORMATIONS` (`formation.js:142`) tiene dos entradas, cada una con `id`, `nameKey`, `station(index, extents)` y `captainSpeedShare`. `formationOffset` (`:90`) reparte los escoltas detrás de la capitana en filas y columnas; `combate` invierte el signo de `x` para adelantarlos. `captainSpeedShare` es cuánto de su vela conserva la capitana (1 en navegación, 0.6 en combate).
