# El censo de velas enemigas en conquista

El jugador cuenta los barcos que ve y cree que faltan. La cifra está bien; lo que falta es que el mar
la diga.

## Specs

S266. **En conquista el mar dice cuántas velas enemigas tiene a flote.** Reporte (verbatim): "si yo tengo en
conffiguracion 3 astilleros enemigos y 5 barcos por astillero mas 8 barcos independientes, cuando empiezo la
partida de conquista deberia haber 23 barcos enemigos en el mar, pero tengo muchos menos". Decisión del jugador
(verbatim): "1", sobre la propuesta "Sólo un censo visible: un contador en el HUD o en el minimapa que diga
'quedan 23 velas enemigas', para que puedas comprobar el número sin salir a buscarlas. No cambia la siembra".

- **S266-A, el número es el mar entero, no lo que entra en cuadro.** El censo cuenta todas las velas enemigas a
  flote, estén donde estén. Medido antes del cambio: de los 23 barcos, sólo **2** estaban a menos de 1.200 m de
  la capitana, 16 entre 1.200 y 3.200 m y 5 más allá; dos de las tres guarniciones nacen a más de 2.500 m del
  puerto. No faltaban barcos: faltaba la cifra.
- **S266-B, el censo y la victoria leen la misma agua.** Cuenta exactamente lo que cuenta `sailsAfloat`, así que
  no pueden discrepar: el jugador no puede leer "0 a flote" y seguir sin pantalla de victoria.
- **S266-C, el número viene con el reparto por zona.** "23" y "23 a tu alcance" no son el mismo hecho, así que
  el detalle dice cuántas velas hay en cada zona, con el nombre traducido de la zona.
- **S266-D, sólo lo muestra un modo con victoria propia.** La costa se juega por niveles y ahí un censo de
  hostiles sería un número sin regla detrás: la fila no aparece.

S267. **La siembra no se toca.** Decisión del jugador: eligió el censo y no el reparto, así que los 8
independientes siguen naciendo alrededor de la capitana y las tres guarniciones siguen naciendo en su agua. Esta
ficha no cambia cuántos barcos hay ni dónde.

## Tasks

- [x] T1 — S266-A/B/C: `sailCensus(world)` en el modo conquista, con sus tests. Ruta: inline.
- [x] T2 — S266-A/C: la fila del HUD, sus claves es/en y el cableado. Ruta: inline.
- [x] T3 — S266-D: la fila sólo en un modo con victoria propia. Ruta: inline.
- [x] T4 — verificación: `npm test` y un smoke de navegador del censo. Ruta: inline.

## Log

L1 (verbatim): "si yo tengo en conffiguracion 3 astilleros enemigos y 5 barcos por astillero mas 8 barcos
independientes, cuando empiezo la partida de conquista deberia haber 23 barcos enemigos en el mar, pero tengo
muchos menos"

L2 (verbatim): "1", eligiendo la propuesta del censo visible.

L3 (evidencia medida antes de tocar nada — la cifra era correcta). Recorrí el camino real del jugador en el
navegador: configurar 5 barcos por astillero y 8 independientes **por la pantalla de ajustes**, reiniciar desde
el astillero eligiendo conquista, y abrir el mar. Resultado:

```
total enemigos: 23   = 15 de guarnición + 8 independientes
costera: 13   abierto: 5   abismo: 5
astilleros enemigos: caleta-de-sal, rada-del-mediodia, fondeadero-del-fin
```

El modelo aislado da lo mismo (3 zonas × 5 = 15, más 8). Lo que fallaba era la LECTURA: medido desde la
capitana en el puerto, 2 velas a menos de 1.200 m, 16 entre 1.200 y 3.200 m, y 5 a más de 3.200 m. El mapa
tiene 5.200 m de radio y los astilleros enemigos están en (700,900), (-2200,1400) y (300,-3900).

L4 (un detalle del reparto que el jugador debe saber, y que no se cambió). Los 8 independientes se siembran
alrededor de la capitana, que empieza en aguas costeras, así que 13 de las 23 velas quedan en la costa. El
reparto real no es 5/5/5 + 8 repartidos. Se le ofreció cambiarlo y eligió el censo (S267).

L5 (verificación observada). `npm test` **1440 pass / 0 fail** (2 nuevos en `test/conquista-victoria.test.js`).
`scripts/smoke-census.mjs` (nuevo, 3 casos) en OK, y su RED medido apagando la fila en el cableado: falla con
"a conquest must show the census row". Regresión en verde: `smoke-tabs`, `smoke-go-to-sea`,
`smoke-inactive-captain`.
