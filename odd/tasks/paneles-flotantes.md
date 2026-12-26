# Paneles flotantes del mar (S152 / S268-S274)

Feature: los siete paneles del mar se arrastran y se pliegan. Rama `design`. Cierra S152 de
`comercio-y-astilleros.md` (T33, nunca ejecutada).

## Specs

S268 (= S152-A). **El arrastre es por el título, no por el panel.** Se arrastra sólo desde el asa
(`.hud-title` en los paneles con título; una barra propia en los que no lo tienen). Así el clic que
pliega nunca se confunde con un arrastre, y los botones de dentro del panel (reparar, el selector de
la flota) siguen recibiendo su clic.

S269 (= S152-B). **Se pliega y se despliega con un clic.** Cada panel tiene un botón de plegado en su
barra; plegado deja sólo el título a la vista y el cuerpo desaparece. El estado se recuerda por panel.

S270 (= S152-C). **La posición se guarda y no puede dejar un panel fuera de la pantalla.** Se guarda
por panel en `barcos:sea-layout:v1`; al aplicar una posición guardada se acota al área visible menos
el tamaño del panel, así que un cambio de tamaño de ventana o un guardado viejo no esconde un panel
donde el jugador no puede alcanzarlo. Un guardado roto o ausente devuelve el panel a su esquina de CSS.

S271 (= S152-D). **El minimapa entra en el mismo régimen**: es un panel más de la pantalla del mar y
se arrastra y se pliega igual, aunque no tenga título. Sigue siendo un canvas de 170 px.

S272 (= S152-E). **Un botón devuelve todo a su sitio.** «Ordenar paneles» borra el diseño guardado y
devuelve cada panel a su esquina original, con todos desplegados.
- **S272-A, y le gana al plegado automático del duelo.** «Ordenar paneles» es una decisión del jugador, y la elección del jugador manda (S327). El reset marca `duelByPlayer` antes de aplicar el diseño: sin eso el cuadro siguiente volvía a plegar el panel de combate (S326) y, peor, guardaba ese plegado encima del diseño que el botón acababa de borrar. El jugador eligió este reparto (verbatim de la opción): "Ordenar gana: el duelo queda desplegado".

S273 (= S152-F). **No se toca nada de lo que los paneles dicen.** Los números, las barras, el roster
del combate y el panel de puerto se pintan igual; esto sólo cambia dónde y con qué tamaño se ven. El
`signature` del roster y el repintado del puerto no se tocan.

S274 (= S152-G). **i18n es/en** del asa, el plegado y el botón de ordenar.

Los siete paneles, según la ficha: el HUD del barco (`.hud-ship`), `#voyage-panel`, `#duel-panel`,
`#port-panel`, `#wind-panel`, `.hud-actions` y `#minimap`. `#time-badge`, `#formation-badge`,
`#banner` y los overlays (hundimiento, victoria) **no** son paneles.

## Tasks

- T1 — S270: `src/model/sea-panels.js` (diseño por panel, acotado al área visible, normalización del
  guardado roto, plegado por panel, orden de reset) + `test/sea-panels.test.js`. Ruta: inline.
  Commit: pendiente.
- T2 — S268, S269, S271: el arrastre por el asa y el plegado en `src/ui/sea.js`, las asas y los
  botones en `sea.html`, los estilos en `src/ui/styles.css`. Ruta: inline. Commit: pendiente.
- T3 — S272, S274: el botón «Ordenar paneles» y las claves i18n es/en. Ruta: inline.
  Commit: pendiente.
- T4 — S273 + verificación: `scripts/smoke-sea-panels.mjs` y la comprobación de que los paneles dicen
  lo mismo que antes. Ruta: inline. Commit: pendiente.

## Log

L1 (pedido original, verbatim, de `comercio-y-astilleros.md:410`): "haz los paneles que se ven en el
mar flotantes". Precisión elegida entre tres opciones (verbatim): "Las dos: arrastrables y
plegables", con la nota de que el arrastre vaya sólo por el título para no confundirse con el clic
que pliega.

L2 (estado medido antes de tocar nada). Los siete paneles son `position: fixed` con esquina fija en
`src/ui/styles.css` (`.hud` en `:1644`, `.hud-ship` en `:1656`, `.hud-voyage` en `:1718`,
`.hud-actions` en `:1738`, `#minimap` en `:1758`). No hay arrastre, plegado ni clave
`barcos:sea-layout:v1` en el código, y no existen `src/model/sea-panels.js`, `test/sea-panels.test.js`
ni `scripts/smoke-sea-panels.mjs`: T33 nunca se ejecutó.
