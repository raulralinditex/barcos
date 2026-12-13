# El combate sale de la pantalla: el núcleo headless (S310-S313)

Rama `server`. Pedido: "vamos a implementar el servidor autoritativo, pero sin perder la posibilidad
de jugar un solo jugador".

## Specs

S310. **La simulación de combate no depende del navegador.** Las reglas que mueven cascos, resuelven
disparos y deciden hundimientos se calculan en funciones puras del modelo, ejecutables con `node` sin
`document`, sin `localStorage` y sin reloj. La pantalla sólo dibuja y traduce.

S311. **La separación de cascos es del modelo, no de la pantalla.** Una función pura recibe la lista de
cascos y devuelve la lista con las posiciones corregidas; la pantalla se limita a escribir el
resultado en su estado.

S312. **El modo de un solo jugador no se pierde.** El núcleo corre igual en el navegador sin servidor:
el modo solo es el mismo código con otro transporte. Ninguna regla puede quedar en el servidor.

S313. **La presentación se separa de la simulación por eventos.** Lo que el modelo decide (un casco
hundido, un impacto, una yarda tomada) viaja como un evento; cada cliente decide si lo pinta, lo
anuncia o lo guarda.

## Tasks

- [x] T1 — S311: `separateHulls` gana el recorte al mundo y la pantalla deja de reimplementarlo, con
  `test/hull-separation.test.js` (RED primero). Ruta: inline.
- [ ] T2 — S310, S313: extraer el tick de combate del mar a `src/model/sea-combat.js`, devolviendo
  eventos en vez de llamar a `pushFx`/`showBanner`. Ruta: pendiente de medición.
- [ ] T3 — S310: el registro de combate entra al mundo (hoy vive al lado y el mar lo quita antes de
  serializar). Ruta: pendiente.
- [ ] T4 — S312: el modo solo sigue verde: `npm test` y los smokes del mar. Ruta: inline.

## Log

L1 (pedido, verbatim): "nos hemos trasladodo a otra rama y vamos a inplementar el servidor
autoritativo, pero sin perder la posibilidad de jugar un solo jugador".

L2 (estado del repositorio al abrir). Rama `server`, creada desde `4a68bed`, árbol limpio. `design`,
`develop` y `server` apuntan todas a `4a68bed`. El azar del combate ya vive en el mundo (S306-S309,
`4a68bed`), que era el prerrequisito para que dos clientes coincidan.

L3 (medición de la costura, del explorador). El bloque de combate de `src/ui/sea.js` (`:3183`-`:4585`,
~1.4k líneas) mezcla simulación y presentación, pero mucho menos de lo que el tamaño sugiere: de las
14 funciones nombradas, **~560-600 líneas son simulación y ~25-35 son presentación** (28 `pushFx`, 10
`showBanner`, ~13 `t()`, 12 `fxRnd`). `aiStep` ya es del modelo (`combat.js:837`) y ya es puro.

Hallazgo que ordena el trabajo: **el estado de combate no está en el registro del mundo**. Se guarda
al lado en el mismo payload (`sea.js:558-647`) y el mar lo **quita** de cada casco antes de serializar
(`:5283`, `:3564`, `:3824`). Para un tick headless tiene que entrar al mundo o a un segundo registro.

Tres acoplamientos duros, que no son presentación pero sí son de pantalla: `pruneLostEscorts` (banner
+ guardado de flota), `handOverCommand` (guardado + banner + cambio de timón) y el `saveGame` dentro
de `hitOccupiedFort` / `resolveDefeatedEnemies`.

L4 (por dónde empiezo). `separateEveryHull` (`:3530`) es el corte más chico y más seguro: ya es un
envoltorio sobre la función pura `separateHulls` (`collision.js:87`) con **cero** llamadas de
presentación, y se llama en un solo lugar (`:5282`). Si el patrón de "modelo puro + pantalla que
escribe" no cierra acá, no cierra en el resto.

L5 (la decisión que queda abierta, para el jugador). Quién es autoritativo en el modo solo: el
navegador corre el núcleo local, o levanta un servidor embebido. Y qué pasa con el guardado en red:
servidor autoritativo de la partida, o modo red efímero con el guardado reservado al modo solo.

L6 (T1 hecho y verificado). `separateHullsInWorld(world, { resolveLength, ...options })` vive en
`src/model/collision.js`, al lado del algoritmo que ya estaba (`separateHulls`). Recibe el registro del
mundo y devuelve uno nuevo: nunca toca el de entrada (hay un test que lo fija comparando el JSON antes
y después). Cubre los cinco grupos que la pantalla separaba: `world.ship`, `world.escorts`,
`squadrons[].ship`, `squadrons[].escorts` y los encuentros de tipo `enemy`. Un tesoro, un pecio o un
astillero no son cascos (S287) y se quedan donde están.

El patrón cierra, que era lo que había que averiguar: **modelo puro que devuelve el registro, pantalla
que escribe**. La pantalla quedó con un envoltorio de ~30 líneas que sólo resuelve dos cosas que el
modelo no puede saber: el `lengthM` del casco (se lo pasa desde el catálogo) y que los escoltas llevan
su combatiente en `state`, no en el mundo.

Evidencia: `test/hull-separation.test.js` (8 tests, RED observado — la función no existía). Uno de
ellos compara el modelo contra el "gather" a mano que hacía la pantalla, así que las dos calles no
pueden divergir en silencio.

Verificación: `npm test` **1596 pass / 0 fail** (8 nuevos). Smokes verdes: `smoke-collision`,
`smoke-fleet`, `smoke-formation`, `smoke-two-hulls`, `smoke-quay-moored`.
