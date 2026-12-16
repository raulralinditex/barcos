# El combate sale de la pantalla: el núcleo headless (S310-S313)

Rama `server`. Pedido: "vamos a implementar el servidor autoritativo, pero sin perder la posibilidad
de jugar un solo jugador".

## Specs

S310. **La simulación de combate no depende del navegador.** Las reglas que mueven cascos, resuelven
disparos y deciden hundimientos se calculan en funciones puras del modelo, ejecutables con `node` sin
`document`, sin `localStorage` y sin reloj. La pantalla sólo dibuja y traduce.

S311. **La separación de cascos es del modelo, no de la pantalla.** Una función pura recibe la lista de
cascos y devuelve la lista con las posiciones corregidas; la pantalla se limita a escribir el
resultado en su estado.

S312. **El modo de un solo jugador no se pierde.** El núcleo corre igual en el navegador sin servidor:
el modo solo es el mismo código con otro transporte. Ninguna regla puede quedar en el servidor.

S313. **La presentación se separa de la simulación por eventos.** Lo que el modelo decide (un casco
hundido, un impacto, una yarda tomada) viaja como un evento; cada cliente decide si lo pinta, lo
anuncia o lo guarda.

S334. **El nombre de una presa lo da quien llama, nunca el reloj.** `capturedShip` recibe su `id` por
argumento y el mar lo saca del contador del mundo (`world.nextId`), que gasta un número por presa. Dos
presas del mismo enemigo no comparten nombre, la misma captura repetida da el mismo casco, y el
pasamanos (`captureableShip`) no descarta el id que se le da.

S335. **Lo que deja un enemigo vencido es una decisión pura.** `resolveDefeatedEnemies(world,
{ zone, boardingParty, nextId })` devuelve `{ world, events }`: qué pecio, qué presa, qué carga, qué
victoria. No escribe la flota, no guarda y no habla. Lo que NO decide, a propósito: si la presa entra
en la escuadra viva, si la bodega se escribe en la hoja de flota, y cuándo se guarda.

S336. **Quién toma el timón cuando la capitana se pierde es una decisión pura.**
`handOverCommand({ line, captainId, afloat })` devuelve `{ handed, reason, helm, buried, events }`. El
spec del casco y el factor de giro son conocimiento de catálogo (S159) y los lee la pantalla: un
modelo al que hay que pasarle una tabla de búsqueda no es puro.

## Tasks

- [x] T1 — S311: `separateHulls` gana el recorte al mundo y la pantalla deja de reimplementarlo, con
  `test/hull-separation.test.js` (RED primero). Ruta: inline.
- [x] T2 — S310, S313: extraer el tick de combate del mar a `src/model/sea-combat.js`,
  devolviendo eventos en vez de llamar a `pushFx`/`showBanner`. **Las catorce están hechas.**
  `fireCaptainBroadside`, `fireEscortBroadside`, `fireDeckVolleys`, `fireFortAtSquadrons`,
  `fireOccupiersAtCaptain`, `tickFortCombat`, `stepHostileSails`, `resolveYardHit`,
  `resolveDefeatedEnemies` (S335) y `handOverCommand` (S336). El azar del combate ya vivía en el
  mundo (S306-S309).
- [x] T3 — S310: el registro de combate entra al mundo (hoy vive al lado y el mar lo quita antes de
  serializar). Ruta: pendiente.
- [x] T5 — S334: el id de presa sale del reloj. `sale.js` y el mar, con `test/sale.test.js`.
- [x] T4 — S312: el modo solo sigue verde: `npm test` y los smokes del mar. Ruta: inline.

## Log

L1 (pedido, verbatim): "nos hemos trasladodo a otra rama y vamos a inplementar el servidor
autoritativo, pero sin perder la posibilidad de jugar un solo jugador".

L2 (estado del repositorio al abrir). Rama `server`, creada desde `4a68bed`, árbol limpio. `design`,
`develop` y `server` apuntan todas a `4a68bed`. El azar del combate ya vive en el mundo (S306-S309,
`4a68bed`), que era el prerrequisito para que dos clientes coincidan.

L3 (medición de la costura, del explorador). El bloque de combate de `src/ui/sea.js` (`:3183`-`:4585`,
~1.4k líneas) mezcla simulación y presentación, pero mucho menos de lo que el tamaño sugiere: de las
14 funciones nombradas, **~560-600 líneas son simulación y ~25-35 son presentación** (28 `pushFx`, 10
`showBanner`, ~13 `t()`, 12 `fxRnd`). `aiStep` ya es del modelo (`combat.js:837`) y ya es puro.

Hallazgo que ordena el trabajo: **el estado de combate no está en el registro del mundo**. Se guarda
al lado en el mismo payload (`sea.js:558-647`) y el mar lo **quita** de cada casco antes de serializar
(`:5283`, `:3564`, `:3824`). Para un tick headless tiene que entrar al mundo o a un segundo registro.

Tres acoplamientos duros, que no son presentación pero sí son de pantalla: `pruneLostEscorts` (banner
+ guardado de flota), `handOverCommand` (guardado + banner + cambio de timón) y el `saveGame` dentro
de `hitOccupiedFort` / `resolveDefeatedEnemies`.

L4 (por dónde empiezo). `separateEveryHull` (`:3530`) es el corte más chico y más seguro: ya es un
envoltorio sobre la función pura `separateHulls` (`collision.js:87`) con **cero** llamadas de
presentación, y se llama en un solo lugar (`:5282`). Si el patrón de "modelo puro + pantalla que
escribe" no cierra acá, no cierra en el resto.

L5 (decisiones del jugador, verbatim).

a) "lo primero" — en el modo de un solo jugador el navegador corre el núcleo local. No hay servidor
   embebido: el servidor es para partidas en red, y el modo solo es el mismo núcleo con otro
   transporte. Consecuencia de diseño: ninguna regla puede vivir en el servidor, porque el modo solo
   no lo tiene.
b) "el servidor guarda la partida" — en red el estado autoritativo es del servidor y el cliente no es
   fuente de verdad. El guardado en `localStorage` queda para el modo solo; en red el cliente cachea.

L6 (estado de la revisión de T1, para que no se pierda). `gentle_review` sobre `b1cf078` creó la
autoridad `review-f5a7ed3f66c9d1c3` (tier medium, presupuesto 188). Las dos lentes completaron (risk
528 bytes, reliability 2135 bytes) y el proveedor pidió el refuter. El refuter **se colgó a los
120 s sin emitir el primer token** (`pi-host-relay-timeout`, límite de first-output). El proveedor
dice explícitamente "Do not relaunch this slot unchanged" y pide ajustar
`GENTLE_PI_REVIEW_RELAY_FIRST_OUTPUT_TIMEOUT_MS`, que es del host. No se relanzó: el linaje queda en
`reviewing`, sin aprobación. Es el mismo defecto recurrente ya anotado en la memoria del proyecto.

L7 (reordenamiento del plan, medido). T2 y T3 están acopladas en un sentido que importa: no se puede
escribir un tick headless que lea el combatiente de `state`, porque `state` es del navegador. Así que
**T3 (el registro de combate entra al mundo) va antes que T2**, y T2 se hace por partes: una función
de combate por vez, cada una devolviendo `{ world, events }` y con la pantalla como único consumidor
de los eventos. `separateEveryHull` (T1) fue la prueba de que el patrón cierra.

L6 (T1 hecho y verificado). `separateHullsInWorld(world, { resolveLength, ...options })` vive en
`src/model/collision.js`, al lado del algoritmo que ya estaba (`separateHulls`). Recibe el registro del
mundo y devuelve uno nuevo: nunca toca el de entrada (hay un test que lo fija comparando el JSON antes
y después). Cubre los cinco grupos que la pantalla separaba: `world.ship`, `world.escorts`,
`squadrons[].ship`, `squadrons[].escorts` y los encuentros de tipo `enemy`. Un tesoro, un pecio o un
astillero no son cascos (S287) y se quedan donde están.

El patrón cierra, que era lo que había que averiguar: **modelo puro que devuelve el registro, pantalla
que escribe**. La pantalla quedó con un envoltorio de ~30 líneas que sólo resuelve dos cosas que el
modelo no puede saber: el `lengthM` del casco (se lo pasa desde el catálogo) y que los escoltas llevan
su combatiente en `state`, no en el mundo.

Evidencia: `test/hull-separation.test.js` (8 tests, RED observado — la función no existía). Uno de
ellos compara el modelo contra el "gather" a mano que hacía la pantalla, así que las dos calles no
pueden divergir en silencio.

Verificación: `npm test` **1596 pass / 0 fail** (8 nuevos). Smokes verdes: `smoke-collision`,
`smoke-fleet`, `smoke-formation`, `smoke-two-hulls`, `smoke-quay-moored`.

L8 (T3 hecho). El registro de combate entró al mundo. En `src/model/world.js`: `serialiseCombat`,
`isCombatRecord`, `normaliseCombatCombat` y `serialiseCombatant` (privada). `serializeWorld` escribe
el bloque `combat` **dentro** del mundo, keyed por id de casco, y `deserializeWorld` lo lee. Un mar
sin pelea no escribe bloque (un guardado no debe afirmar que pasó algo).

Las cuatro puertas del registro son las de siempre: `captainId`/`captain`, `escorts`, `captains` y
`squadronEscorts`. `isCombatRecord` exige `condition.hull` y `condition.crew` numéricos: un
combatiente sin puntos de vida dejaría al tick un casco que nunca se hunde.

Compatibilidad hacia atrás: un guardado viejo no tiene el bloque dentro del mundo, lo tiene al lado
en el payload del mar. El boot lee **el mundo primero** y cae al bloque viejo, así que un viaje
guardado ayer abre igual. Y `saveGame` sigue escribiendo el bloque viejo mientras la mudanza se
asienta, porque un build anterior lee sólo ése.

Evidencia: `test/world-combat-record.test.js` (8 tests). Cubren el bloque dentro del mundo, el mar
sin pelea, la ida y vuelta, los relojes de recarga (S122: un escolta no vuelve con las recámaras
llenas), el guardado sin bloque, la entrada rota descartada y el bloque entero roto leído como
"sin pelea".

Dos defectos propios en el camino, los dos medidos: (a) escribí `ship.id` en un scope donde la
variable es `state.runtimeShip` → `pageerror: ship is not defined` en `smoke-state`; (b) mi inserción
dejó **dos** bloques `combat:` en el mismo objeto del payload y el segundo ganaba, además de comerse
el cierre del objeto → error de sintaxis. Los dos arreglados.

Verificación: `npm test` **1604 pass / 0 fail** (8 nuevos). Smokes verdes: `smoke-state`,
`smoke-combat`, `smoke-rearm`, `smoke-fort-combat`, `smoke-supply-per-hull`, `smoke-escort-hud`.

L9 (un rojo que NO es mío, medido). `scripts/smoke-escort-racks.mjs` falla con «the sea save carries
the escort's combat record». Medido con `git stash push -u` sobre `src/ui/sea.js` y
`src/model/world.js`: en el código base el save tampoco lleva `combat` (`topCombat: null`), así que
es preexistente y no se toca.

L10 (T2, primera función: el patrón queda probado). `src/model/sea-combat.js` (nuevo, puro) expone
`fireCaptainBroadside({ ship, combatant, encounters, side, rangeM, rnd, extraTargets, isTargetOnly })`,
que devuelve `{ fired, reason, volley, target, events }`. Reusa lo que ya era puro: `targetForSide`
(`autofire.js:42`), `fireBroadside` y `applyDamage` (`combat.js`). El daño entra por la misma puerta
que el de un escolta o el de un fuerte: la regla no se duplica.

`firePlayerBroadside` (`src/ui/sea.js`) bajó de ~45 líneas de lógica a un traductor de eventos:
tracer, splash, hit. Los avisos (`no-target`, `reloading`) salen del `reason` que devuelve el modelo,
así que la pantalla ya no decide cuándo callarse.

Los eventos son datos, no dibujos: hay un test que lo fija (`!("ctx" in event)`).

Evidencia: `test/sea-combat-broadside.test.js` (8 tests, RED observado — el módulo no existía).
Comprobado que muerden: quitando el `applyDamage`, el test del casco que baja falla.

Una corrección mía, de geometría: puse el blanco en `+x` con `heading: 0` esperando que fuera
estribor. `sideForBearing` (`combat.js:132`) dice que estribor es `bearing = heading + π/2`, o sea
`+y`. El test estaba mal, no el código.

Verificación: `npm test` **1612 pass / 0 fail** (8 nuevos). Smokes verdes: `smoke-combat`,
`smoke-autofire`, `smoke-gunnery`, `smoke-danger`. Preexistente sin tocar: `smoke-ammo-switch`.

L11 (T2, segunda función). `fireEscortBroadside({ lines, targets, rnd, mayAttackFort, isFortTarget })` en
`sea-combat.js` devuelve `{ events }`, un evento `escort-volley` por casco que dispara, con sus tiros.
Reusa `closestTarget` y `escortFire` (`squadron.js`), que ya eran puros. `mayAttackFort` viaja como
callback porque es conocimiento del mapa (S230-A), no de la pelea.

`escortsFire` en la pantalla pasó a pintar eventos; el `quiet` de cada línea viaja en la entrada
porque es una decisión de pantalla, no de regla.

Un defecto propio, encontrado por los smokes: mi reemplazo de `escortsFire` **borró
`deckFireVolley` entera**, y el error fue `pageerror: deckFireVolley is not defined`, que tumbó cinco
smokes. Recuperada del commit anterior y reinsertada. Lección: cuando reemplazo un bloque por índices,
tengo que verificar que la función siguiente sigue ahí.

Evidencia: `test/sea-combat-broadside.test.js` (14 tests). Verificación: `npm test` **1618/0**.
Smokes verdes: `smoke-combat`, `smoke-escort-hud`, `smoke-autofire`, `smoke-escort-range`,
`smoke-fleet-squadrons`. Preexistentes medidos con `git stash push -u`: `smoke-escort-dock`,
`smoke-ammo-switch`, `smoke-yard-retake`.

L12 (T2, funciones tercera y cuarta). `fireDeckVolleys({ lines, targets })` (S317) mueve el fuego de
cubierta: reusa `deckFire` (`boarding.js`) y `applyDamage`, y devuelve un evento `deck-fire` por
casco con sus bajas. `fireFortAtSquadrons({ fort, position, hulls, rnd, mayFire, isSafe, damageScale })`
(S318) mueve las salvas del astillero contra las escuadras: `position` es la yarda propia (S216) y
`isSafe` la zona segura (S66), las dos como entradas porque son conocimiento del mapa y del puerto.

Un defecto propio: llamé `fortShotDamage(shot.pieceId, shot.ammoId, ...)` con ids, pero la función
espera los registros del catálogo (`fort-shot-damage.js:6`). El `TypeError` lo cazó el test; ahora la
llamada resuelve con `pieceById`/`ammoById` y tolera que el catálogo no los tenga.

Comprobado que no borré ninguna función vecina esta vez: un chequeo de las quince funciones del
bloque de combate antes de commitear (la lección de L11).

Evidencia: `test/sea-combat-broadside.test.js` (20 tests, 6 nuevos). Verificación: `npm test`
**1624 pass / 0 fail**. Smokes verdes: `smoke-combat`, `smoke-fort-combat`, `smoke-fort-defence`,
`smoke-escort-hud`, `smoke-fort-garrison`, `smoke-danger`, `smoke-autofire`.

L13 (T2, quinta función). `fireOccupiersAtCaptain({ fort, ship, combatant, dt, rnd, isSafe, damageScale })`
(S319): los ocupantes de una yarda tomada disparan a la capitana, con el reloj de recarga del mar
(tickear con 0 las dejaba cargadas para siempre) y la zona segura como entrada (S66). Devuelve los
eventos y **el fuerte ya tickeado**, para que quien llama conserve el reloj.

Dos sustos, los dos falsos, y los dos valió medirlos antes de "arreglar" nada:
1. `smoke-fort-owner` parecía colgado con mis cambios y pasaba en base. Medido con `/usr/bin/time`:
   **37 s y verde**. Mi comando tenía un timeout mal calculado, no el smoke. No había regresión.
2. Mi fixture de `heldFort()` no ponía `occupation.crew.artillero`, y `occupierReadyGuns`
   (`fort.js:604`) lee exactamente ese campo para saber cuántos cañones pueden servir los ocupantes.
   El test fallaba por el fixture, no por la regla.

Evidencia: `test/sea-combat-broadside.test.js` (24 tests, 4 nuevos). Verificación: `npm test`
**1628 pass / 0 fail**. Smokes verdes: `smoke-combat`, `smoke-fort-combat`, `smoke-fort-defence`,
`smoke-fort-owner` (37 s). Preexistente: `smoke-yard-retake`.

L14 (T2, sexta función: el orquestador del fuerte). `tickFortCombat({ fort, dt, yards, activeYardId,
ownerOf, enemies, rnd, damageScale })` (S320) devuelve `{ fort, lostYardId, events }`. Camina a los
ocupantes al rendirse (S93), tickea los cañones y responde a las velas enemigas a su alcance.
`lostYardId` es la yarda que cambió de manos este tick: escribir el mapa con `loseYard` es del
registro, no del paso, así que la pantalla lo aplica y anuncia.

El test de pureza encontró un defecto real: `tickCombatant` muta las piezas **en sitio**, así que
clonar sólo el objeto exterior no alcanzaba. Ahora el clon llega a `pieces`.

Segundo falso cuelgue reportado por mí, y el mismo error que el primero: `smoke-fort-owner` tarda
**38 s** y está verde; mi timeout de 200 s se agotó porque el arnés venía consumido por los smokes
anteriores. Lección definitiva: estos smokes de fuerte se corren **en background**, nunca con un
timeout ajustado en foreground.

Evidencia: `test/sea-combat-broadside.test.js` (30 tests, 6 nuevos). Verificación: `npm test`
**1634 pass / 0 fail**. Smokes verdes: `smoke-fort-combat`, `smoke-fort-owner` (38 s),
`smoke-fort-defence`, `smoke-combat`.

L15 (T2, séptima función: el orquestador grande). `stepHostileSails({ encounters, allies, ship,
combatant, fort, yardTarget, dt, now, rnd, wind, engageRadiusM, isSafe, clampSafe })` (S321) en
`sea-combat.js`: el turno de cada vela enemiga — apuntar, `aiStep`, disparar — devuelve
`{ encounters, assaulted, firedAtYard, events }`. Es el bloque más grande que quedaba inline (~90
líneas) y es puro: el AI ya era `aiStep` (`combat.js`), las puertas de daño `applyDamage`/`damageFort`,
la zona segura `clampToSafeZone`. Lo que la pantalla añadía eran los tracers y el splash.

`processCombat` sigue siendo el secuenciador y el dueño de los guardados (`pruneLostEscorts`,
`resolveDefeatedEnemies`, `handOverCommand`), que es lo que queda para la T2.

**Un defecto mío, cazado por `smoke-escort-hud`, y su causa exacta medida con instrumentación.** Mi
primer corte construía el combatiente de **todos** los enemigos del mar en un bucle aparte. El
original tenía la guarda `if (distance > COMBAT.engageRadiusM && !encounter.combat) continue` ANTES de
construir. Sin ella, todo enemigo nacía `fighting`, el mar contaba como enganchado desde el primer
frame, `wasEngaged` era `true` antes de que el jugador se acercara, y el tiempo nunca bajaba a ×1 al
engancharse de verdad (S43). La instrumentación lo mostró literal: `{engaged:true, scale:1,
was:false}` en el primer frame. Arreglado con `withinReach()` en el bucle de construcción.

Evidencia: `test/sea-combat-broadside.test.js` (36 tests, 6 nuevos). Verificación: `npm test`
**1640 pass / 0 fail**. Smokes verdes: `smoke-combat`, `smoke-danger`, `smoke-autofire`,
`smoke-gunnery`, `smoke-fort-combat`, `smoke-fleet`, `smoke-escort-hud` (dos corridas seguidas).

L16 (T2, octava función: la primera de guardado). `resolveYardHit({ fort, damage, wasHeld, attackable,
boardingParty })` (S322) devuelve `{ fort, outcome, boarding }`: `"none"`, `"retaken"` (los ocupantes
cedieron, S93) o `"stormed"` (se rindió o se fueron sus paredes, S226), más la decisión de abordaje
(S243) como `{ allowed, reason, mine, theirs, needed }`. La transición —`setYards`, `announceConquest`,
`saveGame`— se queda en `takeTheYard`, que es la pantalla.

**Dos defectos propios, los dos cazados por tests y smokes:**
1. Leí `damageFort(...).fort` cuando esa puerta devuelve `{ combatant }`; `damageOccupiedFort` sí
   devuelve `{ fort }`. Las dos puertas se escribieron en momentos distintos y no comparten forma.
   Ahora se leen las dos.
2. **El daño al fuerte se aplicaba a una copia**, así que el mapa (`state.yards.forts[yardId]`) nunca
   se enteraba y la guarnición no se desgastaba: `smoke-yard-retake` falló con «S230-A: the squadron
   never wore the yard's garrison down». El original mutaba en sitio y el mapa lo aprendía por
   accidente. Ahora `hitOccupiedFort` escribe el registro de vuelta con `withFort`.

Evidencia: `test/sea-combat-broadside.test.js` (41 tests, 5 nuevos). Verificación: `npm test`
**1645 pass / 0 fail**. Smokes verdes: `smoke-fort-combat`, `smoke-fort-owner`, `smoke-fort-defence`,
`smoke-fort-boarding`, `smoke-combat`. `smoke-yard-retake` vuelve a su fallo preexistente y único
(«the seeded sea was discarded»), medido igual en base.

L17 (S331, el bug que reportó el jugador). Reporte (verbatim): "tengo una capitana en el mar, voy a un
astillero, creo otra capitana le doy a zarpar, y la que aparece seleccionada es la otra capitana que
estaba en el mar, no la que acabo de hacer zarpar".

**Causa raíz, medida.** `sailOut` (`app.js`) escribía la flota (`departYard` + `saveFleet`) y el
bolso (`savePurse`), pero **nunca el `world.activeId` del mar**. El boot del mar decide el timón con
`captainAtHelm(fleet, activeId)` (`fleet.js:234`), que prefiere el `activeId` guardado: con el viejo,
la capitana que ya estaba a flote volvía al timón. La misma puerta faltaba en el botón `★` de
promover (`setCaptain` + `savePurse`).

**Arreglo.** `withHelmAfloat(world, captainId)` en `src/model/fleet.js` (puro, con tests) y
`writeHelmAfloat(captainId)` en `app.js`, llamado desde zarpar y desde promover.

**Un hallazgo que NO es un bug.** Al crear una capitana en un astillero que ya tiene una, `addCaptain`
(`fleet.js:521`) le da el `commandId` de la existente: la nave nueva es **suya**, no una capitana
aparte. Es la regla de `997c8e8` ("una capitana por astillero") y es deliberada. Para mandarla sola hay
que pulsar `★`, que es exactamente lo que el jugador hace — y lo que estaba roto era el `activeId`
detrás de ese botón.

Evidencia: `test/fleet-berths.test.js` (4 tests nuevos de S331, RED observado). Verificación medida en
navegador: tras promover, `fleetCaptain` y `activeId` apuntan a la capitana nueva, y zarpar queda
habilitado. `npm test` **1649 pass / 0 fail**.

L18 (S332, segundo reporte del jugador). Reporte (verbatim): "si tengo dos capitanas en el mar y creo
otra, cuando la fleto, desaparece una de las que estaban en el mar".

**Causa raíz, reproducida en navegador.** La compra llamaba
`savePurse(null, false, { promoteFrom: previousCaptainId, promoteTo: runtime.id })`, que mueve el
combate de la capitana anterior a la nave comprada. Pero `addCaptain` da la nave nueva al capitán del
astillero, así que la comprada es una ESCLTA y la capitana de la flota no cambia. El resultado medido:
`combat.player` pasaba de Alfa (casco 80) a **null**, y su registro aparecía en `combat.escorts` bajo
la clave de la nave nueva. La capitana seguía en el mar pero sin combatiente: sin cañones, sin daño.

**Arreglo.** El `promoteTo` se pasa sólo si la nave comprada tomó realmente el mando
(`fleet.captainId === runtime.id && previousCaptainId !== runtime.id`).

Verificación medida antes y después: `playerHull` 80 → null (roto) → **80** (arreglado), y el número
de escoltas 1 → 2 → **1**. Evidencia: 2 tests nuevos en `test/fleet-berths.test.js`. `npm test`
**1649 pass / 0 fail**.

L19 (S333, tercer reporte del jugador). Reporte (verbatim): "cuando tengo dos capitanas en el mar,
solamente una reacciona a los enemigos, la otra parece invisible a ellos".

**Lo que la medición corrigió de la queja.** La capitana NO era invisible: medida en navegador, el
enemigo le bajó el casco de 100 a 79. Lo que no hacía era **devolver el fuego**: el enemigo se quedaba
en casco 100 para siempre. La percepción del jugador era correcta (una capitana "no reacciona") y el
mecanismo era el opuesto al que suena.

**Causa raíz, preexistente** (está igual en `4a68bed`, verificado con `git show`). `escortsFire`
recorría las ESCOLTAS de cada escuadrón y **nunca la capitana de uno**:

```js
const lines = [
  { escorts: state.escorts, quiet: false },
  ...state.squadrons.map((squadron) => ({ escorts: squadron.escorts ?? [], quiet: true })),
];
```

El comentario decía "a captain the player is not steering still fights for herself" y el código no la
incluía. `alliedHulls()` sí la metía (por eso recibía daño), pero la línea de fuego no.

**Arreglo.** `firingLinesFor({ escorts, squadrons, captainCombatOf })` en `src/model/fleet.js`: la
línea del timón son sus escoltas, y cada otro mando **empieza por su capitana** y sigue con sus
escoltas. Una capitana sin combatiente no entra en ninguna línea.

Verificación medida antes y después: enemigo casco **100 → 100** (roto) → **100 → 91.16** (arreglado),
con Beta recibiendo 100 → 55. Evidencia: 2 tests nuevos en `test/fleet-berths.test.js`. `npm test`
**1653 pass / 0 fail**.

L20 (S334: el reloj fuera del id de presa). Pedido del jugador (verbatim): "las dos cosas", tras la
revisión del multijugador y mi propuesta de sacar el id de presa del reloj en el mismo viaje.

**El defecto, medido.** `capturedShip` (`sale.js:103`) llamaba `Date.now()` DENTRO del modelo. La
misma captura repetida daba un casco distinto, dos guardados de una pelea nunca coincidían, y un
servidor espejo de la pantalla no podía acordar el nombre de la presa.

**El arreglo.** El `id` llega por argumento; el mar lo saca de `world.nextId`, que gasta un número
por presa. **Un defecto propio en el camino, cazado por `smoke-prize-joins`**: `captureableShip` sólo
aceptaba `surrenderCrewPct` y llamaba `capturedShip(encounter)` sin nada, así que el id que el mar
acababa de elegir se descartaba en silencio y la flota mostraba `prize-7` dos veces. Ahora lo pasa.

**Un test mío que era verde falso**: dos llamadas en el mismo milisegundo dan el mismo `Date.now()`.
Reescrito moviendo el reloj a mano, que es la única forma de que falle por la razón correcta.

Verificación: `npm test` **1656 pass / 0 fail** (3 nuevos). `smoke-prize-joins` verde. Commit
`04f89bc`.

L21 (S335: lo que deja un enemigo vencido). `resolveDefeatedEnemies(world, { zone, boardingParty,
nextId })` en `sea-combat.js` devuelve `{ world, events }`. La pantalla quedó con un traductor de
eventos y una función nueva, `takeTheCargo`, que hace la escritura de la bodega.

**El orden de los guardados se preservó a propósito**: carga primero, mar entero después, hoja de
flota al final. Moverlo cambiaría CUÁNDO se persiste un viaje, que es un cambio de comportamiento que
nadie pidió. `state.victories` (batería del fuerte, S74) y `world.levelVictories` (nivel, S150) siguen
siendo dos contadores distintos que suben con el mismo hundimiento: es intencional, no un duplicado.

**Un defecto propio, encontrado leyendo la firma antes de commitear.** Le pasaba `{ id }` a
`joinSquadron`, que usa el encuentro para la POSICIÓN de captura (S280): la presa habría aparecido en
su estación de formación en vez de donde fue tomada. El evento `captured` lleva el encuentro entero.

**Un test mío que estaba mal, no el código**: asumí que el pecio toma un id nuevo. El original le da
el del encuentro, y está bien: todo lector de `defeated` filtra por `type === "enemy"`, así que el
pecio con el mismo número no se borra solo.

Verificación: `npm test` **1666 pass / 0 fail** (10 nuevos en `test/sea-combat-defeated.test.js`).
Smokes verdes: `smoke-prize-joins`, `smoke-own-wreck`, `smoke-sea-collect`, `smoke-combat`.

L22 (S336: quién toma el timón). `handOverCommand({ line, captainId, afloat })` devuelve `{ handed,
reason, helm, buried, events }`. La pantalla conserva el orden original: a otra escuadra se guarda
ANTES del cambio, y la promoción de escolta se guarda después de podar la escuadra.

**Una decisión de diseño que la medición corrigió.** Mi primera versión recibía `hullSpec` y
`turnFactor` como callbacks, siguiendo el patrón de `mayAttackFort` en `stepHostileSails`. Estaba mal
por dos razones: `hullSpec` espera la ENTRADA de flota, no un `hullId` (le habría pasado un string y
perdido `crew` y `loadFraction`), y un modelo al que hay que pasarle una tabla de búsqueda no es puro.
El paso devuelve quién toma el timón; la pantalla lee qué es. Los tests lo fijan.

**Dos defectos propios más**: `null` no dispara el default por destructuración (`handOverCommand(null)`
tiraba), y devolvía `captain-not-lost` para un caso que merecía su propio motivo (`no-captain`).

Verificación: `npm test` **1674 pass / 0 fail** (8 nuevos en `test/sea-combat-handover.test.js`).
Smokes verdes: `smoke-command-handover` (con su ruta PRESERVE), `smoke-handover`,
`smoke-fleet-squadrons`, `smoke-fleet`.

L23 (T2 cerrada). Con S335 y S336 las catorce funciones del tick de combate son puras. La medición de
la base: `git stash push -u` sobre este trabajo da **1656/0**, así que los 18 tests nuevos son todos
de este trabajo. Falta T4: confirmar que el modo solo sigue entero con los smokes del mar.

L24 (T2 y T4 cerradas: el núcleo headless está hecho). Con S335 y S336 las diez funciones puras de
`sea-combat.js` cubren el tick de combate entero, y el azar ya vivía en el mundo (S306-S309). Medido:
`grep -c "^export function" src/model/sea-combat.js` da **10**, y el módulo no contiene `Math.random`,
`Date.now`, `document` ni `localStorage` — sólo la mención en su comentario de cabecera.

T4 medida con los smokes del mar, los diez verdes: `smoke-state`, `smoke-collision`, `smoke-formation`,
`smoke-two-hulls`, `smoke-quay-moored`, `smoke-danger`, `smoke-autofire`, `smoke-gunnery`,
`smoke-fort-combat`, `smoke-escort-hud`. Más los de este trabajo: `smoke-prize-joins`, `smoke-own-wreck`,
`smoke-sea-collect`, `smoke-combat`, `smoke-command-handover` (con su PRESERVE), `smoke-handover`,
`smoke-fleet-squadrons`, `smoke-fleet`, `smoke-dock`, `smoke-state`, `smoke-rearm`.

**Rojos preexistentes, medidos con `git stash push -u`, NO tocados**: `smoke-sale` (en base fallan 4
comprobaciones, con este trabajo 3: la presa ahora sí llega a la flota) y `smoke-buy-hull` (timeout de
Playwright, la tarjeta no está visible). Los dos son de fixture, no del juego, y la regla del proyecto
exige OK explícito por artefacto antes de tocarlos.

**Lo que queda del multijugador**: cero código de red (ver `barcos/multijugador-estado` en memoria).
El servidor no tiene ficha ODD todavía. Prerrequisitos cerrados: azar en el mundo (S306-S309) y núcleo
headless (S310-S313).
