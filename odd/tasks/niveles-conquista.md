Niveles en conquista: al ganar un mar, volvés al astillero y el mapa se reinicia con más dificultad.

Un mar conquistado no se termina: vuelve el mapa a su punto de partida, con más astilleros enemigos, más buques por astillero y más barcos sueltos. La flota, la bolsa y los mercados se conservan.

## Specs

S296. **Ganar un mar lleva al siguiente nivel de conquista.** Pedido (verbatim): "vamos a implementar los nivelos en el modo conquista, una vez que conquistas un mar, en el dialogo de victoria se dice que vuelves al astillero, y se resetea el mar con mayor dificultad, esa dificultad sera configurable en incremento de astilleros enemigos, incremento de buques enemigos por astilleros y incremento de barcos independientes".

- **S296-A, el nivel vive en el mundo.** Cada mar de conquista lleva su número de nivel (`conquestLevel`, empieza en 1). Se guarda y se recarga con el mundo, y un guardado viejo sin el campo abre en nivel 1.
- **S296-B, la dificultad es una función pura del nivel.** Un solo lugar dice cuántos astilleros, cuántos buques por astillero y cuántos sueltos tiene un nivel. Nivel 1 es exactamente el mapa actual.
- **S296-C, la dificultad crece por tres ajustes configurables.** Son incrementos por nivel por encima del nivel 1: astilleros enemigos nuevos, buques por astillero enemigo y barcos independientes (S297).

S297. **Los tres incrementos son ajustes del grupo Conquista.** Decisión del jugador, en la misma frase de S296: "esa dificultad sera configurable en incremento de astilleros enemigos, incremento de buques enemigos por astilleros y incremento de barcos independientes".

- **S297-A, `levelYards`: astilleros enemigos nuevos por nivel.** Cada nivel por encima del 1 suma este número de astilleros, todos enemigos. Por defecto 1.
- **S297-B, `levelShips`: buques por astillero enemigo, por nivel.** Se suma a "Barcos por astillero enemigo" (`ships`) en cada nivel. Por defecto 1.
- **S297-C, `levelCorsairs`: barcos independientes por nivel.** Se suma a "Barcos sueltos al empezar" (`corsairs`) en cada nivel. Por defecto 1.
- **S297-D, cero es un valor legal.** Con los tres en cero, cada nivel es igual al primero: el ajuste apaga la dificultad sin romper el juego.

S298. **El mapa crece con astilleros nuevos del catálogo.** Decisión del jugador: "Ampliar el catálogo (Recomendada)". El catálogo tiene seis astilleros y el mapa de nivel 1 ya usa los seis, así que los enemigos nuevos necesitan puertos nuevos.

- **S298-A, seis astilleros nuevos al final del catálogo.** Van después de los seis actuales, para que el mapa de nivel 1 no cambie. El último del catálogo sigue siendo de abismo (`test/shipyard-zones.test.js`). Cada uno tiene nombre propio en es y en, posición propia, zona por distancia, y un mercado de al menos siete mercancías distinto de los demás.
- **S298-B, el tope es el catálogo.** Con doce astilleros el mapa deja de crecer; a partir de ahí sólo suben los buques y los sueltos. Se dice así en la especificación, no se oculta.
- **S298-C, los astilleros nuevos también aparecen en batalla por nivel.** Es consecuencia de haberlos puesto en el catálogo y el jugador la aceptó al elegir la opción. Batalla por nivel sigue usando sus propias reglas.

S299. **Volver al astillero reinicia el mar, y conserva lo del jugador.** Pedido (verbatim): "tus barcos se conservan".

- **S299-A, el mar se reinicia.** El mapa vuelve a su reparto de partida (un puerto tuyo, los neutrales, el resto enemigo), con la dificultad del nivel siguiente. Las velas, los pecios y las guarniciones del mar anterior se van.
- **S299-B, la flota, la bolsa, los mercados y la batería del puerto de casa se conservan.** Lo que el jugador compró o ganó no es del mapa.
- **S299-C, un barco amarrado en un puerto que ya no es tuyo vuelve a tu puerto de casa.** Sin esto, la flota quedaría atracada en un astillero enemigo del mapa nuevo.
- **S299-D, el botón "Volver al astillero" es el que reinicia.** Antes sólo guardaba. "Jugar otra conquista" no cambia: borra la partida y empieza en nivel 1.

S300. **En el mar sólo existen los astilleros del mapa.** Con doce en el catálogo, un astillero que no es del mapa de la conquista no se dibuja, no se puede elegir como destino y no tiene mercado en el mar.

S301. **El diálogo de victoria dice qué pasa y en qué nivel vas.** Pedido (verbatim): "en el dialogo de victoria se dice que vuelves al astillero".

- **S301-A, el texto dice que volvés al astillero y que el mar se reinicia.** Incluye el nivel siguiente, los astilleros enemigos y los buques por astillero.
- **S301-B, el chip del astillero muestra el nivel de la conquista** además de los astilleros tomados.

## Tasks

- [x] T1 — S296-A/B, S297-D: el nivel del mundo y la función pura de dificultad (`plan`) en `src/model/modes/conquest.js`, con `startingOwnership` y `seed` leyendo el plan, y `corsairs` por nivel. Tests nuevos en `test/conquest-levels.test.js`. Ruta: writer.
- [x] T2 — S297-A/B/C: los tres ajustes en `src/model/settings.js` (bloque `CONQUEST`, `SETTINGS_FIELDS`) con sus textos es/en, y la dotación por astillero leída por nivel (`garrisonSettings`). Ruta: writer.
- [x] T3 — S298-A/B: seis astilleros nuevos en `src/data/naval-data.js`, su zona en `ZONE_OF_YARD` (`src/model/garrison.js`), sus nombres es/en. Ruta: writer.
- [x] T4 — S299-A/B/C/D: `createWorld` con nivel, reinicio al volver (`victoryBack` en `src/ui/sea.js`), serialización de `conquestLevel`, barcos amarrados devueltos a casa. Ruta: inline.
- [x] T5 — S300: los astilleros fuera del mapa no se dibujan ni se eligen en el mar de conquista. Ruta: inline.
- [x] T6 — S301: texto del diálogo de victoria y chip con el nivel, es/en. Ruta: inline.
- [x] T7 — verificación: `npm test` completo, y el smoke de victoria (`scripts/smoke-victory.mjs`) extendido al reinicio. Ruta: inline.

## Log

L1 (pedido, verbatim): "vamos a implementar los nivelos en el modo conquista, una vez que conquistas un mar, en el dialogo de victoria se dice que vuelves al astillero, y se resetea el mar con mayor dificultad, esa dificultad sera configurable en incremento de astilleros enemigos, incremento de buques enemigos por astilleros y incremento de barcos independientes". Seguido de: "tus barcos se conservan".

L2 (decisión del jugador, verbatim): "Ampliar el catálogo (Recomendada)", para los astilleros nuevos.

L3 (evidencia del estado actual, antes de tocar nada). El catálogo `SHIPYARDS` tiene seis astilleros (`src/data/naval-data.js:1014`) y el mapa de conquista de nivel 1 los usa todos (`startingOwnership`, `src/model/modes/conquest.js:104`). El mar dibuja todo el catálogo (`src/ui/sea.js:1632`, `:3025`), así que ampliarlo sin filtrar mostraría puertos que no son del mapa. La victoria ya existe (`conquestDecided`, S260) y "Volver al astillero" sólo guarda (`src/ui/sea.js:4603`); no reinicia nada. La línea base de `npm test` es 1522/1522.

L4 (suposiciones que tomo y que el jugador puede corregir). Reinicio del mapa, no de la partida. Los incrementos por defecto son 1, 1 y 1. "Jugar otra conquista" sigue borrando todo.

L5 (un defecto mío que el test encontró). `returnHomeFleet` devolvía a casa los cascos amarrados y dejaba
intactos los que estaban en el mar. Un casco en el mar conserva `stationYardId` (el muelle del que zarpó), y
si ese muelle ya no es del jugador, el próximo arranque lo ancla en puerto ajeno. El test
"S299-C: a station left at a foreign quay is cleared" lo midió: `'cala-del-abismo' !== null`. Ahora la
estación ajena se limpia siempre, esté el casco amarrado o en el mar.

L6 (una prueba existente que no se toca). `progress()` del modo conquista está fijada por
`test/conquest-mode.test.js:83` con `deepEqual` a `{ level, done, target }`. Mi primer intento agregó
`conquestLevel` ahí y la rompió. Revertí el cambio y expuse el nivel por separado (`conquestLevelOf`), que
es lo que lee el chip. La prueba existente describe comportamiento válido y no se editó.

L7 (dos smokes, con permiso explícito del jugador). `smoke-victory.mjs` afirmaba que el mapa conquistado
sobrevive a "Volver al astillero" (S261-B) y que el diálogo dice "puertos del mapa". Las dos reglas cambian
en S299-A y S301-A, así que se actualizaron a: el mar vuelve a nivel 2 con solo el puerto de casa, y el
diálogo nombra el nivel. `smoke-tabs.mjs` esperaba 25 tarjetas de ajustes y hay 26 desde HEAD: falla
preexistente, y el jugador aprobó corregir la cuenta a 26.

L8 (S300 verificado en el navegador). `scripts/smoke-conquest-map.mjs` (nuevo, 3 casos): un astillero del
mapa responde al puntero, uno fuera del mapa no, y batalla por nivel conserva todos. El caso se mide por el
cursor del canvas, que es lo que el jugador ve. RED medido quitando el filtro de `yardAtPointer`: el caso 2
falla con `cursor reads "pointer"`; restaurado, pasa. Un primer intento del smoke recargaba la misma página
y el guardado del mar al salir pisaba el registro inyectado; ahora cada caso abre su propia página.

L9 (verificación final observada). `npm test` **1559 pass / 0 fail**. Smokes en OK: `smoke-victory`,
`smoke-conquest-map`, `smoke-anchor-yard`, `smoke-go-to-sea`, `smoke-gameover-return`, `smoke-levels`,
`smoke-fog`, `smoke-tabs`, `smoke-fort-owner`.

L10 (forma de entrega, para cuando se publique). La rama `design` está 353 commits por delante de
`origin/main` y acumula ~80k líneas autoradas: la feature de niveles de conquista es un slice pequeño dentro
de esa rama, no la rama entera. El primer commit de la feature es `e1e1e8f` (nivel y dificultad); los
siguientes van encima. Decidir si esto se publica como PR propio, como parte de la rama `design` o como
rama nueva recortada queda para el jugador: no se publica ni se empuja nada desde acá.

L11 (reporte del jugador, verbatim): "jugando en modo conquista, cuando le doy a volver al astillero para
seguir en el nivel 2, mis barcos desaparecen, ademas la victoria es cuando conquisto los astilleros enemigos,
ademas los astilleros enemigos no producen barcos, solo aparecen los barcos independientes del principio".

Reproducido en el navegador antes de tocar nada. **Un solo defecto, con un síntoma claro y dos que no lo
eran.**

- **Los barcos desaparecen (defecto mío, S299-C).** `returnHomeFleet` dejaba en el mar los cascos con
  `yardId: null` "porque navegaban", y el mundo nuevo nace con la capitana en `x:210, y:70` —agua abierta,
  fuera del anillo del puerto de casa—. El mar guarda esa posición, y al abrir el astillero
  `reconcileCaptainPosition` (S196) deduce el amarre de la posición: agua abierta ⇒ `yardId: null`. El
  astillero lista sólo los cascos amarrados al muelle que muestra (`localFleet`, S192-A), así que la flota
  salía vacía. Medido: `panelHulls: 1` antes, `2` después. El viaje terminó: ahora **todo** casco vuelve a
  casa, y la capitana nace sobre el muelle de su puerto, para que los dos registros coincidan.
- **La victoria: no era un defecto.** El jugador aclaró que quiere las dos condiciones (verbatim: eligió
  "Astilleros y además el agua limpia"). La regla no cambió.
- **Los astilleros "no producen": no era un defecto.** Medido en el modelo: el nivel 2 siembra 16 velas de
  guarnición y 5 sueltas, y al hundirlas cada zona repone una cada 90 s (`{costera:1, abierto:1, abismo:1}`
  a los 95 s, 4 por zona a los 400 s). Lo que el jugador veía como "sólo los independientes" era la
  primera tanda: las cinco sueltas nacen cerca y las 16 de guarnición están repartidas por tres zonas, dos
  de ellas a más de 2500 m.

`npm test` **1560 pass / 0 fail** (9 en `test/conquest-next.test.js`, uno nuevo: el mundo nuevo abre con la
escuadra amarrada en casa y la capitana sobre el muelle). `scripts/smoke-victory.mjs` en OK.
