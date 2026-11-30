# Barcos — auditoría visual, direcciones y plan de producción

**Estado:** propuesta de dirección; la hoja de referencia aún requiere aprobación humana. No se modificó código de juego ni mecánica.

## 1. Inventario visual actual

### Archivos gráficos

El árbol `assets/` contiene JPEGs y ficheros de créditos; no se encontraron spritesheets, PNG transparentes, tilemaps ni un paquete de Phaser en el `package.json` actual.

**27 pinturas de buques** (`assets/ships/`; JPEG, lado mayor entre 900 y 1000 px; varias imágenes son variantes `-2`/`-3`):

`barca-costera.jpg`, `barca-costera-2.jpg`, `bark-armado.jpg`, `carabela-latina.jpg`, `fluyt.jpg`, `fluyt-2.jpg`, `galeaza.jpg`, `galeaza-2.jpg`, `galeon-guerra.jpg`, `galeon-guerra-2.jpg`, `galeon-pequeno.jpg`, `galeon-pequeno-2.jpg`, `gran-buque-real.jpg`, `gran-buque-real-2.jpg`, `gran-galeon.jpg`, `gran-galeon-2.jpg`, `gran-mercante.jpg`, `gran-mercante-2.jpg`, `jacht.jpg`, `jacht-2.jpg`, `nao-armada.jpg`, `nao-armada-2.jpg`, `nao-armada-3.jpg`, `patache.jpg`, `pinaza.jpg`, `pinaza-2.jpg`, `zabra.jpg`.

Créditos: `assets/ships/credits.json` y `assets/ships/CREDITS.md`.

**5 pinturas de puertos** (`assets/yards/`; lado mayor 1200 px, JPEG):

- `merchants-southern-port.jpg` — pintura de Thomas Wijck (en la captura se muestra su crédito y licencia).
- `peeters-harbor-town.jpg` — Peeters.
- `minderhout-harbour.jpg` — Minderhout.
- `danckerts-portsmouth.jpg` — Danckerts.
- `goupy-malta.jpg` — Goupy.

Créditos: `assets/yards/credits.json` y `assets/yards/CREDITS.md`. Son pinturas históricas para retrato/ambiente, no sprites de juego.

### Gráficos dibujados por código

No hay carpetas de sprite ni atlas en disco: buena parte del mar se construye en Canvas 2D.

- Mar, niebla, encuentros, pecios, espuma/estela, marcas de destino y círculos/arcos de alcance: `src/ui/sea.js` (`drawSea`, `drawFog`, `drawEncounters`, `drawWake`, `drawDestinationMark`, `drawRangeCircles`, `drawRangeArcs`).
- Formas de buque, velas/enseñas, combatientes y barras flotantes: `src/ui/sea.js` (`drawHullShape`, `drawFlag`, `drawYardFlag`, `drawEnemySail`, `drawPlayerShip`, `drawEscortShip`, `drawShipBars`, `drawBarsFor`).
- Minimap y marcadores: `src/ui/sea.js` (`drawMinimap`, `drawMinimapHull`).
- Lienzo de aparejo/silueta del buque: `src/ui/ship-canvas.js`.
- Panel de duelo HTML/CSS, tres barras de condición por casco y etiqueta de peligro: `src/ui/duel-panel-view.js` más `src/ui/styles.css`.
- Iconos y formas auxiliares: enseñas de país, ancla/combate, banderas, oro, indicadores, cursores y estados se pintan con Canvas, texto o CSS. No equivalen a archivos de personaje.

### Lectura de las capturas propias

Se capturaron las seis salas existentes a 1440×900 CSS px y DPR 2: Comprar, Flota, Astillero, Mercado, Configuración y Mar. La UI de astillero es papel claro con paneles serif; el mar salta a una escena azul plana con símbolos geométricos, aros discontinuos y HUD oscuro. Los lienzos del mar y del aparejo son visuales clave; las pinturas históricas existen, pero hoy no dan al combate una lectura gráfica coherente.

**Debilidades observadas que sí se desprenden de la captura/código:** (1) buques muy pequeños y esquemáticos contra un mar de color uniforme; (2) siluetas de jugador y enemigo se diferencian más por color que por forma; (3) aros/rangos discontinuos dominan el campo vacío; (4) los estados de combate, velamen y rumbo conviven con el HUD sin una capa visual de mar que los contextualice; (5) las pinturas son realistas, mientras las unidades del mar son iconos geométricos, sin una regla común de contorno/detalle.

## 2. Tres direcciones artísticas

Los valores siguientes son **paletas candidatas**, no tokens ya instalados. `design/system.md` conserva la base CSS real por separado.

### A — Carta de derrota ilustrada (recomendada)

- **Paleta:** mar tinta azul verdoso `#2F7080`; espuma cartográfica `#8FB7B5`; papel carta `#F4EFE4`; tinta profunda `#17365D`; señales de oro `#E0A815`; peligro `#A13C2C`.
- **Detalle:** medio-bajo a escala de combate. Silueta superior legible, aparejo sugerido con 3–5 líneas esenciales, borde oscuro de 1–2 px en tamaño lógico y tramas reservadas a retratos/puertos, no a cada frame del mar.
- **Referencias:** cartas náuticas y vistas de puertos neerlandesas de los siglos XVII–XVIII; trazos de perfil naval asociados a los dibujos de buques de van de Velde; pinturas de puerto ya acreditadas en `assets/yards/` (Wijck, Peeters, Minderhout, Danckerts, Goupy), solo como fuente de época/forma, no para copiar una obra concreta.
- **Riesgos:** demasiada trama vuelve ilegible el casco a 40–64 px; limitarla a masas grandes y contornos. No usar oro para texto pequeño sobre mar claro.

### B — Pixel naval de campaña

- **Paleta:** océano noche `#10243A`; ola `#287C94`; espuma `#C9E6DF`; lona `#D8C7A1`; latón `#F0B44B`; enemigo `#D85B4A`.
- **Detalle:** bajo, pixel-art 2D con rejilla de 2 px lógicos y sprites alineados a celda; animación de 4–6 frames.
- **Referencias:** juegos navales 16-bit y atlas táctico de mapa; islas, barcos y HUD formados por bloques de silueta, no por una textura realista.
- **Riesgos:** las pinturas de barcos y puertos existentes desentonan; habría que reemplazar o separar con claridad las pinturas históricas como biblioteca. El filtrado al escalar y DPR impar puede emborronar pixel art. Más caro redibujar el lote entero.

### C — Diorama de cuaderno de campaña

- **Paleta:** mar azul pizarra `#426F79`; niebla `#D6D9CF`; papel envejecido `#EEE4CC`; casco madera `#704A38`; vela `#D6C6A4`; acento cobre `#B97B4A`.
- **Detalle:** medio/alto; capas con volumen suave y pincel seco, luces cálidas, relieve de costa y olas pintadas. Las fotos reales sirven de puente visual.
- **Referencias:** pintura marítima neerlandesa y vistas portuarias acreditadas ya presentes en `assets/yards/`.
- **Riesgos:** más peso en móviles, muchas variantes de sprite por rumbo/daño, inconsistencia de estilo entre artistas y problemas de contraste bajo niebla.

## 3. Selección recomendada

**Elegir A, Carta de derrota ilustrada.** Es la mejor relación entre personalidad y coste: entrega una identidad histórica conectada a los puertos existentes, pero sus unidades pueden ser vectores/SVG dibujados a resolución lógica, rotados por Canvas y reutilizados sin atlas de animación pesado. Los retratos pintados se quedan como fichas/documentación de buque y puerto; las entidades en movimiento reciben siluetas simples, color de estado redundante con forma y borde, y agua con pocas capas de patrón.

## 4. Manual de estilo propuesto

### Resolución y formatos

- Diseñar en **rejilla lógica 1×**; adaptar el backing store Canvas al DPR y conservar posiciones/snap de píxel al final del cálculo. No hornear 2×/3× versiones para móvil.
- Buque superior: celda de atlas de **96×64 px lógicos**, margen transparente de 8 px; variante lateral de retrato 128×80. La geometría mayor puede bajar a 48×32 para minimapa.
- Fortín/astillero en mapa: 96×96; marca de costa/roca: tile seamless 128×128; icono UI: 24×24 (hit area desde CSS, no desde el dibujo); efecto aislado: 64×64 por frame.
- Lienzos ilustrados fijos: usar WebP/JPEG opaco si no hay alfa. Sprites con transparencia: PNG-8/PNG o WebP lossless solo tras verificar soporte; alternativa SVG inline para iconos/vector.
- No se decide aún cuántos buques entran en un atlas: primero fijar el estilo y medir memoria. Si el atlas excede 2048×2048 o fuerza muchas descargas en móvil, dividir por familias.

### Paleta, luz y contorno

- Mar en base media, sin saturación pura; costa y espuma se separan por valor, no solo por tono. Repetir un patrón direccional suave, sin ruido fino a pantalla completa.
- Luz constante desde arriba-izquierda, una sombra corta bajo casco y una sola línea de brillo. Sin cambiar la iluminación entre facciones.
- Silueta con contorno exterior tinta profunda; detalle interior de menor grosor. En el buque de jugador: filete claro adicional; enemigo: nariz/vela triangular y señal roja; aliado: insignia geométrica verde. Estado distinguible en escala de grises mediante shape/placa.
- Velas crema; casco carbón/madera; latón reservado para objetivo/selección; rojo, ámbar y verde solo mantienen los roles semánticos ya usados.

### Proporciones

- La longitud total del barco determina la escala; todas las clases comparten el mismo ancho de celda y orientación de proa. Variar casco, número de mástiles y forma de velas para reconocer clase a 40 px.
- El minimapa reduce a siluetas de alto contraste con proa indicada; omitir aparejo, ventanas, cañones individuales y textura.
- En HUD, iconos alineados al texto y no más altos que la línea. Mantener el vocabulario serif del astillero; aplicar sans del sistema solo a telemetría compacta donde ya existe.

### UI

- Mantener la navegación y superficies paper/navy ya establecidas; el rediseño transforma primero el mar y los símbolos de acción, no rehace la economía ni el layout de todas las salas.
- Paneles de navegación: fondo marino opaco, línea fina de latón, label claro, números tabulares alineados; en móviles se apilan en bandas plegables sin ocultar velamen, casco, controles de navegación o salida al astillero.
- Contraste objetivo: texto normal ≥4.5:1; estado nunca comunicado únicamente por color. Foco de teclado visible y botones táctiles de al menos 44×44 CSS px cuando haya espacio.

### Animación

- Sin idle obligatorio: barco quieto mantiene escala y lectura. Estela solo al avanzar; vela se inclina con rumbo/viento ya calculado; agua usa deriva lenta de 2–3 capas pequeñas.
- Combate: destello corto al impacto, humo de 3–4 frames, retroceso mínimo; no mover HUD ni cámara por decoración.
- Efectos 4–6 frames, loops de 350–700 ms y sin ciclos sincronizados de todo el mar. Si `prefers-reduced-motion` está activo, quitar oleaje/respiración y mantener flashes de estado en forma estática.

## 5. Prompt maestro reutilizable

> Ilustración de asset para un juego naval HTML5 2D, dirección «Carta de derrota ilustrada» aprobada por el proyecto. Inspiración histórica: carta náutica y perfil de buques neerlandeses de los siglos XVII–XVIII; no copiar pinturas, marcas, banderas ni personajes de referencia. Vista **{VISTA}**, objeto **{SUJETO}**, facción/estado **{ESTADO}**, función en gameplay **{FUNCIÓN}**. Forma dominante simple, silueta reconocible al reducirse a {TAMAÑO_MÍNIMO}px, proa y popa inequívocas, una fuente de luz arriba-izquierda, contorno exterior tinta azul-negra con grosor constante, interiores con máximo tres masas de detalle y trama gruesa muy limitada. Mar y papel usan la paleta del manual: mar tinta `#2F7080`, espuma `#8FB7B5`, papel `#F4EFE4`, tinta `#17365D`, señal oro `#E0A815`, peligro `#A13C2C`; no añadir degradados/ruido que pierdan lectura en móvil. Fondo **{TRANSPARENCIA_O_FONDO}**; encuadre centrado; margen de seguridad {MARGEN}px; proporción {ANCHO}×{ALTO}; sin texto, sin UI incrustada, sin sombra fuera del canvas, sin marcas de agua. Entregar capas/sprites separados, registrar origen, licencia y fecha. Antes de aceptar, comprobar la silueta a 48 px y sobre mar claro y oscuro.

### Sufijos por familia

- **Personaje/crew:** busto a 3/4, uniforme/facción legible por silueta, una expresión neutra y una de alerta; sin armas/pose nuevas que impliquen mecánicas. *Nota:* hoy no hay retratos de tripulación en combate; esto es familia futura.
- **Enemigo:** misma escala y luz de casco aliado; distintivo visual de facción mediante vela/placa/silueta, nunca solo tinte.
- **Buque:** proa hacia arriba en atlas top-down; no dibujar ola/estela en el sprite base, porque son overlays.
- **Tile/fondo:** agua y espuma de mar 128×128 seamless en ambos ejes y densidad baja; costa/roca son segmentos de composición no repetibles, no tiles; el puerto opaco es un fondo 512×256. Ninguna línea de alto contraste cruza un borde sin repetición.
- **UI:** icono vectorial de 24×24, caja de golpe independiente, trazo 2 px lógicos; entregar default, hover, pressed, disabled y focus si es interactivo.
- **Efecto:** 4–6 celdas iguales, origen de pivote explícito, alpha limpio, lectura sin color y ciclo breve no sincronizado.

## 6. Hoja de referencia y siguiente puerta

`04-hoja-referencia.html` es el primer espécimen visual de la dirección A: casco aliado/enemigo, fortín, agua, espuma, marcador, impacto y panel. Es un SVG/vector artesanal dentro del artboard HTML, no una imagen raster generada por IA. El usuario la aprobó antes de producir las familias. La misma hoja gobierna todos los SVG descritos en `assets/asset-manifest.json`.

## 7. Archivos e integración prevista

La ejecución actual usa Canvas 2D propio (`src/ui/sea.js`, `src/ui/ship-canvas.js`); no Phaser aparece en el package de dependencias. Para integrar tras aprobación: cargar un atlas PNG/SVG local una vez, esperar `decode()` antes de dibujar, extraer por `drawImage(image, sx, sy, sw, sh, dx, dy, dw, dh)`, mantener offsets/pivots en un manifiesto JSON sencillo y soltar recursos al cambiar página. No duplicar imágenes por rumbo: girar Canvas alrededor del pivote, probar borrosidad con el escalado/DPR real y guardar como fallback las funciones vectoriales actuales.

**Producción entregada como fuentes SVG editables:** este entorno no ofrece un modelo/herramienta de generación raster. Se authoraron los atlas vectoriales en `design/renovacion-visual/assets/` y se declararon dimensiones, transparencia, IDs, celdas y muestras de integración en los `family.json` y `asset-manifest.json`. No se exportaron PNGs por IA, ni se conectaron estos recursos al runtime; la integración sigue siendo una etapa futura y no altera la jugabilidad.