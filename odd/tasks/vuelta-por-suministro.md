Cuando un barco se queda sin suministro, la escuadra pone rumbo al astillero propio más cercano y se reabastece al llegar.

Hoy un casco seco sólo muestra un aviso: sigue navegando, no se detiene y no vuelve a puerto. La regla nueva le da a ese momento una consecuencia.

## Specs

S302. **Una escuadra seca vuelve sola al astillero propio más cercano.** Pedido (verbatim): "ahora vamos a hacer que cuando lun barco se queda sin suministro, se va al astillero propio mas cercano". Decisiones del jugador (verbatim): "Vuelve la escuadra entera (Recomendada)", "Reabastece al llegar (Recomendada)", "La vuelta gana (Recomendada)".

- **S302-A, se dispara cuando un casco de la escuadra se queda seco.** El suministro es por casco. Como un escolta no navega por su cuenta —siempre sigue a su capitana—, la unidad que vuelve es la escuadra: si la capitana o cualquiera de sus escoltas se queda a cero, la escuadra entera pone rumbo al astillero.
- **S302-B, el destino es el astillero propio más cercano.** "Propio" es del jugador (`OWNER.player`), no neutral. Entre los propios se elige el más cercano a la capitana de esa escuadra. Si no hay ninguno propio, la regla no hace nada: se mantiene el aviso de hoy.
- **S302-C, la vuelta reemplaza la orden que hubiera.** Una orden manual de destino o de recogida en curso se cancela, y el jugador ve el aviso de la vuelta con el astillero elegido.
- **S302-D, la vuelta sobrevive al guardado.** El destino viaja en el mundo (`world.order.destination`), como cualquier otra orden, así que recargar la partida no la pierde.
- **S302-E, al llegar se reabastece.** Cuando la escuadra amarra en un astillero del jugador, los cascos secos recuperan su reserva completa (los días de suministro del casco). El resto de los cascos no se toca: no es una reparación.
- **S302-F, no vuelve a dispararse en el mismo viaje.** Una escuadra ya encaminada al astillero no recibe otra orden de vuelta en cada cuadro. La marca es el propio destino: mientras el destino sea un astillero propio y se esté navegando hacia él, no hay nada que reordenar.

S303. **La vuelta se anuncia y es visible.** El aviso de suministro de hoy (`sea.banner.noSupply`) se mantiene; la vuelta agrega el suyo, con el nombre del astillero elegido, en es y en.

## Tasks

- [x] T1 — S302-B: `nearestOwnYard(yards, point)` en `src/model/yards.js`, puro, con sus tests. Ruta: inline.
- [x] T2 — S302-A/D/F: la regla pura de vuelta en `src/model/orders.js` (`recallOrder`), con sus tests. Ruta: inline.
- [x] T3 — S302-A/C/D: el disparo en `burnVoyageSupply` (`src/ui/sea.js`), con el aviso nuevo en es/en. Ruta: inline.
- [x] T4 — S302-E: reabastecer al amarrar en un astillero propio (`moorAtQuay`). Ruta: inline.
- [x] T5 — verificación: `npm test` completo y un smoke de navegador. Ruta: inline.

## Log

L1 (pedido, verbatim): "ahora vamos a hacer que cuando lun barco se queda sin suministro, se va al astillero propio mas cercano".

L2 (decisiones del jugador, verbatim): "Vuelve la escuadra entera (Recomendada)"; "Reabastece al llegar (Recomendada)"; "La vuelta gana (Recomendada)".

L3 (evidencia del estado actual, del explorador). El suministro es por casco (`src/model/supply.js`, `supplyByHull`). Al llegar a cero, `burnVoyageSupply` (`src/ui/sea.js:4564`) sólo muestra `sea.banner.noSupply`: el barco no se detiene ni vuelve. Un escolta no puede navegar solo (`stepEscort`, `src/model/formation.js:255`), así que la unidad de la regla es la escuadra. No existe "astillero propio más cercano": hay `nearestShipyard` (todos, con radio) y `homeYard` (el puerto base, sin cercanía). `moorAtQuay` (`src/ui/sea.js:1048`) amarra en cualquier `quayFor` y hoy no reabastece.

L4 (suposiciones mías que el jugador puede corregir). El reabastecimiento al llegar deja la reserva completa del casco (sus `days`), igual que un aparejo nuevo (S195-B). "Astillero propio" no incluye neutrales. La regla es fija, no un ajuste.

L5 (un tropiezo del smoke, no del código). El primer intento de probar el reabastecimiento teletransportaba
la capitana sobre el muelle y recargaba. No funcionó: un casco parado en un astillero lee como observador
(`watcherStand`, `src/model/fleet.js:264`), y un observador no amarra (`moorAtQuay` sale en
`state.watcher`). El smoke ahora deja que el mar la lleve navegando, que es el caso real, y ahí sí amarra
y reabastece. La lección: en este proyecto, "llegar" se prueba navegando, nunca colocando el casco.

L6 (verificación observada). `npm test` **1566 pass / 0 fail** (6 nuevos en `test/supply-recall.test.js`).
`scripts/smoke-supply-recall.mjs` (nuevo, 4 casos: con suministro no vuelve, seco vuelve al astillero
propio MÁS CERCANO, la orden viaja en el guardado, y al amarrar reabastece) en OK. Sin regresión:
`smoke-supply-per-hull`, `smoke-voyage-panel`, `smoke-anchor-yard`, `smoke-go-to-sea` en OK.
