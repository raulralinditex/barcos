# La misión elige entre tus astilleros

Estado: abierta (S451-S453). Rama: `pesca`.

Hoy una misión de comercio tiene **dos modos**: `free` (elige el mejor par entre todos los astilleros
propios y neutrales) y `fixed` (el jugador fija un par A→B y la misión lo repite). El jugador quiere
una sola cosa en su lugar: **elegir una lista de astilleros**, y que la misión elija dentro de esa
lista el viaje que más gane.

## Specs

S451. **Una lista de astilleros, no un par fijo.** Pedido del jugador (verbatim): "en vez de tener dos opciones una automatica y otra manual de donde comprar y donde vender, vamos a hacer que se pueda elegir una lista de astilleros y que automaticamente en funcion de la ganancia elija automaticamente ir a un sitio u otro".
- El jugador marca **qué astilleros** entran en juego para esa misión. La lista es su decisión.
- La misión elige, **dentro de esa lista**, el par compra/venta con mejor margen, con la regla que ya existe (`planTrade`, S390).
- Sin lista marcada, la misión usa todos los astilleros comerciables (propios y neutrales, nunca enemigos), que es el comportamiento de hoy en modo libre.

S452. **Cualquier astillero de la lista sirve para comprar y para vender.** El jugador lo dijo así (verbatim): "y que pueda comprar y vender en cualquier estillero de esa lista".
- La lista no distingue origen de destino: es el conjunto de puertos donde esta misión puede operar. En cada ronda el modelo decide cuál de ellos es la compra y cuál la venta, y **cualquiera de los marcados puede ser cualquiera de las dos cosas** — un puerto que hoy es destino puede ser origen en la ronda siguiente.
- Un viaje necesita dos astilleros distintos de la lista: comprar y vender en el mismo puerto no es un viaje.
- Si la lista tiene un solo astillero, no hay ruta y la misión lo dice con el motivo que ya existe (`noRoute`).

S453. **Las misiones viejas siguen abriendo.** Un guardado con una misión en modo `fixed` no se rompe.
- El registro viejo se lee como una lista de dos astilleros (su par A y B), que es exactamente lo que era: la misión podía operar en esos dos.
- El registro viejo `free` se lee como lista vacía, que significa "todos".
- No hay migración destructiva: el campo nuevo es aditivo y el viejo se interpreta.

## Tasks

- T1 — S451: el modelo acepta una lista de astilleros y `planTrade` elige dentro de ella. Test primero.
- T2 — S452: los casos de borde — lista de uno, lista con un astillero que no comercia, lista vacía — y que **cada astillero marcado pueda actuar como origen y como destino** (un test que verifique que un puerto que fue destino en una ronda puede ser origen en la siguiente).
- T3 — S453: compatibilidad de guardados: `fixed` se lee como su par, `free` como todos.
- T4 — S451: la pantalla del tab de Comercio: marcar astilleros en vez de elegir modo y par, con i18n es/en.
- T5 — Verificación: `npm test`, `smoke-trade-tab`, `smoke-trade-mission`, `smoke-missions-level-change`, `smoke-mission-keys`.

## Log

L1 (pedido, verbatim): "vamos a cambiar las misiones de comercio, en vez de tener dos opciones una automatica y otra manual de donde comprar y donde vender, vamos a hacer que se pueda elegir una lista de astilleros y que automaticamente en funcion de la ganancia elija automaticamente ir a un sitio u otro".

L2 (el estado que reemplaza): `TRADE_MISSION.mode` tiene dos valores, `free` y `fixed` (`trade-mission.js:47`). `planTrade` filtra los orígenes y destinos según el modo (`trade-mission.js:86-88`): en `free` usa todos los comerciables, en `fixed` solo el par fijado. La pantalla tiene un selector de modo y dos selectores de astillero (`#mission-mode`, `#mission-buy-yard`, `#mission-sell-yard`).

L3 (decisión, S453): `mode` deja de ser una decisión y pasa a ser un campo **derivado** de la lista —
`[]` → `free`, lista con astilleros → `fixed` (`trade-mission.js:384`, y el mismo criterio al crear en
`startMission`). El padre acepta esa derivación: mantiene funcionando a los lectores viejos (S453) sin
reescribir nada, y por eso `test/mission-key.test.js:59` (`plan.started.mission.mode === TRADE_MISSION.mode.free`)
se deja tal cual: sigue describiendo la verdad — una misión sin lista marcada es libre.

L4 (verificación, S451-S453): los dos smokes que manejaban el control borrado (`#mission-mode`) se
ajustaron a lo que la pantalla hace ahora, sin debilitar lo que miden. `smoke-trade-mission` ya no
elige modo: asigna con la lista vacía y comprueba que el registro guarda `allowedYards: []`, que es
"todos los astilleros comerciables". `smoke-mission-captain-pick` cambia el paso de modo por marcar
dos astilleros y volver a entrar al tab, que fuerza el mismo re-render; conserva intactas sus
aserciones S431 (el capitán elegido sigue elegido, y la misión va a ella y no a la primera de la
lista) y añade que el re-render tampoco borra las marcas. Evidencia: `npm test` 2052/2052 pass,
0 fail; `smoke-trade-mission`, `smoke-mission-captain-pick`, `smoke-trade-tab`,
`smoke-missions-level-change` y `smoke-mission-keys` en verde.

## Cierre

Versión: comportamiento nuevo, sin romper saves.

**La decisión es UNA lista plana.** `planTrade({ allowedYards })` construye un solo `pool` y recorre **todos los pares ordenados** (`trade-mission.js:147-148`). No hay subconjunto de compra, ni de venta, ni par guardado, ni rol atado al orden en que marcaste.

**Medido** con tres astilleros marcados, seis rondas:
```
r1 cala-del-abismo -> caleta-de-sal
r2 caleta-de-sal   -> cala-del-abismo     ← el que vendió, ahora compra
r3 cala-del-abismo -> caleta-de-sal
...
puertos que fueron origen Y destino: cala-del-abismo, caleta-de-sal
```
Tras cada venta el par queda en `null null`: la ronda siguiente se decide por ganancia, no por memoria.

**`mode` sobrevive derivado, no como segundo modo**: lista vacía → `free`, lista con algo → `fixed`. Es la traducción que hace que un guardado viejo abra igual (S453), no un comportamiento paralelo. `test/mission-key.test.js:59` queda intacto por esa razón.

**`allowedYardsOf` rechaza el registro entero si encuentra un astillero desconocido**, en vez de achicar la lista: una lista rota no debe **ampliar** en silencio la libertad de la misión.

**La pantalla**: `#mission-mode` y los dos selectores de par fueron reemplazados por una lista de casillas. Las marcas viven en `pendingMissionYards` (un Set de módulo) para que un re-render no las pierda (S431).

**Aserciones existentes actualizadas, con motivo** (las tres, en `test/trade-mission.test.js`):
1. `S389: un astillero enemigo no es destino…` — el par fijo ya no existe; la regla se expresa como "un puerto usable + uno enemigo = un solo puerto, y un puerto no es un viaje". Mismo resultado esperado (`null`), razón más fuerte.
2. `S390: en modo fijo la misión repite el par elegido` → renombrada `S390/S451: la misión repite el viaje dentro de la lista marcada, no un par fijo`. Afirmaba que `buyYardId`/`sellYardId` sobrevivían a la ronda — exactamente el comportamiento que S452 prohíbe. Ahora afirma `null` y que `allowedYards` sobrevive.
3. `S389` — `planTrade({mode:"free"})` → `planTrade({})`: `mode` ya no es entrada.

**Dos smokes adaptados** al control eliminado, sin debilitar lo que miden: `smoke-trade-mission` (lista vacía = todos los astilleros) y `smoke-mission-captain-pick` (marcar astilleros fuerza el mismo re-render, y las aserciones S431 siguen intactas; además ahora verifica que el re-render tampoco borra las marcas).

`npm test` **2052/2052**. Smokes verdes: `smoke-trade-mission`, `smoke-mission-captain-pick`, `smoke-trade-tab`, `smoke-missions-level-change`, `smoke-mission-keys`.
