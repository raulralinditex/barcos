# Feature: paneles a elección y la configuración como archivo

Rama `map`. Dos pedidos del jugador sobre la pantalla de configuración.

## Specs

S385. **El jugador elige qué paneles ve el mapa.** Pedido del jugador (verbatim): "vamos a hacer que
en la configuracion podamos seleccionar que paneles ver o no ver en el mapa".

- Ocultar NO es plegar: un panel plegado sigue mostrando su título, uno oculto no está y no se puede
  arrastrar, plegar ni tocar; su esquina vuelve a ser del mar.
- Al ocultar se conserva lo demás del panel (dónde estaba y si estaba plegado), así que volver a
  mostrarlo lo pone en el mismo sitio.
- Se elige en Configuración, en una tarjeta de casillas dentro del bloque del mar.

S386. **La configuración se exporta y se importa como archivo.** Pedido del jugador (verbatim):
"tambien vamos a crear la funcionalidad de import/export configuration".

- El archivo lleva TODO: los ajustes numéricos y el layout de paneles (posiciones, plegado y
  visibilidad), porque un archivo con la mitad restauraría otro juego.
- Un archivo importado es una PISTA, nunca una orden: cada valor pasa por el normalizador que ya usan
  los ajustes guardados, una clave inventada se descarta y un valor fuera de rango se acota.
- Un archivo que no es nuestro, o de una versión futura, se rechaza ENTERO (`null`) y no cambia nada.

## Tasks

- [x] T1 — S385: `hidePanel`, `isPanelHidden`, `visiblePanels` en `src/model/sea-panels.js`, con el flag
  `hidden` viajando por `entryOf`, `layoutFromRecord`, `withPanelAt` y `foldPanel`.
- [x] T2 — S385: la clase `is-panel-hidden` en el mar y en los estilos, y la tarjeta de casillas en
  Configuración, que escribe el registro de layout del mar.
- [x] T3 — S386: `src/model/settings-io.js` (`exportSettings`, `importSettings`), los botones Exportar
  e Importar con su `input[type=file]`, i18n es/en.

## Log

L1 (pedido, verbatim): "vamos a hacer que en la configuracion podamos seleccionar que paneles ver o no
ver en el mapa".

L2 (pedido, verbatim): "tambien vamos a crear la funcionalidad de import/export configuration".

L3 (decisión mía, anotada): los paneles viven en su propio registro (`barcos:sea-layout:v1`), no en
los ajustes numéricos, porque ese registro ya guarda posición y plegado. La tarjeta de casillas escribe
AHÍ en vez de abrir un segundo fichero que podría contradecirlo.

L4 (medido en el navegador). Ocultar la carta y el viento en Configuración y entrar al mar: `wind` y
`minimap` desaparecen y los otros cinco siguen. Exportar produce `format: "barcos-config"`, versión 1,
338 ajustes y el layout. Importar un archivo con `sunkCargoShare: 0.5` y `collision.factor: 2` los
aplica y oculta la carta. Un archivo con `format: "otra-cosa"` responde "Ese archivo no es una
configuración del juego." y deja el valor anterior intacto.
