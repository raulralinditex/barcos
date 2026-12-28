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

## Anexo: el zoom con la rueda (S430, en curso)

Decisión del jugador: opción A — la cámara lleva un `scale`, puro y testeable, igual que ya lleva el paneo.

**Hecho en el modelo** (`src/model/sea-camera.js`): `ZOOM { min: 0.5, max: 2.5, step: 1.15 }`, `zoomScale(scale, direction)`, `worldUnderPointer(camera, scale, pointer, view)` y `zoomCamera({camera, scale}, {pointer, view, direction, radiusM})`.

La regla: **el agua bajo el cursor se queda bajo el cursor**. La matemática es una línea una vez escrita: tomar el punto bajo el cursor con la escala vieja, y mover la cámara para que ESE punto caiga bajo el cursor con la escala nueva. El clamp se aplica **después** del ancla, así hacer zoom hacia afuera en el borde no deja la vista fuera del agua.

Una llamada rota (sin cámara, sin puntero, escala NaN) contesta una cámara y una escala usables en vez de lanzar: esto corre desde un `wheel`, que dispara antes de que el mundo exista en un arranque lento, y un throw ahí llegaría a la red del bucle del frame y llenaría la pantalla de avisos (S418).

**Pendiente en el cableado** (`src/ui/sea.js`): `viewCenter()` → `{x, y, scale}`; `PX_PER_M` reemplazado por `view.scale` en los dos bloques de mundo (`:1990`, `:2119`) y en `toScreen`/`toWorld`; `dragCamera` con la escala; listener `wheel` con `{ passive: false }` + `preventDefault()`; ignorar el `wheel` mientras `chartPress` esté activo; guarda `if (!state.world || state.gameOver) return;`. Opcional barato: cajita de vista en el minimapa.
