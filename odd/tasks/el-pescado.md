# El pescado

Estado: abierta (S441-S443). Rama: `pesca`.

Hoy la pesca rinde **sal**, una mercancía que ya existía y que se compra en cualquier puerto. Eso
hace que pescar no sea distinto de comprar sal barata: el jugador no tiene forma de saber que ese
cargamento salió del agua. Una mercancía propia le da identidad, y un mercado propio le da razón.

## Specs

S441. **La pesca produce pescado, no sal.** Pedido del jugador (verbatim): "vamos a crear una mercancia nueva que sea pesca".
- `COMMODITIES` gana un bien propio con su `id`, su `nameKey`, su masa por unidad y su oro base.
- `FISHING.commodityId` apunta a ese bien: lo que se saca del agua es pescado, y se ve como pescado en la bodega, en el mercado y en la lista de carga.
- El pescado es **perecedero en el relato, no en la mecánica**: no se agrega una regla de caducidad. Lo que cambia es dónde se vende bien, no cuánto dura.

S442. **El pescado se vende en los puertos que lo comen, y no en todos.** Es la regla que ya usan las demás mercancías: cada astillero lista lo que comercia, y un bien que no figura no se compra ni se vende ahí.
- Los puertos pesqueros —los que tienen bajío y tradición de puerto— lo pagan; los de altura y los de lujo no lo quieren.
- El pescado es **barato donde se pesca y caro lejos de la costa**, para que el viaje sea el negocio, como con la sal.
- Un astillero que no lo lista lo rechaza con el mensaje que ya existe (`market.refused`), sin una regla nueva.

S443. **Ninguna regla vieja cambia.** El pescado entra en el sistema de comercio existente, no al lado.
- Pesa en la bodega y en el calado como cualquier carga (`kgPerUnit`), y `computeBudget` lo cuenta.
- Se vende con la misma pantalla y la misma regla de mercado con memoria (S119/S424): vender mucho de golpe baja el precio.
- Los guardados viejos siguen abriendo: un barco con sal en la bodega conserva su sal, y la sal sigue existiendo como mercancía.

## Tasks

- T1 — S441: el bien en `COMMODITIES` con i18n es/en, y `FISHING.commodityId` apuntando a él. Test primero.
- T2 — S442: el pescado en la lista de mercado de los puertos que lo comercian, con precios por zona. Test de que un puerto que no lo lista lo rechaza.
- T3 — S443: verificación de que pesa, se vende con la memoria del mercado, y que la sal vieja sigue viva.
- T4 — Verificación: `npm test`, `smoke-fishing`, `smoke-trade-mission`, `smoke-market`.

## Log

L1 (pedido, verbatim): "vamos a crear una mercancia nueva que sea pesca".

L2 (el estado que motiva el pedido): la pesca usa `commodityId: "sal"` (`src/model/fishing.js:41`), así que lo que se saca del agua es indistinguible de la sal comprada en cualquier puerto. Hay 17 mercancías y la sal figura en la lista de mercado de 7 de los 12 astilleros.

## Cierre

Versión: comportamiento nuevo, sin romper saves.

**`pescado`: 200 kg por unidad, 14 de oro base.** Más liviano y más barato que la sal (320 / 18), y su densidad (0.0700) cae estrictamente entre la sal (0.0563) y el vino (0.0929), así que la regla de S153-B —ningún par de bienes con la misma densidad— se mantiene con 18 bienes y cero duplicados.

**Lo comercian los cuatro puertos costeros**: `puerto-casa` (0.5/0.72), `bahia-de-los-faros` (0.55/0.80), `caleta-de-sal` (0.6/0.87), `caleta-del-sur` (0.8/1.16). Los de agua abierta y los del abismo **no lo listan**, así que ahí lo rechaza el `market.refused` que ya existe — sin una regla nueva. Medido: `tradedHere("puerto-casa","pescado")` = true, `tradedHere("fondeadero-del-fin","pescado")` = false.

**El viaje sigue pagando**: comprar en costa a 8 y vender en abismo a 45 es un múltiplo de **5.63×**, dentro de la banda sana (3-12×).

**`FISHING.commodityId` apunta a `pescado`**: lo que se saca del agua es pescado. El smoke lo confirma: bodega 0 → 400 kg, `[{commodityId: "pescado", units: 2, kg: 400}]`.

**La sal no se tocó**: sigue siendo un bien, sigue listada en sus 7 astilleros, y un guardado viejo con sal en la bodega conserva su sal. Ninguna migración silenciosa.

**Los dos cambios aprobados, y solo esos**: `test/commodity-catalogue.test.js` (el conteo 17 → 18, con sus otras aserciones intactas) y `scripts/smoke-fishing.mjs` (leer la captura por `FISHING.commodityId` en vez del literal `"sal"`, y una aserción **añadida** de que la captura es una sola línea de mercancía).

`npm test` **2005/2005** (1995 + 10 nuevos). Smokes verdes: `smoke-fishing`, `smoke-trade-mission`, `smoke-market`.
