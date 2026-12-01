# Barcos — visual refresh
Branch: `design`; preserve gameplay and the existing Canvas/HTML runtime.
This design stage ends at the approval of one reusable reference sheet; asset-family production follows that approval.

## Specs

S1. Analyze the provided captures and list all visual assets. User: "Analiza estas capturas y haz una lista de todos los assets visuales."

S2. Propose three coherent art directions, each with palette, detail level, references and risks. User: "Propón 3 direcciones artísticas coherentes, con paleta, nivel de detalle, referencias y riesgos de cada una."

S3. Choose the best direction for a lightweight, mobile-compatible HTML5 game. User: "Elige la mejor opción para un juego HTML5 ligero y compatible con móvil."

S4. Produce a style manual covering resolution, palette, lighting, outlines, proportions, UI and animation rules. User: "Crea un manual de estilo: resolución, paleta, iluminación, contornos, proporciones, UI y reglas de animación."

S5. Produce a reusable master prompt for characters, enemies, tiles, backgrounds, UI and effects. User: "Genera un prompt maestro reutilizable para personajes, enemigos, tiles, fondos, UI y efectos."

S6. Make the reference sheet the first visual deliverable and obtain approval before family production. User: "Genera primero una hoja de referencia aprobada."

S7. After approval, create visual asset families using that reference consistently. User: "Después genera los assets por familias, usando siempre esa referencia."

S8. Specify needed files, dimensions, transparency, sprite sheets and integration into Canvas/Phaser. User: "Indica qué archivos necesito, dimensiones, transparencia, spritesheets y cómo integrarlos en mi código Canvas/Phaser."

S9. Do not change gameplay mechanics at this stage. User: "No cambies la mecánica del juego todavía."

## Tasks

- T1 | S1 | Inventory captured screens, existing raster assets and procedural renderers | route: parent | done | evidence: six captures; 27 ship paintings and 5 port paintings; no Phaser dependency | commit: `5416607`
- T2 | S1-S4 | Sync the existing CSS tokens, propose three directions, select one, and write the style manual | route: parent | done | evidence: `design/system.md`, `design/system.html`; option boards rendered at 1440×900 and 390 CSS px | commit: `c71c486` (sync); `5416607` (directions/manual); `bf1fd16` (final board/accessibility check)
- T3 | S5,S8 | Write the reusable family prompt and technical file/integration plan | route: parent | done | evidence: `design/renovacion-visual/brief.md` | commit: `5416607`
- T4 | S6 | Create the first self-contained reference-sheet artboard; keep family generation gated on approval | route: parent | done | evidence: `04-hoja-referencia.html`; 1440×1000 rendered, mobile no horizontal overflow; canvas open | commit: `e074a83` (initial); `bf1fd16` (final sheet)
- T5 | S7-S8 | Produce fleet/hostile vessel atlas and hull-id mapping | route: parent (worker partial output validated) | done | evidence: 15 IDs match row-major entries in ally and hostile sheets; transparent 640×288 cells 128×96; 5-archetype specimen also present | commit: `28a0e47`
- T6 | S7-S8 | Produce sea/coast/harbor environment assets and state tiling rules | route: parent (worker partial output validated) | done | evidence: 128×128 ocean/shallow overlays seam-check 0 mismatches; coast fragment non-tileable; opaque 512×256 harbor backdrop | commit: `d15e55c`
- T7 | S7-S8 | Produce captain/sailor/gunner/soldier role tokens | route: parent (worker partial output validated) | done | evidence: transparent 256×64 sheet; decorative, no current character mechanic | commit: `401d8cf`
- T8 | S7-S8 | Produce reusable game UI icon sheet and state guidance | route: parent (worker partial output validated) | done | evidence: 12 transparent 32×32 icons in 192×64 atlas | commit: `4691919`
- T9 | S7-S8 | Produce wake/muzzle/impact/splash effect strips | route: parent (worker partial output validated) | done | evidence: 4×6 transparent frames, each 64×64, atlas 384×256 | commit: `6af610d`
- T10 | S8 | Consolidate file dimensions, transparency, atlas maps and current Canvas integration sample | route: parent | done | evidence: `design/renovacion-visual/assets/asset-manifest.json`; 15 files exist and JSON parses | commit: `12317aa`
- T11 | S7-S9 | Integrate the approved SVG families into a runtime asset path and preload/cache them without mechanics | route: parent | done | evidence: 6 SVGs in `assets/visual-v1/`; atlas lookup tests (4) pass; `preloadVisualAssets()` runs at boot, all six decode in Chromium (640×288, 128×128, 384×256, 192×64); npm test 1346/1346 | commit: pending
- T12 | S7-S9 | Render the sea, vessels, environment and effects from the approved art while preserving current state/controls and fallbacks | route: parent | done | evidence: Chromium screenshots with art and with assets blocked (procedural fallback) both render; hulls, ocean/shallow patterns, wake/muzzle/impact/splash sprites; HUD speed/heading unchanged | commit: pending
- T13 | S7-S9 | Apply the UI/icon visual assets in the existing HTML/Canvas HUD and check mobile layout | route: parent | in progress | evidence: 21 decorative icons applied, visible in desktop screenshot; mobile layout NOT yet checked | commit: pending
- T14 | S9 | Verify visuals in browser and run functional checks proving mechanics unchanged | route: parent | pending | commit: pending

## Log

L1 (verbatim): "Tengo un juego HTML5 con gráficos pobres. Quiero mejorarlo visualmente
sin cambiar todavía la jugabilidad.

1. Analiza estas capturas y haz una lista de todos los assets visuales.
2. Propón 3 direcciones artísticas coherentes, con paleta, nivel de detalle,
   referencias y riesgos de cada una.
3. Elige la mejor opción para un juego HTML5 ligero y compatible con móvil.
4. Crea un manual de estilo: resolución, paleta, iluminación, contornos,
   proporciones, UI y reglas de animación.
5. Genera un prompt maestro reutilizable para personajes, enemigos, tiles,
   fondos, UI y efectos.
6. Genera primero una hoja de referencia aprobada.
7. Después genera los assets por familias, usando siempre esa referencia.
8. Indica qué archivos necesito, dimensiones, transparencia, spritesheets
   y cómo integrarlos en mi código Canvas/Phaser.
9. No cambies la mecánica del juego todavía."

L2 (evidence and selection). Se capturaron las seis salas existentes desde el navegador; 27 pinturas de buques y 5 pinturas de puerto están ya en `assets/`, y el resto de los sprites del mar se dibuja en Canvas 2D. La recomendación es A, «Carta de derrota ilustrada», por legibilidad móvil, coste bajo y continuidad con las pinturas históricas acreditadas. Se escribió el manual y prompt maestro en `design/renovacion-visual/brief.md`; sistema existente sincronizado en `design/system.md` y `design/system.html`. Artboards: `01-carta-de-derrota.html`, `02-pixel-campana.html`, `03-cuaderno-pictorico.html` y `04-hoja-referencia.html`. La hoja es un espécimen vectorial artesanal, no una imagen raster generada; quedó abierta en el canvas. El entorno no tiene herramienta de generación raster habilitada; la producción será en SVG local editable, aceptada como opción junto con la hoja.

L3 (approval; selected option label verbatim): "Aprobar esta referencia". La hoja `04-hoja-referencia.html` queda aprobada como fuente de estilo para cinco familias de SVG: flota/enemigos, entorno, tripulación, UI y efectos. Ninguna mecánica del juego cambia; los assets viven en `design/renovacion-visual/assets/` hasta que una implementación futura los integre.

L4 (asset-family production and verification). Los cinco workers terminaron con `invalid_request` después de dejar salidas parciales en superficies disjuntas; no se relanzó la misma ejecución. El parent cerró y validó los SVG/metadatos. `fleet-ally.svg` y `fleet-hostile.svg` mapean los mismos 15 IDs; ocean/shallow repiten con 0 diferencias en bordes y coast es explícitamente un segmento no repetible; harbor backdrop opaco. Los cinco atlas se renderizaron en Chromium; alpha presente en sprites/overlays transparentes, harbor totalmente opaco, dimensiones coinciden con metadatos. Manifiesto global: 15 referencias existentes, 0 faltantes, JSON válido. No se conectó ningún asset al runtime ni se cambió la mecánica.

L5 (commits de las familias). T5 `28a0e47`; T6 `d15e55c`; T7 `401d8cf`; T8 `4691919`; T9 `6af610d`; T10 `12317aa`.

L6 (verbatim, continuation): "sigue". Accepted the offered visual-only integration step: make the approved SVG families visible in the game using its current Canvas 2D runtime; do not alter gameplay mechanics.

L8 (ejecución T11-T13). Se conectó el precarga en `boot()`; el dibujo mantiene el fallback procedural mientras no decodifique. Verificado con y sin assets bloqueados: ambas capturas renderizan. Se eliminó un bloque CSS duplicado de iconos.

L7 (integration map). Explorer mapped the renderer points and safe constraints: the game frame draws `drawSea` then `drawMinimap`/wind/HUD; sea Canvas uses DPR backing store with CSS logical coordinates; minimap and wind canvases use their own pixel sizes. No preload/cache existed. Async loading must be non-blocking and every draw path keeps its procedural fallback. The `drawImage` cell mapping is now pure-tested; SVG files are copied to `assets/visual-v1/` for the runtime.

Commits de la etapa: `c71c486` (sistema y seguimiento), `5416607` (inventario, tres direcciones, manual y prompt), `e074a83` (hoja inicial), `bf1fd16` (validación/accesibilidad), `4d007dc` (registro de evidencia). Assets en curso de commit.
