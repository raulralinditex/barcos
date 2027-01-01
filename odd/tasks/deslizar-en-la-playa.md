# Juego de barcos — deslizar en la playa

Estado: abierta. Reporte del jugador sobre el comportamiento del mar. Rama: `multimap`.

Una nave que navega contra una playa se queda parada: `gateByDepth` le devuelve su propia posición y su velocidad se va a cero (S368). El jugador quiere que roce la costa y siga, en vez de quedar clavada esperando que la saque a mano.

## Specs

S397. **Un barco que llega a la playa desliza por ella, no se clava.** Reporte (verbatim): "los barcos se encallan en la playa y se quedan parados hasta que manualmente los saco, areglalo para que resvalen por la playa y no se queden parados".
- Cuando el paso que quería dar la mete en el bajo, el barco **no se queda quieto**: se le quita la parte del rumbo que va contra la orilla y se le deja la que va a lo largo de ella. Lo que queda es un paso tangencial, y si ese paso no encalla, es el que da.
- El paso tangencial se calcula con la pendiente de la profundidad: la componente del rumbo **perpendicular** a esa pendiente es la que roza la costa. Nada de ángulos fijos ni de tablas por isla: la costa es la que dice hacia dónde se puede deslizar.
- **El deslizamiento no es un permiso para entrar en tierra.** Si el paso tangencial también encalla (una cala cerrada, una esquina, una restinga), el barco se queda donde está, como hoy. Un barco nunca gana profundidad por deslizar.
- **La velocidad se conserva en la medida en que avanza** (S368 no se toca): un barco que desliza recorre casi todo su paso y conserva casi toda su velocidad, así que deja de estar clavado. Lo que hoy la dejaba a cero era que el paso hecho era cero.

S398. **Deslizar no frena: la playa no es un freno.** Verificación independiente del arreglo de S397, medida contra el código base.
- **El defecto que quedó**: S368 cobra la velocidad en proporción a lo que el barco NO avanzó. Con el deslizamiento, un barco que llega de proa a la playa conserva sólo una parte pequeña del paso (medido: razón deslizamiento/paso mediana 0,449; en el tramo de incidencia 0–9°, 86 de 86 aproximaciones seguían muertas a los 30 s). Esa pérdida se compone tick a tick: el mar lee la costa como un freno y el barco acaba parado igual, contra una orilla que la puerta acababa de dejarle recorrer.
- **La regla**: un barco que deslizó **no pierde velocidad**. Su velocidad para el tick siguiente es la que ya tenía, igual que en agua abierta. Un barco que de verdad se quedó quieto (el paso hecho es cero, o la puerta le devolvió su posición) sigue pagando la regla de S368.
- Medido con el arreglo, en el mismo barrido: las aproximaciones de proa que quedaban muertas bajan de 622 de 622 a 0.
- **Dónde**: `stepHull` en `src/model/world.js`, que es el paso que comparten capitana, escoltas, enemigos y pecios. No se agrega un segundo cálculo de velocidad en ninguna pantalla.
- **El agua abierta no cambia.** Un paso que no encalla se devuelve tal cual, y la regla no cuesta nada donde no hay costa.
- **Un barco ya encallado sigue pudiendo salir** (la regla de S339 no se toca): puede moverse mientras no gane profundidad hacia dentro.
- La regla vive en `gateByDepth` (`src/model/depth-rule.js`), que es la puerta que pasan la capitana, las escoltas, los enemigos y los pecios. Arreglarla ahí arregla a todos; no se agrega una segunda puerta en ninguna pantalla.

S399. **El refugio del bajío se mide por profundidad, no por distancia.** Decisión del jugador, con la medición a la vista (verbatim, su elección): "Reescribir R1/R3 para medir la profundidad".
- **Lo medido** (`scripts/measure-shoal-refuge.mjs`, 5 semillas, 900 ticks): el casco profundo nunca baja de 5,40 m de quilla (necesita 5,40) y encalla en **0 de 4.500 ticks**. El refugio de profundidad está intacto. Lo que cambió es que ya no se clava: bordea la costa (1.138 m navegados en 684 ticks, contra 110 m en 42 ticks antes).
- **R1 y R3 medían otra cosa**: "el grande se queda atrás" y "el perseguidor no llega", que era cierto sólo mientras el grande se clavaba. Con la medición a la vista, el jugador eligió que midan el refugio real.
- **R1 pasa a medir**: el casco profundo nunca está en agua de menos de su calado en toda la travesía, y la presa sí está en agua más baja que el calado del perseguidor. La distancia deja de ser la prueba.
- **R3 pasa a medir**: el perseguidor no entra en agua que no le cabe (0 ticks encallado) y no alcanza la profundidad en la que la presa flota.
- **No se toca ninguna regla del juego**: ni el deslizamiento (S397), ni la velocidad (S398), ni la puerta de profundidad (S339). Cambian los tests, porque medían el síntoma viejo.
- Los dos tests siguen siendo la promesa del jugador ("Refugio: los chicos escapan de los grandes"), medida con la física real del juego.

S404. **Un velamen que se rindió no se congela: el registro de deriva sobrevive.** Fallo previo, no causado por S397-S403: `smoke-sea-drift` falla en `S249: the enemy must come back with a drift record` **también sobre el código base** (verificado en un worktree del commit anterior).
- **El fixture del smoke ya no llega al código que prueba.** Siembra un enemigo con `wasEngaged: true`, `engaged: false` y sin `drift`, esperando que `deserializeWorld` le ponga una deriva (`withDrift`). Medido en el navegador: a los 1,2 s el enemigo guardado **ya no tiene `drift`**, y a los 5 s y a los 13 s está quieto en el mismo punto (300,108): se movió 28 m y se paró.
- **La regla**: un enemigo que dio por terminada la persecución conserva su registro de deriva en el guardado, y sigue navegando. Un enemigo empeñado en combate es el AI de combate el que la mueve, y al desengancharse vuelve a su deriva; lo que no puede pasar es que el registro desaparezca del guardado y el velamen quede pintado y quieto, que es el síntoma que el jugador reportó (verbatim): "a veces se quedan dibujos de barcos sobre el mar, que no se mueven ni hacen nada".
- **Dónde se pierde**: entre `deserializeWorld` (que garantiza la deriva con `withDrift`) y el guardado (`serializeWorld` escribe `encounters` tal cual). Hay que encontrar el punto exacto con evidencia, no suponerlo.

## Tasks

- T149 — S397: el deslizamiento en `gateByDepth` con la pendiente de la profundidad, y los tests en `test/depth-rule.test.js` (rojo primero). Ruta: worker con contrato cerrado. Allowed edit surfaces: `src/model/depth-rule.js`, `test/depth-rule.test.js`. Hecho.
- T150 — S397: verificación independiente (item 3: `gateByDepth` lo usan también las escoltas, los enemigos y los pecios, que el pedido no nombra), más `npm test` y los smokes del mar. Hecho: PASS, con un hueco de spec que abrió S398.
- T151 — S398: el deslizamiento no cobra velocidad en `stepHull` (`src/model/world.js`), los tests de invariantes del verificador en `test/s397-invariants.test.js` y el test de S398 (rojo primero). Ruta: worker con contrato cerrado.
- T152 — S399: reescribir R1 y R3 en `test/shoal.test.js` para medir la profundidad del refugio, con rojo/verde medido y `scripts/measure-shoal-refuge.mjs` como evidencia. Ruta: worker con contrato cerrado.
- T154 — S404: la deriva del velamen sin pelea. Causa: `ensureEnemyCombat` marcaba `engaged` aunque `createEnemyCombatant` devolviera null, así que el paso de deriva se apartaba para un AI inexistente y `stepHostileSails` sólo mueve velámenes con pelea. Arreglo en los dos lados: el modelo libera la marca obsoleta y la deja derivar; la pantalla deja de marcarla. `test/deriva-del-velamen.test.js` (4 tests) y el fixture del smoke corregido con su prueba. Hecho. Commit: `ea68b7a`.

## Log

L1 (reporte, verbatim): "primer fallo, los barcos se encallan en la playa y se quedan parados hasta que manualmente los saco, areglalo para que resvalen por la playa y no se queden parados"

L2 (decisión del jugador, verbatim): "Reescribir R1/R3 para medir la profundidad" — con la medición de `scripts/measure-shoal-refuge.mjs` a la vista. De ahí S399: los tests cambian, la regla no.

L3 (S404, cierre). El fallo era previo a S397-S403 (verificado sobre el código base). Causa real: un velamen marcado `engaged` sin pelea que entregarle; el paso de deriva se apartaba para un AI de combate que no existía y el paso de combate sólo mueve los que tienen pelea, así que no la movía nadie. Medido headless, 600 ticks: antes 0,0 m; después 30,9 m y `engaged:false, wasEngaged:true`. Rojo del test de modelo: "she moved 0.0 m and is painted on the water". `npm test` **1879/1879**. `smoke-sea-drift` en verde.

El fixture del smoke también estaba mal y el worker lo probó: sembraba un velamen `wasEngaged` a 90 m del casco, dentro de `COMBAT.engageRadiusM`, un estado que la regla de desenganche nunca puede escribir (exige más de `WORLD.disengageRadiusM`). Por eso fallaba en cualquier código: el enemigo se hundía al arrancar y no quedaba nada que medir. Corregido a 4.900 m, con todas las aserciones intactas.
