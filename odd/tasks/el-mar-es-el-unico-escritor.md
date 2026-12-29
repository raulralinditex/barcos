# El mar es el único escritor

Estado: abierta (S426-S429). Rama: `union`.

Decisión del jugador (opción elegida): "vamos con la b primero" — mantener las dos páginas, pero
que el **mar sea el único escritor** de los registros compartidos. El astillero pasa a ser una
vista que lee y manda intenciones, en vez de un segundo escritor que después hay que reconciliar.

Motivo: el costo de tener dos páginas no es "dos documentos", son **dos escritores** de
`barcos:game:v1` y `barcos:fleet:v1`. Ahí están S419, S151 y S424. Los reconciliadores
(`mergeSeaFleet`, `settleSharedGameFigures`, `carryMarketMoves`, `syncSeaMooring`,
`writeHelmAfloat`, `moorSavedYard`/`departSavedYard`) existen solo para reparar ese desacuerdo.

## Specs

S426. **Una sola autoridad por registro compartido.** El registro del mar (`barcos:game:v1`) y la hoja de flota (`barcos:fleet:v1`) tienen un único escritor: el mar. El astillero no los escribe; aplica sus cambios pidiéndoselos al dueño.
- La flota se escribe **solo** desde `writeFleetSave` (mar). `app.js` deja de tener `saveFleet` como escritor directo.
- La bolsa, el mercado y el mundo se escriben **solo** desde `saveGame` (mar).
- Toda acción del astillero que hoy escribe (comprar, reformar, reparar, cambiar de capitana, zarpar, amarrar) se expresa como una **intención** aplicada por el dueño, no como una escritura directa.

S427. **Ninguna URL cambia.** Las dos páginas siguen siendo `index.html` y `sea.html`, con el mismo hash de entrada (`#astillero:<yardId>`, `#flota`, …). Los smokes que navegan siguen midiendo comportamiento real; no se reescribe ninguno por este cambio.

S428. **Los reconciliadores se borran, no se dejan de usar.** `mergeSeaFleet`, `settleSharedGameFigures` con sus bases `goldSynced`/`marketsSynced`, `carryMarketMoves`, `syncSeaMooring` y `writeHelmAfloat` desaparecen **solo cuando** su razón de existir haya desaparecido. Un reconciliador que se borra mientras otro escritor sigue vivo reabre el bug que lo motivó.
- El orden es: primero mover la escritura al dueño (T1-T2), después borrar el reconciliador (T3). Nunca al revés.
- Si un reconciliador sigue siendo necesario después de T1-T2, se queda y se documenta por qué.

S429. **El astillero no puede perder lo que compró el mar.** Un guardado escrito por el mar mientras el astillero está abierto no puede borrar una compra hecha en el astillero, ni al revés. Es la invariante que hoy sostienen los reconciliadores y que la nueva forma tiene que sostener por construcción.

## Tasks

- T1 — S426: inventario exacto de escrituras del astillero (qué clave, qué función, qué acción del jugador) y diseño del contrato de intenciones. Sin código de producción: solo el mapa y el contrato en esta ficha.
- T2 — S426: el mar expone las operaciones de aplicación (comprar, reformar, reparar, capitana, zarpar, amarrar) y el astillero las usa en lugar de escribir.
- T3 — S428: borrar los reconciliadores que quedaron sin razón, uno por commit, con su test de invariante (S429) antes de borrar.
- T4 — Verificación: `npm test` y la batería de smokes de astillero y mar completos.

## Log

L1 (pedido original, verbatim): "ahora tenemos dos paginas diferentes, astillero y mar, lo que nos esta dando bastantes problemas, que pasaria si el astillero lo hacemos un panel modal dentro del mar, investiguemos pros y contras".

L2 (decisión del jugador, verbo): "vamos con la b primero".

L3 (investigación read-only, evidencia): el modal (opción a) no habría evitado S418 (alcance de módulo: `savePurse` existe solo en `app.js`) ni S424 (problema dentro del mar), y habría **agregado** una instancia nueva del pisado de S424 al dejar corriendo `setInterval(saveGame, 3000)` bajo las ediciones del astillero. Además: colisión real de `.yard-label` (`styles.css:88` vs `:3369`), `sea.js` captura WASD/flechas sin guarda de foco, CSS mitad y mitad sin `@media` scoped, y sin bundler habría que fusionar dos puntos de entrada con efectos secundarios. La opción (b) borra los mismos reconciliadores sin cambiar ninguna URL, así los 37 smokes de navegación siguen midiendo comportamiento real. La condición para que valga: **toda** acción del astillero tiene que ser una intención aplicada por el dueño; si alguna sigue escribiendo el registro compartido, el conflicto sobrevive.

## T1 — Inventario y contrato (hecho)

**El hallazgo que cambia la forma**: la (b) tal como la planteé — una cola de intenciones que el mar drena — **no funciona**, porque en el caso común el mar está CERRADO cuando el jugador está en el astillero. Una cola sin drenador no aplica nada, y si la drena el astillero, el astillero vuelve a ser escritor con pasos extra. La (a) (intención en el hash, ida y vuelta) tampoco: mata la compra sostenida (`HOLD_REPEAT_MS` 120 ms) y recarga el astillero por cada unidad.

**La forma que sí cierra: un módulo dueño compartido.** `src/model/records.js` (sin DOM, storage inyectado, testeable) con `readGame`, `readFleet` y `applyIntent(intent)`. El astillero **sigue escribiendo**, pero deja de ser un *segundo escritor*: ya no compone parches (`savePurse`, `writeFortSave`, `writeViewedFort`, `writeMissions`, `writeHelmAfloat`, `syncSeaMooring`, `saveFleet` desaparecen de `app.js`) ni mantiene una copia propia de `fleet`/`state.gold` que pueda volcar entera. "Un solo escritor" pasa a ser "un solo módulo", que es lo que hace borrables los reconciliadores.

**El límite honesto**: la ventana de desacuerdo residual es de un `setItem` de ancho. La atomicidad entre las dos claves no existe; se calculan los dos payloads, se escribe `game` y después `fleet`, y si el segundo lanza se restaura el primero desde la instantánea previa.

**Lo que ya existe y hay que reutilizar**: la lógica de mutación ya es pura en `src/model/` (`applyRefit`, `repairFleetShip`, `seaworthyPlan`, `rearmShip`, `sellShip`, `addCaptain`/`setCaptain`/`departYard`/`enterYard`, `buyCargo`/`sellCargo`/`withStock`, `startMission`/`cancelMission`, `fortRepair`/`buyFortGun`/`buyFortCrew`). Lo que **no** es puro y constituye el segundo escritor real: el ruteo del slot de combate en `savePurse` (app.js:3750-3815), el parche de mapa de `syncSeaMooring` (3099), la composición de `saveFleet`, y del lado del mar `writeFleetSave`, `saveGame` y `settleSharedGameFigures`. Esos cinco son lo que el módulo tiene que absorber.

**El conjunto compartido** (lo que el contrato tiene que cubrir): de `fleet:v1` → `condition`, `crewAlive`, `yardId`, `manifest`/`cargoKg`, `captainId`/`commandId`, `sails`/`stationYardId`. De `game:v1` → `gold`, `markets`, `missions`, `world.ship`, `world.activeId`, `world` (seed/owners/forts), `combat`, `supplyByHull`, `fort`. Fuera del contrato: `config`, `country`, `yard-names`, `mode`, settings/catalogue, `sea-layout`.

**Orden de migración** (cada paso con su invariante S429 antes de borrar):
1. Test de invariante primero: una compra del astillero sobrevive a un autoguardado del mar con copia vieja, y al revés.
2. T2a: escrituras de `game` a `records.js` (`savePurse`, `writeFortSave`, `writeViewedFort`, `writeMissions`, `writeHelmAfloat`). Borrar `writeHelmAfloat` una vez que el timón se escriba en la misma operación que `captainId`.
3. T2b: escrituras de `fleet` a `records.js` (`saveFleet` + sus 16 llamadores). Borrar `syncSeaMooring`, que existe justo para que hoja y posición se escriban juntas.
4. T2c: reconciliadores de arranque (`moorSavedSquadron`, `reconcileSavedCaptain`) solo cuando el mar escriba el amarre al ocurrir y `enterYard` cubra la recarga a `index.html`.
5. T3: borrar reconciliadores uno por commit: `syncSeaMooring` → `writeHelmAfloat` → `carryMarketMoves`/`marketsSynced` → `settleSharedGameFigures`/`goldSynced` → `mergeSeaFleet` ÚLTIMO y solo si el mar deja de mantener una copia vieja de `state.fleet`.

**Quedan como reglas, no como reconciliadores**: `recoverMarkets`, `withLiveCondition`, `reconcileCaptainPosition`, `purseAfterLoss`, `withoutLostHulls`, `dropLostHulls`.

## T2a — hecho: el registro del mar tiene dueño

`src/model/records.js` (nuevo, 311 líneas, sin DOM, storage inyectado) es el **único** lugar que llama
`setItem` para `barcos:game:v1` y `barcos:fleet:v1`: `readGame`, `readFleet`, `writeGame`, `writeFleet`,
`applyIntent` con `INTENT = { purse, fort, viewedFort, missions, helm }`.

Los cinco escritores migrados: `savePurse` (el ruteo del slot de combate mudado **intacto**: el
intercambio de promoción, la creación de slot de S202-B, el `withoutCombatPieces` de S50 y las reservas
de S195-B), `writeFortSave`, `writeViewedFort`, `writeMissions`, y `writeHelmAfloat` **borrado** — sus
dos llamadores llevan el timón dentro de la misma operación (la promoción viaja en el `setItem` de la
bolsa; `sailOut` manda una intención de timón). `src/ui/app.js` ya no contiene **ni un** `setItem(GAME_KEY, ...)`.

**Evidencia de que es refactor y no cambio de comportamiento**: 352 casos diferenciales contra el commit
base (8 registros guardados × 4 cascos × 4 juegos de opciones × 2 bolsas para `savePurse`, más la matriz
del fuerte y del fuerte visto): **0 diferencias de bytes**. Mismos bytes en storage para la misma acción.

**RED del módulo nuevo**, por mutación en un checkout base (un módulo que no existe solo puede dar
`ERR_MODULE_NOT_FOUND` en la primera corrida, así que se probó que cada aserción carga peso, una por vez):
promoción desactivada → 14/1; rondas gastadas conservadas (S50) → 14/1; idempotencia quitada → 14/1;
timón separado de las cifras → 14/1; guardado corrupto pisado por misiones → 14/1; tipo desconocido
aceptado → 14/1. Restaurado: 15/15.

**Un test existente tuvo que cambiar, con aprobación del jugador**: `test/fort-garrison-panel.test.js:100`
afirmaba `assert.match(app, /withFort\(/)`, es decir **dónde** vivía la llamada, no que la regla existiera.
La regla `withFort` sigue viva (`yards.js:191`) y el dueño la llama (`records.js:231`). Se reemplazó por
dos asserts que preservan la intención de forma durable: el dueño importa y llama `withFort`, y **ningún
screen** escribe `world.yards.forts[...]` a mano. Verificado load-bearing: rompiendo la llamada el test
vuelve a 8/1.

`npm test` **1957/1957**. Smokes en verde: `smoke-purse`, `smoke-anchor-yard`, `smoke-repair-mooring`,
`smoke-fleet`, `smoke-fort-garrison`. Los 7 del invariante (S429) intactos.

**Queda para T2b**: `saveFleet`, `syncSeaMooring`, la clave `barcos:fleet:v1` y sus 16 llamadores. Y un
detalle conocido: en `sailOut` el timón sigue siendo un `setItem` aparte (la hoja se escribe primero);
unificarlo exige que la escritura de la hoja sea una intención del dueño, que es exactamente T2b.

## T2b — hecho: la hoja de flota también tiene dueño

`barcos:fleet:v1` tiene el mismo dueño único que `barcos:game:v1`. `records.js` ganó la intención
`fleet`: **una sola operación** que compone la hoja y la posición del mar juntas (la lógica de
`syncSeaMooring` mudada entera, vía `seaPositionFor`) y escribe las dos claves, con el registro del mar
respaldado y restaurado si la hoja no llega a escribirse.

`saveFleet` en `app.js` ya no escribe: pide al dueño (`applyIntent({kind: fleet, fleet, yards, helm})`).
`loadFleetState` lee por `readFleet`, así que **`app.js` ya no parsea ninguna de las dos claves
compartidas**. `grep` de `setItem(FLEET_KEY` / `setItem(GAME_KEY` en `app.js`: **0**.

**El timón viaja en la misma operación**: `sailOut` llama `saveFleet({ helm })` en vez de `saveFleet()`
más una escritura de timón aparte. Una salida es **una** intención y dos `setItem` en vez de tres.

**`syncSeaMooring` quedó sin llamadores, pero NO se borró**: S428 dice que un reconciliador se borra en
su propio commit (T3), nunca en el commit que mueve la escritura. Queda con un comentario que lo explica.

**Evidencia**: 19 casos diferenciales contra `f5b0ce2`, **0 diferencias de bytes y 0 diferencias de número
de escrituras**. 15 casos difieren solo en el ORDEN de los dos `setItem` (base: hoja→mar; dueño: mar→hoja,
que es el orden que prescribe el contrato de T1).

**Mutación** para probar que cada test nuevo carga peso: quitar el bloque de `seaPositionFor` → rojo;
desactivar la rama de `helm` → 18/1; quitar la guarda `at &&` → 18/1; leer la hoja sin el helper guardado
→ 18/1 con `SyntaxError`. Restaurado: 19/19.

`npm test` **1961/1961**. Smokes en verde: `smoke-fleet`, `smoke-anchor-yard`, `smoke-repair-mooring`,
`smoke-moored-companion`, `smoke-two-captains`, `smoke-quay-moored`. Los 7 del invariante intactos.

**Queda para T2c/T3**: `moorSavedSquadron` y `reconcileSavedCaptain` (arranque), la recarga de
`enterYard`, y el borrado de `syncSeaMooring` con su invariante S196.

## T2c — hecho: los dos reconciliadores de arranque SE QUEDAN (S428)

La pregunta era si `reconcileSavedCaptain` (`app.js:1871`) y `moorSavedSquadron` (`app.js:1927`) siguen
siendo alcanzables ahora que el dueño escribe hoja+posición en una operación (T2b). **Los dos siguen
vivos, y la evidencia no es de lectura: es un diferencial de 128 casos** (8 registros de flota × 4
posiciones × 4 entradas: `index.html`, `#flota`, `#astillero:<id>`, `#comprar`), comparando los bytes
de `barcos:fleet:v1` y `barcos:game:v1` contra `73f36f0`.

- **`reconcileSavedCaptain`: SE QUEDA.** Desactivarlo (solo la llamada de arranque, dejando la de
  `showScreen`) cambia **70 de 128 casos**. Es el que resuelve la posición del mar contra la hoja: la
  hoja dice `puerto-casa` y el mar tiene la capitana en `ensenada-abierta` → sin él la hoja se queda
  en `puerto-casa` y la posición del mar en `0,0`, es decir el jugador abre el astillero en el puerto
  equivocado. El camino que lo necesita, medido: **una recarga directa a `index.html`** (sin hash, o
  con `#flota`/`#comprar`) con una hoja escrita por una versión anterior, donde la posición del mar es
  el registro más fresco. `showScreen` no lo sustituye: corre *después* del arranque, y el bloque de
  `enterYard` (`app.js:3961`) corre *antes* de que `showScreen` se llame, así que sin la llamada de
  arranque el `enterYard` decide sobre una hoja sin reconciliar.
- **`moorSavedSquadron`: SE QUEDA.** Desactivarlo cambia **3 de 128 casos**, siempre el mismo: dos
  capitanas, una amarrada y la otra con `yardId: null`, y el mar en agua abierta. Sin él `capB` se
  queda en `capB@sea` en vez de amarrarse en el puerto donde su escuadrón está. El camino que lo
  necesita: **una recarga directa a `index.html`** con una hoja escrita por una versión anterior, donde
  la capitana ya está amarrada pero sus escoltas conservan `yardId: null` (el estado que dejaba el
  `moorSquadron` viejo, que solo movía a la capitana). `reconcileCaptainPosition` no lo cubre: esa
  regla mueve **solo a la capitana**, nunca a su escuadrón.

Ninguno de los dos se borra, y no es tidiness: cada uno tiene un camino de recarga que lo necesita y una
medida que lo demuestra. `enterYard` tampoco se toca: es la regla de S359 (entrar a puerto es amarrar) y
corre antes que `showScreen`, así que no sustituye a ninguno de los dos.

**Diferencial**: 128 casos, **0 diferencias de bytes** contra `73f36f0` en el árbol final de esta ficha.

## T3 — borrados, uno por paso (S428)

Cada uno con la condición enunciada, medida, y los pines corridos inmediatamente.

### 1. `syncSeaMooring` — BORRADO

**Condición**: que no tenga llamadores. **Medido**: su único llamador era `saveFleet`, y T2b se lo quitó
(`git show f5b0ce2:src/ui/app.js` → `saveFleet` termina en `syncSeaMooring();`; en `73f36f0` no queda
ninguna llamada). `grep` de `syncSeaMooring()` en `src/`: 0 llamadores, solo la definición. **Condición
cumplida** → borrado de `app.js` junto con los imports que quedaron sin uso (`seaPositionFor`,
`serializeWorld`).

La regla que lo motivó (S196) **no se fue con él**: el test nuevo
`test/records-writes.test.js` → `S428: the S196 mooring rule is kept by the owner, and \`syncSeaMooring\` is gone`
la fija por el dueño (una reparación mueve la posición al ancla del astillero que la hoja nombra; un casco
en el mar no toca la posición) y además prohíbe que `app.js` vuelva a definirlo o a escribir las claves
compartidas. **Carga peso**: reintroducir un `syncSeaMooring` de mentira → 20/19 y 1 fallo. Restaurado: 20/20.

`npm test` **1967/1967**, 0 fallos. Pines: `smoke-anchor-yard`, `smoke-repair-mooring`, `smoke-quay-moored`
en verde. Diferencial contra `73f36f0`: **128 casos, 0 diferencias de bytes** — el borrado no cambia
comportamiento observable, que es la prueba de que estaba muerto.

### 2. `carryMarketMoves` + `marketsSynced` — SE QUEDAN

**Condición**: que la escritura del mercado sea leer-modificar-escribir a través del dueño; si el mar
sigue teniendo una copia vieja, se queda. **Medido**: con el mar abierto, el astillero compra (drena
`sal` 60→30 y gasta 500 de oro) escribiendo el payload entero de `markets`; al autoguardar el mar, con
`carryMarketMoves` la cifra del astillero **sobrevive** (30, más la recuperación del puerto), y con la
línea sustituida por `state.markets = state.markets` la compra **se revierte a 60**. **La condición NO
se cumple** → se queda, con su `marketsSynced` de base. Es exactamente S424 y S151 en la dirección que
importa, y el dueño no la cubre: `records.js` no tiene ninguna intención de mercado.

### 3. `settleSharedGameFigures` + `goldSynced` — SE QUEDA (por la bolsa)

**Condición**: la misma para el oro. **Medido**: la bolsa del astillero (5000→4500) **sobrevive** al
autoguardado del mar; sustituyendo la línea del oro por `state.gold = state.gold` la bolsa **se revierte
a 5000**. La condición no se cumple → se queda. Ojo: la función se queda **entera**, porque es la que
lleva el mercado del paso 2; borrar solo su mitad de oro dejaría `goldSynced` sin razón y `state.gold`
sin reconciliar, y ese es un cambio de comportamiento, no un borrado.

### 4. `mergeSeaFleet` — SE QUEDA

**Condición**: que el mar deje de mantener una copia vieja de `state.fleet`. **Medido**: con el mar
abierto, el astillero compra un casco (el dueño escribe la hoja con la entrada nueva); al autoguardar el
mar, con `mergeSeaFleet` el casco comprado **sobrevive**, y sustituyéndolo por `state.fleet = live` el
casco **desaparece de la hoja**. La condición no se cumple → se queda. Era el menos probable y es
correctamente el que se queda: `state.fleet` en el mar sigue siendo una copia tomada al abrir.

**Resultado de T3: 1 borrado (`syncSeaMooring`) y 3 reconciliadores que se quedan, cada uno con la
medida que lo justifica.** Los tres que se quedan son los que el mar todavía necesita porque el mar
sigue siendo un segundo lector con copia vieja de `state.fleet`, `state.gold` y `state.markets`; borrarlos
hoy reabriría S151/S424, que es justo lo que S428 prohíbe.


## Anexo: el zoom con la rueda (S430, en curso)

Decisión del jugador: opción A — la cámara lleva un `scale`, puro y testeable, igual que ya lleva el paneo.

**Hecho en el modelo** (`src/model/sea-camera.js`): `ZOOM { min: 0.5, max: 2.5, step: 1.15 }`, `zoomScale(scale, direction)`, `worldUnderPointer(camera, scale, pointer, view)` y `zoomCamera({camera, scale}, {pointer, view, direction, radiusM})`.

La regla: **el agua bajo el cursor se queda bajo el cursor**. La matemática es una línea una vez escrita: tomar el punto bajo el cursor con la escala vieja, y mover la cámara para que ESE punto caiga bajo el cursor con la escala nueva. El clamp se aplica **después** del ancla, así hacer zoom hacia afuera en el borde no deja la vista fuera del agua.

Una llamada rota (sin cámara, sin puntero, escala NaN) contesta una cámara y una escala usables en vez de lanzar: esto corre desde un `wheel`, que dispara antes de que el mundo exista en un arranque lento, y un throw ahí llegaría a la red del bucle del frame y llenaría la pantalla de avisos (S418).

**Pendiente en el cableado** (`src/ui/sea.js`): `viewCenter()` → `{x, y, scale}`; `PX_PER_M` reemplazado por `view.scale` en los dos bloques de mundo (`:1990`, `:2119`) y en `toScreen`/`toWorld`; `dragCamera` con la escala; listener `wheel` con `{ passive: false }` + `preventDefault()`; ignorar el `wheel` mientras `chartPress` esté activo; guarda `if (!state.world || state.gameOver) return;`. Opcional barato: cajita de vista en el minimapa.

### S430 — el zoom con la rueda: cableado hecho

`viewCenter()` devuelve `{x, y, scale}` y los usos de `PX_PER_M` pasan a leer esa escala: los **dos** bloques de mundo (principal y escoltas), `toScreen`/`toWorld`, `drawTerrain`, el bajío, la estela y `drawFx`. El listener `wheel` va sobre el canvas con `{ passive: false }` + `preventDefault()`, y tres guardas: no actuar sin mundo (o lanza y cae en la red de S418), no actuar durante un arrastre (`chartPress` guarda una instantánea de la cámara y pelearían), y no scrollear la página.

**Tres defectos propios que el smoke encontró, y ninguno era teoría**:
1. `view.scale` leído en el bloque del bajío, que corre **antes** de que `view` esté declarado: `ReferenceError: Cannot access 'view' before initialization` dentro del frame. La red de S418 lo atrapó y el mar siguió vivo — funcionó exactamente como se diseñó. Se corrigió leyendo `viewScale()` directamente.
2. El piso del modelo (`ZOOM.min = 0.5`) estaba **por encima** de la escala inicial (0.4), así que "alejar" hacía zoom **hacia adentro**. El piso pasó a 0.25, y la pantalla ahora **lee** `ZOOM` del modelo en vez de tener una segunda copia de los números — que es cómo apareció el error.
3. La aserción de ida y vuelta exacta del smoke no era honesta: cuántos eventos de rueda entrega el navegador por cada `mouse.wheel` no lo controla el test. Se cambió por dirección + piso, que es lo que importa.

**RED medido**: con `sea.js` y `sea-state.js` en su estado anterior, el smoke da `null -> null` en las tres aserciones (nadie publica la escala y no hay wheel). Verde ahora: `0.4 → 0.80` al acercar, `→ 0.25` al alejar, `scrollY` en 0.

`npm test` **1967/1967**. Smokes verdes: `smoke-sea-zoom` (nuevo), `smoke-sea`, `smoke-sea-frame-guard`, `smoke-minimap-camera`, `smoke-quay-moored`, `smoke-yard-hover-label`.

### S432 — una visita no zarpa a nadie

Reporte, medido en el smoke `smoke-shipyard-from-sea` (rojo desde antes de esta sesión): `S163-F: a visit must not move the captain, she was at (1200,300) and is at (-2634.59,2270.44)`. Esa coordenada es exactamente el ancla de `cala-del-abismo` para seed 4.

**La causa real, y mi diagnóstico inicial estaba mal atribuido.** Yo sostuve que el boot del mar le robaba el timón a la capitana; el worker lo midió y el mar es inocente: el `activeId` ya estaba mal **antes** de que el mar arrancara. El culpable es la salida del astillero: `sailingCaptainId()` (`app.js`), llamada por `sailOut()` en el Escape, caía en "la primera comandante amarrada en este astillero" — el casco recién comprado en el astillero visitado. Como estaba amarrada **ahí**, `sailsFromHere` era verdadero, así que la guarda de "en el mar, Escape es solo la vuelta" nunca disparó. `departYard` la puso a flote, `saveFleet({helm})` la escribió como timonel, y recién entonces el mar abrió fielmente sobre el timón que el registro nombraba y la colocó en su amarradero.

**La regla**: una visita no zarpa a nadie, salvo que el jugador haya elegido una comandante en la sala de flota. Vive en el modelo (`yardSailingCaptain` en `fleet.js`), no en la pantalla, para que la pantalla no pueda volver a desviarse.

El detalle que costó: el tab de mercado llama `ensureMarketSelection()` → `selectRefitShip()`, que pone `refitId` al casco amarrado. Leer eso como "elección de zarpe" volvía a romper el smoke; la elección se lee **solo** con la pantalla de flota activa.

**Evidencia**: `npm test` **1971/1971**; `smoke-shipyard-from-sea` en verde (era el criterio de aceptación); `smoke-moored-companion`, `smoke-two-captains`, `smoke-anchor-yard`, `smoke-repair-mooring`, `smoke-quay-moored`, `smoke-fleet`, `smoke-sea`, `smoke-sea-squadrons` en verde. Diferencial contra base en el escenario de `smoke-yard-captains`: hoja y `activeId` idénticos.

**Una capa adicional, en commit aparte**: el dueño de los registros (`records.js`) ahora rechaza un timón que nombre un casco amarrado, en **las dos** puertas que lo escriben (`applyFleetIntent` y `applyIntent`). No es lo que arregla este bug — verificado revirtiéndola, el bug se arregla igual — pero es la regla en el lugar donde no puede eludirse.

### S430 — la cajita de vista en el minimapa

Complemento del zoom. La carta es una proyección del mar **entero** y la vista principal mostraba exactamente todo él, así que ambos coincidían y no hacía falta decir nada. El zoom rompió eso: a 2.5 px/m el jugador ve un quinto del agua, y una carta sin marca de dónde está mirando lo deja sin saber qué parte tiene delante.

`viewBoxRect()` calcula el rectángulo en metros; `drawViewBox()` lo traza dentro del transform de la carta, así sigue a la cámara y a la escala por sí solo. **No se dibuja cuando cubre el mar entero**: a la escala de fábrica la cajita ES la carta, y un marco alrededor de toda la carta sería ruido haciéndose pasar por información. Es una mirada, no una frontera: nada se recorta ni se rechaza fuera de ella.

**Un test mío que pasaba por casualidad**: el primer intento contaba píxeles claros en el canvas del minimapa y daba **8 con y sin la cajita**. Un conteo de píxeles en una carta de 170 px no distingue un marco de las marcas propias de la carta. Se reemplazó por una sonda directa sobre el rectángulo publicado, y se verificó **load-bearing** mutando: sin la cajita, dos aserciones rojas.

`npm test` **1971/1971**. Smokes verdes: `smoke-sea-zoom`, `smoke-minimap-camera`, `smoke-sea`, `smoke-sea-frame-guard`.

### S436 — `smoke-yard-captains`: medía la semilla, no la travesía

El smoke estaba rojo desde antes de esta sesión. La investigación dio tres cosas distintas, y ninguna era el juego:

1. **Leía la tabla autoral de astilleros** (`SHIPYARDS`) en vez de los astilleros del mapa. Con seed 4242, `ensenada-abierta` está en `(-287, 3609)` en el agua y en `(2400, 0)` en la tabla: todas sus aserciones sobre "su ancla" medían una coordenada que el juego no usa. Es el mismo defecto S348 que ya se había arreglado en el código, vivo todavía en el test. Ahora lee los astilleros colocados.
2. **Esperaba el nombre de la capitana, no su posición.** La semilla del smoke ya trae un mundo con `activeId: ship2`, así que el primer registro que coincidía era la semilla con la posición de la semilla — y el smoke medía `(3400,900)`, una coordenada que el mar nunca escribió. Ahora espera que esté **colocada en el ancla de su astillero**, que es lo que la regla afirma.
3. **La aserción del capitán de la flota comparaba contra la coordenada de la semilla.** El mar la aparca cerca del agua del timón (`squadronStation`), que es un lugar real y no el número del fixture. Ahora afirma lo que importa: que **no** fue arrastrada al ancla del otro.

**Verificado que el juego estaba bien**: sonda directa sobre el modelo (`withAfloatSquadrons` coloca `ship2` en `(-287,3609)`), y sonda de navegador por el flujo real (astillero → elegir → Zarpar → mar): el registro queda con `activeId: ship2` en `(-287,3609)` y `ship1` aparcada en `(3764,1110)`. El mar hacía lo correcto todo el tiempo.

**RED del arreglo del smoke**: con la versión original, `TimeoutError`; con la corregida, verde. El juego no cambió.

`npm test` **1977/1977**. `smoke-yard-captains` en verde.
