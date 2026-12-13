# El astillero en el minimapa con su estado (S303-S305)

Cierra el pendiente "El astillero no se ve en el minimapa con su estado" (`pendientes.md:35`) y el
punto abierto de S74/L33 (`escala-y-configuracion.md:172`).

## Specs

S303. **La barra de guarnición del minimapa pertenece a SU astillero.** Con mapa (`state.yards`), cada
astillero en juego lee su propio registro `state.yards.forts[yard.id]`; nunca el astillero activo
(`state.fortCombat`). Sin mapa (el modo de siempre, un solo astillero), el puerto de casa sigue
leyendo `state.fortCombat`, como antes.

S304. **La barra mide lo que le queda de su dotación inicial.** Largo = `fort.condition.crew` (0 a 100)
de ese astillero. 100 es la barra entera; una guarnición desgastada se ve más corta. Un astillero sin
registro de fuerte no dibuja barra, porque el mapa no sabe nada de él.

S305. **La barra aparece sólo cuando hay pelea que contar.** Se dibuja si el puerto está tomado por el
enemigo (`fortHeldByEnemy`) o si su guarnición ya está desgastada (`condition.crew < 100`). Un puerto
intacto muestra sólo el aro de su color, como decía S123 ("En pie: la marca es el color del puerto y
no hay barra").

## Tasks

- [x] T1 — S304, S305: `fortGarrisonShare(fort)` y `fortShowsBar(fort)` en `src/model/fort.js`,
  puras, con `test/fort-map-bar.test.js` (RED primero). Ruta: inline.
- [x] T2 — S303: `drawMinimap` lee el registro del astillero y no `state.fortCombat`; el respaldo del
  modo de siempre queda para el puerto de casa. Ruta: inline.
- [x] T3 — S303-S305: `scripts/smoke-minimap-fort.mjs` al día con la paleta de S254, más los casos del
  puerto enemigo sitiado y del puerto tomado. Ruta: inline.
- [x] T4 — verificación: `npm test` completo, el smoke nuevo y los smokes del mar. Ruta: inline.

## Log

L1 (pedido, verbatim). El jugador eligió entre lo abierto de `pendientes.md`:
"El astillero en el minimapa con su estado".

L2 (decisiones del jugador, verbatim): "Porcentaje de su dotación (recomendada)" para la métrica de la
barra; "Arreglar el smoke (recomendada)" para `smoke-minimap-fort.mjs`.

L3 (causa medida antes de tocar nada). `drawMinimap` (`src/ui/sea.js:3060`) decide la barra así:
`const held = yard.home && state.fortCombat && fortHeldByEnemy(state.fortCombat);`. La puerta es
`yard.home` pero el dato leído es `state.fortCombat`, que es **el astillero activo**, no el de casa:
`activeYardId()` (`sea.js:708`) devuelve primero el fuerte tomado, después el puerto donde está
amarrada la capitana, después el enemigo a tiro de cañón, y sólo al final `playerYards(...)[0]`.
Consecuencia: mientras se asedia un puerto enemigo, la barra de guarnición se pintaba sobre el
astillero de casa, y el puerto que se estaba cayendo no mostraba nada.

Lo que ya existía y sirve: `state.yards.forts[yardId]` es el registro por astillero y viaja en el
guardado (`src/model/world.js:1633`), `fortOf` (`yards.js:162`) lo construye para cualquier astillero
que no sea del jugador, y `fortGarrison(fort)` (`fort.js:168`) lee `fort.crew`. Lo que no servía:
`fortOccupierCondition` (`fort.js:470`) devuelve 100 salvo que el puerto ya esté tomado, porque mide la
ocupación y no el desgaste de un fuerte enemigo en pelea; ese desgaste vive en `fort.condition.crew`
(porcentaje de la dotación inicial, `createFortCombatant`, `fort.js:278`).

`scripts/smoke-minimap-fort.mjs` estaba **rojo** medido (`node scripts/smoke-minimap-fort.mjs`):
esperaba `169,149,95` en `:112` y el código pinta `46,139,87`. Quedó viejo cuando S254 cambió la
paleta a `yardOwnerColour` (`src/model/yard-colour.js:22`).

L4 (suposición mía que el jugador puede corregir). La barra aparece sólo cuando hay algo que contar:
puerto tomado o guarnición ya desgastada. Un puerto enemigo intacto muestra el aro y ninguna barra,
que es la letra de S123 y evita llenar de barras un minimapa de 170 px con hasta doce astilleros.

L5 (otra suposición, sobre el modo de siempre). Sin mapa (`state.yards` nulo) no hay registros por
astillero, así que el puerto de casa conserva el respaldo a `state.fortCombat`: es el único astillero
que ese modo tiene, y ahí el dato viejo era correcto.

L6 (la regla que el smoke me corrigió). Mi primera `fortGarrisonShare` leía siempre
`condition.crew`. Está mal para un puerto tomado: ahí la pelea que queda son los OCUPANTES, y eso es
`fortOccupierCondition`, que es lo que S123 fijó ("la barra ... del ancho que le queda a los
ocupantes"). Ahora la función elige: tomado ⇒ ocupantes; en pie ⇒ `condition.crew`, el desgaste que
causan los cañones del jugador. El smoke viejo medía el caso tomado con 50 de 100 y mi primera
versión no se movía.

L7 (el smoke medía un píxel que nadie ve). El smoke original leía el color del aro en el centro exacto
del canvas. Medido en navegador, ahí está el **blanco de la flecha de la capitana** (`#ffffff`), que
se dibuja encima: el test sólo pasaba porque el fixture ponía a la capitana en (300, 0), fuera del
centro. Ahora la capitana se estaciona en (1200, 1200), lejos de los dos puertos, y el smoke lee el
aro en el centro del punto de cada astillero y la barra en la franja justo encima. Comprobado que
muerde: restaurado el código viejo, el smoke falla con «the bombarded enemy port shows her own bar:
0 px».

L8 (un rojo que no es mío). `scripts/smoke-yard-retake.mjs` falla con «S230: the seeded sea was
discarded (captain at 2185)». Medido con `git stash push -u` sobre mis cuatro archivos: falla
idénticamente sin mis cambios, así que es preexistente y no se toca (regla del proyecto).

L9 (verificación observada). `npm test` **1576 pass / 0 fail** (10 nuevos en
`test/fort-map-bar.test.js`). `scripts/smoke-minimap-fort.mjs` OK — «ours 0 px, sieged 30 px on her
own dot, taken 54 px, half 24 px». Sin regresión: `smoke-fort-combat`, `smoke-fort-garrison`,
`smoke-escort-hud`, `smoke-sea-panels`, `smoke-fort-owner`, `smoke-minimap-camera` en OK.
