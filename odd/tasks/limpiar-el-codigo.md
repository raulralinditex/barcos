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
| T5 | S191 | `createSeaState()` y `sea.js` leyendo el estado por el objeto | pendiente |
| T6 | S191 | Partir `sea.js` por secciones una vez el estado está separado | pendiente |
| T7 | S191 | Partir `app.js` | pendiente |

## Log

L1 (verbatim): "vamos a limpiar el codigo, revisalo y mira donde podemos limpiarlo, codigo muerto, etc etc".

L2 (verbatim, decisión): "Limpieza profunda: partir sea.js y app.js".

L3. Inventario medido antes de tocar nada, y el hallazgo que cambia el plan:

- **Ninguna sección de `sea.js` es independiente.** Medido con un análisis de qué variables de módulo lee cada sección: `boot state` 32, `persistence` 21, `combat` 33, `main loop` 29, `floating bars` 26, `drawing` 16, `HUD` 17, `input` 11, `port repair` 11, `wind rose` 4, `banner` 2, `i18n` 2. Sólo **10 funciones** (178 líneas) no leen estado de módulo. Partir los ficheros sin separar antes el estado sería romper la pantalla, no limpiarla: por eso S191 va antes que T6.
- 30 variables mutables de módulo en `sea.js`.
- Lo que **no** es código muerto, aunque un grep ingenuo lo diga: 19 de los 31 exports "sin uso" se usan dentro de su propio fichero, y `.banner-*`/`.issue-*`/`.duel-*` se generan con plantillas.

L4. Evidencia de T1-T4. `npm test` **1159/1159** después de cada paso. Smokes de interfaz tras el CSS: `smoke-ui`, `smoke-shipyard-layout`, `smoke-tabs`, `smoke-settings` y `smoke-fleet-layout` verdes; `smoke-duel-panel` sigue rojo con **el mismo fallo que en el triage** (`found 1 rows`), que ya estaba antes de esta limpieza.
