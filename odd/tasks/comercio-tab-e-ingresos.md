# Comercio: pestaña propia, misiones de toda la flota a la vista y los ingresos a la caja

Estado: cerrada (S413-S417). Rama: `multimap`.

Dos pedidos del jugador sobre las misiones de comercio (S387-S412): una pestaña separada que junte asignar y cancelar, y una opción que decide si lo ganado vuelve a la bolsa común.

## Specs

S413. **Las acciones de comercio tienen su propia pestaña, en dos partes.** Pedido (verbatim): "hacemos un tab separado para las acciones de comercio, con dos partes, una para asignar acciones de comercio de las capitanas que estan en el astillero, y otra una con todas las capitanas que tienen acciones de comercio, independientemente que este en el astillero o no, en esta parte, podemos acabar con la accion de comercio de cualquier capitana recuperando el dinero".
- Pestaña nueva `Comercio` en la barra de la pantalla de astillero, con dos secciones.
- **Asignar**: solo lista las capitanas amarradas en el astillero que se está viendo. Decisión del jugador (verbatim de la opción): "Asignar solo amarradas".
- **En curso**: lista **todas** las capitanas con misión, estén donde estén, cada una con su fase, su ruta, lo ganado y un botón para cancelar esa misión.
- El panel de misión que hoy vive en la pestaña `Mercado` se muda a la pestaña nueva; `Mercado` se queda con el tablero de precios y comprar/vender. Decisión del jugador (verbatim de la opción): "Mover todo a Comercio".
- Cancelar devuelve a la bolsa el presupuesto y lo ganado, como ya hace S388, para cualquier capitana.

S414. **Una opción decide si los ingresos vuelven a la caja común.** Pedido (verbatim): "vamos a hacer una variable configurable devolver los ingresos a la caja comun o no, por defecto devuelve los ingresos".
- Campo de configuración con interruptor, por defecto **encendido**.
- Encendido: lo que la misión gana entra en la bolsa común **en el momento de vender** (decisión del jugador, verbatim de la opción: "A la caja al vender"). El presupuesto de la misión no cambia y sigue siendo cancelable entero.
- Apagado: lo ganado se acumula en la capitana y solo entra a la bolsa al cancelar la misión, exactamente como hoy (S388).

S415. **La lista de misiones en curso es de todas las capitanas, no del astillero.** Una capitana con misión aparece aunque esté navegando y aunque no esté en este puerto; cancelar su misión desde aquí funciona igual.

S416. **Una misión sin capitana en la hoja no rompe la lista.** Un registro de misión de una capitana que ya no existe se descarta al leer, sin lanzar y sin inventar una fila.

## Tasks

- T164 — S414: `returnToPurse` en `COMMERCE` y en `SETTINGS_FIELDS` (interruptor, por defecto encendido), i18n es/en, y la regla pura `sellAtYard` respetando la opción. `test/trade-income-purse.test.js`. Ruta: inline, test-first.
- T165 — S413, S415: pestaña `Comercio` en `index.html` con las dos secciones, `src/ui/app.js` (`renderTradeTab`), i18n es/en, y el panel de misión movido desde `Mercado`. Ruta: inline, test-first en lo puro.
- T166 — S416: el listado descarta misiones sin capitana. `test/trade-missions-list.test.js`. Ruta: inline, test-first.
- T167 — Verificación: `npm test`, `smoke-trade-mission` y un smoke nuevo de la pestaña.

## Log

L1 (pedido original, verbatim): "vamos a hacer varios cambios en las misiones de comercio -. hacemos un tab separado para las acciones de comercio, con dos partes, una para asignar acciones de comercio de las capitanas que estan en el astillero, y otra una con todas las capitanas que tienen acciones de comercio, independientemente que este en el astillero o no, en esta parte, podemos acabar con la accion de comercio de cualquier capitana recuperando el dinero. -. vamos a hacer una variable configurable devolver los ingresos a la caja comun o no, por defecto devuelve los ingresos".

L2 (respuestas del jugador a las decisiones de diseño): ingresos "A la caja al vender"; panel de misión "Mover todo a Comercio"; alcance de asignar "Asignar solo amarradas".

S417. **Al ganar el nivel, las misiones terminan y el presupuesto vuelve a la bolsa.** Reporte del jugador (verbatim): "cuando se consigue hundir todos los enemigos y se vuelve al astillero, cambiando el mapa, todas las capitanas con misiones se cancelan y devuelven el dinero".
- **Causa**: "Volver al astillero" (S261-B) construye el mar nuevo y llama a `saveGame`, que escribe el registro entero, misiones incluidas (S395). Nada en ese camino tocaba `state.missions`, así que el mar del nivel terminado escribía SUS misiones en el registro del nivel recién nacido: el jugador encontraba misiones de una travesía que ya no existía, con puertos del mapa viejo.
- **La regla** (decisión del jugador, verbatim de la opción): "Terminan y devuelven dinero". Una misión pertenece a la travesía que la recibió, así que una travesía que termina las cierra, y el presupuesto vuelve a la bolsa igual que una cancelación (S388).
- **El detalle que costó**: `saveGame` reconcilia la bolsa contra la guardada (la diferencia es lo que esta travesía ganó), así que el reembolso tiene que viajar como esa diferencia. Sumarlo después de la reconciliación lo borraba.

## Cierre

L3 (cierre). Cuatro reglas en un commit, versión **0.22.0** (comportamiento nuevo, sin romper saves).

RED medido en cada una: S414 por aserción en `test/trade-income-purse.test.js`; S417 por aserción y por el smoke (sin el arreglo, la misión sobrevivía al nivel con los puertos del mapa viejo: `fondeadero-del-fin` → `ensenada-abierta`); S413/S415/S416 por módulo nuevo (`trade-lists.js`) y por el smoke de la pestaña (sin los cambios, la pestaña no existe).

Dos defectos propios que aparecieron y se corrigieron durante el trabajo:
1. `COMMERCE.returnToPurse` nació booleano y todos los interruptores de la pantalla son 1/0 (S88); `S33` lo cazó. Ahora es `1` y la regla lee `Boolean(value)`.
2. La lista de misiones en curso usaba `localFleet()`, que **filtra por el astillero en pantalla**: una capitana en el mar nunca aparecía, justo lo que S415 prohíbe. El smoke de la pestaña lo cazó.

Tests existentes actualizados con aprobación explícita del jugador ("Actualizar los dos tests"): `S169` (la lista exacta de interruptores gana uno) y `S391` (medía el modo que ahora es OFF, y se le añadió el modo por defecto). `smoke-trade-mission` también: su aserción del presupuesto medía el modo OFF.

`npm test` **1915/1915**. Smokes en verde: `smoke-trade-tab` (nuevo), `smoke-missions-level-change` (nuevo), `smoke-trade-mission`, `smoke-victory`, `smoke-two-captains`, `smoke-sea`.
