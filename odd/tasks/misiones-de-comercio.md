# Juego de barcos — misión de comercio

Estado: cerrada S387-S396 y S405, sin pendientes. Rama: `multimap`.

La flota entera de una capitana (ella y sus escoltas) puede recibir una misión de comercio con un presupuesto: compra mercancía en un astillero, la vende en otro, y repite. Reutiliza el mercado con memoria (S119), el manifiesto por casco (S114) y las órdenes de escuadra (S155).

## Specs

S387. **La misión se asigna a la escuadra entera.** Pedido (verbatim): "tenemos una flota, con una capitana y escoltas, a la flota entera comandada por la capitana es a la que se le asigna el comercio".
- La misión pertenece a la capitana y la cumplen todos los cascos que mandan con ella (misma regla que `squadronOf`).
- La capacidad de carga de la misión es la suma de las bodegas de los cascos de la escuadra; comprar y vender reparte entre ellos.
- Una escuadra con misión no acepta otra orden de destino ni de recogida mientras dure; cancelarla la libera.

S396. **El jugador puede tomar el mando y devolverlo.** Pedido (verbatim): "S387 con la tecla C o el raton, puedo coger el control de la capitana y operar con ella, luego con otra tecla vuelve a comerciar".
- **Coger el mando no cancela la misión, la suspende.** Con `C` (ciclo de escuadras, S155-D/E) o con un clic en la capitana (S155-E), o simplemente agarrando el timón con las teclas de gobierno, la capitana pasa a manos del jugador. La misión queda **suspendida**: conserva presupuesto, carga y fase, pero no mueve el timón ni opera en puerto.
- **Esto es un cambio de la regla actual.** Hoy agarrar el timón borra la orden (`clearOrder` en `readInput`). Con una misión en marcha la orden no se borra: se suspende y vuelve al devolver el mando.
- **Devolver el mando** con una tecla libre (propuesta: `m`) reanuda la misión en la fase en que estaba. Si la escuadra quedó fuera de puerto, navega al astillero de la fase; si estaba fondeada, sigue operando.
- **Una escuadra que no lleva el timón sigue comerciando.** El mar ya gobierna a las escuadras aparcadas por su propia orden (S264-A), y el destino de la misión viaja en esa orden. Falta lo que no existe: comprar y vender para una escuadra aparcada, que hoy sólo hace la pantalla para la que lleva el timón.
- **C con una sola escuadra a flote no hace nada hoy** (`cycleSquadron` sale si hay menos de dos). Con misión, `C` sobre la capitana que ya tiene el timón no cambia nada; el mando se coge con las teclas de gobierno y se devuelve con `m`. Se anota como límite conocido, no se toca `C`.

S388. **Presupuesto apartado de la bolsa.** Pedido original (verbatim): "poder asignar a un barco la mision de comercio con un dinero asignado".
- Al asignar la misión, el presupuesto sale de la bolsa y pasa a la misión. Un presupuesto mayor que la bolsa se rechaza entero y no cambia nada.
- La misión sólo gasta de su presupuesto; las ganancias se suman a él.
- Al cancelar, o al terminar, el presupuesto más lo ganado vuelve a la bolsa.
- Si la escuadra se hunde con la misión en marcha, el presupuesto y la carga se pierden (S116).

S389. **El ciclo: comprar en uno, vender en otro, y repetir.** Pedido original (verbatim): "que este barco compre mercancia por ese valor en un astillero mio o neutral y lo venda en otro y asi sucesivamente".
- Fases: `toBuy` (navegando al astillero de compra), `toSell` (navegando al de venta), `waiting` (amarrada esperando margen).
- Los astilleros candidatos son los propios y los neutrales. Nunca un astillero enemigo.
- Comprar usa `buyCargo` hasta donde llegue el presupuesto o la capacidad; vender usa `sellCargo` y vende todo lo que lleva la misión.
- Usa los precios vivos (`buyPriceNow` y `sellPriceNow`) con el stock actual de cada astillero, así el mercado con memoria frena las rutas repetidas.

S390. **Ruta: fija o libre.** Respuesta del usuario (verbatim): "las dos opciones".
- **Fija:** el jugador elige el par de astilleros A y B; la misión los repite.
- **Libre:** la capitana elige entre los astilleros candidatos el par con mejor margen esperado, y lo reevalúa en cada puerto.
- El margen esperado de un par (mercancía, origen, destino) es `sellPriceNow(destino) - buyPriceNow(origen)` por unidad, menos el coste del viaje.

S391. **Nunca vende con pérdida.** Respuesta del usuario: "No, espera a que haya margen".
- Si en destino el precio de venta no deja beneficio sobre lo pagado, la escuadra **no vende**: queda amarrada en `waiting` y el reloj del juego recupera el mercado (S119).
- En modo libre, mientras espera, puede elegir otra ruta que sí dé margen; en modo fijo sigue esperando.
- Mientras espera, el presupuesto y la carga siguen a bordo.

S392. **Navega de verdad y arriesga como cualquier escuadra.** Respuestas del usuario: "A: navega de verdad en el mar" y "Combate real con enemigos".
- La escuadra se mueve en el mar con sus reglas normales (viento, inercia, giro, formación) hacia el astillero que toca, como una orden de destino.
- Los enemigos la atacan como a cualquier escuadra; si se hunde, pierde la carga y el presupuesto (S388).
- Una escuadra sin suministro sigue la regla de S302 (vuelve al astillero propio más cercano): la misión pasa a `waiting` y se reanuda al reabastecerse.

S393. **El mercante se ve fondeado mientras opera.** Pedido (verbatim): "cuando el mercante entra en el puerto a operar se ve al mercante en el puerto, fondeado".
- Al llegar al astillero la escuadra queda amarrada en su atraque (misma regla que S192 y S204), visible en el puerto.
- Compra o vende allí y, terminada la operación, zarpa hacia el siguiente destino.
- La operación no es instantánea de cara al jugador: la escuadra permanece fondeada el tiempo que declara `TRADE_MISSION.dockSeconds`, valor de diseño configurable (S79).

S394. **Interfaz mínima de la misión.** Derivada de S387-S393.
- Un panel en el mar y en el astillero para asignar la misión: elegir la capitana, el presupuesto, el modo (fijo o libre) y, si es fijo, los dos astilleros.
- El panel muestra el estado: fase, destino, mercancía a bordo, presupuesto, ganancia acumulada, y la razón cuando está esperando.
- Cancelar la misión devuelve a la escuadra a un puerto propio, y su presupuesto a la bolsa.
- Toda cadena visible nueva tiene i18n es y en.

S395. **La misión sobrevive al cierre.** Decisión propuesta por el orquestador, pendiente de confirmar.
- La misión se guarda con la escuadra en `barcos:game:v1` y se reanuda desde la fase en que estaba al recargar.
- Un guardado anterior sin misión carga como siempre: ninguna escuadra tiene misión.
- Un registro de misión roto (presupuesto no numérico, astillero desconocido) se descarta sin cobrar ni acreditar nada.

S405. **La orden de comercio apunta al astillero de ESTE mapa, no al de la tabla.** Reporte del jugador (verbatim): "la mision de comercio no funciona, no llega a ningun puerto, cuando elige ella marca un punto en el mar y cuando llega ahi permanece sin moverse".
- **Causa**: `tradeOrder` (`src/model/orders.js:181`) resuelve el destino con `shipyardById`, que lee la tabla de autor (`SHIPYARDS`). El mar, en cambio, coloca sus astilleros en las playas de **este** mapa (`withPlacedYards` → `shipyardsFor` → `placeYardsOnBeaches`, `src/model/world.js:2217`). Medido: la tabla pone `cala-del-abismo` en un punto y el mapa en otro, así que la orden manda al mercante a un punto del mar abierto, no al atraque.
- **El bucle se cierra sobre sí mismo**: al llegar a ese punto la orden se da por cumplida (`arrivalAtYard` mide contra el mismo punto equivocado), la misión intenta operar, `yardAtHull` (`currentShipyard`, que sí lee el mapa) no encuentra ningún astillero ahí, y no compra. La fase no avanza, la orden ya terminó, y el mercante queda parado: exactamente lo que el jugador describe.
- **La regla**: la orden de comercio se resuelve contra los astilleros del mundo que se le pasa, nunca contra la tabla. Sin mundo (un test, una llamada suelta), la tabla sigue siendo el respaldo, que es lo que el mar hace en `shipyardsOf`.
- **El mismo error puede existir en la otra dirección**: `yardAtHull` usa `currentShipyard` con el mundo (correcto) mientras `tradeOrder` usa la tabla. Los dos lados tienen que resolver el MISMO astillero, o el mercante nunca atraca donde la misión cree que está.

S406. **El viaje de comercio de una capitana sin el timón sobrevive al registro de la escuadra.** Reporte del jugador (verbatim): "tengo una capitana haciendo misiones de comercio, cuando la tengo seleccionada va de un astillero a otro, entra en el astillero y comercia, pero si esta en el mar llendo a un astillero y selecciono otra capitana, la primera despues de estar un tiempo, pierde el destino y se queda quieta, si la vuelvo a seleccionar, sin hacer nada, vuelve a navegar hacia su destino".
- **Causa**: S264-A hizo que un destino sobreviva al cambio de timón, y el mar escribe la orden de comercio en la misma forma (`destinationOf`, `src/model/orders.js:369`, contesta `kind: "trade"` con el `yardId`). Pero el normalizador del registro de escuadra (`normaliseDestination`, `src/model/world.js:308`) sólo conocía `pickUp` y `destination`: el viaje del mercante se descartaba en el PRIMER tick que navegaba sin el timón, y `stepSquadron` la dejaba con la gracia de la entrega y nada más. Diez segundos de mundo después, el timón a cero y el casco parado en el agua. Al volver a seleccionarla, `chooseSquadron` reconstruye su orden viva desde `captainOrders`, y por eso arranca sin que el jugador haga nada.
- **La regla**: un viaje de comercio es un destino con el id de un astillero encima, y viaja en el registro de la escuadra exactamente igual que un destino llano. Conserva `kind`, el punto y el `yardId`; el viaje se navega hasta el atraque (S264-B: un viaje es una orden, no una gracia), y `graceLeftS` no lo corta.
- **Alcance**: la misma corrección vale para el guardado (`serializeWorld` normaliza el registro) — una capitana mercante guardada sin el timón abre con su viaje, no con un casco parado.

## Tasks

- T143 — S388, S389, S390, S391: `src/model/trade-mission.js` puro (estado, `planTrade`, pasos de compra y venta, presupuesto) y `test/trade-mission.test.js` (12 tests). Ruta: inline, test-first. Hecho. Commit: `c8fac34`.
- T144 — S387, S392: `ORDER.trade` en `src/model/orders.js` (`tradeOrder`, `arrivalAtYard`, `tradeOrderDone`) y `test/orders-trade.test.js`. Ruta: inline, test-first. Hecho. Commit: `d5c1ce0`.
- T145 — S395: `src/model/mission-store.js` (una misión por capitana, normalizada al leer) y el campo `missions` del guardado del mar, con `test/mission-store.test.js` (5 tests). Ruta: inline, test-first. Hecho. Commit: `d016e07`.
- T146 — S396: `suspendsOnHelm` y `resumeTrade` en el modelo, la suspensión en `readInput` de `src/ui/sea.js`, la tecla `M` y los banners es/en. Ruta: inline, test-first. Hecho. Commit: `708f998`.
- T147 — S387, S389, S393, S394: `workTradeMissions` en `src/ui/sea.js` (navega a la fase, compra con la capacidad de toda la escuadra, vende sólo con margen, arranca la ronda siguiente), el panel de misión en la pestaña Mercado (`index.html`, `src/ui/app.js`, `src/styles.css`) y el i18n es/en. Hecho. Commit: `76d3743`. Más el smoke `scripts/smoke-trade-mission.mjs`. Commit: `91c5777`.
- T155 — S405: `tradeOrder(yardId, from, world)` resuelve contra los astilleros del mundo (`yardsOf`, la misma regla que `shipyardsOf`, local porque `world.js` importa este módulo), el mar pasa `state.world` en los tres llamadores, y el viaje reanudado se reconstruye desde el astillero. `test/orders-trade-yard.test.js` (5 tests). Hecho. Commit: `b3b72e3`.
- T156 — S406: `normaliseDestination` (`src/model/world.js`) conserva `kind: "trade"` y el `yardId`, y `test/handover-trade.test.js` (2 tests: el viaje sobrevive el primer tick sin timón, y se navega más allá de la gracia). Ruta: inline, test-first. Hecho. Commit: `pendiente`.
- T148 — Verificación: `npm test` 1861/1861 y los smokes `smoke-market`, `smoke-market-ship`, `smoke-market-price-line`, `smoke-fleet-hold`, `smoke-sea`, `smoke-dock`, `smoke-fleet-squadrons` y `smoke-trade-mission` en verde. Hecho.

## Log

L1 (pedido original, verbatim): "siguiendo con los barcos, estoy pensando en poder asignar a un barco la mision de comercio con un dinero asignado y que este barco compre mercancia por ese valor en un astillaro mio o neutral y lo venda en otro y asi sucesivamente, vamos a pensar como podiamos hacerlo"

L2 (respuestas del usuario a las decisiones de diseño): ejecución "A: navega de verdad en el mar (Recomendada)"; riesgo "Combate real con enemigos (Recomendada)"; ruta "las dos opciones"; margen "No, espera a que haya margen (Recomendada)".

L3 (verbatim): "tenemos una flota, con una capitana y escoltas, a la flota entera comandada por la capitana es a la que se le asigna el comercio, cuando el mercante entra en el puerto a operar se ve al mercante en el puerto, fondeado"

L4 (verbatim): "S387 con la tecla C o el raton, puedo coger el control de la capitana y operar con ella, luego con otra tecla vuelve a comerciar" — de ahí S396: tomar el mando suspende la misión, no la cancela.

L5 (cierre). Seis commits en `multimap`. `npm test` **1861/1861** (1846 antes de T143; 15 nuevos en tres archivos). Smokes en verde: `smoke-trade-mission` (nuevo), `smoke-market`, `smoke-market-ship`, `smoke-market-price-line`, `smoke-fleet-hold`, `smoke-sea`, `smoke-dock`, `smoke-fleet-squadrons`.

Un defecto real apareció al montar el panel: los dos paneles de la pestaña Mercado caían en la misma `grid-area: left` del grid del astillero y el de la misión se dibujaba encima del tablero, comiéndose sus clics. `smoke-market` falló en rojo con "subtree intercepts pointer events". Arreglado en `src/ui/styles.css`: el slot de la columna del mercado pasa a `display: grid` con sus paneles en flujo, en vez de heredar el `display: contents` que reparte las áreas.

Lo que no se hizo: la misión no compra ni vende en las escoltas por separado — la carga va a la bodega de la capitana (S387 lo permite, pero el reparto entre bodegas queda para cuando el jugador lo pida).

L5 (S405, cierre). Medido en la semilla 1: la tabla pone `cala-del-abismo` en (4600,0) y el mapa en (-183,4075) — **6.283 m de diferencia**. La orden mandaba al mercante a un punto de mar abierto; llegaba, `currentShipyard` no encontraba atraque ahí, no compraba, la fase no avanzaba y se quedaba quieta. Rojo medido antes del arreglo (`S405: la orden apunta al atraque que el mapa reconoce como ese astillero`), verde después. `npm test` **1884/1884**. `smoke-trade-mission` en verde.

L6 (S406, reporte del jugador, verbatim): "tengo una capitana haciendo misiones de comercio, cuando la tengo seleccionada va de un astillero a otro, entra en el astillero y comercia, pero si esta en el mar llendo a un astillero y selecciono otra capitana, la primera despues de estar un tiempo, pierde el destino y se queda quieta, si la vuelvo a seleccionar, sin hacer nada, vuelve a navegar hacia su destino".

L7 (S406, diagnóstico medido). Exploración read-only sobre el registro de la escuadra: `destinationOf(tradeOrder(...))` contesta `{kind:"trade", x, y, yardId}` y `normaliseDestination` (`src/model/world.js:308`) sólo aceptaba `pickUp` y `destination`, así que `stepSquadron` (`src/model/world.js:1627`) normalizaba el registro en cada tick y borraba el viaje del mercante antes de timonearla. Sin destino, `sailFor` cae en la rama de la gracia: navega los 10 s de `ESCORT.handoverGraceS` con el `throttle` del traspaso y después baja el aparejo a cero — el "después de estar un tiempo se queda quieta" del jugador. Al re-seleccionarla, `chooseSquadron` recupera la orden viva de `captainOrders` (`src/ui/sea.js:4258`) y vuelve a navegar sin que el jugador haga nada. Rojo medido con `test/handover-trade.test.js` antes del arreglo (`actual: undefined`), verde después.

L8 (S406, cierre). Arreglado en `normaliseDestination`: conserva `kind: "trade"` y el `yardId` en el registro de la escuadra (y por tanto también en el guardado, que normaliza el mismo registro). `npm test` **1886/1886** (2 nuevos). Versión 0.20.1.
