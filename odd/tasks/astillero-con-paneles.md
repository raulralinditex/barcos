# La pestaña Astillero, con los mismos paneles que un buque

Hoy la pestaña Astillero es un solo panel: dos barras (casco, tripulación) y dos botones (reparar, comprar cañón). El jugador quiere que tenga la misma estructura que cuando seleccionás un buque —la lista, el detalle y el aparejo— pero hablando del astillero: su flota, su imagen de ciudad portuaria y sus cañones.

## Specs

S228. **La pestaña Astillero se detalla con los paneles del buque.** Pedido (verbatim): "el tab de astillero dentro del panel de astillero, vamos a detallarlo mas, tendremos dentro de este tab todos los paneles que tenemos cuando seleccionamos un buque".

- **S228-A, el panel de la lista se llama "Astillero" y funciona como "Tu flota".** Es la lista de las naves atracadas en ese astillero, con su selección y su detalle: el mismo comportamiento que la pestaña Flota, con el título cambiado.
- **S228-B, el panel "El buque" muestra una ciudad portuaria.** Donde la flota muestra la foto del casco, el astillero muestra una pintura del puerto. Pedido (verbatim): "el panel de 'El buque' sera igual, pero mostrando imagenes de ciudades portuarias". La imagen se elige por astillero, de un juego propio, y lleva su crédito visible.
- **S228-C, el panel de aparejo es el del astillero: sus cañones.** Pedido (verbatim): "el de aparejos sera igual etc". Hoy el astillero sólo tiene "Comprar cañón"; el panel muestra lo que tiene y lo que le falta, con el mismo lenguaje que el aparejo de un buque.
- **S228-D, lo que ya funciona no se pierde.** Reparar el astillero, comprar cañones y ver su casco y su tripulación siguen estando, en el panel que les corresponde. Un astillero conquistado se ve roto y se repara igual que hoy (S227).
- **S228-E, un astillero sin imagen no rompe nada.** Un puerto sin pintura asignada muestra un marco vacío con su nombre, nunca un `img` roto ni un hueco que desplace el layout.

S229. **Las pinturas de puerto son propias y están acreditadas.**

- **S229-A, cinco pinturas de dominio público, del siglo XVII y XVIII.** Ya descargadas en `assets/yards/`, con su `credits.json`: Wyck (c. 1660), Peeters (c. 1640), Minderhout (s. XVII), Danckerts (s. XVII) y Goupy (s. XVIII).
- **S229-B, el crédito se ve.** El proyecto ya acredita las fotos de casco (`assets/ships/CREDITS.md`); las de puerto siguen la misma convención, y el panel muestra autor y fecha.
- **S229-C, cada astillero tiene la suya.** Las tres del mapa por defecto toman una pintura distinta; las demás quedan para astilleros futuros.

## Tasks

- T138 — S229: las imágenes y sus créditos ya están en `assets/yards/`. Falta el archivo de créditos visible (`CREDITS.md`) como el de los cascos. Ruta: inline.
- T139 — S228-A: la lista del astillero, con el panel y su detalle, reusando lo que ya hace la flota. Ruta: inline.
- T140 — S228-B/E: el panel "El buque" del astillero con la pintura del puerto y su crédito, y el marco vacío. Ruta: inline.
- T141 — S228-C: el panel de aparejo del astillero (sus cañones, lo que tiene y lo que le falta). Ruta: inline.
- T142 — verificación: tests de la regla pura (qué pintura le toca a cada astillero) y medir en el navegador. Ruta: inline.

## Log

L1. Pedido (verbatim): "el tab de astillero dentro del panel de astillero, vamos a detallarlo mas, tendremos dentro de este tab todos los paneles que tenemos cuando seleccionamos un buque, el panel de 'tu flota' sera igual pero 'astillero', el panel de de 'El buque' sera igual, pero mostrando imagenes de ciudades portuarias, el de aparejos sera igual etc".

L2. Pedido (verbatim): "busca en la web imagenes de ciudades portuarias del siglo 17 y 18".

L3 (evidencia del estado actual). La pestaña Astillero (`index.html:229`) es **un solo panel**: `#fort-panel` con dos barras (`#fort-hull`, `#fort-crew`), un detalle de texto y dos botones (`#fort-repair-btn`, `#fort-gun-btn`). No tiene lista, ni selección, ni imagen. La pestaña Flota (`index.html:194`) sí tiene los tres: `#fleet-list` con filas, `#fleet-detail` con barras y acciones, y el panel `panel-ship` con la foto del casco (`#ship-photo`, servida desde `assets/ships/credits.json`).

L4 (las imágenes, ya en el repositorio). Cinco pinturas de dominio público verificadas una por una (licencia PD-Art en Wikimedia y descarga directa con respuesta 200), normalizadas a 1200 px de lado mayor y comprimidas: `danckerts-portsmouth.jpg` (176K), `goupy-malta.jpg` (444K), `merchants-southern-port.jpg` (368K), `minderhout-harbour.jpg` (236K), `peeters-harbor-town.jpg` (208K). Total 1,4 MB, con `assets/yards/credits.json` citando autor, fecha, licencia y origen.

L5 (alcance honesto). Es un rediseño de pantalla, no una regla: replica tres paneles y cambia el layout de una pestaña. El riesgo real no es la lógica sino **romper lo que ya funciona** en esa pestaña (reparar, comprar cañones, el astillero conquistado roto de S227). Por eso la spec S228-D es explícita: nada de eso se pierde.
