# Dos cascos no ocupan el mismo sitio (S283-S288)

Feature nueva. Los cascos dejan de poder superponerse: cuando dos se solapan, se separan. Rama
`design`.

## Specs

S283. **Dos cascos no pueden ocupar el mismo punto del agua.** Pedido (verbatim): "vamos a hacer
ahora que no puedan dos barcos estar en la misma posicion, los dibujos de los barcos no se pueden
superponer". Decisión del jugador sobre el alcance (verbatim, elegida entre tres opciones):
"Colisión real en el movimiento" — no es solo un retoque de dibujo, el movimiento respeta al otro.

S284. **El radio de cada casco es su eslora real, multiplicada por un factor configurable.** Decisión
del jugador (verbatim, elegida entre tres): "Intermedio y configurable". El factor vive en la pantalla
de configuración, como las demás constantes ajustables (S33/S220), y su valor por defecto es **1,0**:
el radio es la eslora del casco.

S285. **La formación sigue cabiendo.** Medido: las escoltas se colocan a 120 m de la capitana y las
columnas a 95 m entre sí (`ESCORT.stationM`, `ESCORT.columnM`). Con radio = eslora, todos los cascos
del catálogo caben salvo el `gran-buque-real` (55 m ⇒ 110 m entre dos, contra 95 m de separación de
columnas). El factor configurable es la salida: el jugador puede bajarlo si una escuadra de colosos
se pelea consigo misma. **No se cambia la formación**: el jugador eligió la colisión, no rediseñar la
escuadra.

S286. **Separar no es frenar.** Un casco que se solapa con otro se aparta del otro; no pierde el
rumbo ni la velocidad que traía. Empujar en vez de frenar es lo que evita que la escuadra se atasque
en una esquina y que el jugador sienta que el timón dejó de responder.

S287. **El pecio, el doblón y el astillero no son cascos.** Solo se separan cascos con posición y
tamaño: un pecio, un doblón y un astillero no empujan a nadie.

S288. **Lo que ya funciona no cambia de comportamiento para un solo casco.** Un casco solo en el
agua navega exactamente como antes: la separación solo actúa cuando hay otro casco lo bastante cerca.
Sin esto, la feature le cobraría a cada barco una regla que no usa.

## Tasks

- T1 — S283, S284, S287, S288: `src/model/collision.js` (radio de un casco desde su eslora y el
  factor, y la separación de una lista de cascos) + `test/collision.test.js`. Ruta: inline.
  Commit: pendiente.
- T2 — S285: el factor en `src/model/settings.js` y su control en la pantalla. Ruta: inline.
  Commit: pendiente.
- T3 — S283, S286: la separación aplicada en el bucle del mar, después de mover a todos. Ruta:
  inline. Commit: pendiente.
- T4 — S288: el smoke que mide que dos cascos no se solapan y que uno solo navega igual. Ruta:
  inline. Commit: pendiente.

## Log

L1 (pedido, verbatim): "vamos a hacer ahora que no puedan dos barcos estar en la misma posicion, los
dibujos de los barcos no se pueden superponer".

L2 (decisiones, verbatim). Alcance: "Colisión real en el movimiento". Radio: "Intermedio y
configurable".

L3 (estado medido antes de tocar nada). **No existe ninguna colisión en el código**: ni `stepHull`
(`src/model/world.js:531`), ni `stepEscort` (`src/model/formation.js:255`), ni `aiStep`
(`src/model/combat.js:837`) saben que hay otros cascos.

Geometría medida: el mar se dibuja a **0,4 px por metro** (`src/ui/sea.js:226`), y `shipDrawSize`
(`src/model/sea-hud.js:100`) da entre 49×18 px (barca de 12 m) y 105×39 px (gran buque de 55 m). O
sea que **el dibujo está muy agrandado**: un gran buque ocupa 262 m de agua aunque su casco mida 55 m.
Por eso el radio no puede ser el del dibujo: a 262 m no se puede abordar ni navegar en línea cerrada.

La formación, medida: `stationM` 120, `columnM` 95, `stationToleranceM` 18
(`src/model/formation.js:16-26`). Con radio = eslora, dos cascos del mismo tamaño necesitan 2×eslora:
la barca 24 m, la zabra 52 m, el galeón pequeño 60 m y el gran buque 110 m. Los tres primeros caben
en los 95 m de separación de columnas; el gran buque no. Ese es el motivo de que el factor sea
configurable.

L4 (verificación). `test/collision.test.js` (9 tests) y `scripts/smoke-collision.mjs` (nuevo, 5 casos).
`npm test` **1489 pass / 0 fail**. Medido en el navegador real: dos gran buque sembrados en el mismo
punto quedan a **110 m** — exactamente el mínimo, 2 × 55 m de eslora — y un capitán solo no se mueve
ni un metro. El smoke se verificó al revés también: apagando la llamada a `separateEveryHull`, los
dos cascos quedan a **0 m** y el smoke falla, así que prueba lo que dice.

**`smoke-formation` sigue rojo, y ya lo estaba**: verificado con `git stash push -u` sobre la base
limpia, falla idénticamente sin la colisión («the captain did not get under way (0)»). No es una
regresión de esta ficha. Su fixture escribe `world.ship` sin `hullId`, que es el mismo patrón de
fixture podrido de S279.

L5 (el jugador reportó que no se veía nada, y tenía razón). Pedido (verbatim): "no veo que funcione
las colisiones". **La regla funcionaba; el número era el equivocado.**

Medido: con el factor en 1,0 el radio era la eslora real, así que dos zabras se separaban a 52 m.
Pero el mar se dibuja a 0,4 px/m y el dibujo de una zabra son 73 px, o sea **183 m de agua**: los
dibujos seguían metidos 131 m uno dentro del otro. La colisión separaba los cascos y la pantalla no
cambiaba, que es exactamente lo que el jugador vio.

Decisión del jugador (verbatim, entre tres opciones): "Factor alto y formación como está". El factor
pasa a **3,5**: dos zabras quedan a 182 m y sus dibujos apenas se tocan. Medido en el navegador con
una escuadra de tres zabras: 182, 196 y 229 m entre pares, todos por encima de los 183 m del dibujo.

La consecuencia, aceptada: la formación pone las escoltas a 120 m y las columnas a 95 m, así que una
escuadra de zabras es más ancha que sus estaciones y la línea se empuja a sí misma. Se eligió así
porque el pedido era que los dibujos no se superpongan, y la formación no se toca.

El rango del campo subió a 0..6 para que el valor por defecto (3,5) quepa en su propia escala.

L6 (S290: `smoke-formation`, el último rojo). Estaba rojo desde antes de S283, verificado con
`git stash`. Eran **tres defectos del test**, no del juego:

1. **La capitana estaba amarrada.** `toRuntimeShip` deja `yardId` sin definir y eso se lee como
   MOORED, así que el mar abría en modo espectador: sin timón, el capitán nunca zarpaba y todas las
   lecturas daban cero. Es la misma trampa que S279 arregló en cuatro smokes.
2. **El `world.ship` no llevaba `id`/`hullId`/`crew`/`batteries`**, y el mar arma el combatiente de la
   capitana desde ese registro: iba sin cañones, y la escolta no participaba del combate.
3. **El bloque del astillero afirmaba un estado que la pantalla ya no tiene.** Esperaba tres casillas
   y hacía clic en la de la escolta. Medido: la sala de flota solo lista los cascos que el puerto
   puede mandar a la mar, así que una capitana y una escolta que ya zarparon no tienen fila — el
   clic esperaba 30 s y reventaba con timeout en vez de fallar con un mensaje.

Con los tres corregidos: `SMOKE OK: the marked hulls sail in formation, fight, and can be lost`.
