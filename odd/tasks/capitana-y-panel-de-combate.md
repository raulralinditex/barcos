# La capitana se distingue, y el panel de combate siempre está (S324-S327)

Pedido: "la capitana vamos a hacer que se identifique facilmente" y "el panel de combate se va a ver
siempre, pero si no hay combate esta minimizado, aunque se puede agrandar manualmente".

## Specs

S324. **La capitana lleva un aro dorado que respira.** El casco que el jugador timonea se dibuja con
un aro del color de su bandera (`#e0a815`) alrededor, con una respiración lenta de opacidad. Ningún
otro casco lo lleva: es lo que distingue su nave de una escolta del mismo tipo.

S325. **La marca es sólo de la capitana activa.** Las otras capitanas de la flota no la llevan: el aro
dice "esta la timoneás vos", no "esta es tuya".

S326. **El panel de combate está siempre.** No se oculta cuando no hay pelea: se pliega. Sin combate
arranca plegado; con combate, desplegado.

S327. **El jugador manda sobre el plegado.** Si el jugador lo despliega a mano sin combate, se queda
desplegado. La pelea lo despliega sola, y al terminar vuelve a la elección del jugador, no a un estado
inventado por la pantalla.

## Tasks

- [x] T1 — S324, S325: el aro dorado con respiración en `drawPlayerShip`. Ruta: inline.
- [x] T2 — S326, S327: el panel de duelo pasa de oculto a plegado, con la elección del jugador
  respetada. Ruta: inline.
- [ ] T3 — verificación: `npm test`, `smoke-duel-panel`, `smoke-sea-panels` y una mirada en navegador.
  Ruta: inline.

## Log

L1 (pedido, verbatim): "cambios cosmeticos, la capitana vamos a hacer que se identifique facilmente" y
"ademas el panel de combate se va a ver siempre, pero si no hay combate esta minimizado, aunque se
puede agrandar manualmente".

L2 (decisiones del jugador, verbatim): "Aro dorado que respira" para la marca; "Sólo la capitana
activa" para el alcance.

L3 (estado medido antes de tocar). `drawPlayerShip` (`src/ui/sea.js:2872`) dibuja la capitana con el
mismo atlas y la misma forma que `drawEscortShip` (`:2926`): sólo la distingue una bandera pequeña
(`drawFlag`, `:26` px). Existe un parámetro `ring` en `drawHullShape` (`:1978`) con animación por
`now`, usado sólo para el minimapa y el otro capitán, así que el gancho ya está.

El panel de duelo (`sea.html:48`, `#duel-panel`) se OCULTA con `is-hidden` cuando no hay combate
(`duel-panel-view.js:71`). El sistema de paneles flotantes ya tiene `foldPanel`
(`src/model/sea-panels.js:174`) y guarda su disposición en `barcos:sea-layout:v1`, así que el plegado
existe: lo que falta es usarlo para el duelo y respetar la elección del jugador.

L4 (T1 y T2 hechas). El aro: `drawPlayerShip` pinta un círculo dorado (`rgba(224,168,21,...)`) de radio
`len * 0.62` con respiración `sin(performance.now() / 620)`. Es el color de la bandera y del bolso, y el
mismo patrón que ya usaba el otro capitán (`#8fd0ff`, `sin(now/420)`), así que no hay un lenguaje
visual nuevo. Sólo la capitana activa lo lleva (S325).

El panel: `duel-panel-view.js` ya no oculta con `is-hidden`; llama a `onFight(engaged)` y la pantalla
decide el plegado. `seaPanels.duelByPlayer` marca que el jugador tomó el control con el botón de
plegar, y desde ahí la pelea no se lo pisa (S327). Sin pelea se pliega; con pelea se despliega.

Tres aserciones de `test/duel-panel-view.test.js` fijaban la regla vieja (`is-hidden` sin enemigos).
El jugador autorizó explícitamente actualizarlas a la regla nueva; siguen midiendo lo que ve el
jugador, ahora como «visible y plegado» en vez de «oculto».

Verificación: `npm test` **1645 pass / 0 fail**.
