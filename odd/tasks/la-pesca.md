# La pesca

Estado: abierta (S437-S440). Rama: `pesca`.

La actividad que `odd/tasks/bajio-junto-a-las-islas.md` dejó especificada y sin implementar (T6, A1-A4).
El bajío ya existe y se dibuja; lo que falta es que se pueda **hacer algo** en él.

## Specs

S437. **Se pesca en el bajío, y solo en el bajío.** Spec A1 del bajío.
- Pescar exige estar en agua baja pegada a la costa, y el casco tiene que caber: es la primera actividad del juego que la profundidad decide.
- Un casco de calado profundo no puede pescar donde no flota. La regla usa `runsAgroundAt`/`shoreDepthAt`, que ya existen, y no inventa una segunda geografía.

S438. **Pescar cuesta tiempo, y el tiempo es del juego.** Spec A2.
- La pesca ocupa a la capitana y produce **carga que va a la bodega**, con su masa y su precio. No es oro que aparece.
- Respeta `computeBudget`: una bodega llena hunde el barco, así que la pesca se detiene cuando no cabe más.
- Se mide en segundos de tiempo de juego, como el resto de las duraciones del juego (no en frames).

S439. **La pesca no rompe el modo solo.** Spec A3.
- Corre en el modelo puro, sin DOM, y se puede probar sin navegador.
- **No gasta tiradas del cursor del mundo**: lo que rinde lo decide la posición y el tiempo, no el azar del combate. Un test lo verifica comparando el cursor antes y después.

S440. **El jugador ve dónde se pesca y qué está pasando.** Spec A4.
- El caladero se dibuja en el mar (el bajío ya se pinta; falta la señal de que se puede pescar ahí).
- El HUD dice si está pescando, qué lleva y cuánto falta.
- Sin señal, la actividad no existe.

## Tasks

- T1 — S437: `src/model/fishing.js` puro: ¿se puede pescar aquí? (profundidad + casco + bodega). Test primero.
- T2 — S438: el estado de la pesca en el tiempo de juego: avance por segundo, carga producida, tope de bodega, y que respeta `computeBudget`.
- T3 — S439: el cursor del mundo no se mueve; la pesca no toca el azar del combate.
- T4 — S440: el mar: empezar/parar la pesca, el HUD, la señal en el bajío, i18n es/en.
- T5 — Verificación: `npm test`, `smoke-sea`, y un smoke nuevo de la pesca end-to-end.

## Log

L1 (pedido, verbatim): "continua hasta que no tengoamos ninguna tare pendiente, luego, en otra rama llamada pesca, implementas la pesca".

L2 (la especificación que ya existía): `odd/tasks/bajio-junto-a-las-islas.md`, specs A1-A4 y T6, con la decisión del jugador de entonces: "la pesca queda para después… la actividad va como feature propia cuando el refugio ya se haya jugado". El bajío ya está implementado y dibujado (T1-T5 de esa ficha cerradas), así que la condición está cumplida.

## Cierre

Versión: comportamiento nuevo, sin romper saves.

**`src/model/fishing.js`** (puro, sin DOM, sin reloj, sin `Math.random`): `canFish` responde si el casco puede pescar ahí desde la geografía del propio mar (`terrainFor`/`depthAt`/`runsAgroundAt`/`shoreDepthAt` — no una segunda geografía), y `fishStep` avanza la pesca en **segundos de juego** y descarga **carga** en la bodega a través del `cargoMaxKg` de `computeBudget`.

**El rendimiento lo decide la posición y el tiempo**, nunca una tirada: `richness` es la proporción de agua somera en un anillo alrededor del casco, y la tasa es `(0.25 + 0.75*richness) / secondsPerUnit`. El cursor del mundo queda intacto — verificado: `rngState` no cambia.

**Medido**: en el caladero de seed 4, con la pesca activa, 10 segundos de juego rinden 1 unidad de sal (320 kg, 18 de oro). Determinista: 20 pasos de 1 s y 4 de 5 s dan el mismo resultado al kilo.

**Un falso positivo propio, que vale anotar**: mi primera sonda dio "0 unidades en 60 segundos" y "el caladero no es pescable". Las dos cosas eran de la sonda, no del juego: (a) probaba el **punto exacto** del marcador, que está pegado a la orilla, y el caladero es pescable a 60 m de ahí; (b) `normaliseFishing(null)` da `active: false`, y mi sonda nunca activó la pesca. Con `active: true` y la posición correcta, rinde. El smoke end-to-end lo confirma: bodega 0 → 640 kg (2 unidades de sal).

**Where**: `src/model/fishing.js` (nuevo), `src/ui/sea.js` (tecla P, fila del HUD, banner, marcas del caladero con niebla), `src/model/settings.js` (`time.fishingSecondsPerUnit`), i18n es/en, `test/fishing.test.js` (18), `scripts/smoke-fishing.mjs`.

**RED**: 6 pass / 12 fail al principio (`ERR_MODULE_NOT_FOUND` + las reglas de pantalla); 15/3 con el módulo pero sin cablear. Sabotaje para probar que las reglas muerden: desactivar la compuerta de calado rompe solo "un casco profundo es rechazado del bajío" (17/1); aplanar `yieldPerSecond` a una constante rompe solo "lo que rinde lo decide la posición" (17/1).

`npm test` **1995/1995**. Smokes verdes: `smoke-fishing` (nuevo), `smoke-sea`, `smoke-sea-frame-guard`, `smoke-trade-mission`.

**Dos cosas para una revisión**: la fila del HUD se crea en tiempo de ejecución (`ensureFishingRow`) porque `sea.html` quedaba fuera de las superficies permitidas — merece su markup propio; y el registro de pesca vive en el módulo, así que recargar empieza con la red vacía (la carga sí sobrevive, porque es la bodega).
