# La ola dice hacia dónde va y qué tan fuerte sopla

Rama `map`. El mar de aguas abiertas pinta el viento: la dirección por la forma de la cresta, la
fuerza por su opacidad.

## Specs

S369. **"la ola se hace mas marcada con el viento, ademas para saber hacia donde va, el dibujo de la
ola es con una cresta mas clara sobre fondo azul, pues en el sentido del viento el cambio entre cresta
y mar es mas abrupto que en el lado en contra de viento"** (pedido, verbatim). Dos mitades separadas:
la DIRECCIÓN vive en el tile (`assets/visual-v1/ocean-128.svg`: cresta asimétrica, borde brusco del
lado de sotavento, el tile gira con `waveTileAngle`) y la FUERZA vive en `waveSwell(strengthKn)`
(`src/model/waves.js`), un multiplicador de opacidad de 0,18 (calma) a 1 (viento máximo). Una fuerza
ilegible se lee como calma: el tile se dibuja, tenue.

## Tasks

- [x] T1 — S369: `waveSwell` + tile asimétrico + `drawSea` (`src/ui/sea.js`), con
  `test/ola-con-viento.test.js`. Ruta: inline.

## Log

L1 (pedido, verbatim): "con el viento, me gustaria ver hacia donde va y que grande es mirando el
dibujo de las olas del mar, dame opciones"

L2 (decisión del jugador): la opción de la cresta asimétrica con opacidad según la fuerza (texto de S369).

L3 (verificación). `drawSea` multiplicaba por `swell.weight` cuando `waveSwell` devuelve un número:
`0.42 * undefined` = `NaN`. Los tests no pasan por `drawSea`; se vio al revisar el diff. Corregido
a `0.42 * swell`. Capturas en el navegador (seed 54 con 3 kn, seed 19 con 22 kn): en calma casi no hay
olas, con 22 kn las crestas se marcan y quedan perpendiculares al viento. `npm test` **1784/0**;
`smoke-wind`, `smoke-sea` y `smoke-sea-drift` sin fallos ni errores de consola.
