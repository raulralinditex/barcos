# Guarnición del astillero: comprar artilleros y soldados para su defensa

Feature: el astillero tiene dotación propia (artilleros y soldados) que hoy nadie puede subir,
sólo baja por bajas. El jugador quiere comprarla desde un panel como el de aparejos, con techo
configurable, y que esos soldados luchen en el abordaje.

## Specs

S242-A. **El panel existe y es del astillero.** Pedido (verbatim): "el astillero tambien necesita
artilleros y soldados, deberia poder comprar artilleros y soldados para la defensa como en un
barco, si tubiera un panel como el de aparejos, pero para el astillero, estaria mucho mejor".
La sala «Astillero» ofrece, junto a Reparar y Comprar cañón, una lista de roles con cantidad y
precio de contratación, en la forma de la lista de dotación del panel de aparejos.

S242-B. **Se compra al precio de contratación, por rol.** Decisión del jugador: los artilleros a 45
y los soldados a 35, los mismos precios del resto del juego (`CREW_ROLES`). El total es
`crewHirePrice` del lote, sin precio propio para el astillero.

S242-C. **Los dos topes son configurables.** Decisión del jugador (verbatim): "Techo configurable
para los dos". Dos campos en la pantalla de configuración, en el bloque del astillero: tope de
artilleros y tope de soldados. Sus valores de fábrica son la dotación con que nace un astillero
(`FORT.gunners` y `FORT.soldiers`), de modo que sin tocar nada el astillero no crece.

S242-D. **No se compra por encima del tope ni sin oro.** Una compra que pase el tope se recorta a lo
que cabe; una que no se pueda pagar no se aplica y no cobra nada. Comprar 0 no hace nada.

S242-E. **Más artilleros sirven más cañones; más soldados aguantan más.** La dotación decide qué
piezas puede servir el astillero (`crewedPieces`, media pieza por hombre) y el umbral al que se
rinde (`garrisonSurrenderPct`, que baja con los soldados). Comprar cambia las dos cosas.

S242-F. **Los soldados de la guarnición luchan en el abordaje.** Decisión del jugador (verbatim):
"Además, que luchen en el abordaje". Un astillero cuya dotación llega al umbral de rendición no
se entrega sola: hay que abordarla. La regla es la que el juego ya tiene para las naves
(`boardingOdds`/`canBoard`): la party de abordaje son los soldados del jugador contra los hombres
que le quedan al astillero. Sin soldados, o en inferioridad, el astillero no cae: el jugador
sigue batiéndola o trae infantería.

S242-G. **La dotación sobrevive al guardado.** Lo comprado se lee igual tras recargar, y un guardado
escrito antes de esta regla abre con la dotación que tenía.

## Tasks

- T1 | S242-A/G | RED tests en `test/fort-garrison.test.js` | done | 12 tests, RED observado antes del modelo
- T2 | S242-B/C/D | modelo: `buyFortCrew`, `fortGarrison`, `fortCrewHeadroom` y bloque `FORT_GARRISON` | done | commit `47403f8`; `npm test` 1371/1371
- T3 | S242-A/D | panel de guarnición en `index.html` + `renderFort`/handler en `src/ui/app.js` | done | commit `1d10852`; `smoke-fort-garrison` ok
- T4 | S242-A/B | i18n es/en de las filas y del aviso de compra | done | 7 claves por idioma, en el mismo commit
- T5 | S242-E/F | abordaje del astillero: el umbral deja de entregarla sola | done | `fortBoardable` + la guarda en `hitOccupiedFort`; `npm test` 1373/1373
- T6 | S242-A/G | `npm test` y medir en el navegador | done | 1383/1383; `smoke-fort-garrison`, `smoke-fort-boarding`, `smoke-fort-defence` ok

## Log

L1 (verbatim): "otra cosa, el astillero tambien necesita artilleros y soldados, deberia poder comprar artilleros y soldados para la defensa como en un barco, si tubiera un panel como el de aparejos, pero para el astillero, estaria mucho mejor"

L2 (decisiones del jugador, dos respuestas): tope = "Techo configurable para los dos"; el efecto = "Además, que luchen en el abordaje".

L3 (evidencia del estado actual). `fort.crew` se crea con `FORT.gunners: 12` y `FORT.soldiers: 200` (`src/model/fort.js:167`), `initialCrew` 212, y `condition.crew` es la fórmula de hombres vivos sobre ese inicial. **Ninguna ruta sube la dotación**: las únicas escrituras son la creación, las bajas (`applyCasualties`) y el reinicio de ocupantes (`damageOccupiedFort`, que deja 12 y 90). `crewHirePrice` (`src/model/economy.js:71`) ya cobra por rol y `CREW_ROLES` ya trae `hireGold`. El panel de aparejos que el jugador pone de modelo es `#crew-list` (`index.html:183`) con `renderCrew` (`src/ui/app.js:608`): una fila por rol con cantidad y `shipyard.crewTerms`. El astillero tiene su propia sala (`#fort-panel`, `index.html:231`) con Reparar y Comprar cañón, y `buyFortGun` (`fort.js:132`) es el patrón de compra a copiar.

L4 (sobre S6: hoy no hay abordaje del astillero). Cuando la dotación de un astillero llega al umbral, `applyCasualties` la deja `surrendered` y `activeYardAttackable()` pasa a `false`, así que `stormed` (`sea.js:2855`) conquista el astillero en ese mismo frame: el jugador entra sin abordar nada. El único abordaje del juego es el de una nave rendida (`canBoard`, `src/model/boarding.js:143`), y no se le pregunta al astillero. S242-F es, entonces, una mecánica nueva y no un cableado: reusa la regla de probabilidades que ya existe, pero hay que meterla en el camino de conquista del astillero.

L5 (S242-F hecho, y por qué no era sólo cableado). `fortBoardable(mine, fort)` en `src/model/fort.js` reusa `canBoard` en vez de escribir un segundo juego de probabilidades: `canBoard` lee `status` y los hombres de la cubierta y no le importa si la cubierta es de un casco o de una fortaleza. La guarda vive en `hitOccupiedFort` (`src/ui/sea.js:2835`), que es donde se decide la conquista: si el astillero se rindió por tripulación y la party del jugador no puede con sus hombres, el astillero queda rendido y **no** cambia de manos, con un aviso que dice cuántos son y cuántos faltan. Un astillero cuyas murallas se fueron no se aborda: no hay a quién pisar.

Medido: `npm test` 1373/1373 (12 tests de guarnición, 2 nuevos de abordaje) y `smoke-yard-retake.mjs` sigue verde en el camino de retomar, que es el que la guarda podía romper. Lo que no medí todavía: un asedio real en el navegador hasta que la guarnición se rinde sin infantería a bordo, que es el caso que la guarda nueva deja esperando.

L6 (la lección de las specs). El documento se escribió con `S1..S7` y hubo que renumerar a `S242-A..G` al registrar la regla: `S1` a `S7` no dicen nada fuera de su documento y colisionan con cualquier otra feature. Desde acá, las specs de una feature nueva nacen con el número que les toca.

L7 (S242-F, segunda pasada: el callejón sin salida). La primera versión de la regla preguntaba el abordaje **dentro de `hitOccupiedFort`**, que sólo corre cuando un disparo acierta. Un astillero rendido deja de ser blanco (`fortAttackable` es falso para `surrendered`), así que si el jugador no podía abordarla en ese mismo instante, no había ningún disparo posterior que volviera a preguntar: la partida quedaba con un astillero rendido que no se podía tomar ni volver a batir. Lo encontró el smoke, no el razonamiento, y es la razón por la que el abordaje pasó a ser una **acción** con su tecla (`b`, `boardStruckYard`) y no un efecto del disparo. La conquista se extrajo a `takeTheYard`, porque ahora llega por tres caminos distintos.

L8 (S244: el astillero se defiende, pedido en el mismo hilo). Pedido (verbatim): "el astillero deberia defenderse y producir daño a los barcos que le atacan". No era cierto que no se defendiera: `updateFortCombat` dispara ambas bandas a todo hostil en rango. Lo que no hacía era disparar al **jugador** — sólo recorría `state.world.encounters`, las velas que pone el mar, y la capitana no es una de ellas. El arreglo es `defendAgainstTheSquadrons`, con la misma regla que ya usa la ocupación enemiga: ambas bandas, la zona segura respetada, y cada casco aliado en rango recibe. Un detalle que costó dos medidas: la distancia se mide **desde la posición del astillero** (`activeFortPosition`), no desde el origen; con el origen, todo barco quedaba fuera del alcance de sus cañones y no disparaba nunca.

Medido en el navegador con `scripts/smoke-fort-defence.mjs`: la capitana parada a 250 m del astillero, sin disparar un tiro, baja de 100 a 9,6 de casco en doce segundos. A 210 m, dentro de la zona segura del puerto, no recibe nada: S66 sigue en pie.

L9 (S246: una regresión mía, y cómo se mide una regresión). El jugador reportó (verbatim): "ahora cuando empiezo el juego y salgo al mar mi propio astillero me dispara". Era mía, de S244: `defendAgainstTheSquadrons` disparaba a todo casco aliado en rango **sin preguntar de quién era el astillero**. Su propio puerto le disparaba.

Lo que costó encontrarlo fue la forma de medirlo, y vale como método: tres fixtures con "su astillero" no lo reprodujeron, porque el fuerte sembrado no tenía cañones y el astillero no disparaba nunca. La medición que sirve es una **comparación con una sola variable**: el mismo astillero, los mismos cañones, la misma capitana en el mismo anillo, y sólo el dueño del mapa cambia. Contra el commit anterior: dueño `player` → casco 0 %; con el arreglo → 100 %, y dueño `enemy` sigue pegando. `scripts/smoke-fort-owner.mjs` es esa comparación, permanente.

L10 (S247: la party de abordaje es la escuadra). Pedido (verbatim): "cuando abordas un astillero la se suman todos los soldados de toda la flota, no solo la de la capitana". El reporte lo leía como que sumaba de más; la verdad era al revés — sólo contaba la capitana — y el jugador eligió la regla (verbatim): "Que sume las escoltas". `fortBoardable` acepta ahora un combatiente **o un array**, y con más de uno suma `soldiersWorth` de cada casco contra los hombres del astillero. Un solo combatiente sigue siendo una party de uno, así que un llamador sin escuadra no necesita envolver nada.

La razón por la que parecía que sumaba la flota, y que conviene tener presente: `soldiersWorth` cuenta **remeros al 50 %**, así que un casco con 40 remeros y 0 soldados aporta 20. Verificado: 30 remeros solos tomaban el astillero de 8 hombres. El aviso muestra el número pero no de dónde sale; queda anotado como deuda de legibilidad, no como defecto de la regla.

L11 (S248: un astillero conquistado se perdía solo). Reportó (verbatim): "he atacado un astillero, conseguirlo, entrar en el todo bien, he salido con los barcos, y sin haber entrado ningun barco enemigo, se ha vuelto enemigo otra vez". No era el abordaje ni la conquista: era S218, la **regla de presión** de `src/model/conquest-pressure.js`. Cada 240 s de tiempo de mundo tiraba un dado con 18 % de probabilidad por cada astillero del jugador, sin mirar dónde estaba ni si había una vela enemiga cerca. Un puerto cambiaba de manos contra un enemigo que no existía en el mapa.

Decisión del jugador (verbatim): "Sólo se pierde por asedio real". `enemyPressure` devuelve siempre `taken: null`; lo que queda es `hasContestedYards`, que es lo único que el modo necesita saber. La pérdida real ya existía y sigue: un escuadrón enemigo que rompe la guarnición (`loseYard`, S230-B), el mismo combate con el que el jugador toma un astillero. `PRESSURE` se conserva como bloque declarado con `chance: 0` porque la pantalla de configuración lo lista y un valor que desaparece rompe un guardado que lo ajustó.

Medido: `test/conquest-pressure.test.js` reescrito (5 tests, RED observado antes del cambio). 2000 ventanas de tiempo sin tocar un solo astillero, y ningún seed con ningún `chance` se lleva nada. `npm test` 1386/1386.

Queda anotado, no arreglado: `loseYard` borra el fuerte entero, así que un astillero perdido pierde también lo que el jugador le había comprado. Con la presión fuera, perder uno ahora exige un asedio, y ahí la ruina tiene sentido; pero la guarnición comprada se va igual.

L12 (S249: barcos pintados que no hacen nada). Reportó (verbatim): "a veces se quedan dibujos de barcos sobre el mar, que no se mueven ni hacen nada". No era un problema de dibujado: era el **bucle de frames muerto**. Un enemigo que dio por perdida la caza conserva el casco y pierde `combat`, y si el registro no trae `drift`, la línea `encounter.drift.speedKn` del paso de deriva tira `Cannot read properties of undefined (reading 'speedKn')` en el primer tick. La excepción mata el `requestAnimationFrame`, el mar deja de actualizarse y queda el último frame con las velas pintadas encima. Reproducido en el navegador con un guardado así: un `pageerror` y el mar congelado.

El arreglo es en dos capas, porque un guardado no es la única fuente. `deserializeWorld` garantiza la forma (`withDrift`: el rumbo y la velocidad de la propia vela cuando faltan), y el paso de deriva ya no confía en el registro: una vela sin `drift` deriva sobre su propio rumbo en vez de parar el mundo. Medido después: cero `pageerror`, y el enemigo se mueve de verdad (`-1294,-358` → `-1345,-295` en ocho segundos). `scripts/smoke-sea-drift.mjs` lo deja pinneado.

La lección, que es la misma de S235: **una excepción dentro de `frame()` no cuesta un frame, cuesta la partida entera.** Cualquier campo que el bucle lea sin guarda es un fusible.

L13 (S250: la red, en vez de otro parche). Después de S249 quedó claro que el problema no era un campo: era que **una excepción dentro de `frame()` cuesta la partida entera**. Ya había pasado con S235 (una entrada de `encounters` sin validar) y volvió a pasar con S249 (una vela sin `drift`). Arreglar campo por campo es lo que dejó que mordiera dos veces.

`src/model/guarded-step.js` es la red: `runGuarded(step, report)` corre el paso y, si tira, devuelve `{ ok: false, error }` en vez de dejar escapar la excepción. Un reporter que también tira se traga, porque un guardia cuyo reporter puede fallar no compró nada. El bucle del mar lo usa para el paso del mundo: si el paso falla, el mundo conserva el valor que tenía, el mar sigue navegando, y el jugador ve un aviso en vez de un cuadro congelado. El error sigue yendo a la consola con su stack, así que el defecto se puede encontrar: lo que cambia es que ya no se lleva la partida.

Medido con un throw inyectado a propósito y luego revertido: cero `pageerror`, el banner *"El mar tuvo un fallo en un paso y siguió"*, y el HUD siguiendo vivo (rumbo y velocidad respondiendo). Antes del guardia, ese mismo throw congelaba el mar. `test/sea-loop-resilience.test.js` (4 tests) pinnea la red.
