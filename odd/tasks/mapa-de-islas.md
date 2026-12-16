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

## Tasks

_(se ordenan por capa: primero el modelo, después el dibujo, después la navegación. Cada una entra
con su test en rojo.)_

- [x] T1 — S337, S338: el mapa de profundidad como función pura del seed, en un módulo nuevo
  `src/model/terrain.js`, con `test/terrain.test.js`. Sin dibujo y sin reglas: sólo la geografía y sus
  consultas (`depthAt`, `isLand`, `isBeach`).
- [x] T2 — S343, S344: el mar dibuja la tierra. La capa entra después del transform del mundo
  (`src/ui/sea.js:1630-1634`) y antes de las anclas de astillero (`:1674`).
- [ ] T3 — S339, S340: la regla de calado junto al recorte del mundo (`src/model/world.js:619-624`),
  con su test. Es la única que puede romper el modo solo, así que va con los smokes del mar.
- [ ] T4 — S341: los astilleros sobre la playa, en los dos modos (solo y conquista), con el test que
  verifica la condición para TODOS.
- [ ] T5 — S342: la reubicación al abrir un guardado viejo.
- [ ] T6 — S345: verificación: `npm test` y los smokes del mar, el minimapa y el mapa de conquista.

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
