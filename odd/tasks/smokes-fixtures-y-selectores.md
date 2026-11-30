# Los smokes que mentían sobre el estado del juego

Los fixtures siembran naves que quedan amarradas o en el mar sin querer, y algunos selectores apuntan a controles que ya no existen o no se pueden pulsar. Un smoke que no reproduce su escenario no prueba nada.

## Specs

S184. **Un fixture dice dónde está cada nave.** Regla del modelo: una nave está en el mar cuando `sails !== false` **y** `yardOf(ship) === null` (`src/model/fleet.js:134-136` y `300-304`). Y `yardOf` (`fleet.js:20-23`) resuelve un `yardId` **ausente** al puerto de casa, y `undefined` con posición fuera de astillero a «en el mar» (S163-E).

- **S184-A, una escolta que debe navegar lleva `yardId: null`.** `toRuntimeShip` (`src/model/shipyard.js:124`) no escribe `yardId`. Una escolta sembrada con `sails: true` y sin `yardId` queda amarrada en el puerto de casa y nunca entra al escuadrón, así que el smoke mide el mar sin la nave que dice medir.
- **S184-B, una nave que debe estar amarrada lleva el astillero explícito.** Un smoke que nunca escribe un guardado del mar deja la posición en el origen; con `yardId` ausente, `yardOf` la resuelve por posición y puede dejarla en el mar, fuera de la lista del astillero.
- **S184-C, el control se busca por lo que la regla afirma, no por su orden.** El check de la capitana en la flota es `disabled` («la capitana siempre zarpa», `src/ui/app.js:2550-2551`): un `.first()` sobre `.fleet-item` apunta a un control que no se puede pulsar. La nave cuyo `sails` se puede apagar es `.fleet-item:not(.is-captain)`.

S185. **Un selector de configuración se nombra como el DOM lo nombra.** El id del campo vive en la fila (`data-field-id`), y el input se llama `field-<grupo>.<clave>`: un selector `[data-field-id="combat.maxBonus"] input` no encuentra nada porque el id no está en el input.

## Tasks

| ID | Specs | Qué | Estado |
| --- | --- | --- | --- |
| T1 | S184-A | `yardId: null` en las escoltas de `smoke-escort-dock`, `-racks`, `-range`, `-hud`, `smoke-formation`, `smoke-visible-escorts`, `smoke-state` | hecho |
| T2 | S184-B | Astillero explícito para la capitana en `smoke-two-hulls` y `smoke-sea-save-merge` | hecho, `two-hulls` sigue rojo |
| T3 | S184-C | `.fleet-item:not(.is-captain)` en `smoke-shipyard-buttons` | hecho, siguen 5 aserciones rojas |
| T4 | S185 | `smoke-gunnery`: selector del input, rama `fight`, y la expectativa del ajuste | hecho |
| T5 | S184 | Cerrar los que siguen rojos: `smoke-state` (barras no cambian al disparar), `smoke-two-hulls`, `smoke-visible-escorts`, `smoke-shipyard-buttons`, `smoke-sea-save-merge` | pendiente |

## Log

L1 (verbatim): "si" — autorización del jugador para arreglar los grupos A y B del triage (los fixtures que amarran las naves y la capitana que queda en el mar), y por extensión el grupo D (selectores obsoletos).

L2. Primer pase: **5 de 10 verdes** (`escort-dock`, `escort-racks`, `escort-range`, `escort-hud`, `formation`). Siguen rojos y no se tocaron más:
- `smoke-state`: "firing did not change the bars (before=1774 after=1774)". Las escoltas ya entran al escuadrón, así que el rojo es de otra cosa.
- `smoke-two-hulls`: sigue sin encontrar `[data-refit="hull-a"]`. Con `yardId` explícito la capitana está amarrada, así que hay una segunda causa.
- `smoke-visible-escorts`: no encuentra `.fleet-check[data-sail="<escolta>"]`; el check de una escolta `sails: false` puede no dibujarse.
- `smoke-shipyard-buttons`: "empty fleet must not sail" y "second purchase becomes captain" fallan antes del `.first()`, es decir el escenario de compra cambió por otra razón.
- `smoke-sea-save-merge`: el astillero dice "No estás en ningún astillero". **No es un defecto**: abrir el mar deja a la capitana genuinamente fuera de puerto (S163-E) y el astillero tiene razón. El smoke necesita devolverla a puerto antes de recargar el astillero, o su premisa choca con S163-E.

L3. Segundo pase, sin worker (el subagente murió con `invalid_request` y no llegó a aplicar nada).

**Cerrado de verdad: `smoke-shipyard-buttons`.** Cuatro causas, no una:
1. `#set-sail-btn` existe pero **está oculto** en la pestaña Comprar (S98/S105: el pie muestra sólo lo que la sala necesita). El smoke lo leía desde ahí. Ahora visita Flota para medirlo y vuelve a Comprar para comprar.
2. **Defecto real de UI (S189)**: con flota vacía el botón Zarpar estaba **habilitado** y no hacía nada. `sailOut` se negaba por dentro, pero el botón no lo reflejaba. Y el guard `canSailOut()` tenía el mismo hueco: sin capitana, `captainYard()` es `null` y `captainIsUnderWay()` decía «en el mar». Arreglado: `if (!captain) return false` y `els.setSailBtn.disabled = !canSailOut()` dentro de `renderFleet` (no junto al listener, donde se evaluaba antes de cargar la flota).
3. "second purchase becomes captain" fijaba la regla **anterior a S179**. Medido: la segunda compra se suma a la capitana del astillero (`commandId` compartido), que es la regla vigente. Aserción reescrita.
4. "sailing uses the selected captain" esperaba que zarpara la recién comprada; ahora zarpa la capitana del astillero, que es Golden Hind. Aserción reescrita sobre la regla, no sobre el orden del array.

**Cerrado: `smoke-gunnery`.** Tres cosas, no una: (a) el selector del campo era `[data-field-id] input` y el input se llama `field-<grupo>.<clave>`; (b) el bloque `combat` vive en la rama `fight`, que hay que abrir antes de teclear (S143-D); (c) la expectativa del ajuste por pieza estaba mal medida. Con `gunners-minion` a 1, dos artilleros tripulan **una** pieza por costado (el mar alterna las bandas), así que dispara **1**, no 1 como decía el valor viejo por casualidad. RED observado: dejando el valor de fábrica (0.5), `fired` es 0 y el smoke falla.

**`smoke-visible-escorts`: causa raíz SIN DETERMINAR.** Hecho y verificado con evidencia:
- El fixture ya es correcto: la escolta se marca, `sails: true` se guarda y `world.escorts` la contiene (medido: `escorts: ["esc"]`, x=-120 m).
- `drawEscortShip` **se llama** con ella (log inyectado: `ESCORTS n=1 ids=esc`).
- Pero en el canvas sólo aparece **un** grupo de píxeles de casco (`#3c5a7a`), y es el mismo con y sin escolta. El diff de la banda da 37 px distintos, así que *algo* se pinta, pero el conteo por color no lo separa.
- El smoke anterior muestreaba un punto fijo (652,450); ahora muestrea dos ventanas y sigue en 0/0. **No he encontrado la causa**: puede ser que la escolta se dibuje fuera del canvas, tapada por las barras, o con otro color por `active: false`. No lo doy por arreglado ni por defecto del juego.

**Sigue rojo, sin tocar**: `smoke-state` (la barra de daño del enemigo queda vacía, 2 px), `smoke-two-hulls` (`[data-captain="hull-a"]`), `smoke-sea-save-merge` (la capitana queda fuera de puerto: premisa que choca con S163-E, no es defecto).
