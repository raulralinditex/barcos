# Arreglar `scripts/smoke-settings.mjs`, rojo desde antes

Un smoke de navegador que quedó desfasado de la pantalla que prueba. No es una regresión del juego:
medido con el cambio de la victoria de conquista revertido (`git stash`), falla igual.

## Specs

S263. **El smoke de ajustes vuelve a verde, y por la razón correcta.** Pedido del jugador (verbatim):
"si" a la propuesta de arreglar `smoke-settings.mjs`, que era "Actualizo el conteo de bloques (25,
con «Conquista» y «Niveles») y reviso los dos casos de viento que leen 0,00 kn".

- **S263-A, el conteo de bloques se corrige a lo que la pantalla muestra.** La pantalla tiene hoy
  **25** bloques y el smoke espera 23. Faltaban «Conquista» y «Niveles» en la cuenta. El número se
  corrige y el comentario dice por qué, como ya hace con «Reforma», «Niveles» y el bloque de
  hundimiento retirado. La aserción de que ningún grupo llega como clave cruda se conserva.
- **S263-B, los dos casos de viento vuelven a medir lo que dicen medir.** El smoke siembra un mar,
  navega 14 s con viento constante y compara la velocidad asentada con bonus del 20 % y del 200 %.
  Hoy lee **0,00 kn en los dos**, así que la aserción de que el 200 % supera en 1,4× al 20 % no
  prueba nada aunque pase. Hay que encontrar la causa medida y arreglarla.
- **S263-C, si la causa es del juego, el smoke no se toca.** Un smoke no se ablanda para pasar. Si
  el mar no obedece el bonus guardado, es un defecto del juego y se reporta con su evidencia; no se
  cambian los umbrales ni se saltea el caso.
- **S263-D, nada más cambia.** Ni el conteo de filas, ni las aserciones de recorte, de reset, de
  traducción, ni el resto de los smokes. La regla que el fichero prueba (la pantalla recorta lo que
  el jugador escribe y el mar navega con el valor guardado) sigue siendo la misma.

## Tasks

- [x] T1 — S263-B: medir por qué la velocidad asentada lee 0,00 kn en las dos corridas. Ruta: worker.
- [x] T2 — S263-A/B: corregir el conteo y lo que T1 haya medido. Ruta: worker.
- [x] T3 — verificación: el smoke en verde, y `npm test` sin cambios. Ruta: inline.

## Log

L1 (verbatim): "si", respondiendo a la propuesta de arreglar `smoke-settings.mjs`.

L2 (evidencia del estado actual). Medido antes de tocar: `node scripts/smoke-settings.mjs` falla con
tres renglones —
`expected twenty-three blocks, got Viento, El mar, …, Conquista, Niveles, Peligro` (25 bloques),
`the ship did not make way with a weak bonus (0.00 kn)` y
`the stored bonus is not reaching the sea: 20 % settled at 0.00 kn, 200 % at 0.00 kn`.
Los mismos tres, idénticos, con el árbol de la feature de victoria en `git stash`: es preexistente.

L3 (T1, la causa medida — y era el fixture, no el juego). La velocidad leía 0,00 kn porque **la
capitana sembrada estaba amarrada**. `toRuntimeShip` deja `yardId` **sin definir**, y `yardOf`
(`src/model/fleet.js:20-23`) lee un `yardId` ausente como el puerto de casa — una regla que existe
para los guardados viejos. Consecuencia: `watcherStand` (`fleet.js:262-275`) veía la capitanía
"moored", el mar entraba en modo *watcher*, y `readInput` (`src/ui/sea.js:1230-1233`) devuelve `{}`
cuando `state.watcher`. El mundo corría (el reloj avanzaba: `timeS` 1,0 → 16,0) y el casco no
hacía un nudo. Medido con una sonda temporal: con el fixture tal cual, `currentSpeedKn` 0,00 en
cuatro muestras; con `yardId: null`, 19,66 kn a los 15 s.

L4 (el arreglo). El fixture siembra ahora `{ ...runtime, yardId: null }`. El conteo de bloques pasa a
**25** con el comentario extendido (faltaban «Conquista» y «Peligro»). Ningún umbral se tocó: la
aserción de 1,4× sigue igual, y **el RED se volvió a medir** quitando el `yardId: null` — vuelve a
fallar con los dos renglones de 0,00 kn, así que el smoke caza el defecto de verdad.

L5 (verificación observada). `node scripts/smoke-settings.mjs` → **SMOKE OK**, con `weak`
**7,88 kn** y `strong` **19,67 kn**: el bonus guardado llega al mar y la diferencia supera el 1,4×
con holgura. `npm test` **1429 pass / 0 fail**, sin cambios. Ningún fichero del juego se tocó: la
causa era del fixture.

L6 (nota de proceso). El worker delegado se colgó 4 min tras un `bash` y no escribió nada, pero
dejó `scripts/probe-wind.mjs` con la instrumentación ya hecha. Se leyó ese probe, se reprodujo la
medida, se borró el fichero temporal y el arreglo se hizo inline.
