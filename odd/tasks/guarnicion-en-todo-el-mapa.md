# La guarnición repone en todo el mapa, y respeta su reloj (S275-S276)

Reporte del jugador, con la partida en curso. Cierra el defecto que hacía que solo una zona del
mapa repusiera sus velas.

## Specs

S275. **Cada astillero enemigo repone sus velas, esté donde esté la capitana.** Una zona con al
menos un astillero enemigo repone sus pérdidas con su propio reloj, navegue el jugador por ella o
no. Pedido (verbatim): "estoy jugando en modo conquista, he matado las naves enemigas y estas no
se reponen aunque los tres astilleros siguen en pie". Es lo que ya decía S222 (verbatim, en
`garrison.js`): "cada astillero enemigo, crea un numero configurable de barcos", sin condición de
dónde esté la capitana.

S276. **El reloj de una zona sobrevive al guardado.** Los segundos que faltan para la próxima
reposición viajan en el guardado del mar, así que un autoguardado no adelanta la reposición ni la
atrasa. Sin esto, S222-C —"se reponen despues de un tiempo de delay configurable"— no se cumplía:
el reloj se perdía en cada autoguardado y la zona reponía la escuadra entera al instante.

## Tasks

- T1 — S275, S276: la reposición por zona en `src/model/world.js`, el reloj en
  `serializeWorld`/`deserializeWorld`, y `test/garrison-replacement.test.js`. Ruta: inline.
  Commit: pendiente.

## Log

L1 (verbatim): "estoy jugando en modo conquista, he matado las naves enemigas y estas no se
reporen aunque los tres astilleros siguen en pie".

L2 (medido antes de tocar nada). Con el modelo, la semilla de conquista y el camino real del
guardado: maté todas las velas enemigas de las tres zonas, marqué sus ids como derrotados e hice
el ida y vuelta de `serializeWorld`/`deserializeWorld`, que es lo que hace el autoguardado cada
3 s. A los 600 s de juego:

```
t=600s costera=3 abierto=0 abismo=0  clock: {"costera":0}
```

Las tres zonas tenían productor (`caleta-de-sal` en costera, `rada-del-mediodia` en abierto,
`fondeadero-del-fin` en abismo) y los tres astilleros seguían enemigos. Sin el ida y vuelta la
zona de la capitana repone a los 90 s; con él, repone al instante y las otras dos nunca.

Dos causas, las dos en `src/model/world.js`:
1. `:1007` elige **una** zona (`zoneAtRadius` sobre la capitana) y tanto la reposición como el
   avance del reloj (`:1150`) se hacen solo para ella. Las otras zonas del mapa nunca reciben un
   tick.
2. `garrisonClock` no viaja en el guardado, así que `fresh` (`:1024`) da `true` en cada relectura
   y la zona de la capitana repone la escuadra entera en vez de esperar su delay.
