# Recuperar un astillero tomado por el enemigo

S74/S93/S226 dejaron el astillero como combatiente y escribieron la forma de recuperarlo, pero
el camino estaba cortado en tres puntos distintos: la escuadra no disparaba, la puerta se abría
igual, y la entrega del astillero nunca llegaba a ejecutarse. Este documento fija las tres cosas.

## Specs

S230. **Recuperar un astillero que cayó en manos enemigas.** Pedido (verbatim): "cuando un astillero ha caido en manos del enemigo, y lo intento recuperar, mis naves no disparan todas, y puedo entrar en el astillero, pero no conquistarlo, si el astillero es del enemigo, no deberia poder entrar en el hasta haberlo recuperado".

- **S230-A, dispara toda la escuadra.** Pedido (verbatim): "mis naves no disparan todas". Toda
  nave del jugador que tenga al astillero en su arco y a tiro le dispara: la capitana bajo el
  timón, sus escoltas, y también las capitanas que no están al timón con las suyas. El blanco es
  el astillero que se está combatiendo, sea uno ocupado (S93) o un astillero enemigo original
  (S226); lo que decide no es quién la tiene, sino si hay guarnición que batir (`fortAttackable`).
- **S230-B, la puerta sigue cerrada mientras es del enemigo.** Pedido (verbatim): "si el
  astillero es del enemigo, no deberia poder entrar en el hasta haberlo recuperado". El
  astillero no se abre por clic, ni al atracar, ni en el panel del puerto, ni en la pantalla del
  astillero, mientras su fort esté en manos enemigas. La regla se lee del fort del astillero que
  se mira (`fortHeldByEnemy`/`portClosed`), no del dueño del mapa, que puede estar desfasado.
- **S230-C, romper la guarnición entrega el astillero.** Pedido (verbatim): "no conquistarlo".
  Cuando la guarnición que lo tiene se rompe, el astillero pasa al jugador en el mismo golpe: el
  dueño del mapa cambia, el fort queda como suyo para reparar y comprar cañones (S227), y la
  toma se anuncia. La entrega no puede depender de una condición que la recuperación misma
  vuelve falsa.

## Tasks

- T1 — S230-C: la entrega del astillero se ejecuta al romperse la guarnición (modelo + pantalla). Ruta: inline. Hecho: `recoveredFrom` + `damageOccupiedFort().recovered` + `hitOccupiedFort` por transición. Evidencia: RED (símbolo ausente), GREEN 16/16 en `fort-recovery`.
- T2 — S230-A: escoltas y capitanas disparan al astillero atacable, no sólo al ocupado. Ruta: inline. Hecho: `fortAttackable` en `escortsFire` y en el bucle de capitanas; cada capitana mide con su propia batería.
- T3 — S230-B: la entrada al astillero y la llegada al puerto se cierran con el fort enemigo. Ruta: inline. Hecho: `yardPortClosed` en el modelo, `yardIsOurs`, `updatePortArrival`, `updatePortPanel` y la pantalla del astillero (redirige al mar).
- T4 — S230-B: el puerto se cierra cuando el asalto enemigo rinde el fort, y no sólo cuando lo toma la presión del mapa. Ruta: inline. Hecho: `loseYard` desde `updateFortCombat`, con su cartel.
- T5 — S230: pruebas de modelo de las tres reglas. Ruta: inline. Hecho: 4 pruebas nuevas en `yards-map` (puerto cerrado por el fort, desfase dueño/fort, sin fort, y reapertura al tomarlo) y 3 en `fort-recovery` (entrega por transición, astillero nunca tomado, golpe que no rompe). Evidencia: 1311 pruebas, 0 fallas.
- T6 — S230: smoke de navegador de la recuperación completa. Ruta: inline. Hecho: `scripts/smoke-yard-retake.mjs`, verde: la escuadra entera baja la guarnición, el astillero cambia de dueño en el mapa, y la pantalla del astillero no abre el puerto enemigo.
- T7 — S230-A: el reloj de los cañones del astillero ocupado ya no revienta con un fort sin batería. Ruta: inline. Hecho: guarda en `occupiedFortFire` (encontrado por el smoke nuevo: `combatant.pieces is not iterable`).
- T8 — S231-A/B: un astillero del jugador no es un blanco. Ruta: inline. Hecho: `yardAttackable` en el modelo, `activeYardAttackable` en el mar, y `activeYardId` ya no elige un astillero propio. Evidencia: RED (símbolo ausente), GREEN 30/30 en `yards-map`.
- T9 — S231-C: `syncActiveFort` respeta que el puerto propio no tiene fort, en vez de fabricarle uno. Ruta: inline.
- T10 — S231-D: el fort activo se construye como combatiente completo sobre el estado guardado (`fortCombatantOf`). Ruta: inline. Evidencia: el smoke nuevo destapó `combatant.pieces is not iterable` en `updateFortCombat`. Evidencia total: 1316 pruebas verdes, `smoke-yard-retake.mjs` verde con el caso del jugador incluido.

## Log

L1 (pedido original, verbatim). "seguimos con los barcos, cuando un astillero ha caido en manos del enemigo, y lo intento recuperar, mis naves no disparan todas, y puedo entrar en el astillero, pero no conquistarlo, si el astillero es del enemigo, no deberia poder entrar en el hasta haberlo recuperado"

L2 (la orden). "areglalo"

L3 (diagnóstico, evidencia). Tres causas independientes, ninguna de ellas un detalle de balance:

1. `src/ui/sea.js` — `escortsFire` saltaba el astillero con `!fortHeldByEnemy(...)`, que sólo es
   cierto para un astillero ocupado (`surrendered`/`sunk` + `occupation`). Un astillero enemigo
   original (`fighting`, S226) no lo es, así que **sólo la capitana al timón** le disparaba; las
   escoltas y las otras capitanas lo ignoraban. Además las otras capitanas se medían con la
   batería de la capitana activa (`playerMaxRangeM()`), no con la suya.
2. `src/ui/sea.js` — `enterShipyard` preguntaba `yardIsOurs`, que lee **el dueño del mapa**, y
   `updatePortArrival`/`updatePortPanel` no preguntaban nada. Y el dueño nunca cambia cuando el
   asalto enemigo rinde el fort: `loseYard` estaba importado y no se llamaba nunca desde el mar.
3. `src/ui/sea.js` — `hitOccupiedFort` entregaba el astillero con `if (!fortAttackable(fort))`,
   pero `damageOccupiedFort` deja el fort en `"fighting"` con guarnición, y un fort `"fighting"`
   **es** atacable (S226). La condición era falsa justo cuando había que entregarlo: `conquerYard`
   nunca se ejecutaba, y aun ejecutándose habría vuelto vacío porque el dueño seguía siendo el
   jugador (`yards.js:141`).

L4 (alcance). Se arreglan las tres con pruebas que primero fallan. No se toca el balance del
asedio (cañones, guarnición, umbral de rendición) ni el reparto de daño de las municiones.

L5 (evidencia de la verificación). `node --test test/*.test.js`: 1311 pruebas, 0 fallas.
`node scripts/smoke-yard-retake.mjs`: verde, con la escuadra bajando la guarnición y el mapa
entregando el astillero al jugador. Fallas preexistentes comprobadas contra el código base con
`git stash`: `scripts/smoke-fort-combat.mjs` y `scripts/smoke-dock.mjs` fallan igual antes y
después del cambio; `scripts/smoke-fort-recovery.mjs` falla en las dos versiones por una causa
distinta y previa (el ahorro sembrado abre en modo observador, sin combatiente, así que nadie
dispara). No se tocaron.

L6 (hallazgo colateral). El smoke nuevo destapó un defecto real y previo: `occupiedFortFire`
tickea `state.fortCombat` con el reloj de la batalla, y un fort leído del mapa puede ser el
registro escueto de un ahorro (condición y ocupación, sin `pieces`), así que la primera salva
lanzaba `combatant.pieces is not iterable` cada cuadro. Se cierra con una guarda: no hay batería
que recargar. Es T7.

S231. **Un astillero del jugador no es un blanco.** Pedido (verbatim): "tengo un astillero que puedo entrar, en el seleccionador de astillero aparece el con lo que se supone que es mio, pero en el mar, en el panel de combate aparece como enemigo, y mis naves le atacan".

- **S231-A, el fort dice cómo está; el mapa dice de quién es.** Un astillero conquistado conserva su fort abollado como suyo para reparar (S227), y ese fort está `fighting` con casco — exactamente lo que la regla del fort (S226) responde que sí. La pregunta "¿le disparo?" necesita las dos: `yardAttackable(map, yardId, fort)`.
- **S231-B, el astillero activo no puede ser uno propio.** `activeYardId` tomaba cualquier fort en manos enemigas, incluido el de un astillero ya conquistado, y con eso el panel de combate lo ponía del lado hostil y la escuadra le disparaba.
- **S231-C, un astillero que nunca hubo que tomar no tiene fort.** `fortOf` responde null para el puerto propio a propósito; el mar le fabricaba uno igual, y con eso su propio puerto aparecía como hostil desde el primer cuadro.
- **S231-D, el fort activo es un combatiente completo.** El ahorro guarda el estado (condición, dotación, estado, cañones comprados, ocupación), no la batería. `tickCombatant` recorre `pieces`, así que leer el registro escueto como combatiente lanzaba `combatant.pieces is not iterable` cada cuadro y los cañones del astillero nunca recargaban: `fortCombatantOf` construye el casco desde `createFortCombatant` y le pone encima el estado guardado.
