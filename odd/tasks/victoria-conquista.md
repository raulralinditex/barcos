# Victoria de conquista

Una pantalla de victoria cuando la conquista está ganada de verdad: sin astillero enemigo y sin vela enemiga a flote.

## Specs

S260. **En conquista se gana cuando no queda astillero enemigo ni vela enemiga a flote.** Pedido (verbatim):
"en modo conquista cuando acabas con todos los astilleros enemigos y barcos enemigos, falta una pantalla de victoria".
Decisión del jugador: la victoria pide las dos cosas juntas — "Al tomar el último astillero y hundir la última vela".

- **S260-A, la condición la contesta el modelo.** Una función pura del modo conquista dice si la partida está
  ganada; la pantalla del mar sólo la pregunta. Un registro vacío o ilegible no es una victoria.
- **S260-B, una vela rendida o hundida no cuenta.** Sólo cuenta como enemigo a flote lo que sigue en el agua
  en disposición de pelear; un pecio propio o un enemigo ya derrotado no son obstáculo.
- **S260-C, se canta una vez y sola.** La pantalla sale en cuanto la condición se cumple, sin que el jugador
  tenga que apretar nada, y no vuelve a salir en la misma partida.
- **S260-D, en el modo por niveles no cambia nada.** La victoria es de conquista: la costa sigue jugándose por
  niveles como hasta ahora.

S261. **La pantalla de victoria dice qué se ganó y ofrece dos salidas.** Decisión del jugador:
"Volver al astillero o jugar otra conquista".

- **S261-A, mismo lenguaje visual que la de hundimiento.** Misma tarjeta centrada sobre el mar, con el título,
  el resumen de la partida y los botones; no un aviso que se va solo.
- **S261-B, "Volver al astillero" cierra el mar y conserva lo conquistado.** La flota, los puertos tomados y la
  bolsa siguen donde estaban: la partida ganada se puede seguir jugando desde el astillero.
- **S261-C, "Jugar otra conquista" arranca un mapa nuevo.** Empieza una conquista desde cero con el mismo
  camino que ya usa el juego para empezar una partida, sin inventar claves de guardado nuevas.

S262. **El aviso al tomar el último astillero dice la verdad del momento.** Si al caer el último astillero
todavía quedan velas enemigas en el agua, el aviso lo dice: el mapa es tuyo, falta limpiar el agua. La
pantalla de victoria es la que canta la partida ganada, no este aviso.

## Tasks

- [x] T1 — S260-A/B: el predicado de victoria en el modo conquista, con sus tests. Ruta: inline.
- [x] T2 — S261-A: la tarjeta de victoria en `sea.html`, sus estilos y las claves es/en. Ruta: inline.
- [x] T3 — S260-C, S262: el cableado en el bucle del mar y el aviso del último astillero. Ruta: inline.
- [x] T4 — S261-B/C: los dos botones. Ruta: inline.
- [x] T5 — verificación: `npm test` y un smoke de navegador de la pantalla. Ruta: inline.

## Log

L1 (verbatim): "en modo conquista cuando acabas con todos los astilleros enemigos y barcos enemigos, falta una pantalla de victoria"

L2 (decisiones del jugador, dos respuestas): cuándo = "Al tomar el último astillero y hundir la última vela";
qué ofrece = "Volver al astillero o jugar otra conquista".

L3 (evidencia del estado actual, antes de tocar nada). Ya existía medio camino: `mapWon`
(`src/model/yards.js:104`) contestaba si no queda astillero enemigo, y `announceConquest`
(`src/ui/sea.js`) lo anunciaba como banner de 7 s. Lo que no existía era la pantalla, ni la mitad
del agua: `conquestWon` (`src/model/modes/conquest.js:144`) no miraba `world.encounters` en ningún
lado, así que la conquista se cantaba con las tres guarniciones y los cuatro corsarios todavía a
flote. El aviso de la pantalla de hundimiento (`#gameover-overlay`, `sea.html:53`) es el molde
exacto que el jugador ya conoce, y se reusó tal cual.

L4 (la regla vive en el modo, y el agua es su segunda mitad). `conquestDecided(world)` en
`src/model/modes/conquest.js` = `conquestWon(world.yards) && sailsAfloat(world) === 0`, y el modo
la expone como `won` en su objeto. `sailsAfloat` cuenta `type === "enemy"` cuyo `combat.status`
no es `sunk` ni `surrendered`, **y también las velas sin `combat`**: el mar crea el combatiente en
la primera andanada, así que leer "sin combate" como "ya no está" habría cantado la victoria con
la flota enemiga intacta. Ese caso tiene su test.

L5 (un defecto que encontré yo antes de cerrar: la victoria es permanente). La primera versión
usaba un latch en memoria (`state.victoryShown`). Como el mapa queda ganado para siempre, la
tarjeta habría salido en **cada zarpada**, tapando el juego. Pasó a un hecho del mundo
(`world.victoryAnnounced`, serializado y deserializado) que se escribe en el mismo tick que decide
la victoria. Medido con el smoke: quitando `!state.world.victoryAnnounced` de la condición, el
caso 5 falla con "the victory of a game already announced must not be raised again on the next sail
out"; restaurado, pasa.

L6 (el aviso del último astillero dice la verdad del momento, S262). `announceConquest` ahora lee
`sailsAfloat(state.world)` y, si quedan velas, canta `sea.banner.mapWonSailsLeft` con la cuenta en
vez de `sea.banner.conquestWon`. El jugador ve *por qué* falta la pantalla, en vez de leer
"conquista completa" y quedarse sin pantalla.

L7 (los dos botones, y por qué no hay un segundo camino de borrado). "Volver al astillero" escribe
la flota, quita el barco actual y llama a `saveGame()`: un solo registro con la bolsa, los mercados
y el mapa, que es lo que el astillero lee (el mapa vive **dentro** del mundo). "Jugar otra
conquista" **no** borra nada desde el mar: deja `barcos:erase-request:v1` y navega a
`index.html#reiniciar`; el astillero lee esa petición una vez, la borra, abre su propio diálogo de
reinicio con `conquista` ya elegido y el jugador confirma. Así hay un único camino de borrado
(`#erase-confirm`) y un único juego de claves que mantener en sincronía.

L8 (verificación observada). `npm test` **1429 pass / 0 fail** (10 nuevos en
`test/conquista-victoria.test.js`). `scripts/smoke-victory.mjs` (nuevo, 5 casos: mapa sucio,
victoria, volver, jugar otra, no repetir) en OK, y su RED medido en los dos sentidos: sin el
cableado del bucle la tarjeta no sale y el click falla por timeout; sin el hecho del mundo se
repite la tarjeta. Regresión: `smoke-gameover-return`, `smoke-tabs`, `smoke-go-to-sea`,
`smoke-fort`, `smoke-fort-owner`, `smoke-levels`, `smoke-fog` en OK.

L9 (un rojo preexistente, no mío). `scripts/smoke-settings.mjs` falla también con mi cambio
revertido (`git stash`): espera 23 bloques y hay 25 (faltan «Conquista» y «Niveles» en su cuenta)
y sus dos casos de viento leen 0,00 kn. No se tocó: es un test existente y la regla pide OK
explícito. Reportado en `pendientes.md`.
