# Los astilleros que están en el juego son los de la tabla, no los de la playa

Rama `map`. `placeYardsOnBeaches` existe, está probado y no lo llama nadie: el juego sigue leyendo la
tabla cruda `SHIPYARDS`, así que un tercio de los astilleros enemigos cae sobre la tierra.

## Specs

S348. **Un astillero que el juego dibuja es el mismo que el juego puede tomar.** Las coordenadas que
usa el mar, el astillero, el fuerte, el amarre, la guarnición y el minimapa son las de la colocación
en playa, no las de la tabla escrita cuando el mar era un disco. Una sola fuente: si `shipyardById`
devuelve una posición, esa es la que se dibuja y la que se puede alcanzar con un cañón.

S349. **La colocación es la misma para un seed, y el puerto base no se mueve.** Aplicar la colocación
dos veces da el mismo resultado (idempotente), dos seeds dan costas distintas, y `puerto-casa` sigue
en el origen porque S337 mantiene su agua libre de islas.

S350. **Todo astillero que el juego pone en el agua tiene salida.** Para cada astillero colocado y para
cada seed medido, hay agua legal dentro del alcance del cañón más largo del jugador (457 m) desde la
que se le pueda disparar. Un astillero al que no se puede llegar no es un objetivo, es un decorado.

## Tasks

- [x] T1 — S348, S349: la colocación aplicada a la tabla que el juego lee, en el arranque de un mar.
- [x] T2 — S350: la medición antes/después sobre el camino REAL del juego, con su test.

## Log

L1 (pedido, verbatim): "ahora los astilleros enemigos son muy dificiles de conseguir, me hunden todos
los barcos"

L2 (decisión del jugador, verbatim): "si" — arrancar por el defecto (astilleros en tierra) antes que
por el balance del asedio.

L3 (el defecto, medido). `placeYardsOnBeaches`, `shipyardsFor` y `beachFor`
(`src/model/depth-rule.js:240,344,387`) no se llaman desde ningún archivo de `src/`: sólo desde
`test/depth-rule.test.js` y `test/shoal.test.js`. `src/ui/sea.js:761,1716,2915,3151` y
`src/model/world.js:383,418` leen `SHIPYARDS` directamente, y `shipyardById`
(`src/data/naval-data.js:1241`) indexa esa misma tabla. El commit `b0187cd` ("los astilleros están en
las playas, al fin") cambió una función que el juego no ejecuta, y su test pasa por eso mismo.

Medido sobre 16 seeds con la tabla cruda: 18 % de las 192 posiciones están en tierra. De los tres
astilleros ENEMIGOS del mapa por defecto (`caleta-de-sal`, `rada-del-mediodia`, `fondeadero-del-fin`),
13 de 48 posiciones (27 %) están en tierra, y 3 de esas 48 no tienen agua legal dentro de los 457 m del
cañón más largo del jugador, mientras el astillero dispara a 430 m.

L4 (la decisión de diseño, medida). Mutar `SHIPYARDS` en el lugar NO sirve, y la medición lo dice: la
colocación cambia la zona derivada de 8 astilleros por seed (`caleta-de-sal: costera -> abierto`,
`cala-del-abismo: abismo -> abierto`, ...), y `test/conquest-catalogue.test.js:57-77` fija las
coordenadas y el orden de la tabla autoral, mientras `test/shipyard-zones.test.js:23-46` fija que el
puerto base sea costero y el último abisal. Una tabla mutada rompe esas dos y además hace que dos seas
de seeds distintas se pisen entre sí, porque el módulo es compartido.

La costura correcta es un `world.shipyards`: la tabla colocada viaja EN el mundo, que es donde nace el
terreno (`createWorld` ya construye el mundo y `terrainFor(world)` lo cachea), y todo lector pasa por
un accesor. La tabla autoral queda intacta como catálogo (sigue diciendo qué astillero existe, su
mercado y su amarre), y el mundo dice dónde está. Así un save viejo y uno nuevo de seeds distintas no
se contaminan, y dos clientes del mismo seed leen la misma tabla colocada.

L5 (el orden importa). La colocación tiene que correr ANTES de `withAfloatSquadrons`, que ancla cada
escuadrón en el astillero del que zarpó (`world.js:765`), y antes de `normaliseYards` y
`syncActiveFort` (`sea.js:5564-5581`), que resuelven el fuerte del astillero activo por su posición.
Un mar restaurado de un save también la necesita: el save guarda ids y propiedad, no coordenadas.

L6 (hecho). T1 y T2 cerradas.

**La costura**: `world.shipyards` lleva la tabla colocada; `createWorld` la siembra desde
`shipyardsFor(terrainFor(world))`, y `withPlacedYards(world)` la reconstruye del seed al restaurar un
save (un save guarda ids y propiedad, no coordenadas, así que reconstruir no puede quedar viejo).
`shipyardsOf(world)` es la única puerta, con la tabla autoral como respaldo para un save viejo.
`shipyardIn(world, id)` es el accesor por id para todo lo que convierte un astillero en una POSICIÓN.

**Lectores conectados**: `nearestShipyard`, `currentShipyard` (reescrito: ya no delega en
`shipyardAt`), ancla de escuadrones (`stationAnchor`, `harbourAnchor`), origen de guarnición,
productores de zona; en `sea.js` los cuatro bucles de dibujo/medición, `activeFortPosition`,
`fortYardId`, `yardAtPointer` y el casco de reemplazo; en `app.js` las pantallas de astillero.

**Un defecto de mi propio `sed`**: el de `nearestShipyard` en `sea.js` apuntó a una línea que se había
movido, así que `yardAtPointer` siguió leyendo la tabla cruda y el smoke S300 fallaba. Encontrado
barriendo el canvas con el puntero y comparando contra el astillero colocado. Corregido en `:2219`.

**Fixtures actualizados** (aprobado por el jugador: "A"). Seis tests viejos leían `shipyardById` de la
tabla autoral y comparaban contra un mundo que ahora coloca. La aserción no cambió de significado —
"sigue junto a SU astillero", "anclada en el suyo" — cambió de dónde saca las coordenadas:
`garrison-spawn.test.js` (S257), `guarnicion-inicial.test.js` (S258), `guarnicion-patrulla.test.js`
(S259), `yard-captains.test.js` (S183 ×3, vía `yardOf(world, id)`), y el fixture del smoke
`smoke-conquest-map.mjs`.

Verificación: `npm test` **1746/0** (5 tests nuevos en `test/astilleros-en-tierra.test.js`, RED
observado antes del arreglo: el accesor no existía). Smokes `smoke-sea`, `smoke-conquest-map`,
`smoke-mode-save`, `smoke-anchor-yard`, `smoke-quay-moored`: los cinco OK.

Medido (`scripts/measure-yards.mjs`, `odd/measurements/yards-despues.json`), 16 seeds, los tres
astilleros enemigos del mapa por defecto: **antes** 13/48 en tierra (27 %) y 4/48 sin agua legal a
tiro; **ahora** 0/48 y 0/48. Los doce astilleros del catálogo: antes 34 posiciones en tierra, ahora 0.
