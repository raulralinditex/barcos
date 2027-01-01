# Juego de barcos — revisión general, pendientes (lotes F1-F5 y D)

Estado: en curso. Sigue a los lotes A, B, C, E y a las decisiones de mercado, fuertes y viaje (commits 26feef4..4c9df4e en `pesca`). Sin commitear.

## Specs

Todos los diagnósticos vienen de una revisión estática (sin ejecutar). Cada worker DEBE reproducir el síntoma antes de arreglar; si no se reproduce, parar sin tocar y reportar (el lote A descartó así el ítem de la formación por escuadra, y el de la dureza de fuertes quedó como decisión: NO tocar `yards.js` toughness).

### F1 — `src/ui/sea.js`: estado por capitán, restauración y arranque
S1. La pesca es de la pantalla, no del capitán: un único `fishingRecord` sirve a todos los timones (`sea.js` ~6391-6400, ~1675-1683); cambiar de timón no lo mueve (~4836-4900) y al recargar no se restaura aunque la misión guardada esté en fase de pesca. Arreglo: progreso de pesca por capitán, restaurado y reconciliado con la fase de la misión.
S2. Una única `parkedTradeOrder` (~1424-1428, ~1944-1948) suprime la orden del capitán que esté al timón y no cambia al cambiar de capitán (~4836-4900). Arreglo: clave por capitán.
S3. Las demás escuadras pierden la contabilidad de provisiones: el arranque construye reservas sólo para el capitán activo y `state.escorts` (~7164-7172) aunque construye las otras escuadras (~7104-7157); `buildReserves` (`src/model/supply.js` ~37-45) sólo incluye las hulls que recibe. Arreglo: sembrar toda hull a flote desde el mapa guardado.
S4. Las órdenes del timón guardadas no se restauran: `saveGame` escribe destino y acelerador (~659-669) pero el arranque (~6906-7262) nunca los reasigna a `state.activeOrder` / `state.ui.throttle`.
S5. Misiones de comercio en `waiting` no se recuperan: una misión sin ruta queda `waiting` (~1879-1884) y cuando la planificación luego funciona la fase sigue `waiting` (~1886); una venta sin margen también entra en `waiting` (`src/model/trade-mission.js` ~306-316) pero la UI sólo reintenta ventas en `toSell` (~1910).
S6. Un paso de mundo fallido sigue avanzando combate y provisiones (`sea.js` ~6609-6629 protege `updateWorld`, pero ~6664-6685 quema reservas y combate con `dt`).
S7. Un `localStorage` bloqueado puede dejar el mar en blanco: `wireSeaPanels()` llama `applySeaPanels()` antes de `boot()` (~7269-7270) y éste lee `localStorage.getItem` directo (~2065-2071) sin la guarda de las escrituras. Arreglo: proteger la lectura y caer al layout por defecto.
S8. Capacidad de comercio: `squadronCapacityKg` usa los escoltas activos para cada capitán (~1602-1610), y los escoltas de ejecución (~7046-7072) no llevan `capacityKg` (`src/model/formation.js` ~318-340); la carga se coloca sólo en el capitán (~1966-1975). Arreglo: resolver la escuadra correcta y colocar la carga de forma consistente con la capacidad ofrecida (esfuerzo L: puede dividirse; reportar si se deja parte).

### F2 — modelo: fuertes, combate, escuadras remotas, astilleros colocados
S9. El fuego de los fuertes se mide desde (0,0): `src/model/sea-combat.js` ~294, ~376, ~471 (fuego de ocupantes, del fuerte y asaltos), a diferencia de `fireFortAtSquadrons` que acepta la posición del astillero (~231-248). Arreglo: pasar la posición del astillero activo por los tres caminos.
S10. Los fuertes enemigos pueden disparar a velas enemigas: `src/ui/sea.js` ~5010-5019 pasa todos los encuentros a `tickFortCombat` (`sea-combat.js` ~374-381) sin comprobar lealtad. Arreglo: filtrar objetivos por alianza antes de disparar (el cambio puede estar en `sea.js`: permitido SÓLO la llamada a `tickFortCombat`, nada más en ese archivo).
S11. Otras escuadras no recogen salvamento: `src/model/world.js` ~1404-1425 comprueba sólo el barco activo y escoltas, aunque las demás escuadras se avanzan en ~1270-1275 (la UI sólo avanza recogidas de la activa, `sea.js` ~6638-6644: no tocar `sea.js` aquí; si hace falta cambiar la UI, reportar).
S12. Una pelea remota se desengancha por distancia al timón: `world.js` ~1431-1435 compara cada enemigo sólo con `ship`. Arreglo: comparar con el objetivo relevante o con todas las hulls a flote.
S13. La recogida de pertrechos apunta a astilleros de catálogo y no a los colocados: `src/model/yards.js` ~120-133 elige el más cercano con `shipyardById`; `src/model/orders.js` ~81-90 apunta a esas coordenadas. Arreglo: resolver selección y destino desde la misma lista de astilleros del mundo (como ya hace el comercio, `orders.js` ~183-186, ~206-208).
S14. Dos radios de despawn de `src/model/settings.js` ~64-66 no pueden afectar al juego (`world.js` ~1459-1468 tiene la única rama consumidora inalcanzable por la regla de no-despawn): retirar los controles y la rama muerta conservando la regla.
S15. `MARKET_MEMORY.elasticity` (`src/model/commerce.js` ~517-518, ~539-545) se describe como ajustable pero no se lee: retirarlo (o cablearlo SÓLO si un test existente ya lo espera; si no, retirar).
S16. Bucles duplicados: `priceStanding`/`sellStanding` (`commerce.js` ~592-637) y `fortFire`/`occupierFire` (`fort.js` ~390-410, ~669-689): extraer helpers compartidos con política explícita, sin cambiar resultados (probar con los tests existentes + test de equivalencia).

### F3 — render del mar (`src/ui/sea-terrain.js`, parte de dibujo de `src/ui/sea.js`)
S17. Los bajíos se pintan encima de la isla: `sea-terrain.js` ~121-146 rellena arena y tierra y luego cinco polígonos exteriores cerrados (no anillos), cada relleno translúcido cubre el interior. Arreglo: dibujar los bajíos antes de la tierra o con caminos anulares reales; test del orden de pintura.
S18. El terreno estático se reconstruye dos veces por frame (mar y minimapa: `sea.js` ~2354, ~4072, ~6756-6759; `sea-terrain.js` ~76-85, ~121-151, incluidas islas fuera de pantalla). Arreglo: caché de caminos/capas por semilla de terreno y recorte en la vista principal.

### F4 — `src/ui/app.js`, `settings-tab.js`, `catalogue-editor.js`, `catalogue-storage.js`
S19. Las ediciones del catálogo histórico se pierden al recargar: el editor las aplica (`catalogue-editor.js` ~169-188), Configuración dice "guardado" (`settings-tab.js` ~544-552) pero el almacenamiento sólo conserva registros marcados `nueva` (`src/model/catalogue-storage.js` ~26-30). Arreglo: persistir los overrides históricos aparte de los registros de fábrica y restaurarlos en el arranque.
S20. Los borradores de Configuración se descartan: entrar a Configuración llama `repaintSettingsForLanguage()` (`app.js` ~1535) y reconstruye desde los valores aplicados (`settings-tab.js` ~536-540); cambiar de idioma hace lo mismo (`app.js` ~4127-4132). Decisión tomada por mí (reversible): CONSERVAR el borrador en esos repintados, no avisar.
S21. El botón de zarpar se habilita con `selectedCaptainId` (`app.js` ~3204-3205) pero la salida usa `refitId` sólo en Flota (~2773-2782); tras comprar, `selectedCaptainId` se fija aparte (~1337-1341) y con una capitana ya en el mar el modelo no devuelve salida si no se pasa selección (`fleet.js` ~558-568). Arreglo: pasar la selección explícita del botón; mantener la semántica de Escape/visita.
S22. El refit manual muestra días de suministro viejos tras editar: el input escribe `state.days` (~767-771) pero cada repintado prefiere el valor guardado del mar (~712-717). Arreglo: inicializar el borrador desde el suministro vivo una vez y mostrar el borrador hasta guardar/descartar.
S23. Rearm oculta un servicio que puede hacer: el handler puede contratar artilleros que faltan (~3549-3555) pero el botón se oculta si no faltan proyectiles (~3384-3388); el aviso informa lo planeado aunque la bolsa no alcance (~3551, ~3573-3577). Arreglo: cotizar y habilitar ambos servicios, informar sólo lo comprado.
S24. Créditos opcionales bloquean el arranque: el boot espera `loadCredits()` (~4149) y una respuesta no-OK de créditos de barcos corta antes de pedir los de astilleros (~969-985). Arreglo: pedirlos de forma independiente, sin bloquear el arranque, y repintar las imágenes al llegar.

### F5 — scripts, tests de apoyo e i18n
S25. `scripts/smoke-buy-hull.mjs` falla ya en HEAD (TimeoutError ~línea 98: supone que la app abre en Comprar, pero con flota guardada abre en Flota, `app.js` ~4241). Arreglo: corregir el smoke (no la regla de entrada).
S26. `scripts/smoke-yard-selector.mjs` falla ya en HEAD con "element is not enabled": diagnosticar y corregir el smoke o, si es un defecto real del producto, reportarlo sin tocar `src/`.
S27. `scripts/smoke-sea.mjs` (~32-36, ~75-99) recoge errores y snapshots pero no afirma nada ni falla; `scripts/smoke-supply-recall.mjs` (~19, ~107-145) dice probar persistencia tras recarga pero nunca recarga, y su comprobación del puerto más cercano acepta destinos incorrectos; `scripts/smoke-sea-frame-guard.mjs` (~17, ~101-110) dice avanzar el reloj del mundo pero sólo cuenta frames y no falla ante errores (permitir su único error inyectado esperado). Arreglo: afirmaciones reales y salida distinta de cero.
S28. Duplicación de arranque/fixtures en los 141 smokes (navegador, recolección de errores, nave de ejemplo `smoke-fort*.mjs`, limpieza) y en tests (`test/trade-arrival-band.test.js` ~23-37 y `test/defence-captain-holds.test.js` ~23-37; `test/fleet-mooring.test.js` ~7 y `test/fleet-berths.test.js` ~14). Arreglo: extraer `scripts/lib/` y un helper de fixtures de test SÓLO aplicándolo a los archivos nombrados aquí (no tocar los otros ~130 smokes; sin cambiar su comportamiento); no editar tests existentes salvo estos cuatro y sólo para importar el helper.
S29. `test/i18n-catalogue.test.js` ~113-158 acepta prefijos enteros (`catalogue.`, `sea.`) como "usados": endurecer la comprobación con referencias literales más familias dinámicas enumeradas, sin dejar claves realmente huérfanas pasar (si aparecen claves huérfanas reales, listarlas y eliminarlas de es/en).

### D — refactors grandes (solo tras F1-F5)
S30. Partir `boot()` (405 líneas), `drawSea` (210), `enterShipyard` (199) y `frameOnce` (188) de `src/ui/sea.js` y `updateWorld` (576) de `src/model/world.js`; unificar la serialización de combatientes y la restauración de racks (`sea.js` ~628-640, ~4718-4734, ~7048-7064, ~7194-7210 contra `world.js` ~2187-2199); romper ciclos `world ↔ formation ↔ orders ↔ yards ↔ fort ↔ combat` moviendo constantes/física a módulos de bajo nivel. Sin cambio de comportamiento; orden de fases de `updateWorld` intacto.

## Tasks

- T1 (S1-S8) estado por capitán y arranque en sea.js — route: worker — commit: c71c36a
- T2 (S9-S16) modelo: fuertes, combate, escuadras, astilleros — route: worker — commit: 93dd29d (modelo) + a0ff051 (UI del mar)
- T3 (S17-S18) render del terreno — route: worker, DESPUÉS de T1 (comparte sea.js) — commit: —
- T4 (S19-S24) UI de astillero y catálogo — route: worker — commit: c604a99
- T5 (S25-S29) smokes, fixtures, i18n — route: worker — commit: a1ace1e
- T6 (S30) refactors grandes — HECHO por partes — commits: ciclos de imports en 05e65bb; dedupe de combatientes en 5ff96cc; `boot()` en 6f72668; `drawSea()` en 4758dba
- T7 verificación independiente final (gentle-ai-verify) de T1 y T2 (guardado y fuertes) — commit: —

### Estado por spec

- Cerradas: S1-S7 (T1), S9-S13 (T2), S19-S21, S24 (T4), S25-S27 (T5).
- PARCIALES, no cerrar sin revisar:
  - **S8** (capacidad de comercio): el diff de T1 sembró las reservas de todas las hulls a flote, pero `squadronCapacityKg` (`sea.js` ~1602-1610) y la colocación de carga en el capitán (~1966-1975) siguen sin tocar. Esfuerzo L: decidir si se parte o se deja.
  - **S14**: HECHO (84e1c63): los dos radios eran inertes (`forgetsForDistance = false`); se quitaron filas, etiquetas, constantes y código muerto. Autorizado editar `test/review-f2.test.js:78`.
  - **S15**: `MARKET_MEMORY.elasticity` NO aparece en `src/model/commerce.js`. El diagnóstico original era falso o ya se retiró: confirmar con `git log -S elasticity` antes de tocar nada.
  - **S16**: `fortFire`/`occupierFire` YA comparten `fireYardBattery` con distinto `readyGuns` (hecho). `priceStanding`/`sellStanding` (`commerce.js:613`, `:626`) siguen separados.
  - **S28**: `scripts/lib/` no existe. Sólo se extrajo `test/helpers/fleet-fixtures.js`; el arranque común de los smokes no se extrajo.

## Log

L9. Deuda revisada (pedido: "dale con la deuda"). Medido con tres sondas sobre `applyIntent`, no con la ficha:
  - La promoción con un casco duplicado en `escorts` y `squadrons` **se rechaza entera**: `written: false`, guardado intacto. La secuencia C→A→B de L6 ya no deja el registro bajo la clave equivocada.
  - La mudanza de timón con duplicados también se rechaza sin escribir.
  - La tabla `escorts` vacía no se persiste en la orden compuesta que probé.
  Es decir: los límites de L6 quedaron cerrados por 3a45ad2 y ec4bbd0, que ya estaban. La ficha los seguía listando como abiertos. Queda SIN probar el caso de promoción compuesta hacia un casco ausente de la flota, que sigue siendo el único de los seis que no verifiqué.
  - `smoke-levels.mjs`: ARREGLADO (33b6499). No era un defecto del juego: el smoke asumía que el modo por defecto era "batalla por nivel" y desde S384 el defecto es conquista. Ahora pide el modo explícitamente (clave `barcos:mode:v1` en cada página, fuera del guard de página nueva) y el mundo guardado nombra su propio modo. Probado en los dos sentidos: rojo sin el cambio, verde con él, y rojo otra vez saboteando `advance` en `by-level.js`.
  - Batería completa de 144 smokes: 12 rojos. Uno (`smoke-two-captains`) era regresión de mi dedupe: `restoredCombatant` devuelve un objeto NUEVO y las escoltas aparcadas refrescaban el objeto viejo, así que un casco hundido volvía `fighting` con casco 0 y nunca se podaba. Arreglado en 282b0d9, con test unitario que fija por qué importa el orden. Los otros once ya estaban rojos contra 4d371e1, CONFIRMADO por un verificador independiente: los once reproducen con mensajes byte-idénticos en un worktree aislado en 4d371e1, y sus ficheros de smoke son idénticos entre base y HEAD (lo único que cambió en `scripts/` es `smoke-levels.mjs`). Son defectos preexistentes fuera del alcance de esta sesión: `smoke-damage-trail`, `smoke-escort-racks`, `smoke-flags`, `smoke-mode-restart`, `smoke-mode-save`, `smoke-opening-broadside`, `smoke-rename-ship`, `smoke-safe-zone`, `smoke-soldiers`, `smoke-swivel`, `smoke-turning`. Control: `smoke-two-captains` está verde en base y en HEAD.

L8. S30 cerrada (decisión del jugador: "metete con esas tres tareas que faltan", y al pedir el alcance "sigamos tu recomendacion"). Medido antes de tocar nada, la ficha estaba vieja: `enterShipyard` ya eran 15 líneas (la ficha decía 199), `frameOnce` 66 (188), `updateWorld` 101 (576), `drawSea` 156 (210) y `boot` 259 (405); el análisis de dependencias de todo `src/` da CERO ciclos, el último se cerró en 05e65bb. Se hicieron las tres que quedaban vivas:
  - 5ff96cc: `restoredCombatant` en `src/ui/sea-combat-record.js` reemplaza los cuatro bloques copiados a mano en el arranque del mar (escoltas del timón, capitanas aparcadas, sus escoltas y el combatiente del jugador). Dos de las cuatro copias ya habían derivado (S50, S122). `test/sea-restored-combatant.test.js` (7).
  - 6f72668: `boot()` de 259 a 10 líneas, en nueve pasos cuyo orden es el contrato. `bootSave` devuelve los dos registros y `bootFleet` el seed, así que ningún paso cierra sobre locales del boot. Los dos finales de pantalla copiados a mano (el mar observado volvía antes, el que navega caía al final) quedan en un `bootScreen` que sabe qué mar abre. Se borra `savedCombatBlock`, que se calculaba y nunca se leía. `test/sea-boot-steps.test.js` (4).
  - 4758dba: `drawSea()` de 156 a 40 líneas, en seis capas cuyo orden es la regla. `drawSeaLand` se queda con `drawTerrain` y `drawFishingGrounds` juntos, para que ningún corte entierre un astillero bajo su playa (S343/S344) ni pierda el caladero (S440). `test/sea-draw-layers.test.js` (5).
  Verificación: `npm test` **2459/0**; smokes verdes `smoke-refit-boot`, `smoke-refit-restart`, `smoke-sea`, `smoke-fleet-squadrons`, `smoke-fleet-panels`, `smoke-minimap-camera`, `smoke-sea-zoom`. Un intento intermedio del split de `boot()` dejó `smoke-refit-restart` rojo (se perdía el daño guardado del casco y el aparejo, y los cañones no se reconstruían): era un bloque de retorno temprano duplicado, detectado por el smoke y no por la suite; se rehizo el split desde `git checkout` y volvió a verde.
  NO se tocan `updateWorld`, `enterShipyard` ni `frameOnce`: ya están en 101, 15 y 66 líneas y `updateWorld` es una secuencia plana de pasos puros cuyo orden de fases la propia spec pide intacto.

L1. Usuario (inicio de la revisión): "en el proyecto de los barcos, es hora de hacer una revision general del codigo, como mejorarlo, codigo muerto, codigo repetido que se podria reusar, etc, etc"
L2. Usuario tras los lotes A-E, decisiones de mercado/fuertes/viaje: "esplicame lo del ajuste voyage.showTravelButton" → "el 1" → "con todo" (= hacer todo lo que quedaba pendiente de la lista anterior: bugs de sea.js, combate y fuertes, UI de app.js que quedó fuera, los dos smokes que fallan y el Lote D).
L3. Decisiones ya tomadas por el usuario que NO se reabren: la dureza de los fuertes de conquista se queda en 1 (documentado en `yards.js`); el test de mercado sólo cambió de título (el bucle de oro del mismo puerto queda como conocido); `voyage.showTravelButton` y el modelo de viaje se eliminaron.
L4. El usuario confirmó que se pueden modificar tests/smokes afectados por las eliminaciones, y el repaso pide arreglar smokes defectuosos (S25-S27). Un test EXISTENTE de `test/` que falle por un cambio nuevo: parar y reportar (regla global de AGENTS.md), no editarlo.

L5. Usuario (decisiones finales): S8b no se hace; S14 y G7 autorizados y hechos (84e1c63, 69b5b77); premio capturado sin tripulación se mantiene (se rinde); G4/G5 cerrados por ahora; los avisos preexistentes del registro `player` se dejan; botón "Vender todo" pedido y hecho en la pestaña Mercado (ca47f1d; salta la carga reservada por misiones y la pesca activa).
L6. Registro `combat.player` (commits 7eb8f13, f6ba3e2, 3a45ad2, ec4bbd0). El usuario decidió ("vamos con tu recomendación") cerrar en ec4bbd0 y anotar los límites. Quedan SIN arreglar, todos con guardados editados a mano o con claves duplicadas que el escritor del mar (`sea-save.js:106-114`) no produce:
  - Con copias duplicadas del mismo casco en `escorts` y `squadrons`, una secuencia C→A→B deja el registro de B bajo `squadrons.A` y los dos lectores devuelven null (el combate queda intacto pero el timón del mundo cambia; el dueño se vuelve a deducir del mundo).
  - Una promoción compuesta (promoción + timón) hacia un casco ausente de la flota, o con copias duplicadas del timón portado, no es atómica.
  - Puede persistirse una tabla `escorts` vacía en una orden compuesta (1 de 6024 casos aleatorios).
  - Preexistentes (también en 23182e9): un bloque `player` sin dueño identificable se atribuye al casco elegido; un timón directo a un casco amarrado sin la bandera `moored` se acepta; `world.combat` indexado por casco se pierde en una escritura de timón.
  - Camino de arreglo si se retoma: rechazar la orden entera (`combat-conflict`) sin escribir; exige editar `test/records-writes.test.js:229-246` (su flota omite capB) y que `src/ui/app.js` (~3031-3041, 3362-3375, 3718-3732, 2639-2642) respete el rechazo.
L7. Estado final de la revisión: Lotes A-F, H, S8a, S14, S27, S29, T6a, T6b, G1-G3, G6, G7 hechos. Abiertos: S30 resto (ciclo `world → modes/index → by-level`, requiere diseño) y la forma de entrega de la rama `pesca` (más de 580 commits sobre `origin/main`, nada publicado).
