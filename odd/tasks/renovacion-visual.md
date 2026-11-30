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
- T5 | S7-S8 | Author the fleet/hostile vessel sprite family from the approved sheet; map 15 hull ids to archetypes | route: gentle-ai-worker | allowed surface: `design/renovacion-visual/assets/fleet/` | commit: pending
- T6 | S7-S8 | Author the sea/coast/port environment tile and background family | route: gentle-ai-worker | allowed surface: `design/renovacion-visual/assets/environment/` | commit: pending
- T7 | S7-S8 | Author the captain/sailor/gunner/soldier character-token family | route: gentle-ai-worker | allowed surface: `design/renovacion-visual/assets/crew/` | commit: pending
- T8 | S7-S8 | Author the reusable game UI icon family and states | route: gentle-ai-worker | allowed surface: `design/renovacion-visual/assets/ui/` | commit: pending
- T9 | S7-S8 | Author the wake/muzzle/tracer/hit/splash/smoke effects family | route: gentle-ai-worker | allowed surface: `design/renovacion-visual/assets/effects/` | commit: pending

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

Commits de la etapa: `c71c486` (sistema y seguimiento), `5416607` (inventario, tres direcciones, manual y prompt), `e074a83` (hoja inicial), `bf1fd16` (validación/accesibilidad) y `4d007dc` (registro de evidencia).
