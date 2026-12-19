# El casco inmortal junto al astillero

Rama `map`. Un barco que no se puede hundir: cuando la flota entera se va al fondo, queda un casco
al lado del astillero que no se mueve, y los enemigos le disparan sin hundirlo.

## Specs

S347. **Un casco que nadie manda no está en la lucha, así que nadie le dispara.** El mar se escribe
sobre un `world.ship`, así que un mar sin nadie a flote necesita un casco que haga de jugador (S207):
con la flota vacía es el de reemplazo, aparcado junto al astillero, y `state.playerCombat` es `null`
a propósito, porque mirar no es pelear. El turno hostil tiene que respetar eso: el reenvío al casco
del mar sólo vale si su combatiente sigue `fighting`. Un combatiente hundido o rendido está fuera de
la lucha por la misma razón por la que `alliedTargets` lo saltea. Si no hay a quién disparar, el
velero navega su agua y no dispara.

## Tasks

- [x] T1 — S347: la regla en el reenvío de `stepHostileSails`, con `test/sea-combat-watcher.test.js`
  (4 tests, RED observado). Ruta: inline.

## Log

L1 (pedido, verbatim): "cuando me hunden todos los barcos, queda uno al lado del astillero, que no se
mueve, y los enemigos le disparan pero no se hunde"

L2 (el defecto, medido). Con la flota vacía, `watcherStand` (`src/model/fleet.js:314-327`) devuelve
`{ watcher: true, ship: hullFallback }`, `state.playerCombat` queda en `null`
(`src/ui/sea.js:5721`), y el casco se dibuja en `x:210, y:70` (`src/model/world.js:712-714`), a
221 m del puerto: fuera del amarre, dentro de la zona segura de 300 m y a tiro de cualquier vela que
ronde el anillo.

`processCombat` sólo se corta con `state.gameOver` (`src/ui/sea.js:4177-4178`); el guardián del
mirón está después de la pintura (`:4286`), así que el turno hostil corre igual. `alliedHulls()`
queda vacío, `closestTarget` devuelve `null`, y el reenvío
`const aimedAt = nearest ?? (ship ? { id: ship.id, ...ship, combat: combatant } : null)` armaba un
blanco con `combat: null`. Después, `if (aimedAt.combat)` se salteaba `applyDamage` y el evento `hit`
se empujaba igual: la pantalla pintaba impactos que no costaban nada. Eso es exactamente lo que el
jugador vio.

L3 (el arreglo). El reenvío ahora exige `combatant?.status === "fighting"`. Verificación: `npm test`
**1741/0** (4 tests nuevos). RED observado antes del arreglo: los dos primeros tests del archivo
nuevo fallaban con los eventos `hit` sobre `watcher-hull` y sobre una capitana con combatiente
`status: "sunk"`. Sabotaje comprobado: quitar la condición del reenvío devuelve los mismos fallos.
`smoke-sea` sin errores.
