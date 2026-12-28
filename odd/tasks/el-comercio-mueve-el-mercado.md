# El comercio mueve el mercado y puede volver

Estado: abierta (S424-S425). Rama: `multimap`.

Dos cosas: la misión comercia contra un mercado **inmóvil** (defecto), y la vuelta A→B→A no es
posible como ciclo (la ruta se recalcula pero siempre elige el mismo par porque nada se mueve).

## Specs

S424. **Una misión de comercio mueve el stock del puerto donde opera.** Reporte del jugador (verbatim): "en las misiones de comercio, las misiones son de doble sentido, se compra en A y se vende en B luego se compra en B y se vende en A, etc".
- Comprar en A **baja** el stock de A en las unidades compradas; vender en B **sube** el stock de B en las unidades vendidas. Es la misma regla que la compra manual del astillero (`withStock`), que hoy es el único camino que la aplica.
- La memoria del mercado es del **mar**, no de la misión: `buyAtYard` y `sellAtYard` devuelven la memoria nueva y el mar la persiste con el resto del guardado. Una operación sin memoria nueva es una operación que no movió nada.
- Consecuencia buscada: el mercado se degrada con el volumen, así que el mismo par deja de pagar siempre igual y la ruta de vuelta pasa a ser un negocio real.

S425. **La vuelta es posible, no obligatoria.** Decisión del jugador (opción elegida): "Que la vuelta sea posible, no obligatoria".
- No se invierte el par por regla ni se obliga a alternar A↔B: la capitana sigue eligiendo el par con mejor margen en cada puerto (S390, modo libre).
- Lo que cambia es que **ahora puede** elegir la vuelta, porque S424 hace que el par de ida se degrade. Si la vuelta sigue sin pagar, no la toma.
- El modo fijo no cambia: repite el par que eligió el jugador.

## Tasks

- T1 — S424: `buyAtYard`/`sellAtYard` devuelven la memoria del mercado movida; el mar la persiste. Ruta: worker, test-first.
- T2 — S424: el bucle del mar (`workTradeMissions`) aplica esa memoria a `state.markets` para cada operación.
- T3 — S425: test de que la ida degrada el par y la vuelta puede pasar a ser la mejor ruta.
- T4 — Verificación: `npm test`, `smoke-trade-mission`, `smoke-trade-tab`, `smoke-sea`.

## Log

L1 (pedido original, verbatim): "en las misiones de comercio, las misiones son de doble sentido, se compra en A y se vende en B luego se compra en B y se vende en A, etc".

L2 (respuestas del jugador a las decisiones): alcance "Que la vuelta sea posible, no obligatoria"; stock "Sí, arreglar el stock (defecto real)".

L3 (medición del estado actual): tras vender, la misión descarta el par (`buyYardId: null` en modo libre) y `planTrade` recorre todos los orígenes × destinos buscando el mayor margen. Medido con el mercado en reposo, el modo libre **vuelve a elegir el mismo par y la misma mercancía** (`cala-del-abismo → caleta-de-sal`, seda), porque nada se movió. El modo fijo repite el par literalmente. `buyAtYard` llama a `buyCargo` sin tocar la memoria y `sellAtYard` pasa `memory` a `sellCargo` solo para cotizar el precio unitario, sin persistir el stock: el único camino que escribe `withStock` es la compra/venta manual del astillero (`src/ui/app.js:2067`).

## Cierre

Versión **0.23.1** (arreglo, sin cambio de formato de save).

**Dos causas, no una.** La segunda no estaba en la ficha original y es la que hacía inútil la primera:
1. La misión no movía el mercado: `buyAtYard` no tocaba la memoria y `sellAtYard` se la pasaba a `sellCargo` solo para cotizar, descartando el stock resultante.
2. **El autoguardado del mar habría borrado el movimiento igual**: `settleSharedGameFigures` reemplazaba `state.markets` entero con el registro guardado en cada autoguardado (cada 3 s), así que la operación de la misión se revertía en segundos. Se añadió `carryMarketMoves` (`commerce.js`), la misma reconciliación que la bolsa ya usaba, con una base `state.marketsSynced`.

**Medido de punta a punta** (sonda propia, mercado en reposo, presupuesto 20000):
```
base:  plan 1: cala-del-abismo -> caleta-de-sal seda   stock tras comprar: A 60, B 60   plan 2: cala-del-abismo -> caleta-de-sal
ahora: plan 1: cala-del-abismo -> caleta-de-sal seda   stock tras comprar: A  0, B 60   plan 2: caleta-de-sal -> cala-del-abismo
                                                       stock tras vender:  A  0, B 120
```
En base el mercado queda idéntico y el plan 2 repite la ida. Ahora A se vacía, B se llena, y la **vuelta pasa a ser el mejor plan** — que es exactamente S425: posible, no obligatoria.

`npm test` **1935/1935** (1926 previos + 9 nuevos). RED medido: 5 de los 9 tests nuevos fallan contra el árbol base por la razón buscada, incluido el de S425 con `actual 'cala-del-abismo' vs expected 'caleta-de-sal'`. El test del autoguardado nació RED por su cuenta (60 !== 0), probando el pisado del settle.

Smokes en verde: `smoke-trade-mission`, `smoke-trade-tab`, `smoke-sea`.

## S431 — el selector de capitana pierde la elección (arreglado)

Reporte del jugador (verbatim): "si tengo varias capitanas y voy al tab de comercio, no puede elegir la que yo quiera".

**Causa, medida en navegador**: elegir una capitana dispara `change` → el handler llamaba a `renderMission()` → esa función **vaciaba el `<select>` y lo reconstruía**. Un select reconstruido vuelve su valor a la **primera** opción, así que la elección se reemplazaba por la primera capitana de la lista en cada cambio, y la misión se asignaba a una capitana que el jugador no había elegido.

**RED**: `scripts/smoke-mission-captain-pick.mjs` (nuevo) con dos capitanas amarradas — `selectOption("#mission-captain", "capB")` y el select lee `"capA"`; la misión va a `["capA"]`. Cuatro aserciones rojas.

**Arreglo**: `renderMission()` lee el valor del select **antes** de reconstruirlo y lo repone después, si la lista todavía lo ofrece. Si ya no lo ofrece (la capitana empezó a comerciar, o dejó el astillero), la primera de la lista es la respuesta honesta. Es la misma regla que ya sigue la lista de misiones en curso (S24): un rebuild no tira lo que el jugador acaba de elegir.

**Verde**: el pick queda en `capB` tras elegir y tras un re-render por cambio de modo, y la misión se registra bajo `capB`. `npm test` **1967/1967**; `smoke-trade-tab`, `smoke-trade-mission` y `smoke-missions-level-change` en verde.
