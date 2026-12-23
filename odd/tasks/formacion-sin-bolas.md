# La flota navega como una formación, no como bolas que chocan

Rama `map`. La escuadra se ve como bolitas que se empujan entre sí en vez de barcos alineados, y la
colisión no deja que el fuego de cubierta alcance a nadie.

## Specs

S370. **La colisión de un casco es la forma que se dibuja, no un círculo.** Pedido (verbatim): "la
flota parecen bolas chocando entre ellas en vez de barcos en formacion, investiguemos como hacer que
parezcan barcos en formacion en vez de bolas chocando, entre otras cosas podemos optimizar cual es el
radio de colision optimo siempre que siga funcionando el abordaje y la rendicion de los enemigos y no
esten colisionando todo el tiempo entre los barcos de la flota".

- Un casco ocupa una **cápsula orientada**: un rectángulo de la eslora y la manga dibujadas con las
  esquinas redondeadas, alineado con su rumbo. Dos cascos se apartan cuando sus cápsulas se
  solapan, y la separación es la más corta que los deja tocándose.
- La manga se respeta: dos cascos lado a lado se apartan por la manga dibujada, no por la eslora.
  Eso es lo que hace que la formación se vea como una formación.
- Un casco conserva su rumbo y su velocidad al ser empujado (S286 sigue valiendo).
- El muelle de un astillero sigue siendo un círculo fijo (S289): es una obra, no un casco.

S371. **El factor de colisión vuelve a 1,0, y la medida del casco se toma una sola vez.** El factor
3,5 existía solo para compensar que un círculo no puede representar un casco alargado. Con la cápsula
el dibujo ya entra por construcción, así que el factor vuelve a 1,0 y sigue siendo configurable
(S284/S285). El campo sigue sin poder apagarse (S291).

S372. **Las estaciones de la formación se derivan del tamaño de los cascos que la ocupan.** Hoy son
fijas (120 m a popa, 95 m entre columnas) y una escuadra de galeones las desborda: medido, el gran
buque real pisa a sus 5 escoltas en las 15 combinaciones de pares. La estación de cada escolta se
calcula con las medidas de los cascos, de modo que **ninguna estación pisa a otra** para ningún casco
del catálogo. La formación de navegación y la de combate comparten la regla.

S373. **Las escoltas navegan paralelas a la capitana.** Una escolta que está en su puesto apunta el
mismo rumbo que la capitana, en vez de apuntar al punto del puesto. Hoy apunta al punto, y por eso la
columna se ve torcida.

S374. **El fuego de cubierta se mide de borde a borde.** `BOARDING.deckRangeM` (120 m) se medía
centro a centro, y con dos cascos separados por la colisión ese alcance solo lo alcanzaban las
barcas. Ahora el alcance se mide entre los bordes de los cascos, así que un galeón contra un galeón
vuelve a tener fuego de cubierta.

## Tasks

- [ ] T1 — S370: la cápsula orientada en `src/model/collision.js`, con `test/collision.test.js`. Ruta: inline.
- [ ] T2 — S371: factor por defecto 1,0 y la medida del casco puesta una sola vez. Ruta: inline.
- [ ] T3 — S372: estaciones derivadas del tamaño en `src/model/formation.js`. Ruta: inline.
- [ ] T4 — S373: el rumbo de la escolta en su puesto. Ruta: inline.
- [ ] T5 — S374: alcance de cubierta de borde a borde en `src/model/boarding.js`. Ruta: inline.
- [ ] T6 — Medición en el navegador con flota real y los smokes de mar. Ruta: inline.
- [ ] T7 — Versión y commits por unidad de trabajo. Ruta: inline.

## Log

L1 (pedido, verbatim): "ahora, la flota parecen bolas chocando entre ellas en vez de barcos en
formacion, investiguemos como hacer que parezcan barcos en formacion en vez de bolas chocando, entre
otras cosas podemos optimizar cual es el radio de colision optimo siempre que siga funcionando el
abordaje y la rendicion de los enemigos y no esten colisionando todo el tiempo entre los barcos de la
flota"

L2 (la investigación, medida). Cuatro causas:

1. La colisión es un círculo de radio 3,5 × eslora. El dibujo está agrandado ~7× (0,4 px/m: una zabra
   de 26 m se dibuja de 182×68 m), así que el círculo trata a la zabra como si midiera 182 m también
   de ancho.
2. Las estaciones de la formación son fijas y no miran el tamaño. Con capitana y 5 escoltas, pares
   que se pisan en sus propias estaciones: patache 3/15, zabra 5/15, nao 10/15, galeón de guerra
   13/15, gran buque real 15/15 (penetración máxima 287 m).
3. La colisión y `stepEscort` se pelean: la escolta empuja hacia el puesto y la separación la saca,
   cuadro tras cuadro. Eso es la vibración.
4. La escolta apunta al punto del puesto, no al rumbo de la capitana, así que la columna se ve torcida.

Sobre el abordaje: la rendición y la captura no dependen de la distancia (`canBoard` solo mira
soldados y estado), así que no se rompen. El fuego de cubierta sí: `deckRangeM` = 120 m centro a
centro, y la colisión separa a los enemigos al menos 3,5 × la suma de esloras.

L3 (decisión del jugador, verbatim): "arranca" sobre la propuesta A+B+C juntas y D aparte.

L4 (la medida, una sola vez). `src/model/ship-size.js` es nuevo: `SHIP_DRAW`, `PX_PER_M`,
`shipDrawScale`, `shipDrawSize` y `hullExtentM` (el agua que cubre un casco: 182×68 m para una zabra).
Vivían en `sea-hud.js`, que es el módulo de reglas de la pantalla; un modelo que necesita la medida no
puede depender de la pantalla. `sea-hud.js` los reexporta, así que ningún llamador cambió.
`hullExtentM` devuelve `null` cuando el casco no tiene eslora legible: el DIBUJO sigue cayendo al
tamaño de referencia, pero una regla sobre el agua no puede inventar un casco que no está (S287).

L5 (la cápsula). `collision.js`: `hullShape(hull)` devuelve `{ radiusM, halfLengthM }`, y el radio es
la MANGA dibujada, no la eslora. La separación resuelve la distancia mínima entre dos segmentos
(`segmentDistance`, con el caso de segmentos que se cruzan) y empuja medio solape a cada lado. El
muelle sigue siendo un círculo fijo (S289), pero ahora se mide hasta el extremo de la cápsula.
El factor por defecto vuelve a **1,0**.

Medido: dos zabras a 100 m de través ya no se tocan (antes el círculo las empujaba a 182 m); dos
zabras una detrás de otra siguen separadas una eslora (182 m). Los pasos de relajación subieron de 3 a
**6**: medido, con 3 quedaba un residuo de 1,25 m, con 5 de 0,08 m y con 6 de 0,02 m.

L6 (las estaciones). `formationOffset(index, extents)` deriva el espaciado de los cascos:
`stationSpacing` da `asternM = (eslora capitana + eslora escolta) / 2 × 1,15` y
`columnM = manga más ancha × 1,15`, nunca por debajo de 120/95. Cada rango cae **una estación entera**
y se abre **una columna entera**: las fracciones 0,8 y 0,25 de antes eran justo lo que metía el
segundo rango dentro del primero (medido en gran buque real: 15 m de solape).
`formationExtents(captain, escorts, resolveHull)` arma las medidas desde la flota.
Invariante probado en `test/formation-fit.test.js`: **ninguna estación choca con otra para ningún
casco del catálogo, en ninguna de las dos formaciones**, comprobado con la colisión real.

L7 (los dos defectos que aparecieron al medir, y que no eran del pedido pero sí del cambio).
1. **Un casco sin eslora inventaba tamaño**: `hullExtentM` usaba el fallback del dibujo, así que un
   `world.ship` sin `hullId` (el patrón de fixture podrido de S279) medía 140 m de agua y separaba a
   su escolta 120 m. Lo encontró el test de `updateWorld`, no el jugador.
2. **La escolta nacía en la estación vieja**: `createEscort` calculaba la estación sin medidas, así
   que con las estaciones nuevas nacía a 120 m cuando la suya estaba a 300, y se pasaba la maniobra
   entera saliendo a buscarla. Lo encontró `smoke-formation` ("the escort is not holding formation:
   477 m from the captain"), que estaba verde antes del cambio. Arreglado en el origen: `createEscort`
   acepta las medidas y la formación, y los cinco llamadores (el mundo, los escuadrones, el modo de
   conquista y la pantalla) las pasan.

L8 (S373). `stepEscort` acepta `input.captainHeading`: en su puesto la escolta apunta el rumbo de la
capitana; fuera de él sigue virando hacia la estación, que es el camino más corto de vuelta. Medido en
el navegador con tres escoltas de galeón pequeño: capitana y las tres escoltas con rumbo **0,00**.

L9 (S374). `BOARDING.deckRangeM` se mide ahora entre BORDES: `hullEdgeM(entry)` es media eslora
dibujada y `gapBetween(a, b, distanciaEntreCentros)` da el agua que queda entre ellos.
`fireDeckVolleys` lo usa. Medido: dos galeones a 263 m entre centros están a 0 m de borde (dentro del
alcance de 120 m) cuando antes estaban fuera; un casco sin tamaño legible conserva la lectura vieja.

L10 (evidencia). `npm test` **1790/0** (6 tests nuevos: 3 en `formation-fit.test.js`, 2 en
`boarding.test.js`, y los de `collision.test.js` reescritos para la cápsula, que es la regla nueva y no
un relajamiento). Smokes verdes: `smoke-formation`, `smoke-visible-escorts`, `smoke-wind`, `smoke-sea`.
Medido en el navegador con capitana y tres escoltas de galeón pequeño a vela: las cuatro con rumbo
0,00, y **0,00 m** de empuje de colisión entre ellas. Captura: `/tmp/flota-formacion.png`.

L11 (pendiente declarado). `collision.test.js` cambió sus números porque la regla cambió de círculo a
cápsula: un casco de 20 m ahora mide 140 m de agua, no 40. No es un test relajado, es el mismo test
contra la forma nueva; el de la pila de tres cascos pasó a comprobar la regla (ningún par solapado con
tolerancia de 5 cm) porque la relajación no llega a cero exacto.

L12 (versión). 0.15.0: comportamiento nuevo, sin romper saves. El factor de colisión guardado en un
navegador que tenía 3,5 sigue valiendo hasta que el jugador lo cambie, y con la cápsula eso separa el
triple de lo necesario: la pantalla de configuración lo muestra y el jugador puede bajarlo a 1.
