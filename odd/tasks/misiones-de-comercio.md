# Juego de barcos — misión de comercio

Estado: borrador de especificación, pendiente de que el usuario confirme antes de escribir código. Rama: `multimap` (la actual); el trabajo se hará en slices pequeños con commits propios.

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

## Tasks

- T143 — S388, S389, S390, S391: `src/model/trade-mission.js` puro (estado, `planTrade`, pasos de compra y venta, presupuesto) y `test/trade-mission.test.js`. Ruta: inline, test-first.
- T144 — S387, S392: `ORDER.trade` en `src/model/orders.js` y la navegación de la escuadra hacia el destino de la misión, con `test/orders-trade.test.js`. Ruta: inline.
- T145 — S393, S395: fondeo en el puerto y la persistencia de la misión en el guardado del mar. Ruta: inline.
- T146 — S396: suspender en vez de cancelar al tomar el timón, y devolver el mando con su tecla. Toca `readInput` y el ciclo de escuadras en `src/ui/sea.js`, con test de modelo para la transición. Ruta: inline.
- T147 — S394: panel de asignación y estado, i18n es/en y smokes. Ruta: inline o worker según tamaño.
- T148 — Verificación: `npm test` completo, los smokes de comercio, escuadras y guardado, y el Risk de cierre.

## Log

L1 (pedido original, verbatim): "siguiendo con los barcos, estoy pensando en poder asignar a un barco la mision de comercio con un dinero asignado y que este barco compre mercancia por ese valor en un astillaro mio o neutral y lo venda en otro y asi sucesivamente, vamos a pensar como podiamos hacerlo"

L2 (respuestas del usuario a las decisiones de diseño): ejecución "A: navega de verdad en el mar (Recomendada)"; riesgo "Combate real con enemigos (Recomendada)"; ruta "las dos opciones"; margen "No, espera a que haya margen (Recomendada)".

L3 (verbatim): "tenemos una flota, con una capitana y escoltas, a la flota entera comandada por la capitana es a la que se le asigna el comercio, cuando el mercante entra en el puerto a operar se ve al mercante en el puerto, fondeado"

L4 (verbatim): "S387 con la tecla C o el raton, puedo coger el control de la capitana y operar con ella, luego con otra tecla vuelve a comerciar" — de ahí S396: tomar el mando suspende la misión, no la cancela.
