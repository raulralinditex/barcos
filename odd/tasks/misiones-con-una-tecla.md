# Misiones con una tecla

Estado: abierta (S444-S447). Rama: `pesca`.

Hoy hay que ir al astillero, entrar al tab de Comercio, elegir capitana, presupuesto, ruta y pulsar.
El jugador quiere lo contrario: **una tecla sobre la capitana que ya está en el mar**, y que la misión
se arme sola con el saldo configurable que ya existe y la ruta que el modelo sepa elegir.

## Specs

S444. **`m` crea la misión de comercio si no hay ninguna.** Pedido del jugador (verbatim): "si a una capitana en el mar, le doy a la tecla m y no tiene ninguna mision, se crea una con ese saldo y destino elegido automaticamente".
- El saldo es el **valor configurable que ya existe** para iniciar una misión de comercio: no se inventa un segundo número.
- La ruta la elige el modelo con la regla que ya existe (`planTrade`, S390): la capitana no necesita decidir nada.
- **Si ya tiene una misión, `m` sigue haciendo lo de hoy**: reanudar la que el jugador suspendió con la mano (S396). Crear y reanudar no pueden chocar: la tecla mira si hay misión en vigor.
- Si el saldo no alcanza o no hay ruta, **no se crea nada** y el jugador lo sabe, con el motivo del modelo.

S445. **`p` crea la misión de pesca.** Pedido del jugador (verbatim): "igualmente pasa con la pesca y la tecla p cuando se le da a la tecla p a una capitana que pueda entrar en el bajio, se crea una mision de pesca".
- Una misión de pesca es un **bucle**: pesca en el bajío, lleva lo pescado al astillero propio o neutral **más cercano donde lo pueda vender**, lo vende y vuelve a pescar.
- Solo se crea si la capitana **puede entrar en el bajío**: el calado decide, con la regla que ya existe (`canFish`, S437). Si no cabe, no hay misión y el jugador sabe por qué.
- **Si ya está pescando a mano, `p` sigue haciendo lo de hoy**: parar (S440). La tecla mira si hay misión de pesca en vigor.

S446. **La misión de pesca es un bucle, como la de comercio.** Mismo patrón: fases, destino, y volver a empezar.
- Fases: ir al caladero → pescar hasta llenar (o hasta un tope) → ir al puerto que lo compre → vender → volver al caladero.
- El puerto es el **más cercano entre los propios y los neutrales que comercian pescado** (S442): la regla de a quién vender ya existe, no se duplica.
- El viaje es real: navega, gasta provisión y la pueden hundir, como cualquier escuadra (S392).
- Se puede cancelar desde el tab de Comercio, como las de comercio (S415).

S447. **Una capitana, una misión.** Una capitana no puede tener comercio y pesca a la vez: la misión es su orden, y dos órdenes se pelean. Pedir la segunda con la tecla dice que ya tiene una y no crea nada.

## Tasks

- T1 — S444: `m` crea la misión de comercio con el saldo configurado y la ruta del modelo; si ya hay, reanuda. Test del modelo + tecla.
- T2 — S445/S446: el modelo de la misión de pesca (fases, destino más cercano que compre, bucle), puro y testeable.
- T3 — S445: `p` crea la misión si no hay ninguna y la capitana cabe en el bajío; si está pescando a mano, para.
- T4 — S446/S447: el bucle en el mar (pescar, navegar, vender, volver) y el rechazo de una segunda misión.
- T5 — Verificación: `npm test`, `smoke-fishing`, `smoke-trade-mission`, `smoke-missions-level-change`, y un smoke nuevo de las dos teclas.

## Log

L1 (pedido, verbatim): "vamos a mejorar las misiones de comercio y la pesca, tenemos un valor configurable de saldo para iniciar una mision de comercio, si a una capitana en el mar, le doy a la tecla m y no tiene ninguna mision, se crea una con ese saldo y destino elegido automaticamente, igualmente pasa con la pesca y la tecla p cuando se le da a la tecla p a una capitana que pueda entrar en el bajio, se crea una mision de pesca, igual que la de comercio, pero recoge pesca y la lleva al astillero propio o neutral mas cercano donde la pueda vender, la vende y vuelve a pescar".

L2 (el estado que motiva el pedido): `m` hoy solo reanuda una misión suspendida (`resumeTradeMission`, `sea.js:1344`), y `p` solo enciende/apaga la pesca a mano (`toggleFishing`, `sea.js:1381`, S440). Ninguna de las dos crea nada.

## Cierre

Versión: comportamiento nuevo, sin romper saves.

**El saldo configurable existe ahora**: `COMMERCE.missionBudget` = 5000 (oro), expuesto en Configuración → Comercio (`commerce.missionBudget`, min 100 / max 50000 / paso 100). La tecla `m` y el input del tab leen de ahí; **el tab ya no propone toda la bolsa**, que era el riesgo real del pedido.

**Las dos teclas comparten una sola decisión** (`missionKeyPlan` en `mission-store.js`), y esa decisión es la que hace que crear y reanudar no choquen:
- `m` sin misión → crea comercio con el saldo configurado y la ruta de `planTrade`; sin oro → `no-budget`; sin ruta → `no-route`; con misión → reanuda (lo de hoy); con misión de pesca → `busy` (S447).
- `p` sin misión → crea pesca si el casco cabe en el bajío; si no cabe → el motivo del modelo (`too-deep`); pescando a mano → para; con misión de comercio → `busy`.

**Medido**: `m` con 50000 → `create` con `budget: 5000` y ruta `fondeadero-de-las-brumas → ensenada-abierta (diamantes)`; `m` con 100 → `no-budget`; `p` con bajío → `create fishing`; `p` sin bajío → `too-deep`.

**La misión de pesca es de primera clase**: un solo normalizador (`normaliseAnyMission`) acepta los dos tipos, así que **sobrevive a recargar**, aparece en la lista del tab, se puede cancelar ahí, y bloquea una segunda misión. Verificado: la forma real que produce `startFishingMission` vuelve del normalizador intacta, y una sin `ground` o con `phase` inválida se rechaza.

**Un falso positivo propio**: mi primera comprobación de persistencia usó una forma de registro inventada por mí y dio "NO sobrevive". Con la forma real que produce el modelo, sobrevive. La sonda era el error.

`npm test` **2032/2032** (2005 + 27 nuevos). Smokes verdes: `smoke-mission-keys` (nuevo), `smoke-fishing`, `smoke-trade-mission`, `smoke-trade-tab`, `smoke-missions-level-change`.

**Una aserción existente actualizada, con motivo**: `scripts/smoke-settings.mjs` contaba 8 filas de comercio y ahora son 10, porque el campo nuevo agrega una. `smoke-settings` **sigue rojo** por otra aserción —el conteo de bloques (25 vs 28)— que **falla igual sin nuestros cambios**: es deuda preexistente de la rama.

## S448 — la capitana que zarpaba volvía a aparecer amarrada (defecto)

Reporte del jugador (verbatim): "otra vez el control de las capitanas en el mar y en los astilleros funciona mal, al ir a un astillero, aparecen capitanas que estaban en el mar alejadas de ese astillero, o no le das a una flota la orden de zarpar y solo zarpa la capitana".

**Reproducido con un navegador instrumentado** (`scripts/trace-bug.mjs`): el jugador zarpó, la capitana navegó 300 m en el agua, y al volver al astillero apareció otra vez en el atraque. En una de las vueltas, **las ocho capitanas** que estaban en el mar aparecieron amarradas en `caleta-de-sal`.

**La causa, aislada en el modelo**: `stationYardId` es el ancla desde la que zarpó, y solo se consume cuando vuelve. Mientras navega, nada lo consume salvo el autoguardado del mar; si el jugador abre el astillero en el medio, `enterYard` encuentra la estación vieja y la lee como llegada. El casco no se había movido: el registro era más viejo que el agua.

**La regla**: el mar es la autoridad de quién está a flote. Si el casco que el mar está timoneando es el que tiene la estación de este astillero, entrar es una **visita** y ella se queda donde el mar la tiene. `enterYard` acepta `afloatId`, y el boot del astillero lo lee de `world.activeId`/`world.ship.id`. Sin nombre, la regla es la de antes — adivinar sería peor que el defecto.

**Medido en las dos direcciones**: con `afloatId` = la capitana que navega, no se amarra (`capA@sea`); con `afloatId` = otra, la que tiene la estación sí vuelve a puerto y su estación se consume (`capA@caleta-de-sal`).

**RED**: `test/yard-entry-afloat.test.js` (nuevo, 3 tests). Verificado load-bearing por mutación: desactivando la guarda, 2/3.

`npm test` **2035/2035**. Smokes verdes: `smoke-yard-captains`, `smoke-moored-companion`, `smoke-two-captains`, `smoke-anchor-yard`, `smoke-shipyard-from-sea`, `smoke-repair-mooring`, `smoke-quay-moored`.

## S449 y S450 — el mercante que da vueltas, y el amarre que atrapa escuadras

**S449** — reporte del jugador (verbatim): "he dado una mision a un barco, la ha hecho una vez, ida y vuelta, pero se ha quedado dando vueltas al astillero de origen sin seguir el ciclo".

Causa: el bucle aparca la misión en `phase: waiting` cuando no hay ruta rentable, pero **nadie lee esa fase**. Tiene par, así que salta el bloque de replanificación; no es `toBuy` ni `toSell`, así que ninguna rama de comercio la toma; y cae al bloque de navegación, que le pregunta a `missionDestination` adónde ir — y para una misión que no está en `toSell` la respuesta es el puerto de **compra**, el que acaba de dejar. Navega, no compra, y vuelve a empezar.

Arreglo: `missionDestination` devuelve `null` para una misión en `waiting`. Una misión esperando no está navegando.

**S450** — reporte del jugador (verbatim): "cuando he conquistado caleta de mar, se ha roto todo, ha desaparecido la escolta de la capitana, cuando he entrado en caleta de mar, ha aparecido una capitana que estaba pescando".

Medido en el navegador grabado: cinco capitanas que estaban navegando aparecieron amarradas en `rada-del-levante` — un astillero en el que el jugador **no había entrado** — en el momento en que una conquista cambió el mapa. Y una capitana que estaba pescando quedó amarrada, con su misión apuntando a un caladero del que ya no estaba.

Causa: `moorAtQuay` amarra toda escuadra cuyo casco esté dentro del anillo de un astillero entrable, y `moorableSquadrons` solo filtraba **misiones**. Una escuadra bajo una **orden viva** (un destino que el jugador le dio) está haciendo lo que se le dijo.

Arreglo: la línea lleva su orden, y una escuadra con orden no se amarra. La regla vive en `moorableSquadrons`, junto a la de misiones.

`npm test` **2040/2040**. Smokes verdes: `smoke-two-captains`, `smoke-moored-companion`, `smoke-anchor-yard`, `smoke-quay-moored`, `smoke-trade-mission`, `smoke-fishing`.
