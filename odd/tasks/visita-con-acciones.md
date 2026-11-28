# La visita al astillero: la flota que está allí es la que se ve, y con ella se zarpa

Hoy un astillero al que no estás atracada es de sólo lectura: se ven tus naves de otro puerto y no se puede tocar nada. La regla nueva borra esa distancia: el astillero que mirás es el que manda, y la flota que está atracada en él es la única que se ve y la única con la que se hace todo.

## Specs

S192. **Un astillero muestra su flota, y con ella se hace todo.**

- **S192-A, la flota en pantalla es la atracada en el astillero que se mira, y ninguna otra.** Pedido (verbatim): "la flota que esta en un astillero, solo se vera en ese astillero, si vas de visita no se vera ni habra flotas estacionadas en otros astilleros, en ningun panel del astillero de visita". En cualquier astillero, propio o ajeno, la lista de flota, el selector del mercado, el editor de aparejo y el bloque de cada capitana muestran únicamente los cascos cuyo `yardId` es ese astillero. La escuadra que navega no aparece en ningún astillero, y las flotas de otros puertos tampoco.
- **S192-B, la visita ya no es de sólo lectura.** Pedido (verbatim): "todo lo del astillero propio, pero con los barcos estacionados en ese astillero". Las acciones que necesitan una nave —comprar y vender carga, reformar el aparejo, reparar, rearmar, vender, renombrar— funcionan igual en un astillero ajeno que en el propio, sobre las naves atracadas allí. El aviso de visita y los rechazos que hoy las bloquean desaparecen.
- **S192-C, con la flota de ese astillero se zarpa.** Pedido (verbatim): "podran zarpar los barcos que esten estacionados en ese astillero". El botón Zarpar y la tecla Escape ponen a la mar una comandante atracada en el astillero que se está mirando, con sus propias naves, sin exigir que sea el astillero de casa ni la capitana de la flota.
- **S192-D, dos comandantes pueden convivir en el mismo astillero.** Pedido (verbatim, elegido entre opciones): "Conviven: dos capitanas en el mismo astillero". Un astillero puede tener más de una comandante atracada; el bloque de cada una y su botón de zarpar son suyos, y zarpar con una no mueve a la otra ni a sus naves.
- **S192-E, el viaje automático de un astillero a otro deja de existir.** Pedido (verbatim): "la funcionalidad de viajar a otro astillero la eliminamos", precisado después como el atajo: "El selector/atajo de ir a otro astillero". No hay botón de viaje ni cotización de travesía; para estar en otro astillero se navega hasta él. El nombre editable de cada astillero (S133-B) se queda.
- **S192-F, el selector de astilleros se queda y permite todo.** Pedido (verbatim, elegido entre opciones): "Queda y permite todo". Cambiar de astillero en la barra de título cambia la pantalla a ese astillero con las reglas de S192-A a S192-D: su flota, sus acciones y su zarpe. No hace falta navegar para mirar otro astillero.

## Tasks

| ID | Specs | Qué | Estado |
| --- | --- | --- | --- |
| T1 | S192-A | `localFleet()` deja de mezclar la escuadra que navega y las naves de otro puerto: sólo `shipsAtYard` del astillero en pantalla | pendiente |
| T2 | S192-B | Quitar `refuseVisit()` y los `disabled` de visita del mercado, el aparejo, la flota y la compra | pendiente |
| T3 | S192-C | `canSailOut()` y `sailOut()` sin la condición de visita, zarpando con la comandante del astillero en pantalla | pendiente |
| T4 | S192-D | El bloque de cada comandante y su zarpe, con dos comandantes en el mismo astillero | pendiente |
| T5 | S192-E | Retirar el botón y la cotización de viaje (`renderYardTravel`, `sailToShownYard`, `voyageToShownYard`) | pendiente |
| T6 | S192-F | El selector de astilleros conserva el repintado completo de todas las salas | pendiente |
| T7 | S192 | Tests de modelo y smokes de navegador a la regla nueva | pendiente |

## Log

L1 (verbatim): "vamos a rehacer la funcionalidad de visitar astillero, la flota que esta en un astillero, solo se vera en ese astillero, si vas de visita no se vera ni habra flotas estacionadas en otros astilleros, en ningun panel del astillero de visita, quitando esa restriccion, el resto de restricciones se eliminan puedo ir de visita a un astillero, seleccionar una flota que este en ese astillero y zarpar con ella, la funcionalidad de viajar a otro astillero la eliminamos, preguntame cualquier duda sobre esto antes de chequear como esta ahora e implementar lo nuevo".

L2 (respuesta a la duda 1, verbatim): "El selector/atajo de ir a otro astillero".

L3 (respuesta a la duda 2, verbatim): "podran zarpar los barcos que esten estacionados en ese astillero".

L4 (respuesta a la duda 3, verbatim): "Queda estacionada en su astillero".

L5 (respuesta a la duda 4, verbatim): "todo lo del astillero propio, pero con los barcos estacionados en ese astillero".

L6 (respuesta a la duda 5, verbatim): "Queda y permite todo".

L7 (respuesta a la duda 6, verbatim): "Conviven: dos capitanas en el mismo astillero".

L8 (autorización, verbatim): "Sí: actualizarlos a la regla nueva" — los tests y smokes que fijan la regla vieja se actualizan.

L9 (reporte del jugador, verbatim, que abrió S193): "tengo una incongluencia, si se unde la flota en el mar, me sale ir al astillero, entro en el astillero y no veo ningun barco, correcto, se han undido, pero tengo el boton zarpar activado, si le doy, me aparece el barco undido en el mar al lado del astillero".

L10 (pedido del jugador, verbatim, que abrió S194): "en el mar el panel "el combate" ponme los barcos en dos columnas diferentes en vez de una sola, una para los barcos mios y otra para los enemigos y que este panel se vea solo cuando estamos en combate".

L11 (decisión del jugador, verbatim): "Sí: al atracar se amarran allí" — la capitana y su escuadra quedan amarradas en el astillero donde atracan.

L12 (decisión del jugador, verbatim): "Sí: el panel sólo con un enemigo delante" — el panel de combate se oculta cuando no hay ningún enemigo en la lucha, aunque la capitana esté a flote.

L13 (evidencia de S192). `localFleet()` pasa a `shipsAtYard(fleet, yard.id)` en las dos pantallas; `refuseVisit`/`visitReason`/`visitingYard` se retiran con sus 10 llamadas; el viaje automático (`renderYardTravel`, `sailToShownYard`, `voyageToShownYard`, el botón y el aviso de la barra de título) se retira; `shipsAvailableAtYard` se borra del modelo con sus dos tests, reescritos a la regla nueva. `moorSquadron` en `src/model/fleet.js` amarra la escuadra al atracar (4 tests en `test/squadron-mooring.test.js`).

L14 (evidencia de S193). `isLostCombat`, `lostHullIds` y `withoutLostHulls` en `src/model/loss.js`, junto a la S180 que ya vivía ahí (5 tests en `test/lost-hulls.test.js`). El astillero los aplica al arrancar (`dropLostHulls`) y la salida del hundimiento deja de mirar la hoja y mira los combatientes vivos. Medido en el navegador: hoja con un casco hundido → `ships: []`, `captainId: null`, la lista vacía y Zarpar deshabilitado.

L15 (evidencia de S194). El panel pasa a dos columnas (`#duel-ours` / `#duel-theirs`) con su encabezado, y `duelVisible` cuenta enemigos en vez de filas: con la capitana sola el panel se oculta, con un enemigo delante se ve. Medido en el navegador en los dos casos, en español: «Los míos» / «Los enemigos».

## Specs de los dos reportes

S193. **Una nave hundida no vuelve a zarpar.** Pedido (verbatim): "si se unde la flota en el mar, me sale ir al astillero, entro en el astillero y no veo ningun barco, correcto, se han undido, pero tengo el boton zarpar activado, si le doy, me aparece el barco undido en el mar al lado del astillero".

- **S193-A, el combate es la autoridad, no la hoja de flota.** Una nave cuyo `combat.status` es `sunk` o `surrendered` está perdida, cualquiera sea la condición que la hoja todavía diga. El mar deja de guardar en cuanto la partida termina, así que la hoja es el registro viejo.
- **S193-B, el astillero no la lista ni la deja zarpar.** Al abrir, el astillero quita de la flota las naves perdidas; un astillero vacío tiene el botón Zarpar deshabilitado.
- **S193-C, el mar no la reconstruye.** Al volver al mar no aparece flotando al lado del astillero: no está en la flota, así que no hay casco que dibujar.
- **S193-D, la bolsa sobrevive (S180 intacta).** Perder la última nave no borra el oro, el fuerte ni los mercados.

S194. **El panel «El combate» en dos columnas, y sólo en combate.** Pedido (verbatim): "ponme los barcos en dos columnas diferentes en vez de una sola, una para los barcos mios y otra para los enemigos y que este panel se vea solo cuando estamos en combate".

- **S194-A, dos columnas.** Las naves propias en una columna y las enemigas en otra, cada una con su encabezado («Los míos» / «Los enemigos»), sin mezclar filas.
- **S194-B, sólo en combate.** El panel se oculta cuando no hay ningún enemigo en la lucha. Hoy su propia nave ya cuenta como «fighting», así que sin esta regla el panel se veía toda la travesía.
- **S194-C, i18n es/en** de los dos encabezados.

L16 (dos regresiones mías, encontradas con el baseline limpio de HEAD y arregladas).

1. **`smoke-fort-combat` rojo.** Causa raíz en `src/model/world.js:432` (`withAfloatSquadrons`): el guard que deja fuera la escuadra del timón caía a `world.ship.id`, que en ese punto del arranque todavía no existe, así que la capitana se añadía **una segunda vez** como escuadra en el ancla del puerto. Esa copia, a 0 m, ganaba el `closestTarget` del bombardeo, `assaulting` quedaba falso y el enemigo perseguía en vez de batir el astillero. Arreglado resolviendo el id del timón como ya lo hace `createWorld` (fallback al capitán de la flota). Verde: `SMOKE OK: the abyss squadron broke the yard's garrison (crew 97 -> 28)`.

2. **`smoke-state` rojo por mi culpa.** Apliqué la ventana de S192-A también a `liveRepairFleet()`, que es el panel de puerto **del mar**. Ahí la escuadra que navega es justo lo que el jugador viene a reparar, así que no es una pantalla de astillero: `shipsAvailableAtYard` se restaura con su comentario explicando la distinción. `smoke-state` vuelve a fallar **con el mismo mensaje que HEAD** (`the enemy's damage bar is empty`, `firing did not change the bars`), que es un defecto preexistente y ajeno a este trabajo.

L17. La regla de amarre se completa: al abrir el mar con la capitana dentro del radio de un puerto, `moorSavedYard` la amarra ahí antes de construir el mundo. Sin eso una partida sembrada o dejada dentro del radio quedaba a flote y sin amarrar, y ningún astillero la listaba.

S195. **Los días de suministro y el aparejo de una nave de la flota se editan y se guardan.** Pedido (verbatim): "cuando selecciono un buque de la flota, y cambio manualmente los valores del aparejo, no quedan guardados, ademas no puedo añadir dias de suministro en aparejo/carga".

- **S195-A, los días son editables.** El campo de días de una nave de la flota se pintaba en sólo lectura («para reabastecer, usá Reparar»), pero Reparar sólo compra hasta 25 días y sólo si estás por debajo: una nave con 36 días no tenía ninguna forma de llegar a 45. Ahora el valor del mar es el punto de partida y el jugador lo sube.
- **S195-B, los días que compra la reforma son la reserva del mar.** El mar guarda su propia reserva por casco y es el registro más fresco (S132), así que gana sobre la hoja: sin esta regla el jugador añadía 90 días, la hoja decía 90, la reserva seguía en 10 y el siguiente arranque le devolvía los 10. `reservesAfterRefit` mueve la reserva con los días.
- **S195-C, el aparejo se guarda y sobrevive a la recarga.** Verificado en el navegador: cantidad de piezas y munición por pieza persisten en `barcos:fleet:v1` y vuelven al editor tras recargar.
- **S195-D, lo que no se puede pagar se dice.** Con la bolsa corta el veredicto lo avisa («Faltan N doblones») y no se guarda nada, en vez de descartar el cambio en silencio.

L18 (evidencia de S195). Reproducido en el navegador antes de tocar nada: el aparejo **sí** guardaba (2→5→6, y sobrevive a la recarga), así que esa mitad del reporte era un efecto del campo de días. El defecto real medido: campo de días `disabled` con reserva en el mar, y tras escribir 90 la hoja quedaba en 90 pero la reserva del mar en 10. Arreglado: `readOnly` fuera del campo y `reservesAfterRefit` en `src/model/supply.js` (5 tests en `test/supply-after-refit.test.js`), llamado desde `savePurse`. `npm test` **1181/1181**. Verificado en el navegador: 90 días en la hoja y 90 en la reserva, artillería 6, y los dos siguen ahí tras recargar.

L19. `smoke-refit`, `smoke-refit-boot` y `smoke-refit-autosave` fallan **igual en HEAD** (mismo mensaje), comprobado con el worktree limpio en su propio servidor: son preexistentes, no de este trabajo.
