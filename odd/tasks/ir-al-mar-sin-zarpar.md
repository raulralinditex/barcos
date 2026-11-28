# Ir al mar sin zarpar: un botón que abre el mar siempre

El astillero tiene un solo camino al agua, y es Zarpar: despacha a la capitana y la saca del puerto. El jugador quiere poder mirar el mar sin despachar a nadie (verbatim): "necesitamos un boton en el astillero para ir al mar sin tener que zarpar".

## Specs

S207. **El astillero tiene un botón para ir al mar, y no despacha a nadie.** Pedido (verbatim): "necesitamos un boton en el astillero para ir al mar sin tener que zarpar".

- **S207-A, el botón existe, al lado de Zarpar y siempre activo.** Un `button` en el pie del astillero, con su texto en es/en. No se deshabilita por flota vacía, por astillero ajeno ni por la capitana estar amarrada o en el mar: es el camino al agua, no una orden.
- **S207-B, no despacha y no mueve a nadie.** Ir al mar escribe la hoja de la flota tal como está y abre el mar. Ningún casco cambia de `yardId`, no se toca `stationYardId` y no se llama a `departYard`. Es la diferencia entera con Zarpar.
- **S207-C, el mar se abre aunque no haya nadie a flote.** Decisión del jugador (opción elegida, verbatim): "Entra al mar aunque no haya nadie a flote". El mar abre en modo mirón: el agua, los astilleros y los enemigos, sin capitana que gobernar. Hoy el arranque rebota al astillero cuando no hay capitana.
- **S207-D, el modo mirón no gobierna nada.** Sin capitana a flote no hay caña, ni vela, ni órdenes, ni disparo del jugador, ni recogida; el tiempo del mundo sigue corriendo para que el mar esté vivo. La cámara mira el astillero desde el que se entró.
- **S207-E, un casco aparcado no es una capitana tuya.** El mar sigue necesitando un `world.ship` (el modelo entero está escrito sobre él), así que abre con un casco de verdad amarrado en el puerto: se dibuja como lo que es, no como la nave que gobernás, y no dispara, ni navega, ni combate, ni consume suministro.
- **S207-F, el modo mirón no termina la partida.** Sin escuadra que perder no hay hundimiento: el fin de partida no se dispara por una flota vacía ni por un casco aparcado.
- **S207-G, el modo mirón no toca el guardado de la flota.** Sale sin despachar, sin amarrar y sin podar: mirar el mar no puede cambiar dónde está una nave ni matar a nadie.
- **S207-H, volver al astillero sigue siendo volver.** Escape y el resto de las salidas del mar no cambian; el jugador puede entrar a un astillero desde el mapa del mirón como cualquier otro día.

## Tasks

- T115 — S207-A: el botón en `index.html`, su texto en `src/i18n/es.js` y `src/i18n/en.js`, y su handler en `src/ui/app.js` (abre `sea.html`, no llama a `departYard`). Ruta: inline.
- T116 — S207-C/E/F: el arranque del mar acepta no tener capitana y abre con un casco aparcado en el puerto, con un flag de mirón en el estado. Ruta: writer.
- T117 — S207-D: las guardas del mirón (entrada, órdenes, disparo, recogida, llegada, fin de partida, suministro). Ruta: writer.
- T118 — S207-G: el guardado del mirón no escribe la hoja. Ruta: writer.
- T119 — tests de la regla pura y un smoke que entre desde el astillero con la flota vacía y con la flota amarrada, y compruebe que nadie se movió. Ruta: inline + writer.

## Log

L1. Pedido (verbatim): "necesitamos un boton en el astillero para ir al mar sin tener que zarpar".

L2. Decisión del jugador, elegida entre tres lecturas (verbatim de la opción): "Entra al mar aunque no haya nadie a flote" — "El mar se abre en modo mirón: agua, astilleros y enemigos, sin capitana que gobernar. Es lo más literal, pero exige cambiar el arranque del mar, que hoy rebota al astillero cuando no hay capitana a flote."

L3 (evidencia de la auditoría, tarea `mwzo02rm-4-iw2p`). El arranque rebota en `sea.js:4178-4184` (`if (state.runtimeShip) boot(); else window.location.replace("./index.html#comprar")`). Nueve sitios de `boot()` mueren sin capitana (`createWorld` 3953, la identidad del casco 3971-3976, `createPlayerCombatant` 4115, la tripulación 4143-4149, `handOverCommand` 4161, `squadronStatus` 4162, `updateHud` 4170, el cartel de zarpada 4174). Tres quedan mal en silencio (la reserva fantasma 4100-4110, `gameOver` por escuadra vacía 4163-4166, el filtro de escorts 4012). La cámara **ya** es libre (`sea-camera.js:19-30` acepta un punto, `viewCenter` es su único consumidor, y el clic del minimapa ya mueve la cámara a un punto arbitrario). No existe ningún concepto de mirón en `src/model/world.js`, y `deserializeWorld` rechaza un guardado sin `ship.x/y` finitos: por eso un mundo sin casco sería un cambio de modelo, y un casco aparcado no.

L4. Alcance honesto: 4 archivos, ~230 líneas (≈150 en `sea.js`, ≈5 en `sea-state.js`, ≈40 de test, ≈40 de smoke). El casco aparcado evita tocar `world.js`, `combat.js` y el formato del guardado.

L5 (T115 hecho, y el RED del smoke). El botón está en `index.html` junto a Zarpar, con `fleet.goToSea` en es/en y su handler en `app.js`: escribe la hoja tal como está (`saveFleet` + `saveConfig` + `savePurse`) y abre `sea.html`. No llama a `departYard`, no amarra y no mueve a nadie. Se muestra en todas las salas del astillero, no sólo en Flota.

`scripts/smoke-go-to-sea.mjs` escrito y medido contra el código sin arreglar: seis fallos, y el que importa es el del jugador — `the sea must open with an empty fleet, we are at http://localhost:8765/index.html#comprar`. Ese es el rebote de `sea.js:4178-4184` visto desde la pantalla. El smoke mide además que la hoja de la flota salga byte a byte idéntica, que es la regla de S207-B y S207-G.

L6 (T116-T118, hechos inline tras dos workers caídos). Dos subagentes seguidos fallaron con la misma unidad (uno colgado a los 4 minutos, otro con la limpieza de procesos sin confirmar), así que lo hice en pasos chicos y verificables. El árbol quedó verde en cada paso.

- **La regla, en el modelo.** `watcherStand(fleet, { hullFallback, activeId })` en `src/model/fleet.js`, con cinco tests en `test/sea-watcher.test.js`. Responde dos cosas a la vez porque son la misma pregunta: si esto es una guardia y qué casco hace de `world.ship`. Con `activeId` mira al timón que el guardado recuerda (S201-A), no a la capitana de la flota: una flota cuya capitana está amarrada pero cuya OTRA capitana está a flote se está navegando, no mirando. Sin ese parámetro, el modo mirón se activaba de más y `smoke-two-captains` lo cazó.
- **El flag.** `watcher: false` en `src/ui/sea-state.js`.
- **El arranque.** Se eliminó el rebote `else window.location.replace("./index.html#comprar")`: el mar abre siempre. `state.watcher` se decide **antes** de amarrar y despachar, y en modo mirón no se llama a `moorSavedYard` ni a `departSavedYard` — que era, literalmente, lo que el botón no debía hacer. El casco de reemplazo es un casco real de la flota amarrado en un astillero; con flota vacía, la clase más barata del catálogo, marcada como tal (`watcher-hull`).
- **Las guardas (S207-D/F/G).** `readInput`, `firePlayerBroadside`, `playerAutoFire`, `chooseSquadron`, `updatePortArrival`, `burnVoyageSupply`, `moorAtQuay`, la poda y el fin de partida del bucle de cuadro, y `writeFleetSave` dentro de `saveGame`. El arranque corta antes del bloque de combate cuando no hay combatiente.

L7 (defectos que aparecieron al probar, y que no eran del mirón sino del camino viejo). Tres cosas se destaparon porque el smoke mide el mundo real:
1. **`departSavedYard` despachaba antes de decidir si era una guardia.** Se tomaba la decisión después de haber sacado a la capitana del puerto. Ahora se decide primero.
2. **`showGameOver` vaciaba la hoja de la flota.** Con nadie a flote, `squadronStatus` dice `over` desde el primer cuadro, el bucle marcaba la travesía como perdida y `showGameOver` borraba los cascos: el astillero quedaba vacío por haber ido a mirar el mar. Tres guardas lo cierran ahora (arranque, bucle y `saveGame`).
3. **El arranque reventaba con `player: null`** en el bloque de tripulación. Corta antes.

L8 (el smoke, y por qué tardó). `scripts/smoke-go-to-sea.mjs` falló cuatro veces por defectos **del propio smoke**, no del código, y vale anotarlos porque son trampas fáciles: `deserializeFleet` descarta cualquier casco sin `speedKn` finito (una flota de prueba sin él carga vacía); navegar de `index.html` a `index.html#flota` es un cambio de hash y no recarga el módulo; los `addInitScript` se acumulan en la página y el primero gana, así que sembrar con uno y volver a sembrar con otro mide el fixture; y comparar la hoja por texto crudo falla aunque el contenido sea idéntico, porque `serializeFleet` normaliza el orden de claves.

L9 (verificación). `npm test` **1219/1219** (1214 + 5 de `test/sea-watcher.test.js`). Smokes en 0: `smoke-go-to-sea` (nuevo), `smoke-two-captains`, `smoke-sea-squadrons`, `smoke-fleet-squadrons`, `smoke-inactive-captain`, `smoke-yard-mooring`, `smoke-repair-mooring`.

L10 (límite de la cobertura, dicho sin adornos). El RED del smoke nuevo **no se reproduce revirtiendo una sola guarda**: S207-F tiene tres (arranque, bucle y `saveGame`) y quitar una deja las otras dos tapando el síntoma. Lo que sí está medido en RED es el defecto original del jugador: sin el arreglo, el smoke falla con «the sea must open with an empty fleet, we are at index.html#comprar». El cableado de `boot()` no tiene test unitario —`sea.js` es módulo de pantalla y no hay arnés—, así que las guardas de S207-D sólo se miden en el navegador, y hoy ninguna de ellas tiene un caso que la aísle.
