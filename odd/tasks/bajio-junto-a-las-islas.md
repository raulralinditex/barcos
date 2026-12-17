# El bajío: una zona de poco calado pegada a la isla, donde los chicos se meten y los grandes no

Rama `map`. Hoy el agua alrededor de una isla es una **rampa**, no una zona: medido con
`node /tmp/shelf.mjs` (seed 4, `isla-1`), el agua de 1,6 m dura **28 metros** desde la orilla y la de
5,1 m está a 58. Es una línea. Una zona es una franja de cientos de metros donde el agua se queda baja
y después cae.

El jugador la quiere para dos cosas, y las eligió: **refugio** (los cascos chicos se meten y los
grandes no pueden seguirlos) y **actividad** (pescar o cargar en el bajío, que hoy no existe).

## Specs

### La forma del bajío (B)

B1. **El bajío es una franja, no una rampa.** Alrededor de cada isla hay un tramo de agua baja de un
ancho real, en metros, que el mapa declara y el test mide. Medido hoy: 28 m hasta el agua de 1,6 m. La
franja tiene que ser un lugar al que se entra, no una línea que se cruza.

B2. **La franja tiene huecos, y son los cabos.** Decisión del jugador (L2a): la costa hace cabos y
bahías, y el agua profunda llega hasta la arena en los cabos. Sin huecos, un gran mercante no podría
llegar al astillero de la playa de su propia isla (S341), o haría falta un canal dragado, que es un
concepto nuevo.

B3. **La forma sale del seed, no de una tabla.** El ancho del bajío en cada rumbo es una función de la
orilla de ese rumbo (S346): donde la costa se mete, el bajío se extiende; donde sale, se cierra. Mismo
seed, mismo bajío, en todo cliente (S337).

B4. **Los astilleros van donde el agua profunda llega a la playa.** Un astillero se coloca sobre un
cabo, no sobre una bahía. Es la misma condición de S341 (todo casco del catálogo puede llegar a su
muelle) con una regla más: la aproximación, no sólo el punto del amarre.

B5. **Nada de esto gasta el cursor del mundo.** El bajío se deriva del seed con `spreadRng` (S338). Un
mapa que gastara una tirada movería la secuencia de los cañones.

B6. **El bajío se ve.** Con un agua baja que es una pared (S339), el jugador chocaría contra nada. El
dibujo pinta el bajío con su propio color y su borde, y el borde del agua navegable se lee sin
consultar un panel (S343).

### El refugio (R)

R1. **Un casco chico se mete y un grande no lo sigue.** Es la regla que ya existe (S339) aplicada a un
bajío ancho: si el agua baja es una franja de cientos de metros, el refugio aparece solo, sin regla
nueva. El test mide el hecho: un casco de 1,6 m entra más profundo en la isla que uno de 5,1 m.

R2. **El refugio no es una trampa.** Un casco grande que entra en el bajío por error puede siempre
salir: la puerta nunca rechaza el agua en la que el casco ya está (S339, `goesDeeper`). Y el dibujo lo
avisa antes de entrar (B6).

R3. **El refugio es real, no decorativo.** Un enemigo que persigue no entra en agua que no le cabe: su
propia puerta lo frena (S339). El test lo verifica con un perseguidor de calado profundo y una presa
chica.

### La actividad (A)

A1. **Se pesca en el bajío, y sólo en el bajío.** Una zona de agua baja pegada a la costa es un
caladero. Pescar exige estar en ella y el casco tiene que caber: es la primera actividad del juego que
la profundidad decide.

A2. **Pescar cuesta tiempo, y el tiempo es del juego.** La pesca ocupa la capitana y produce una carga
que va a la bodega, con su masa y su precio: no es oro que aparece. El modelo de masa ya existe
(`computeBudget`) y la pesca lo respeta, porque una bodega llena hunde el barco.

A3. **La pesca no rompe el modo solo.** Corre en el modelo puro, en el navegador sin servidor (S345),
y no gasta tiradas del cursor del mundo (S338): lo que rinde lo decide la posición y el tiempo, no el
azar del combate.

A4. **El jugador ve dónde se pesca.** El caladero se dibuja (B6) y el HUD dice si está pescando, qué
lleva y cuánto falta. Sin señal, la actividad no existe.

## Tasks

_(modelo primero, después dibujo, después la actividad. Cada una entra con su test en rojo.)_

- [x] T1 — B1, B2, B3, B5: el ancho del bajío como función de la orilla, con sus huecos en los cabos.
  Test: la franja de agua baja mide un mínimo real en las bahías y se cierra en los cabos; mismo seed,
  mismo bajío; el cursor del mundo no se mueve.
- [x] T2 — B4: los astilleros sobre un cabo, con el test que verifica para TODOS que el gran mercante
  llega a su muelle cruzando el bajío (no sólo que el punto del amarre sea profundo).
- [x] T3 — B6, R2: el bajío dibujado, con su borde y su color, y el test de que el agua navegable se
  lee sin panel.
- [x] T4 — R1, R3: el refugio medido: un casco chico entra más que uno grande, y un perseguidor grande
  no lo sigue. Test de integración con `updateWorld`.
- [x] T5 — verificación: `npm test`, los smokes del mar y la comparación del ancho del bajío antes y
  después (`odd/measurements/shoal-{antes,despues}.json`).

- [ ] T6 — A1-A4: **la pesca queda para después** (decisión del jugador, L4). Las specs quedan escritas
  y sin implementar; la actividad va como feature propia cuando el refugio ya se haya jugado.

## Log

L1 (pedido, verbatim): "cuando creemos el mar, vamos a hacer zonas de poco calado para barcos pequeños
pegados a las islas".

L2 (las dos decisiones del jugador, verbatim de las opciones elegidas).

a) **"Canales naturales: la franja tiene huecos"** — la franja somera rodea la isla pero no es un anillo
   cerrado: donde la costa hace un cabo, el agua profunda llega hasta la arena; donde hace una bahía, el
   bajío se mete cientos de metros. Los astilleros van siempre en un tramo profundo, así que el gran
   mercante entra sin canal artificial. Cero conceptos nuevos, y la forma sale del mismo seed que la
   orilla.

b) **"Refugio: los chicos escapan de los grandes"** y **"Actividad: pescar o cargar en el bajío"** — las
   dos, no una. El bajío es refugio táctico y también un lugar donde se hace algo.

L3 (la línea base, medida). `node /tmp/shelf.mjs` sobre los seeds 4 y 1234, midiendo a qué distancia de
la orilla se alcanza cada profundidad:

| seed 4, isla-1 (radio 1179 m, bajío 330 m) | desde la orilla |
|---|---|
| agua de 1,6 m (barca costera) | 28 m |
| agua de 2,3 m (patache) | 36 m |
| agua de 3,4 m | 46 m |
| agua de 5,1 m (gran mercante) | 58 m |
| agua de 20 m | 128 m |
| agua abierta (60 m) | 306 m |

**Medición completa, guardada en `odd/measurements/shoal-antes.json`** (con
`node scripts/measure-shoal.mjs`, 4 seeds, todas las islas, 24 rumbos cada una). El ancho del agua de
1,6 m —lo que un casco chico puede usar de verdad— por isla:

| seed | isla | ancho mínimo | ancho máximo |
|---|---|---|---|
| 4 | isla-1 | 28 m | 686 m |
| 4 | isla-2 | 26 m | 172 m |
| 4 | isla-3 | 28 m | 810 m |
| 4 | isla-4 | 24 m | 24 m |
| 77 | isla-1 | 24 m | 24 m |
| 77 | isla-2 | 18 m | 524 m |
| 77 | isla-4 | 28 m | 978 m |
| 1234 | isla-1 | 20 m | 20 m |
| 1234 | isla-4 | 26 m | 824 m |

**Esto corrige mi propio supuesto.** No es una rampa uniforme de 28 m: es **desparejo por rumbo**. En
algunas islas hay bahías donde el agua de 1,6 m se mete 800-978 m, y eso YA es una zona de refugio. En
otras (isla-4 de seed 4, isla-1 de seed 1234) el ancho es 20-24 m en TODOS los rumbos: ahí no hay zona,
hay una línea.

O sea: la feature no es "inventar el bajío", es **hacer que todas las islas lo tengan** y que su ancho
sea una decisión del mapa y no una casualidad de la forma. La medición de después va en el mismo formato
para comparar isla por isla.

L4 (alcance, verbatim del jugador): "si, la pesca para despues". Esta feature se cierra con forma (B) y
refugio (R). Las specs de la actividad (A1-A4) quedan escritas, con su razón, y se implementan como
feature aparte cuando el refugio ya se haya jugado y se sepa si sirve.

L5 (T1 hecha: el bajío es una franja con bahías y cabos). Commit en rama `map`. `src/model/terrain.js`
gana `shoalWidthAt(island, angle)` y `depthAcrossShelf`, y `depthAt` los usa. El ancho del bajío en cada
rumbo es una onda cuyo desfase sale de la fase de la primera armónica de la orilla, así que **las
bahías son someras y los cabos son profundos**, que es la decisión del jugador (L2a) y además hace
coincidir el hueco con el cabo de verdad.

**Tres defectos que encontré midiendo, y ninguno se veía en el código:**

1. **Mi primer test medía la playa, no el refugio.** Medía el ancho hasta el agua de 1,6 m, que es el
   agua donde no cabe NADIE. El refugio es el agua donde cabe el chico y no el grande: entre 1,9 m y
   5,4 m. Reescrito con `refugeWidth`.
2. **El test pedía 120 m en TODOS los rumbos**, lo que es incompatible con B2 (los huecos). Corregido:
   cada isla tiene al menos una bahía con refugio amplio, y el resto de los rumbos puede cerrarse.
3. **Con el bajío ocupando casi todo el shelf, el agua saltaba de 3,2 m a 60 m en un solo sample.** Un
   escalón vertical: se leía como un agujero y escondía la pared en vez de mostrarla (S343). El tramo de
   caída ahora se reserva un cuarto del shelf como mínimo.

**Y un test viejo que asumía la geografía anterior**: `S339: a hull aground may sail out` usaba el
`bearing 0.6` a mano, que con el bajío nuevo es una bahía de 300 m de agua somera — un casco varado ahí
no podía salir. El test tenía razón y el fixture estaba mal: ahora elige el rumbo midiendo dónde hay
agua profunda cerca de la arena (`bearingWithWaterNear`), que es justo lo que un hueco es.

**La comparación (odd/measurements/shoal-{antes,despues}.json, 4 seeds, 22 islas):**

| | antes | después |
|---|---|---|
| islas con refugio real | 22 de 22, pero muchas de 20-30 m | 22 de 22 |
| **la PEOR isla** | **18 m** | **99 m** |
| mejoraron | — | 21 de 22 |
| empeoraron | — | 1 de 22 |

**La que empeoró es `seed 4 isla-3`: de 800 m a 276 m.** No es un defecto de la regla: esa isla tenía
una bahía enorme por casualidad de su forma, y ahora el ancho lo decide el mapa. 276 m sigue siendo un
refugio de sobra. Lo anoto porque el jugador pidió comparar, y una pérdida de 524 m merece decirse.

Verificación: `npm test` **1730/0** (6 tests nuevos en `test/shoal.test.js`). Dos sabotajes con su rojo:
cerrar el anillo falla con "the shallow band is a closed ring, a deep hull is locked out"; poner
`shoalWidthM` a cero falla con "the widest refuge is 28 m, a hull cannot use that as a place".

L6 (T2 hecha: el astillero necesita una salida, no sólo agua). Commit en rama `map`.

**El defecto que el test encontró, y era real.** S341 prometía que un gran mercante llega a cualquier
astillero, y el test sólo comprobaba que el agua EN el punto del amarre fuera profunda. Con el bajío
nuevo eso deja de ser suficiente: medido en `ensenada-del-oeste` (seed 1234), el astillero tenía 6,1 m
bajo la quilla, 7,1 m a cien metros, y **3,1 m a ciento cincuenta**. Un bolsillo de agua profunda dentro
de una bahía cerrada: el test de punto lo llama correcto y ningún casco puede entrar. Una ratonera.

**El arreglo, en dos piezas.** `hasApproach(terrain, yard, hull)` recorre dieciséis rumbos y pregunta si
ALGUNO llega a mar abierto sin cruzar una pared. `yardWater` es el que coloca: barre el alrededor del
astillero por anillos y se queda con el agua más cercana que el gran mercante puede tanto flotar como
abandonar. `shipyardsFor` y `shipyardsOf` usan los dos.

**Un test mío que era más estricto que la regla.** Mi primera versión de B4 hacía navegar en LÍNEA RECTA
desde un rumbo arbitrario, y `rada-del-mediodia` fallaba: se quedaba a 397 m con 6,2 m de agua, o sea
había camino, sólo que con un recodo. La regla promete un CAMINO, no una recta — una costa con un cabo
necesita doblarlo. El test ahora usa la misma pregunta que la colocación (`hasApproach`), así que los dos
no pueden discrepar, y además exige que el casco más profundo flote en su propio muelle.

**Dos fixtures míos mal planteados, corregidos**: `cala-del-abismo` está en mar abierto a 4600 m del
origen y sin isla cerca, y mi punto de partida caía dentro de una isla en dos astilleros más. El test
ahora MIDE el agua libre en abanico en vez de asumir un rumbo.

Verificación: `npm test` **1731/0**. Medido después: 12 de 12 astilleros con aproximación en los cuatro
seeds, 2 movidos por seed, **0 ratoneras**. Sabotaje comprobado: hacer que `yardWater` devuelva el punto
sin buscar falla con "seed 4 ensenada-abierta: a gran-mercante has no way to her (depth -39.7 m)".

L7 (T3 hecha: el bajío se dibuja con su ancho real). Commit en rama `map`.

**El defecto del dibujo.** Los anillos del bajío se pintaban a `radiusM + shelfM * t`: un shelf uniforme.
Medido con el test nuevo, pintaba **1564 m de bajío en una bahía y 1580 m en un cabo**, cuando el agua
debajo medía 300 m y 40 m. O sea: pintaba agua baja donde no la había y **tapaba el paso en el cabo**,
que es justo el hueco que un gran mercante necesita (B2).

**El arreglo.** `shoalOutline(island, t)` pone cada anillo en `orilla + ancho_real*(1-t) + shelf*t`: la
banda interior arranca donde el bajío de ESE rumbo termina, y la exterior en el borde del shelf. Una
bahía pinta banda ancha, un cabo casi ninguna.

**Cuatro versiones de mi propio test, y las cuatro mal, hasta dar con la medida correcta:**

1. Sumaba los puntos de TODAS las islas: contestaba 6393 m en una isla de 1179 m de radio.
2. Medía el borde EXTERNO del bajío, que está en el shelf en todos los rumbos por diseño: mismo número
   siempre.
3. Medía el SPAN de todos los anillos, que también cubre el shelf entero: mismo número siempre.
4. La que sirve: dónde EMPIEZA el agua baja (el borde interior). Ahí sí se ve la diferencia: 26 m en el
   cabo contra 333 m en la bahía.

**Y la captura, mirada.** `scripts/probe-islands.mjs` con seed 4: la franja clara ahora sigue la costa,
ancha en la bahía y casi nula en el cabo, con la montaña y los árboles en tierra. Cero errores de página.

Verificación: `npm test` **1732/0**. Sabotaje: volver a los anillos uniformes falla con "the shallow
water starts 692 m out at the bay and 854 m at the mouth: the drawing is not following the water".

L8 (T4 hecha: el refugio existe y está medido). Commit en rama `map`.

**Los dos tests pasaron a la primera, y eso me hizo desconfiar.** Un test que nunca falló puede no estar
midiendo nada, así que los saboté uno por uno:

- **la puerta no rechaza nada**: R1 y R3 fallan. El refugio medido es la regla de calado, no una
  coincidencia de la geografía.
- **el bajío a 30 m de profundidad** (todos caben): R1 y R3 fallan. Es la profundidad del bajío la que
  separa los dos cascos.

O sea: los tests muerden, y lo que miden es exactamente la feature.

**Qué mide cada uno.** R1: un casco de 1,6 m y uno de 5,1 m arrancan en el mismo punto, fuera del
bajío, y navegan con `stepHull` hacia la isla. El chico llega al menos 60 m más adentro. R3: un
perseguidor de 4,8 m arranca fuera y navega 600 ticks con `updateWorld` entero corriendo; nunca entra en
el bajío ni pisa tierra, y se queda fuera del agua del refugio.

**Nada de código nuevo.** El refugio no necesitó una regla: es S339 aplicado a un bajío ancho. Lo que
faltaba era que el bajío fuera ancho, y eso lo hizo T1.

Verificación: `npm test` **1734/0**. Smokes `smoke-sea`, `smoke-collision` y `smoke-sea-squadrons` sin
errores. Medición de después actualizada en `odd/measurements/shoal-despues.json`.

L9 (T5: la feature cerrada, con la comparación). Forma y refugio están hechos; la pesca queda como
feature aparte (L4).

**La comparación final** (`odd/measurements/shoal-{antes,despues}.json`, 22 islas en 4 seeds):

| | antes | después |
|---|---|---|
| **la peor isla** | **18 m** de refugio | **99 m** |
| islas que mejoraron | — | **21 de 22** |
| islas que empeoraron | — | 1 (`seed 4 isla-3`, 800 → 276 m, una bahía que era casualidad) |

**Lo que el jugador pidió, y dónde está:**

- *"zonas de poco calado"*: el bajío es una franja con ancho propio por rumbo (T1), no una rampa.
- *"para barcos pequeños"*: el refugio está medido con la física del juego (T4): un casco de 1,6 m entra
  y uno de 5,1 m no, y un perseguidor de 4,8 m no lo sigue ni con el mundo entero corriendo.
- *"pegados a las islas"*: el ancho sale de la orilla de cada rumbo, así que la franja abraza la costa.
- *"los astilleros siempre en una playa con profundidad"* (S341, ya pedido antes): ahora verificado de
  verdad, con salida al mar, y las ratoneras cerradas (T2).

**Lo que queda escrito y sin hacer**: la pesca (A1-A4), por decisión del jugador en L4. Tiene sus specs
completas en esta ficha y va como feature propia cuando el refugio ya se haya jugado.

L10 (bug del jugador: "todavia los astilleros aparecen en cualquier lugar en vez de en las playas de las
islas"). Reportado después de cerrar T5. **Tenía razón y era grave.**

**Medido antes de tocar nada** (`node /tmp/yards.mjs`, seed 4): **10 de 12 astilleros estaban en mar
abierto a 60 m de profundidad**, a más de un kilómetro de cualquier isla. Sólo dos estaban cerca de una
costa. El pedido original del jugador (L1 de `mapa-de-islas.md`) era "los astilleros estaran siempre en
la playa de una isla" y **nunca se había hecho**: la tabla `SHIPYARDS` de `naval-data.js` es de cuando el
mar era un disco vacío, y mi T2 sólo los movía si el agua del punto no le cabía a un gran mercante — o
sea, nunca, porque en mar abierto a 60 m le cabe a todo.

**El arreglo.** `beachFor(terrain, island, {skip})` busca en la orilla de una isla un punto con tres
condiciones: que el gran mercante flote, que tenga salida al mar, y que el agua sea somera (menos de
~10 m), o sea una playa y no el mar abierto. `placeYardsOnBeaches` reparte los astilleros entre las
islas en turnos, con varias playas por isla, para que el mar quede cubierto y dos puertos no compartan
arena. El puerto base se queda donde está: guarda el agua en la que arranca la partida (S337).

**Dos defectos de mi propio reparto, encontrados midiendo:** con una sola playa por isla, seis
astilleros cayeron en los mismos cuatro puntos y dos compartieron arena exacta; y repartiendo la lista
plana en orden, once astilleros fueron a dos islas y las otras quedaron vacías.

**Y un test mío que adivinaba mal.** El test buscaba "la isla más cercana", y el punto de una isla puede
estar más cerca del centro de otra. Ahora el astillero declara en qué isla está (`beachIslandId`) y el
test usa eso: es más honesto que adivinar.

**Un test viejo reescrito.** `S341: the yards are moved deterministically, and the move is the shortest
to water` probaba el mecanismo viejo ("sólo se mueve lo roto"). El mecanismo cambió a propósito: ahora
TODOS se colocan en una playa. Reescrito para probar lo que sigue valiendo: determinismo por seed, cada
astillero en su playa declarada, sobre el agua y no sobre la arena, y que dos seeds den costas distintas.

Verificación: `npm test` **1736/0** (2 tests nuevos de colocación, 1 reescrito). Medido después: **12 de
12 astilleros en playa**, 5-9 m de agua, repartidos entre las cuatro islas, en los cuatro seeds.
Sabotaje: devolver la tabla tal cual hace fallar los tres tests de S341.
