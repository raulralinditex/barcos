# Corsarios, astilleros ajenos y la puerta que se abre rindiéndolos

Cuatro cosas que el jugador pidió juntas, y que cambian el modo conquista de "mapa de astilleros" a "mapa con dueños de verdad": enemigos sueltos que nadie repone, todos los astilleros menos el tuyo en manos ajenas, cada uno con su bandera, y ninguno se puede usar hasta rendirlo.

## Specs

S224. **Hay enemigos sueltos, y no se reponen.** Pedido (verbatim): "C, enemigos sueltos que no son reemplazados".

- **S224-A, corsarios sin puerto.** Además de la escuadra de cada astillero enemigo, el mar lleva velas sueltas que no salen de ningún astillero. Aparecen al abrir la partida, repartidas por las aguas.
- **S224-B, no se reponen.** El jugador lo eligió así (verbatim): "que no son reemplazados". Hundir un corsario lo saca del mar para siempre: no hay astillero detrás que ponga otro. Es lo que hace que el mar se pueda limpiar de verdad.
- **S224-C, son pocos y no dependen de la zona.** El número es configurable. No están atados a la regla de las guarniciones: un corsario puede estar en cualquier agua, también en la del puerto del jugador, que si no queda vacía.

S225. **Por defecto sólo el astillero del jugador es suyo; los demás son enemigos.** Pedido (verbatim): "por defecto solo esta el astillero mio y los demas son enemigos".

- **S225-A, sin neutrales en el mapa por defecto.** La alternancia que sembraba un astillero neutral desaparece: el primero es del jugador, todos los demás son enemigos. El tipo `neutral` queda en el modelo por si una partida futura lo usa, pero el mapa por defecto no lo siembra.
- **S225-B, un astillero ajeno se ve ajeno.** Pedido (verbatim): "tendran una bandera diferente a la mia". Cada astillero iza la bandera de quien lo tiene: la del jugador si es suyo, y otra si es del enemigo. Hoy todos izan la del jugador, que es lo que hace que un puerto enemigo parezca propio.

S226. **A un astillero ajeno no se entra hasta rendirlo.** Pedido (verbatim): "que no podre entrar en el hasta que despues de combatir, se rindan".
- **S226-A, la puerta está cerrada mientras sea ajeno.** Un astillero que no es del jugador no se abre: ni el ancla, ni la llegada, ni el selector. El jugador ve el puerto, su bandera y su guarnición, y no puede usar sus salas.
- **S226-B, rendir la guarnición abre el puerto.** Cuando la guarnición se rinde —la misma regla que ya conquista un astillero— el puerto pasa a ser del jugador y la puerta se abre sola. No hay una segunda condición ni una llave: rendir ES conquistar.
- **S226-C, el puerto se abre en el mar, no en la pantalla.** La puerta se cierra en el mar, que es donde se ve el astillero y se le dispara. La pantalla del astillero no cambia: sigue mostrando las naves del jugador.

S241. **La puerta es una sola regla, y pregunta por el dueño Y por el fuerte.** Pedido (verbatim): "el combate del astillero todavia hay que mejorarlo, puedo entrar en el astillero aunque todavia no se haya rendido, no deberia poder entrar hasta que el astillero se rinda".

- **S241-A, la regla vive en el modelo.** `yardEnterable(yards, yardId)` contesta que sí sólo si el astillero es del jugador **y** su puerto está abierto. Las dos preguntas estaban repartidas y cada pantalla hacía la suya: S226 preguntaba el mapa (`ownerOf`) y S230-B preguntaba el fuerte (`yardPortClosed`). Un astillero enemigo que nadie combatió todavía es del enemigo **y** sigue `fighting`, así que pasaba las dos mitades por separado.
- **S241-B, las dos puertas la consultan.** La llegada al mar (que leía sólo el fuerte) y la pantalla del astillero (que también leía sólo el fuerte, al abrir por hash o al recargar tras atracar). El ancla ya hacía las dos preguntas y por eso era la única cerrada.
- **S241-C, sin mapa no se cierra nada.** Una partida sin `world.yards` es el modo de siempre: un puerto, y es suyo. Contestar "no es mío" ahí cerraría todas las puertas del juego anterior al mapa.
- **S241-D, atracar sigue permitido.** La capitana se amarra igual en el astillero al que llega —la regla de S192— lo que no se abre es la tienda. La puerta y el amarre son cosas distintas.

## Tasks

- T133 — S224-A/B/C: los corsarios en el modelo (cuántos, dónde, y que no se repongan). Ruta: inline.
- T134 — S225-A: el mapa por defecto, sin neutrales. Ruta: inline.
- T135 — S225-B: la bandera de cada astillero según su dueño. Ruta: inline.
- T136 — S226-A/B: la puerta cerrada y su apertura al rendir. Ruta: inline.
- T137 — verificación: tests y medir en el navegador. Ruta: inline.
- T138 — S241: una sola regla de puerta para las dos pantallas. Ruta: inline. Commit: pendiente.

## Log

L1. Pedido (verbatim): "C, enemigos sueltos que no son reemplazados, por defecto solo esta el astillero mio y los demas son enemigos, lo que quiere decir que tendran una bandera diferente a la mia, y que no podre entrar en el hasta que despues de combatir, se rindan."

L2 (evidencia del estado actual). `createYards` alterna enemigo y neutral (`startingOwnerOf`), así que el mapa por defecto siembra un neutral. `drawYardFlag` (`sea.js:2055`) iza `yardFlag(playerCountry)` para **todos** los astilleros, sin mirar el dueño. `enterShipyard` (`sea.js:1632`) abre cualquier astillero que se clique, sin comprobar de quién es. Y la guarnición por astillero (S222) ya sabe si un puerto es ajeno: `producingYards` contesta con `ownerOf`.

L3 (el bug que el jugador sospechaba, y era real). Reportó (verbatim): "la funcionalidad cuando me acerco a un astillaro enemigo, se supone que voy a entablar una batalla parecida a una batalla contra un enemigo y si gano o se rinden puedo entrar en el astillero, si no, no puedo entrar, y si entro, la bandera cambia a la mia, esto me parece que no funciona". Tenía razón. Eran **cuatro** huecos encadenados, y cada uno tapaba al siguiente:

1. **`fortAttackable` no existía.** `fortHeldByEnemy` se escribió para UN caso: recuperar tu propio astillero tomado por el enemigo. Un astillero enemigo **original** está `fighting` con su guarnición propia, y esa función contestaba `false` — así que los cañones no lo veían y la puerta tampoco se cerraba. Dos síntomas, un hueco. Ahora `fortAttackable` contesta por los dos casos.
2. **El fuerte no se escribía en el mapa.** `fortOf` **construye** una guarnición cuando el registro no tiene ninguna, pero no la guarda: cada llamada devolvía un objeto nuevo. Los cañones le pegaban a un fantasma y el daño se perdía. `syncActiveFort` ahora la escribe.
3. **El arranque no usaba `syncActiveFort`**, tenía su propia copia que no escribía nada. Unificado.
4. **`activeYardId` devolvía el puerto propio.** La capitana a 200 m de un astillero enemigo no está "atracada" (el anillo es de 140 m), y no había ningún caso que dijera "el astillero enemigo más cercano". Ahora lo hay, con el alcance de sus propios cañones como límite.

Medido en el navegador: la capitana al través de `ensenada-abierta`, 60 andanadas de babor, y el astillero pasa de `enemy` a **`player`**.

L4 (el selector). Pedido (verbatim): "los astilleros enemigos tampoco aparecen en el selector de astilleros dentro del panel de astillero" ... "no tienen que aparecer". El selector lista ahora **sólo los puertos del jugador**: un puerto al que no puede entrar no es un destino.

L5 (verificado en el navegador, con los ojos). Los tres puntos del pedido, medidos:

- **La puerta rechaza.** Clic en el ancla del astillero enemigo, con la capitana encima: la URL **no cambia** (sigue en el mar) y sale el aviso *"El astillero está en manos enemigas: batí su guarnición para entrar"*.
- **La batalla y la conquista.** 60 andanadas de babor y el astillero pasa de `enemy` a `player`.
- **El selector.** Tras conquistar, lista `["Puerto de casa · tuya", "Ensenada abierta · tuya"]` — sólo los propios, y el conquistado ya aparece como tuyo.

Lo que **no** medí píxel a píxel es el color de la bandera en el canvas: la regla (`yardFlagFor` por dueño) está probada en el modelo y el cableado está en `drawYardFlag`, pero una captura no distingue una bandera de otra con fiabilidad. Queda dicho como límite, no como pendiente.

L6 (S227: el astillero se queda roto). Decisión del jugador (verbatim): "A", sobre "cuando se rinde, y entramos, nosotros tenemos que repararlo y comprar cañones". Y su marco (verbatim): "cada astillero tiene sus cañones, su casco y sus soldados ... luchar contra un astillero es como luchar contra un barco".

- **El combate ya era el de un barco**: `damageFort` corre el mismo pipeline de daño, con casco, cañones y soldados propios. Lo que faltaba era que el daño **sobreviviera** a la conquista.
- **`conquerYard` ya no borra el fuerte.** Antes lo tiraba (`const { [yardId]: _lost, ...rest }`), así que el puerto volvía entero y conquistar salía gratis. Ahora el fuerte pasa a ser del jugador, con el casco y los hombres que le quedaron, `status: "fighting"` y sin ocupantes.
- **`playerFortOf`** devuelve el fuerte de un puerto propio, que es lo que hay que reparar.
- **La pantalla del astillero leía `game.fort`**, el fuerte único de S74, y en conquista no encontraba nada: no había nada que reparar. Ahora lee el fuerte del mapa (`fortOfViewedYard`).

Medido en el navegador, batiendo `ensenada-abierta` hasta rendirla:

```
tras batirlo:   dueno: player, casco: 0, soldados: 99
pantalla:       barra 0 %, botón "Reparar (800 dl)", habilitado
```

Es decir: conquistás un astillero hecho ruina y te toca pagar los 800 doblones para ponerlo en pie.

L7 (lo que falta). Comprar cañones para el astillero conquistado usa el botón que ya existe (`buyFortGun`), pero no lo medí en un puerto conquistado. Y el valor de los cascos hundidos —la parte de tu frase "los astilleros se quedan con el valor del casco de los barcos que hunde"— no está: hoy el precio de reparación sale del casco del propio astillero, no de lo que hundió.

L8 (S241: la puerta que el jugador volvió a encontrar abierta). Reportó (verbatim): "el combate del astillero todavia hay que mejorarlo, puedo entrar en el astillero aunque todavia no se haya rendido, no deberia poder entrar hasta que el astillero se rinda".

Mapeado antes de tocar nada, porque el cierre de S226 se había medido **sólo** en el ancla. Hay cuatro caminos al astillero y sólo uno preguntaba de quién era:

| camino | guarda que tenía |
| --- | --- |
| ancla en el mar (`sea.js:1875`) | `yardIsOurs`: dueño **y** fuerte. Cerrada. |
| llegada por cercanía (`sea.js:959`) | `portClosed(fortCombat)` **sólo el fuerte**. Abierta. |
| pantalla por hash y recarga (`app.js:3469`) | `yardHeldByEnemy()` → `yardPortClosed` **sólo el fuerte**. Abierta. |
| selector del panel (`app.js:1534`) | la lista se filtra por dueño. Cerrada. |

El diagnóstico es el mismo en las dos abiertas: **S226 preguntaba el mapa y S230-B preguntaba el fuerte**, y cada pantalla hacía su mitad. Un astillero enemigo que nadie combatió todavía es del enemigo *y* sigue `fighting`, así que pasaba las dos mitades por separado y ninguna lo cerraba. `yardIsUsable` existía en el modelo desde S215-A y **no la llamaba nadie**.

Lo que hice: `yardEnterable(yards, yardId)` en `src/model/yards.js` — dueño **y** puerto abierto, con el modo sin mapa abierto como siempre (S241-C) — y las dos pantallas la consultan, así que ya no pueden discrepar. Atracar sigue permitido (S241-D): la capitana se amarra, la tienda no abre.

Medido en el navegador con `scripts/smoke-yard-gate.mjs`, y el mismo smoke **contra `HEAD`** reproduce el defecto del jugador palabra por palabra:

```
contra HEAD:  arriving at an enemy yard whose garrison still fights opened her shop
              the shipyard screen opened a yard in enemy hands from a typed hash
con el fix:   smoke-yard-gate: ok
```

El smoke mide cuatro cosas: el astillero enemigo sin combatir está cerrado en el mar y en la pantalla; la capitana se amarra igual; el astillero ya tomado abre; y el puerto propio abre. `npm test` 1361/1361, con 4 tests nuevos en `test/yards-map.test.js`.

Lo que **no** está y sigue abierto (lo pidió el jugador en el mismo mensaje, va aparte): el astillero no tiene dónde comprar artilleros ni soldados. Hoy `fort.crew` se crea con `FORT.gunners`/`FORT.soldiers` y ninguna ruta lo sube nunca; sólo baja por bajas. `crewHirePrice` ya existe y el precio de contratación está en `CREW_ROLES`, así que el panel es trabajo nuevo, no un hueco de la regla.
