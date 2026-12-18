# El mar se vuelve un mapa: islas, tierra, playas y calado

Rama `map`. El mar abierto se convierte en un mapa finito con islas y costa: los astilleros se
apoyan siempre en la playa de una isla, el agua tiene calado, y las islas llevan montañas y bosques
para que el mundo se vea como un mundo y no como una lámina de agua.

## Specs

S337. **El mundo tiene tierra.** Un mapa finito con islas y costa. La geografía es del MODELO, no del
canvas: una función pura que, dado el `seed` del mundo, devuelve el mapa de profundidad. Ningún
cliente dibuja una isla que el modelo no conozca, o dos clientes ven mares distintos.

S338. **La geografía no gasta el cursor del mundo.** La forma del mapa se deriva del `seed` con
`spreadRng` (`src/model/world.js:190`), que existe exactamente para esto (S308): decoración
determinista que NO consume una tirada. Un mapa que gastara el cursor movería la secuencia de los
cañones, y con ella qué disparo acierta.

S339. **El agua tiene calado y el calado decide quién entra.** La profundidad en un punto es un dato
del mapa. Un casco cuya obra viva (`draftM`, `src/model/ship-model.js:142`) supera la profundidad del
agua NO puede entrar: el agua baja es una pared, no un roce (decisión L2b). La puerta va junto al
recorte del mundo (`src/model/world.js:619-624`), que es donde hoy ya se rechaza una posición.

S340. **El calado ya existe y no se duplica.** `draftM` viaja en cada casco de la flota
(`src/model/shipyard.js:136-140`) y hoy no lo lee ninguna regla. La regla de profundidad lo lee; no se
calcula otro calado, ni se agrega un campo nuevo al casco.

S341. **Un astillero está siempre en la playa de una isla, con agua para cualquiera.** Todo astillero
se apoya en tierra y su playa tiene profundidad mayor o igual que el calado del casco más profundo
del catálogo. Es una condición que el mapa debe cumplir al colocarlo, y hay un test que la verifica
para todos los astilleros, no para uno.

S342. **Un guardado viejo abre y sus astilleros se reubican solos.** El mapa cambió de forma: los
astilleros de una partida guardada se mueven a la playa más cercana que cumpla S341 (decisión L2c).
Ningún viaje se pierde, y la reubicación es determinista: el mismo guardado da la misma costa.

S343. **La profundidad se ve.** Con un agua baja que es una pared invisible (S339), el jugador
chocaría contra nada. El mapa dibuja la orilla y el bajío de forma que se lean sin consultar un panel:
un casco grande tiene que poder saber, mirando, por dónde no pasa.

S344. **Las islas se ven como islas.** Montañas, bosques y playa: la tierra tiene relieve dibujado y
no es una mancha plana. Es cosmética en el sentido de que no decide nada, y por eso mismo no puede
tocar ninguna regla.

S345. **El modo solo no se pierde.** El mapa corre igual en el navegador sin servidor, y el modo solo
es el mismo código con otro transporte (S312). La geografía es un dato del mundo serializado o una
función pura de su `seed`; nunca del canvas.

S346. **Las islas no son geométricas.** La orilla de una isla tiene formas aleatorias: bahías y
cabos, no un círculo ni un óvalo. La forma sale del `seed` (por `spreadRng`, como S338), viaja en la
isla como números y la responde UNA sola función, `shoreRadiusAt(island, angle)`, que usan la regla de
profundidad, el dibujo del mar y la carta. Consecuencia obligatoria: todo lo que se coloque dentro de
una isla (montañas, bosques) se coloca preguntando la orilla de ESE rumbo, nunca el radio nominal, o
el relieve cae al agua. Y la arena es un borde, no la isla entera: el interior es tierra.

## Tasks

_(se ordenan por capa: primero el modelo, después el dibujo, después la navegación. Cada una entra
con su test en rojo.)_

- [x] T1 — S337, S338: el mapa de profundidad como función pura del seed, en un módulo nuevo
  `src/model/terrain.js`, con `test/terrain.test.js`. Sin dibujo y sin reglas: sólo la geografía y sus
  consultas (`depthAt`, `isLand`, `isBeach`).
- [x] T2 — S343, S344: el mar dibuja la tierra. La capa entra después del transform del mundo
  (`src/ui/sea.js:1630-1634`) y antes de las anclas de astillero (`:1674`).
- [x] T3 — S339, S340: la regla de calado junto al recorte del mundo (`src/model/world.js:619-624`),
  con su test. Es la única que puede romper el modo solo, así que va con los smokes del mar.
  _(Revisión de T1 y T2 por S346, sin renumerar: la orilla irregular, la arena como borde y el
  relieve sobre la orilla del rumbo. Va como T7.)_
- [x] T4 — S341: los astilleros sobre la playa, en los dos modos (solo y conquista), con el test que
  verifica la condición para TODOS.
- [x] T5 — S342: la reubicación al abrir un guardado viejo.
- [x] T6 — S345: verificación: `npm test` y los smokes del mar, el minimapa y el mapa de conquista.
- [x] T7 — S346: la orilla irregular (bahías y cabos) en `src/model/terrain.js` y en
  `src/ui/sea-terrain.js`, con la arena como borde y el relieve colocado sobre la orilla del rumbo.
  Revisa T1 y T2, no las reemplaza.

## Log

L1 (pedido, verbatim): "ahora lo que vamos a hacer es en el mar crear un mapa, con agua y tierra, con
islas, los astilleros estaran siempre en la playa de una isla, el mar tendra calado, donde habra
barcos que no puedan entrar y otros los pequeños si podran entrar, los astilleros siempre estaran en
una playa con profundidad para que cualquier barco pueda entrar, a las islas ponle montañas y busques
etc, para que quede bonito".

L2 (las tres decisiones del jugador, verbatim de las opciones elegidas).

a) **"Mapa finito con islas y costa"** — el mundo pasa a ser un mapa cerrado: islas, canales y tierra
   firme en los bordes. El mar abierto queda como las zonas lejanas. Es el cambio más grande y el que
   más se parece a un mapa de verdad.
b) **"No puede entrar"** — el agua baja es una pared: el barco no avanza hacia ella. Simple de
   entender y de probar, pero puede sentirse como un bug si el jugador no ve por qué. **Consecuencia
   de diseño que esto obliga**: si la regla es invisible, el mapa tiene que HACER VISIBLE la
   profundidad (una orilla que se lee, un bajío que se ve), o el jugador choca contra nada.
c) **"Se reubican solos al abrir"** — un guardado viejo abre y sus astilleros se mueven a la playa
   más cercana que cumpla la regla. Nada se pierde.

L3 (por qué esto es grande y no chico). Toca cuatro capas a la vez: la geografía del mundo (que hoy
no existe), el dibujo del mar, la colocación de astilleros en los dos modos, y una regla de navegación
nueva con su propia puerta en el movimiento. Cada una tiene sus tests y sus smokes. No cabe en una
tanda.

L4 (el terreno, medido por el explorador; esto corrige mis supuestos).

**No hay tierra de ninguna clase.** Ni islas, ni costa, ni playa, ni rejilla, ni ruido. El mundo es
un **disco de agua**: `WORLD.radiusM = 5200` (`src/model/world.js:42-71`), origen en el puerto base,
posiciones en metros, `PX_PER_M = 0.4`. La única mención a una isla es un comentario en
`world.js:728`. O sea: la capa de geografía se escribe desde cero.

**Los astilleros son una tabla literal**, no un cálculo: `SHIPYARDS` en `src/data/naval-data.js:1017`,
doce filas con `x`,`y`,`mooringM`. Nada sabe qué es una costa. La única condición de legalidad hoy es
"dentro de `WORLD.radiusM`", y la verifican tests, no el código.

**El calado es la buena noticia.** `draftM` se calcula en `computeBudget`
(`src/model/ship-model.js:142-145`), viaja en cada casco (`src/model/shipyard.js:136-140`) y **no lo
lee ninguna regla**: sólo una advertencia de la pantalla de construcción y unos textos. La regla de
profundidad no necesita plomería nueva, necesita leer un número que ya está. Los valores reales:
`barca-costera 1.6`, `patache 2.3`, `jacht 2.45`, `gran-galeon 4.8`, `gran-buque-real 5.0`,
`gran-mercante 5.1`. **La playa de todo astillero tiene que dar al menos 5.1 m** para que entre
cualquiera (S341).

**Las zonas son radiales.** `ZONE_BANDS` (`world.js:139-144`): costera hasta 1200, abierto hasta 3200,
abismo hasta el borde. Todo lo que hoy "sabe dónde está" — el cupo de enemigos, el botín, la dureza,
el mercado de un astillero (`shipyardZone`, `world.js:245`) — lo sabe por `hypot(x,y)`. Un mapa con
islas no rompe eso, pero lo deja mintiendo: una isla en el centro no es "costera" por estar cerca del
origen. **Decisión mía, anotada para que el jugador la corrija si no le gusta**: en esta feature las
zonas radiales se QUEDAN como están, porque cambiarlas toca siete módulos y no hace falta para que
haya islas. El mapa manda sobre dónde se navega; la zona sigue mandando sobre qué te encontrás.

**El dibujo es por frame y procedural.** `drawSea` (`src/ui/sea.js:1585`): gradiente, dos patrones de
ola, el anillo del mundo, las anclas. No hay imagen precalculada. La tierra entra después del
transform del mundo (`:1630-1634`), y el minimapa es una proyección geométrica del mar entero
(`:3062`), así que la tierra aparecería sola si el modelo la conoce.

**La puerta del movimiento ya existe.** `stepHull` recorta el mundo en `world.js:619-624`, y
`separateHullsInWorld` (`collision.js:77`) ya tiene el concepto de obstáculo fijo (`{x,y,radiusM}`,
usado para los muelles). La regla de calado se cuelga del recorte; la tierra sólida, de los
obstáculos.

L5 (el orden, y por qué). Modelo primero (T1), porque un dibujo sin geografía es una lámina y una
regla sin geografía es un supuesto. Dibujo segundo (T2), porque la decisión del jugador de "no puede
entrar" (L2b) obliga a que la pared se VEA (S343): sin el dibujo, T3 se siente como un bug. Navegación
tercera, con los smokes del mar. Astilleros cuartos, porque necesitan saber qué es una playa.

L6 (T1 hecha: la geografía es del modelo). `src/model/terrain.js` nuevo, con `test/terrain.test.js`
(9 tests, RED observado: el módulo no existía). Expone `createTerrain(world)`, `depthAt`, `isLand`,
`isBeach`, `terrainIslands` y la tabla `TERRAIN`.

**La forma del mar**: entre 4 y 7 islas sembradas del seed, cada una un círculo con su radio
(420-1250 m) y su banda de bajío. La profundidad es un número con signo en metros — positivo es agua,
cero la orilla, negativo tierra — así que un casco pregunta una sola cosa y la compara con su calado.
El bajío se recorre con un smoothstep para que la profundidad sea continua: sin escalones, ni el
barco choca contra un salto invisible ni el dibujo hace bandas.

**El puerto base y el agua de salida quedan libres**: un disco de 900 m alrededor del origen que
ninguna isla puede invadir, y las islas se recogen hacia dentro si se salieran del mapa (S337: el
mundo es finito y una costa colgando del borde sería un agujero).

**Que los tests muerden, comprobado con dos sabotajes**: (1) haciendo que la geografía toque
`world.rngState`, el test de S338 falla; (2) poniendo `shelfM` a casi cero, el test de S341 falla con
"no beach anywhere is deep enough for a gran-mercante". Un tercer sabotaje —una orilla de 1 cm en vez
de 40— NO rompe nada, y es correcto: la playa se corre de sitio pero sigue habiendo playa profunda.

**Una decisión mía, para que el jugador la corrija**: las islas se colocan en un anillo entre 900 m y
el 86% del radio del mapa, no uniformemente por el disco. Una siembra uniforme pone islas encima del
puerto base y en esquinas donde nadie navega; el agua interesante es la que el jugador cruza.

Verificación: `npm test` **1683 pass / 0 fail** (9 nuevos). Commit `8f2ee0d`.

L7 (T2 hecha: la tierra se dibuja, y un defecto grave cazado por la captura). `src/ui/sea-terrain.js`
nuevo (dibujo puro, sin canvas propio) con `test/sea-terrain.test.js` (6 tests, RED observado). La capa
entra después del transform del mundo y antes de las anclas de astillero, y también en el minimapa,
debajo de la niebla.

**El defecto, medido y no adivinado.** La primera captura del navegador mostró islas del tamaño de la
pantalla y la capitana aparentemente en tierra. Medido: `isla-3` tenía centro a 1191 m con radio 956,
o sea su **borde interior a 236 m del puerto base**, y la isla 6 a 280 m. Mi disco libre de 900 m se
aplicaba al CENTRO de la isla, no a su alcance: un disco que no protege el agua que dice proteger.

**El arreglo**: el despeje es `clearRadiusM + radiusM + shelfM`, o sea cubre el alcance entero, bajío
incluido. Test nuevo que lo fija para cinco seeds y **falla con el número exacto** cuando se sabotea
("isla-3 reaches to -20 m from the quay").

**Un test mío que era flojo y lo descubrí saboteando**: "el bajío se dibuja" sólo contaba colores
distintos, y con tierra, espuma y una montaña ya había tres. Reescrito para contar las BANDAS del
bajío y comprobar que el agua se aclara hacia la arena. Con el sabotaje ahora dice "the shoal needs its
bands, found 0".

**Sano en tres seeds**: 13-20% de tierra, borde de isla más cercano nunca por debajo de 961 m del
puerto. Cero errores de página en el navegador.

Verificación: `npm test` **1690 pass / 0 fail** (6 nuevos + 1 del arreglo).

L8 (S346, pedido del jugador: islas con forma aleatoria). Pedido, verbatim: "las islas tienen que tener
formas aleatorias no geometricas". Commit de este trabajo en rama `map`.

**Qué se hizo, en tres piezas y una sola fuente de verdad.** `src/model/terrain.js` gana `islandShape`
(las armónicas de cada isla, del `seed` con `spreadRng`, sin gastar el cursor del mundo: S338 sigue
valiendo) y `shoreRadiusAt(island, angle)`, que es la ÚNICA función que dice dónde está la orilla de un
rumbo. `depthAt` la pregunta en vez de usar el radio nominal, así que la regla y el dibujo no pueden
discrepar. `src/ui/sea-terrain.js` dibuja el contorno con esa misma función (`islandOutline` +
`tracePolygon`, curvas cuadráticas por los puntos medios para que 160 puntos no se lean como un
polígono), lo usa también en la carta (`terrainCoastLines`) y coloca el relieve preguntando la orilla
de SU rumbo.

**Dos defectos medidos, no adivinados.** (1) El relieve se sembraba sobre el radio nominal: con una
orilla irregular, un árbol o una montaña caían al agua. El test que lo fija recorre TODAS las coronas y
vértices de montaña de cinco seeds y exige `isLand` para cada uno; el sabotaje que vuelve al radio
nominal falla con "seed 1234: a tree or a peak stands in the water at -705,3640". (2) La arena cubría
la isla entera, así que la tierra era una mancha pálida con los bosques flotando encima. Ahora la arena
es un borde (`BEACH_FRACTION = 0.12`) y el interior se pinta como tierra; sin ese relleno el test dice
"the island has no land inside the beach: 0 land fills for 6 beaches".

**Un test propio que se quedó corto y se reescribió.** El primer test de forma sólo medía cuánto se
movía el radio, y un ÓVALO lo pasaba: con la armónica más baja en dos lóbulos, el óvalo ES la forma
dominante. El test que manda ahora camina la orilla de 180 rumbos y cuenta cabos (máximos locales):
un óvalo tiene dos, una costa tiene tres o más. El sabotaje que devuelve la orilla al círculo falla con
"isla-1 of seed 4 has 0 headland(s): that is an oval, not a coast".

**La captura, mirada con el ojo.** `scripts/probe-islands.mjs` (no es test: siembra un mundo, lleva la
cámara a la orilla y saca pantalla) con `seed 4`, `isla-4`, radio 820 m, orilla de 587 a 979 m. En la
imagen la costa tiene una bahía ancha y un cabo, la arena es un borde claro, el interior es verde, y
la montaña y los árboles están en tierra. Cero errores de página.

**Lo que la captura dejó ver y NO se toca acá**: la playa se ve bien pero el agua no se ve MÁS oscura
al alejarse de la orilla dentro de una misma banda de bajío — eso es la densidad de bandas de T2, no la
forma de la isla.

Verificación: `npm test` **1697 pass / 0 fail** (7 nuevos: 4 en `test/terrain.test.js`, 3 en
`test/sea-terrain.test.js`), más tres sabotajes comprobados uno por uno y restaurados.

L9 (T3 hecha: el agua baja es una pared, y el calado que ya existía). Specs S339-S340. El explorador
mapeó los puntos de integración antes de escribir una línea, y encontró dos cosas que cambiaron el
plan.

**Hallazgo 1: el mundo no llevaba el calado.** `createWorld` construye la capitana con una lista
explícita de campos y `hullSpec` sólo deja pasar `hullId`, `loadFraction` y `crew`. El `draftM` se
calculaba en el astillero y **se perdía al hacerse a la mar**, y los enemigos no tenían ninguno. La
regla habría sido código muerto. Ahora `withDraft` lo pone: el número de la flota manda, y cuando no
hay, el `draftRefM` del catálogo responde. Un casco sin calado **nunca** se rechaza, que es lo que
mantiene a todo casco viejo navegando igual.

**Hallazgo 2: no existía el precedente de "no te mueves".** Toda negativa del juego era una proyección
(recorte del mundo, empuje del muelle, lazo de la guarnición), nunca una negativa. Así que la puerta
tiene una forma nueva, y por eso lleva su propio test: la capitana que empuja contra la orilla conserva
posición, rumbo y **andas** (`currentSpeedKn`). Conservar la velocidad es deliberado: un casco clavado
en un bajío sigue haciendo camino contra él, y ponerla a cero haría que la orilla se sintiera como un
freno.

**Un ciclo de imports que había que romper primero.** `terrain.js` importaba `spreadRng` y `WORLD` de
`world.js`, y `world.js` tiene que importar el terreno para rechazar un casco. Un ciclo. Los dos dados
se mudaron a `src/model/spread.js` (sin dependencias propias) y `world.js` los re-exporta, así que los
~30 callers no cambian. El chart (`WORLD.radiusM`) se copia como `CHART_RADIUS_M` y `createTerrain`
acepta el radio del mundo cuando se lo dan, porque el jugador puede cambiarlo en ajustes (S33).

**La puerta, en tres capas.** `gateByDepth(terrain, from, to)` en `src/model/depth-rule.js` es la
regla; vive en `stepHull` y `stepEscort`, que es la física compartida (S57), así que alcanza capitana,
escoltas y enemigos. El mundo la cablea en sus tres sitios (`updateWorld`, `stepSquadron`, la deriva
enemiga) y la pantalla en el combate (`stepHostileSails`).

**El defecto que encontré, y era mío.** La primera versión preguntaba el calado al DESTINO
(`wouldRunAground(terrain, to)`), y un punto no tiene calado: la puerta contestaba "a flote" para todo
destino y dejaba a un gran-buque-real entrar en la arena. El test lo cazó en el tick 0 ("the hull ran
aground at -435,4465"). El calado es del CASCO, la profundidad es del PUNTO: `runsAgroundAt(terrain,
hull, point)` es la función honesta.

**Tres sabotajes, cada uno con su rojo**: la puerta que siempre deja pasar ("tick 12: the hull ran
aground"); sin margen y sin rechazar tierra ("a 1.6 m hull was refused as much water as a 5.1 m one");
sin la escapatoria del casco ya varado ("a hull aground could not sail back out").

**La escapatoria del varado es una decisión de diseño, no un parche**: el agua en la que el casco YA
está nunca se rechaza, así que un guardado viejo o un casco sembrado en un bajío puede siempre
moverse. Una trampa no es una pared.

Verificación: `npm test` **1706/0** (9 tests nuevos en `test/depth-rule.test.js`, 2 de ellos de
integración con `createWorld`/`updateWorld`). Smokes: `smoke-sea`, `smoke-formation`,
`smoke-minimap-camera`, `smoke-collision`, `smoke-sea-squadrons`, `smoke-mode-save`,
`smoke-two-captains`, `smoke-sea-drift`, `smoke-cleanup` igual que la base; `smoke-turning` y
`smoke-oars` **ya estaban rojos antes** de este trabajo (comprobado con `git stash`, mismos fallos),
así que quedan como están.

L10 (bug del jugador: "los barcos no pueden entrar en la tierra"). Reportado después de T3. Tres
causas, las tres medidas antes de tocar nada.

**Causa 1: mi escapatoria del varado era un permiso, no una dirección.** Dejaba que un casco que ya
estaba en tierra se moviera a CUALQUIER lado, para que un guardado viejo no quedara atrapado. Medido: un
casco 20 m tierra adentro, con el timón hacia el centro, navegaba **309 m más adentro** hasta el centro
de la isla (profundidad -3.0 m → -50.0 m). El arreglo: `goesDeeper` compara la profundidad de origen y
destino, y un casco varado sólo puede moverse si NO se mete más adentro. La salida queda abierta en una
dirección; la entrada, cerrada en todas.

**Causa 2: los enemigos nacían en tierra.** `spawnOne` colocaba las velas sin preguntar la profundidad.
Medido: en conquista, 3 de 20 enemigos aparecían en tierra al abrir la partida y **se quedaban ahí para
siempre**, porque la puerta nunca mueve un casco que no está navegando. El arreglo: `nearestWater`
camina radialmente desde el punto hasta la primera agua que toma el calado del casco — determinista, sin
tiradas — y `spawnOne` la usa al nacer.

**Causa 3, la raíz: los astilleros estaban en la playa sin agua.** 1-2 de 12 por seed, y una guarnición
nace junto a su astillero. `shipyardsFor` mueve SOLO los que un gran-mercante no puede alcanzar (el
calado más profundo del catálogo), a la primera agua navegable de su mismo rumbo. Los que ya servían no
se tocan: la tabla sigue mandando dónde están los puertos de un mar que funciona.

**Dos astilleros NO están en la playa, y es a propósito**: `puerto-casa` está en el origen porque S337
mantiene su agua libre de islas, y `cala-del-abismo` es el astillero de mar abierto por diseño. La
condición que el test exige a TODOS es la que importa: que un casco pueda llegar.

Verificación: `npm test` **1710/0** (13 tests en `test/depth-rule.test.js`). Sabotajes comprobados:
devolver la escapatoria a permiso falla con "a hull aground sailed deeper inland: the gate is an open
door"; quitar `nearestWater` al nacer falla con "seed 4 (batalla) tick 217: enemy 12 is on the land".
Medido después: 0 avistamientos en tierra en 300 ticks, 3 seeds, 2 modos; 0 astilleros sin agua para el
gran-mercante en 5 seeds.

L11 (S342 hecha: un guardado viejo que abre sobre tierra). Commit en rama `map`.

**El defecto, medido.** Una capitana guardada donde el mapa nuevo tiene una isla abría la partida
**sobre la arena** y navegaba **196 ticks — 19,6 segundos de juego — por encima de la isla** antes de
llegar al agua. La causa: la escapatoria del casco varado sólo prohíbe ir MÁS adentro, y una isla es un
cono suave, así que desde su centro **cada paso hacia la costa es "menos tierra"**. El casco caminaba
por el cono.

**El arreglo, en dos piezas que hacen cosas distintas.** `strandedHull(terrain, hull)` levanta un casco
que está en tierra hasta el agua más cercana que aguanta su calado, en un paso y conservando rumbo e
identidad. Y la puerta de profundidad **no congela** a un casco en tierra: la puerta corre cada tick, y
congelarla ahí dejaría clavada a cualquier capitana cuyo guardado caiga sobre una isla. La puerta impide
entrar en agua baja; sacar a un casco de la tierra es un rescate, no una regla de cada tick.

**Un defecto que introduje y cacé con la suite.** Mi primera versión hacía que la puerta rechazara
cualquier movimiento desde tierra, y rompió `S264-B: a parked captain under a destination keeps sailing
it and arrives`: con el seed 7, el fixture de ese test pone la capitana en `(2000, 0)`, que **ahora es
tierra** (profundidad −24,5 m). La suite lo cazó; el test tenía razón y mi regla estaba de más.

**Y un fixture mío que confundía dos cosas.** El test de S339 (`a hull aground may sail out`) ponía el
casco 20 m DENTRO de la orilla, que ahora es tierra. "Varado en agua" es otra cosa: un casco en agua
somera pero fuera de la arena. El fixture ahora mide un rumbo con agua somera cerca de la orilla **y**
agua profunda más allá, que es la situación que ese test describe.

Verificación: `npm test` **1737/0**. Sabotaje: quitar el rescate de `strandedHull` hace fallar
`S342: a save opened inside an island does not sail across the land`. Medido después: una capitana
abierta en el centro de una isla termina a 1205 m del centro, en agua, sin un solo tick sobre la tierra.
Smokes `smoke-sea` y `smoke-mode-save` sin errores.
