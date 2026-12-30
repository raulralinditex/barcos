# Juego de barcos — revisión general, lote E (bugs de UI de bajo riesgo)

Estado: cerrado y verificado. Sigue al lote A-D de la revisión general (commits f460bb3..bfe96f4 en `pesca`). Sin commitear.

## Specs

S1. Escape cierra primero la imagen ampliada y NO zarpa en esa pulsación. Hoy los listeners de cierre quitan la clase de zoom (`src/ui/app.js` ~1019-1020, ~1094-1095) antes de que el handler de zarpar la compruebe (~2843-2855), y éste tampoco mira la imagen del astillero. Arreglo: un único manejo de Escape que se consume si cierra alguna ampliación.
S2. La lista de misiones activas repinta cuando cambia el idioma, el nombre del capitán, la carga o la ruta. La firma de repintado (`src/ui/app.js` ~2442-2445) no incluye lo que el renderizado muestra (~2451-2528), ni `translator.language`; el mensaje de lista vacía también se queda en el idioma anterior.
S3. El panel de duelo muestra la distancia y el nombre actuales. La firma de repintado (`src/ui/duel-panel-view.js` ~93-97) excluye distancia y nombre aunque se muestran (~110, ~126-130).
S4. Importar ajustes refleja la visibilidad de paneles importada en los controles. Hoy la importación escribe el layout y sincroniza sólo los numéricos (`src/ui/settings-tab.js` ~526-530); los checkboxes se inicializan al construir la tarjeta (~269-280).
S5. Editar el catálogo en Configuración refresca las estanterías de la pestaña Comprar (`renderHulls()` / `renderPieceSelect()` en `src/ui/app.js`), no sólo al cambiar de país/idioma y en el arranque (~518-520, ~4107-4109, ~4231-4232).
S6. Cambiar de astillero en el cuaderno de Comprar reconcilia el catálogo (cascos y piezas disponibles del astillero visto) y rehace los selectores (`renderYardRooms()` ~1799-1804; disponibilidad ~439-448, ~482-487), y `launch()` (~1273-1284) rechaza comprar un casco que el astillero visto no vende. Los refits de barcos ya poseídos no cambian.
S7. La compra mantenida (mantener pulsado) no se detiene en el borde de diez unidades. `holdBuyTotal` (`src/model/commerce.js` ~196-210) devuelve `1 + 10n`, y la repetición pide diez (`src/ui/app.js` ~2666-2674): con un techo de exactamente diez devuelve uno y la repetición se corta aunque cupiera un lote entero. Además el cálculo de espacio pasa kilogramos como unidades (`app.js` ~2652-2657, `commerce.js` ~231-234). Arreglo: capacidad de repetición calculada en unidades de mercancía, con tests de los bordes exactos.
S8. Quitar el listener duplicado de navegación al refit (`src/ui/app.js` ~3866-3870; el listener de flota ~3512-3521 ya selecciona el barco y abre Flota) y el estado `builderScreen` que sólo se escribe (~1418, ~2210-2211), previa comprobación de que los tests/smokes de navegación siguen pasando.

## Tasks

- T1 (S1, S2, S3, S4, S8) UI repintados y Escape — route: worker — commit: 3c4a6bb (hecho)
- T2 (S5, S6) catálogo y comprar — route: worker — commit: 30e0b5a (hecho)
- T3 (S7) compra mantenida — route: worker — commit: a0d07fc (hecho)

## Log

L1. Usuario (inicio de la revisión): "en el proyecto de los barcos, es hora de hacer una revision general del codigo, como mejorarlo, codigo muerto, codigo repetido que se podria reusar, etc, etc"
L2. Usuario: "arranca con A" / "si" / "seguimos con C" / "otro lote". El lote E es el conjunto de bugs de UI pequeños y claros del informe de `app.js` (los puntos 4, 5, 8 y 14 del informe quedan fuera: requieren decisión o reproducción previa; 3 y 7 también).
L3. Los diagnósticos de S1-S8 vienen de una revisión estática (sin reproducir). Cada worker DEBE reproducir primero el síntoma (test o script) antes de arreglar; si no se reproduce, parar y reportar sin tocar.
