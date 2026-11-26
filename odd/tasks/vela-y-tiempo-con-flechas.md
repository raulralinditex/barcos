# La vela y el tiempo en las flechas

La flecha arriba sube la vela y, cuando ya no queda vela, sube el tiempo; la flecha abajo lo baja en el orden inverso.

## Specs

S183. **Las flechas suben la vela y, en el tope, el tiempo.** Pedido (verbatim): "cuando despues de darle varias veces a la flecha arriba llega a su tope, si le volvemos a dar es como si dieramos a la tecla T x2, x4,x8 y si le damos a la flecha abajo x8,x4 x2 o empezamos a disminuir la velocidad".

- **S183-A, subir con vela por debajo del tope.** Un toque de flecha arriba suma un paso de vela (25 %) y el tiempo no cambia. Desde 0 % hacen falta cuatro toques para llegar al 100 %.
- **S183-B, en el tope, un toque más es un toque de T.** Con la vela ya al 100 %, un toque de flecha arriba sube el multiplicador de tiempo un escalón: ×1 → ×2 → ×4 → ×8. En ×8 ya no hay adónde subir y el toque no hace nada.
- **S183-C, bajar con tiempo por encima de ×1.** Un toque de flecha abajo baja el multiplicador un escalón: ×8 → ×4 → ×2 → ×1. La vela no se toca, así que el barco sigue a todo trapo.
- **S183-D, bajar en ×1.** Con el tiempo en ×1, un toque de flecha abajo resta un paso de vela (25 %). En 0 % ya no hay adónde bajar y el toque no hace nada.
- **S183-E, mantener la tecla apretada nunca cambia el tiempo.** La repetición del teclado sube o baja la vela, y se detiene en el tope; el tiempo sólo cambia con un toque nuevo. Sin esto, dejar el dedo apoyado en la flecha arriba encadenaría ×2, ×4 y ×8 sin que el jugador lo pidiera.
- **S183-F, W y S quedan como vela pura.** Decisión del jugador (verbatim): "Sólo las flechas; W/S quedan como vela pura". W sube la vela y se detiene en el 100 %; S la baja y se detiene en 0 %. Ninguna de las dos toca el tiempo, y el aviso de la ayuda sigue nombrándolas.
- **S183-G, el aviso del tiempo es el mismo que el de T.** Cuando la flecha cambia el multiplicador, sale el cartel "Tiempo ×N" y el distintivo del HUD se repinta igual que con la tecla T.

## Tasks

| ID | Specs | Qué | Commit |
| --- | --- | --- | --- |
| T1 | S183-A..E | `throttleOnTap` en `src/model/sea-hud.js`, con el ciclo de tiempo y el paso de vela en un solo lugar |
| T2 | S183-A..G | Cablear las flechas en `src/ui/sea.js`: vela, escalera de tiempo, aviso y `event.repeat` |
| T3 | S183-F | Ayuda del mar en `es`/`en`: las flechas suben vela y tiempo, W/S son vela |
| T4 | S183-A..E | `test/throttle-time.test.js` con RED observado |
| T5 | S183-A..G | `scripts/smoke-throttle-time.mjs` medido en el navegador |

## Evidencia

Todo lo de esta ficha entró en un solo commit de la rama `feat/comercio-y-astilleros`:
"feat(sea): the arrows set sail and, at the top, the clock".

- **T4, modelo**: `test/throttle-time.test.js`, 16 tests. RED observado antes de escribirlo: el
  módulo no exportaba `throttleOnTap` (`SyntaxError: does not provide an export named
  'THROTTLE_STEP'`). El test destapó un error de orden en mi primera versión del modelo: bajando,
  el reloj tiene que dar paso **antes** que la vela (S183-C), y lo tenía al revés.
- **T5, navegador**: `scripts/smoke-throttle-time.mjs`, verde. Mide el HUD (`#hud-throttle`,
  `#time-badge`) y el reloj del mundo por el guardado, así que un distintivo que mienta no pasa.
  Escalera medida: 25-50-75-100 de vela con el reloj en ×1, luego ×2, ×4, ×8; el reloj del mundo
  a **8,11x** en ×8 y **1,01x** de vuelta en ×1; bajando, ×4, ×2, ×1 con la vela intacta y
  después 75-50-25-0.
- **T5, RED honesto**: con el comportamiento viejo (las flechas como vela pura, `sailOnly: true`)
  el smoke falla con trece aserciones: el reloj nunca sube (`1,1,1`), el cartel no anuncia nada y
  bajando la vela cede antes de tiempo. `sea.js` y `sea-hud.js` restaurados y verificados con
  `sha1sum -c`.
- **S183-E, el caso que el smoke destapó**: Playwright no auto-repite al mantener una tecla, así
  que el `repeat` se inyecta como lo manda el navegador (`KeyboardEvent` con `repeat: true`).
  Sin esa regla, mantener la flecha arriba encadenaría ×2, ×4 y ×8.
- **S183-F, diferencial contra `HEAD`** (código compartido que el pedido no nombra): mismo guion de
  seis toques de W y seis de S en un worktree de `a2a454e` y en el árbol con el cambio. Traza
  idéntica en los doce pasos (25-50-75-100-100-100 y 75-50-25-0-0-0, reloj ×1 siempre), sin
  errores de consola. W/S no cambiaron.
- **Regresión**: `npm test` **1152/1152**. Smokes en serie: `smoke-time`, `smoke-fleet`,
  `smoke-anchor-yard`, `smoke-dock`, `smoke-auto-repair`, `smoke-auto-repair-reentry`,
  `smoke-command-handover`, `smoke-voyage-panel`, `smoke-ui`, `smoke-i18n`, `smoke-sea` y el nuevo,
  verdes. `smoke-escort-hud`, `smoke-formation` y `smoke-state` siguen rojos **como ya estaban** en
  el baseline medido antes de este cambio (11:24 contra 11:29), por causas ajenas: la barra de
  casco de la escolta mide 67-106 px en vez de 94, la escolta no se siembra en el mar, y las
  barras no cambian al disparar.

## Log

L1 (verbatim): "tenemos la tecla T que varia el tiempo, y las teclas de flecha arriba y flecha abajo que aumenta la velocidad o la disminuye, vamos a cambiar como funciona las teclas de flecha arriba y abajo, cuando despues de darle varias veces a la flecha arriba llega a su tope, si le volvemos a dar es como si dieramos a la tecla T x2, x4,x8 y si le damos a la flecha abajo x8,x4 x2 o empezamos a disminuir la velocidad".

L2 (verbatim, decisión): "Sólo las flechas; W/S quedan como vela pura".
