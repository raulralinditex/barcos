# La formación defensa

Estado: abierta (S454-S457). Rama: `pesca`.

Hoy hay dos formaciones: `navegacion` (los escoltas detrás, la capitana lidera a vela plena) y
`combate` (los escoltas adelantados, la capitana acorta vela para que la pasen). Las dos son **una
función de estaciones**: dónde se dibuja y se coloca cada escolta.

El jugador quiere una tercera que además **hace algo**: la capitana en el centro de un círculo de
escoltas; cuando llega un enemigo, todos salen a hundirlo; la capitana no se mueve; y cuando termina,
vuelven a formar el círculo.

## Specs

S454. **El círculo.** Pedido del jugador (verbatim): "vamos a implementar otra formacion que sea defensa, en la cual, la capitana se queda en el centro de un circulo hecho por sus escoltas".
- La formación `defensa` reparte los escoltas **alrededor** de la capitana, a distancias parejas, como un círculo (o el polígono que el número de escoltas permita).
- El radio se dimensiona con el agua que ocupan los cascos, como ya hacen las otras dos (`stationSpacing`, S372): un círculo que solape cascos no es una formación, es una colisión.
- La capitana **no navega**: mantiene su posición y su rumbo. Es el punto fijo del círculo.

S455. **Cuando llega un enemigo, todos salen.** Pedido del jugador (verbatim): "cuando llega un barco enemigo, toda la escolta reaciona para hundirlo".
- Un enemigo dentro del radio de detección que ya usa el juego (`COMBAT.engageRadiusM`) hace que **todos** los escoltas de esa escuadra lo ataquen, no solo el que lo tenga cerca.
- Es una reacción de la **escolta**, no de la capitana: ella sigue sin moverse y sin perseguir.

S456. **Y vuelven al círculo.** Pedido del jugador (verbatim): "pero luego la escolta vuelve a formar un circulo entorno a la capitana".
- Cuando el enemigo ya no está (hundido, rendido o fuera de alcance), cada escolta **vuelve a su estación** en el círculo.
- La vuelta es navegación normal: no teletransporte. Si un escolta quedó lejos, tarda lo que tarde en volver.
- Mientras vuelve, la formación sigue siendo `defensa`: el círculo es su destino, no un estado que se pierde.

S457. **Las otras dos formaciones no cambian.** La `defensa` es una tercera opción; `navegacion` y `combate` siguen exactamente como están, con sus tests.
- El registro del viaje guarda la formación elegida como hoy (`world.formation`), así que un guardado viejo abre con la que tenía.
- Cambiar de formación en el mar recoloca la escuadra con la regla de la formación nueva, sin perder la posición de la capitana.

## Tasks

- T1 — S454: la formación `defensa` en `FORMATIONS`: estaciones en círculo, radio desde el agua que ocupan los cascos, `captainSpeedShare` en 0 (no navega). Test del reparto y del radio.
- T2 — S455: la reacción: un enemigo dentro del radio hace que todos los escoltas de la escuadra lo tomen como blanco. Test del modelo puro.
- T3 — S456: la vuelta a la estación cuando no hay enemigo, con la navegación normal. Test de que vuelven y de que no se teletransportan.
- T4 — S457: las dos formaciones existentes intactas, y el guardado del viaje sigue leyendo la elegida.
- T5 — Verificación: `npm test`, `smoke-sea`, `smoke-fleet-squadrons`, `smoke-sea-squadrons`, y un smoke nuevo del círculo.

## Log

L1 (pedido, verbatim): "tenemos ahora dos formaciones de la flota, navegacion y combate, vamos a implementar otra formacion que sea defensa, en la cual, la capitana se queda en el centro de un circulo hecho por sus escoltas, cuando llega un barco enemigo, toda la escolta reaciona para hundirlo, la capitana no se mueve, pero luego la escolta vuelve a formar un circulo entorno a la capitana".

L2 (el estado que se extiende): `FORMATIONS` (`formation.js:142`) tiene dos entradas, cada una con `id`, `nameKey`, `station(index, extents)` y `captainSpeedShare`. `formationOffset` (`:90`) reparte los escoltas detrás de la capitana en filas y columnas; `combate` invierte el signo de `x` para adelantarlos. `captainSpeedShare` es cuánto de su vela conserva la capitana (1 en navegación, 0.6 en combate).

## Cierre

Versión: comportamiento nuevo, sin romper saves.

**La formación `defensa`** (`formation.js:233`): escoltas repartidos en un anillo alrededor de la capitana, radio desde el agua que ocupan los cascos (`ringRadius`: el claro capitana-escolta de S372 y la cuerda entre vecinos, el mayor de los dos), y `captainSpeedShare: 0` — **no navega**, es el centro fijo.

**La reacción vive en `escort-ai.js`**, no en `formation.js`. Esa distinción importa: `formation.js` es un **dato** (id, nombre, estación, vela de la capitana); una decisión sobre blancos no es una estación, y meterla ahí convertiría la tabla en un motor de reglas. `escortOrders` es puro y devuelve una orden por escolta: `hunt` (con destino y blanco) o `station`. El blanco se busca dentro de `COMBAT.engageRadiusM` **medido desde la capitana** — el centro del anillo — que es lo que hace que reaccione **toda** la escuadra y no solo el que está cerca. Solo `defensa` reacciona: las otras dos reciben su estación, y eso es lo que mantiene S457 verdadero.

**La vuelta no teletransporta**: la orden es un **destino**, no una colocación. `world.js` pasa ese destino al `stepEscort` que ya existía, que gira a la tasa del timón y acelera a la del casco. Nada escribe las coordenadas de un escolta. `world.formation` nunca se toca durante la reacción, así que el anillo es su destino y no un estado que pierde.

**Medido en el navegador** (`smoke-formation-defence`): la capitana a **0 nudos** todo el tiempo; los escoltas salen a 152/583/586 m del centro y vuelven a 124/450/473; tras hundir al enemigo están a **446 m** y se asientan en **217/189/188/223**. Ningún casco se mueve más de 400 m en una muestra de 1,5 s.

**S457 verificado con diferencial**: dos escuadrones en navegación y en combate, 150 ticks contra una copia de `HEAD` y contra este cambio — `x`, `y`, `heading`, `currentSpeedKn` idénticos a 6 decimales, y las claves del registro del escuadrón sin cambios.

**Una aserción existente reescrita, con motivo**: `test/formation-modes.test.js` `S213-B` afirmaba el ciclo **literal** (`nextFormation("combate") → "navegacion"`), que con una tercera formación deja de ser verdad por necesidad. Ahora **camina `FORMATIONS`**: cada una pasa a la siguiente, la última da la vuelta, y un id desconocido arranca desde la primera. Afirma la regla —"la tecla recorre la lista y da la vuelta"— en vez de los tres nombres de hoy, así que una cuarta formación no vuelve a romperla. Se verificó que no había otra aserción de ciclo literal en el repo.

**RED**: `test/formation-defence.test.js` (nuevo, 15 tests). Primera corrida `ERR_MODULE_NOT_FOUND` para `escort-ai.js`; con un módulo vacío, 14/15 fallan (S454 la formación falta, el anillo no es anillo, la capitana navega; S455 ×4; S456 ×3; S457 el guardado). Dos fallos eran bugs de mis propios tests (el conteo del anillo sale de `extents.escorts`, y una tolerancia de 1e-6 sobre 18.000000000000004 m), corregidos en el test, no en el código.

`npm test` **2070/2070**. Smokes verdes: `smoke-formation-defence` (nuevo), `smoke-sea`, `smoke-fleet-squadrons`, `smoke-sea-squadrons`.

## S458 — al conquistar, la flota entera se amarraba en casa (defecto)

Reporte del jugador (verbatim): "puedes ver como todavia las capitanas aparecen en el astillero que clikeo, aunque este muy lejos de el", confirmado después: **aparecieron tras conquistar**.

**Medido**: cinco capitanas a **7039 m** de `rada-del-levante` (anillo de 130 m) aparecieron amarradas ahí. El log del navegador grabado mostró el salto exacto entre dos muestras, en el intervalo de la conquista.

**La causa**: `returnHomeFleet` (`conquest-next.js`) amarra **toda** la flota en el puerto de casa al empezar un nivel nuevo. Eso se escribió por un reporte real de su momento — *"cuando le doy a volver al astillero para seguir en el nivel 2, mis barcos desaparecen"* — porque una flota en el mar dejaba el astillero vacío.

**Las dos quejas son verdad a la vez**, y la regla que satisface a las dos es más estrecha: el astillero no está vacío porque **la capitana del timón** está en casa, y ninguna capitana se mueve del agua que está navegando de verdad.

**La regla (decisión del jugador)**: solo vuelve la capitana del timón, con su propia escuadra. Las demás conservan su posición. Un casco en un astillero que ya no es suyo sigue volviendo a casa (ese caso no cambia).

`returnHomeFleet(fleet, { helmId })` y `nextConquestSea(..., { helmId })`; el mar pasa `state.runtimeShip?.id ?? state.world?.activeId`. Sin nombre, la regla es la de antes — adivinar sería peor que el defecto.

**RED**: `test/conquest-return-home.test.js` (nuevo, 3 tests). Dos de los tres fallan sin el arreglo; el tercero pinnea el comportamiento viejo sin `helmId`, que se conserva.

`npm test` **2073/2073**. Smokes verdes: `smoke-victory`, `smoke-fleet`, `smoke-sea`. `smoke-levels` falla y **falla idéntico en base** (verificado con stash): preexistente.

## S460 y S461 — el botón Zarpar sin capitana elegida

**S460 (investigado, no cambiado)** — reporte del jugador (verbatim): "cuando no tienes ninguna capitana seleccionada en el astillero y le das a zarpar, no zarpa ninguna de las capitanas y te enseña una capitana que este en el mar sin tener nada que ver con el astillero".

**Reproducido en el modelo**: con dos capitanas amarradas en el astillero y la capitana de la flota navegando, `yardSailingCaptain` devuelve `null`. Entonces `sailOut` cae en su rama de "ya estás en el mar" y te lleva al agua con la capitana que navegaba.

**Por qué NO se cambió**: la misma llamada sirve a dos intenciones opuestas — *"entré de visita y salir no debe mover a nadie"* (S432) y *"estoy en este astillero y quiero zarpar"*. El modelo no puede distinguirlas porque `underWay` significa "la capitana de la flota navega", no "esto es una visita". Cambiar la regla rompía S432.

**S461 — la decisión del jugador** (verbatim): "lo dejamos como esta, pero si no hay ninguna capitana seleccionada el boton zarpar esta desactivado".

`canSailOutOf(fleet, yardId, { pickedId })` en el modelo: la regla es **la elección y solo la elección**. Sin capitana elegida en ese astillero, no hay salida. La capitana elegida tiene que mandar y estar amarrada **en ese** astillero; un id desconocido o un casco de otro puerto no habilita nada.

El botón la usa (`renderFleet`), y **Escape conserva su propia regla** (`canSailOut`): salir de una visita sigue sin mover a nadie, que es una pregunta distinta de pulsar un botón.

**Medido en el navegador**: sin selección el botón está **desactivado**; tras elegir `capB` en `ensenada-abierta`, **habilitado**.

`npm test` **2077/2077**.
