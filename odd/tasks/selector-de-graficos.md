# Selector de gráficos: ilustrado (`design`) ↔ clásico (`develop`)

Feature: la configuración ofrece un selector para elegir con qué set de gráficos se juega.
`design` es `develop` más el arte vectorial ilustrado, así que las dos rutas de dibujo ya
conviven en este branch: el selector decide cuál se usa.

## Specs

S1. La pantalla de configuración tiene un selector que elige entre dos sets: el ilustrado de
este branch (`assets/visual-v1/`, SVG de cascos, mar, efectos e iconos) y el clásico de
`develop` (dibujo procedural en Canvas, sin arte vectorial).

S2. Con el set clásico elegido, todo el arte vectorial queda apagado: cascos, mar y bajío,
efectos y los iconos del HUD se dibujan como en `develop`.

S3. La elección se guarda entre sesiones y sobrevive recargar; un blob de settings escrito
antes de este campo abre con el valor de fábrica.

S4. El valor guardado sigue siendo el número que lee el modelo (0 clásico, 1 ilustrado), como
todo el resto de la pantalla de configuración.

S5. Con el set ilustrado elegido y los SVG bloqueados o sin decodificar, el juego sigue
jugándose: cada punto de dibujo mantiene su fallback procedural.

## Tasks

- T1 | S1-S5 | RED tests en `test/visual-settings.test.js` | done | 5 tests, RED observado (`ERR_MODULE_NOT_FOUND`) antes de escribir el modelo
- T2 | S1,S4 | bloque `VISUAL` en `src/model/visual-settings.js` y campo `visual.pack` | done | `SETTINGS_BLOCKS.visual` registrado; defaults/normalización derivados de `SETTINGS_FIELDS`
- T3 | S1 | rama del menú de configuración para el bloque `visual` | done | agregado a la rama `sea` en `settings-branches.js`
- T4 | S1,S4 | control `select` real en `src/ui/settings-tab.js` | done | `buildControl` + rama en `readScreen`/`syncScreen`; CSS en `styles.css`
- T5 | S2,S5 | gate del pack en `src/ui/visual-assets.js` y en los iconos del HUD | done | `visualImage` y `applyVisualIcon` consultan el pack vivo
- T6 | S1 | i18n es/en del grupo y de las dos opciones | done | `settings.group.visual`, `settings.visual.pack/illustrated/classic`
- T7 | S1-S5 | `npm test` y verificación en el navegador de los dos sets | done | `npm test` 1357/1357; `scripts/smoke-visual-pack.mjs` ok (6 atlas ilustrados, 0 clásicos, mar pintado en ambos)

## Log

L1 (verbatim): "en design hemos implementado otros graficos para el juego, teniendo ahora dos, pon en configuracion un selector para poder elegir uno u otro"

L2 (verbatim, aclaración del usuario): "tenemos en esta rama uno y en la rama develop otro"

L3 (evidencia). `develop` es ancestro de `design` (merge-base `311a675` = HEAD de `develop`),
así que los dos sets son "ilustrado" (`assets/visual-v1/`, sólo en `design`) y "clásico"
(dibujo procedural, en ambas). `src/ui/visual-assets.js` cablea un solo set con `ASSET_PATHS`
congelado y `preloadVisualAssets()` idempotente; `visualImage()`/`drawVisualFrame()` ya
devuelven `null`/`false` cuando falta el arte, y `src/ui/sea.js` ya cae al procedural en cada
uno de esos puntos. La pantalla de configuración no tiene hoy ningún `<select>`: `renderField`
sólo construye `checkbox` o `number`, y `readScreen`/`syncScreen` sólo consultan
`input[data-field-id]`. El sistema de settings es numérico y deriva defaults, normalización y
aplicación de `SETTINGS_FIELDS`; lo único manual es registrar el bloque vivo en
`SETTINGS_BLOCKS`. Dos smokes fijan `24` tarjetas y `test/settings-branches.test.js` exige que
cada bloque pertenezca a exactamente una rama.

L4 (ejecución y evidencia). El gate quedó en `visualImage`/`applyVisualIcon`, así que un pack
apagado se ve exactamente como arte que todavía no decodificó: el fallback procedural, nunca un
marco vacío. El control es un `<select>` real y el valor guardado sigue siendo 0/1, por lo que
defaults, clamp y recarga no necesitaron caso especial. `npm test` 1357/1357 (5 tests nuevos en
`test/visual-settings.test.js`). En el navegador, `scripts/smoke-visual-pack.mjs` prueba lo que
una prueba de storage no puede: con el pack ilustrado los 6 atlas responden que tienen píxeles y
el HUD pinta sus iconos; con el clásico los 6 responden que no y el HUD queda sólo texto, y en
ambos casos el mar sigue pintado. Un servidor viejo en el puerto 8765 servía una copia
obsoleta de `src/model/settings.js`; se detuvo y se reinició antes de verificar.

L5 (fallos preexistentes, medidos contra el baseline con `git stash`). `smoke-settings.mjs`
espera 23 bloques y ya fallaba antes de este cambio (había 24), y además falla por el mar
(`0.00 kn`) y por el 404 de `favicon.ico`; no se tocó. `smoke-settings-menu.mjs` esperaba 6
bloques en la rama `sea` y ya estaba desactualizado desde `conquest` (7); se actualizó la lista
a los 8 actuales, incluido `visual`. El 404 de `favicon.ico` es preexistente y ajeno: el smoke
nuevo lo distingue por la URL del mensaje en vez de contar todo error de consola como fallo.
`smoke-tabs.mjs` y `smoke-settings-menu.mjs` pasan salvo ese 404.
