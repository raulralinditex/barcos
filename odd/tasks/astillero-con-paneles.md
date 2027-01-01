# La pestaña Astillero, con los mismos paneles que un buque

Hoy la pestaña Astillero es un solo panel: dos barras (casco, tripulación) y dos botones (reparar, comprar cañón). El jugador quiere que tenga la misma estructura que cuando seleccionás un buque —la lista, el detalle y el aparejo— pero hablando del astillero: su flota, su imagen de ciudad portuaria y sus cañones.

## Specs

S228. **La pestaña Astillero se detalla con los paneles del buque.** Pedido (verbatim): "el tab de astillero dentro del panel de astillero, vamos a detallarlo mas, tendremos dentro de este tab todos los paneles que tenemos cuando seleccionamos un buque".

- **S228-A, el panel de la lista se llama "Astillero" y funciona como "Tu flota".** Es la lista de las naves atracadas en ese astillero, con su selección y su detalle: el mismo comportamiento que la pestaña Flota, con el título cambiado.
- **S228-B, el panel "El buque" muestra una ciudad portuaria.** Donde la flota muestra la foto del casco, el astillero muestra una pintura del puerto. Pedido (verbatim): "el panel de 'El buque' sera igual, pero mostrando imagenes de ciudades portuarias". La imagen se elige por astillero, de un juego propio, y lleva su crédito visible.
- **S228-C, el panel de aparejo es el del astillero: sus cañones.** Pedido (verbatim): "el de aparejos sera igual etc". Hoy el astillero sólo tiene "Comprar cañón"; el panel muestra lo que tiene y lo que le falta, con el mismo lenguaje que el aparejo de un buque.
- **S228-D, lo que ya funciona no se pierde.** Reparar el astillero, comprar cañones y ver su casco y su tripulación siguen estando, en el panel que les corresponde. Un astillero conquistado se ve roto y se repara igual que hoy (S227).
- **S228-F, la pintura del puerto se abre pinchándola.** Pedido (verbatim): "la imagen de cada astillero en el bat de astillero de la pantalla de astillero, si le clecla el raton se hace grande". La pintura del puerto se abre a pantalla completa con un clic y se cierra con otro clic o con Escape, exactamente como la foto del casco (S34/S76). Sin pintura asignada no hay nada que abrir.
- **S228-E, un astillero sin imagen no rompe nada.** Un puerto sin pintura asignada muestra un marco vacío con su nombre, nunca un `img` roto ni un hueco que desplace el layout.

S229. **Las pinturas de puerto son propias y están acreditadas.**

- **S229-A, cinco pinturas de dominio público, del siglo XVII y XVIII.** Ya descargadas en `assets/yards/`, con su `credits.json`: Wyck (c. 1660), Peeters (c. 1640), Minderhout (s. XVII), Danckerts (s. XVII) y Goupy (s. XVIII).
- **S229-B, el crédito se ve.** El proyecto ya acredita las fotos de casco (`assets/ships/CREDITS.md`); las de puerto siguen la misma convención, y el panel muestra autor y fecha.
- **S229-C, cada astillero tiene la suya.** Las tres del mapa por defecto toman una pintura distinta; las demás quedan para astilleros futuros.

## Tasks

- T163 — S228-F: el zoom de la pintura del puerto (`#fort-figure`), con el mismo `setPictureZoom` del casco y el `Escape` que la cierra. `scripts/smoke-yard-photo-zoom.mjs`. Ruta: inline.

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

L6 (el panel «El buque» ya muestra el puerto). `npm test` **1291/1291**.

El rediseño resultó **mucho más chico de lo que parecía**: los paneles `panel-ship` y `panel-build` no son exclusivos de una pestaña, **se mueven** entre ellas (`moveBuilder` los reubica en el slot de cada sala). Así que la pestaña Astillero ya los tenía; lo que faltaba era que «El buque» mostrara el puerto en vez del casco.

- **`src/model/yard-pictures.js`**: qué pintura le toca a cada astillero, por su posición en el mapa. Los tres del mapa toman una distinta; un mapa más grande reusa en vez de dejar marcos vacíos.
- **`renderYardPicture`**: reusa la figura y el pie del casco —mismo marco, mismo zoom, misma línea de crédito—, sólo cambia la imagen y las palabras. Por eso no hizo falta HTML nuevo.
- **S228-E**: un puerto sin pintura muestra el marco vacío, nunca un `img` roto.
- **Los créditos** se cargan aparte, igual que los de los cascos, y se muestran con autor y licencia.

Medido en el navegador:

```
en Flota:      ./assets/ships/galeon-pequeno.jpg  "Imagen: George Robinson · Public domain"
en Astillero:  assets/yards/merchants-southern-port.jpg
               "Vista del puerto de Puerto de casa"
               "Pintura de Thomas Wijck (c. 1616-1677) · Public domain"
de vuelta:     ./assets/ships/galeon-pequeno.jpg
```

L7 (lo que falta del rediseño). El panel «El buque» está hecho. Faltan los otros dos:
- **S228-A**: la lista del astillero con su detalle (como «Tu flota»). Hoy la pestaña Astillero tiene el panel del fuerte, sin lista de naves.
- **S228-C**: el panel de aparejo del astillero con sus cañones (hoy sólo el botón «Comprar cañón»).

L8 (un smoke con número fijo). `smoke-tabs` exigía 23 bloques de ajustes y ahora hay 24 por el grupo Conquista de S220. Se actualizó el número y su comentario, que ya documentaba que había pasado lo mismo tres veces antes. Un contador fijo que hay que tocar cada vez que se agrega un bloque es deuda: la aserción correcta sería comparar contra la lista real de bloques.

L9 (S228-A: la lista del astillero). `npm test` **1291/1291**, smokes `fleet`, `tabs` y `fleet-squadrons` en 0.

La lista de naves **no se duplica: se mueve**. `parkFleetPanel` reubica el mismo `#fleet-panel` en un slot de la pestaña Astillero, exactamente como `panel-ship` y `panel-build` ya viajan entre salas. Duplicarla habría significado dos selecciones, dos renderizadores y dos lugares donde el editor de aparejo se contradice.

El título sigue a la sala: **"Tu flota"** en la pestaña Flota, **"Astillero"** en la del astillero.

Medido en el navegador:

```
en Flota:     titulo "Tu flota",  enAstillero false, 2 filas
en Astillero: titulo "Astillero", enAstillero true,  2 filas, y el panel del fuerte sigue (1)
de vuelta:    titulo "Tu flota",  enAstillero false, 2 filas
```

L10 (lo que falta). Del rediseño quedan dos piezas:
- **S228-C**: el panel de aparejo del astillero con sus cañones. Hoy sólo está el botón «Comprar cañón» dentro del panel del fuerte; falta el panel que muestre lo que tiene y lo que le falta, con el lenguaje del aparejo de un buque.
- El detalle de la nave seleccionada dentro de la pestaña Astillero: hoy la lista viaja con su detalle (`#fleet-detail`), así que **ya funciona**, pero no se verificó en esa sala con una nave seleccionada.

L11 (S228-C: el aparejo del astillero). `npm test` **1291/1291**, smokes `fleet` y `tabs` en 0.

El panel del fuerte gana la misma lectura que el aparejo de un buque: **banda de babor, banda de estribor, total y tope**. Reusa las clases `gun-summary` / `gun-side` del panel del casco, así que se ve igual sin CSS nuevo.

Medido en el navegador, con `ensenada-abierta` conquistada y dejada rota a propósito (casco 25 %):

```
babor: 3   estribor: 3   total: 6   tope: / 9
detalle: "6 cañones · 0 victorias · faltan 5 para el próximo"
casco: 25 %   botón: "Comprar cañón (400 dl)"
```

Es decir: un astillero conquistado se ve roto **y** con sus cañones, que es lo que faltaba para que el panel contara la verdad de lo que se tomó.

L12 (cierre del rediseño). Los tres paneles que el jugador pidió están:
- **S228-A**: la lista, movida de la pestaña Flota y titulada «Astillero». Hecho.
- **S228-B**: «El buque» con la pintura del puerto y su crédito. Hecho.
- **S228-C**: el aparejo del astillero con sus cañones. Hecho.

Lo que no se verificó en esta sala: el detalle de la nave seleccionada (reparar, rearmar, vender) dentro de la pestaña Astillero. Viaja con la lista, así que debería funcionar, pero no lo medí ahí.

L9 (S228-F, reporte del jugador, verbatim): "la imagen de cada astillero en el bat de astillero de la pantalla de astillero, si le clecla el raton se hace grande".

L10 (S228-F, cierre). El zoom existía sólo para la foto del casco: `setPictureZoom` tocaba `#ship-figure` y el manejador de clic ignoraba todo lo que no fuera `#ship-photo`, así que la pintura del puerto era la única imagen de la pantalla que no se podía abrir. Añadido un manejador propio para `#fort-figure` con las mismas reglas (clic abre, clic cierra, Escape cierra, y un puerto sin pintura no tiene nada que abrir) y el CSS `.fort-figure.is-zoomed` calcado del del casco. RED medido con `scripts/smoke-yard-photo-zoom.mjs` sin los cambios: el clic no abría y la imagen medía exactamente igual. `npm test` **1900/1900**. Versión 0.21.1.
