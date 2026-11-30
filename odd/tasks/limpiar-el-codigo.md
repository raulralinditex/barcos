# Limpiar el código: lo muerto fuera y las dos pantallas grandes partidas

`sea.js` tiene 4105 líneas y `app.js` 3416. La limpieza empieza por lo que no puede ejecutarse y sigue por separar el estado de la pintura, que es lo que hoy impide partir los ficheros.

## Specs

S190. **Lo que no puede ejecutarse no se queda en el árbol.** Código, imports y CSS que ninguna ruta, plantilla ni smoke alcanza se borra; un `export` que nadie importa deja de ser `export`, y el código que sí se usa dentro de su propio fichero se queda.

- **S190-A, un fichero que nadie carga se borra.** `src/ui/config.js` (256 líneas) no lo importa nadie, `config.html` sólo redirige a `index.html#configuracion` y el fichero **ni siquiera parsea** (`import {` sin cerrar).
- **S190-B, un import sin uso se quita.** Medidos 10.
- **S190-C, un `export` sin consumidores deja de exportarse, no se borra.** Medidos 12; todos salvo uno se usan dentro de su propio fichero, así que el código se queda y sólo cae la palabra `export`.
- **S190-D, una clase CSS huérfana se borra, y sólo si no se genera por plantilla.** Medidas 23 reglas. `.banner-*`, `.issue-*` y `.duel-*` **no** son huérfanas: se construyen como `banner-${kind}`, `issue-${level}` y `duel-fill-${key}`.

S191. **El estado de una pantalla vive en un objeto, no en 30 variables sueltas.** Es el requisito para poder partir `sea.js`: hoy ninguna de sus 12 secciones es independiente (cada una lee entre 11 y 33 variables de módulo), así que mover código sin separar antes el estado rompe la pantalla.

- **S191-A, un solo punto de lectura y escritura.** `createSeaState()` devuelve el objeto; `sea.js` lo lee y lo escribe a través de él.
- **S191-B, la conducta no cambia.** El objetivo es que `npm test` y los smokes den lo mismo antes y después, no mejorar nada de paso.

## Tasks

| ID | Specs | Qué | Estado |
| --- | --- | --- | --- |
| T1 | S190-A | Borrar `src/ui/config.js` | hecho |
| T2 | S190-B | Quitar los 10 imports sin uso | hecho |
| T3 | S190-C | Desmarcar los 12 exports sin consumidores | hecho |
| T4 | S190-D | Borrar las 23 reglas CSS huérfanas | hecho |
| T5 | S191 | `createSeaState()` y `sea.js` leyendo el estado por el objeto | **bloqueado**: el módulo y su test están hechos, la conexión se revirtió |
| T6 | S191 | Partir `sea.js` por secciones una vez el estado está separado | bloqueado por T5 |
| T7 | S191 | Partir `app.js` | bloqueado por T5 |

## Log

L1 (verbatim): "vamos a limpiar el codigo, revisalo y mira donde podemos limpiarlo, codigo muerto, etc etc".

L2 (verbatim, decisión): "Limpieza profunda: partir sea.js y app.js".

L3. Inventario medido antes de tocar nada, y el hallazgo que cambia el plan:

- **Ninguna sección de `sea.js` es independiente.** Medido con un análisis de qué variables de módulo lee cada sección: `boot state` 32, `persistence` 21, `combat` 33, `main loop` 29, `floating bars` 26, `drawing` 16, `HUD` 17, `input` 11, `port repair` 11, `wind rose` 4, `banner` 2, `i18n` 2. Sólo **10 funciones** (178 líneas) no leen estado de módulo. Partir los ficheros sin separar antes el estado sería romper la pantalla, no limpiarla: por eso S191 va antes que T6.
- 30 variables mutables de módulo en `sea.js`.
- Lo que **no** es código muerto, aunque un grep ingenuo lo diga: 19 de los 31 exports "sin uso" se usan dentro de su propio fichero, y `.banner-*`/`.issue-*`/`.duel-*` se generan con plantillas.

L4. Evidencia de T1-T4. `npm test` **1159/1159** después de cada paso. Smokes de interfaz tras el CSS: `smoke-ui`, `smoke-shipyard-layout`, `smoke-tabs`, `smoke-settings` y `smoke-fleet-layout` verdes; `smoke-duel-panel` sigue rojo con **el mismo fallo que en el triage** (`found 1 rows`), que ya estaba antes de esta limpieza.

L5. **T5 intentado y revertido.** `src/ui/sea-state.js` y `test/sea-state.test.js` (6 tests) están escritos y verdes: el objeto tiene los 26 campos que el módulo tenía sueltos y cada colección se crea por llamada. Pero **conectar `sea.js` al objeto rompió la pantalla** y lo revertí:

- Reescribí 577 referencias con un tokenizador que respeta strings, comentarios y propiedades abreviadas. La sintaxis quedó válida y `npm test` pasó a 1165/1165, pero **el navegador falló**: `ui is not defined` (48 referencias; `ui` no estaba en mi lista de nombres) y después `world is not defined` (34 referencias sin prefijo).
- La causa de fondo: el bloque que sustituí por `const state = createSeaState(...)` contenía también `const ui = {...}` y las declaraciones de `camera`, y el tokenizador tenía fugas al decidir objeto vs bloque. Un reemplazo de esta escala sobre 4105 líneas necesita más que regex: o se hace sección por sección con verificación en navegador tras cada una, o no se hace.
- Evidencia de que la reversión es limpia: `git checkout` de `sea.js`, `npm test` 1165/1165 y `smoke-sea`, `smoke-time`, `smoke-throttle-time` y `smoke-combat` verdes otra vez.

**Lo que queda en el árbol**: `sea-state.js` y su test, sin conectar. Sirven de base verificada para el intento siguiente y no cambian nada de lo que corre.

**Recomendación para retomarlo**: hacerlo en 12 tandas, una por sección, conectando sólo las variables que esa sección usa y midiendo en el navegador después de cada tanda. Es la única forma de que un `world` olvidado no pase desapercibido, porque ni los tests ni la sintaxis lo detectan.
