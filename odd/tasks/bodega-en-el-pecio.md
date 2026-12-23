# Feature: la bodega viaja al pecio y se cobra entera

Rama `map`. Cierra el pedido de potenciar el comercio: un casco hundido conserva TODO lo que
llevaba en la bodega, y quien rescata el pecio cobra ese cargamento entero — sea la nave del
enemigo o una propia. Un casco que se rinde también conserva lo suyo.

## Specs

S379. **Un casco hundido conserva toda su bodega, y el pecio la lleva.** Pedido del jugador
(verbatim): "los barcos cuando se hunden conservan todo lo que lleva en la bodega, cuando rescatas el
pecio, recibes todo que que llevaba en la bodega, ya sea nave enemiga o propia".

- El cargamento de un casco hundido NO se reparte en el momento del hundimiento: viaja entero en el
  pecio que queda en el agua. Navegar encima del pecio lo cobra completo.
- Vale para el enemigo hundido y para el casco propio hundido. Pedido del jugador (verbatim): "los
  pecios de mis barcos hundidos igual".

S380. **Un casco que se rinde conserva lo suyo.** Pedido del jugador (verbatim): "si un barco se
rinde, tambien conserva lo que lleva en la bodega". Se mantiene la regla que ya estaba: rendirse
entrega la bodega entera, y ahora con más razón, porque es la misma regla que el hundimiento.

S381. **El reparto sigue siendo configurable.** El jugador preguntó (verbatim): "el 35% es
configurable?" y resolvió (verbatim): "si no lo es, hazlo configurable". Ya lo era
(`commerce.sunkCargoShare`, Configuración → Comercio, 0–100 % en pasos de 5). El valor de fábrica
pasa a 100 %, que es lo que dice S379; el campo se queda para que el jugador pueda volver a hacer que
hundir cueste mercancía.

S382. **La carga se queda en el casco que descubre el pecio, no en la capitana.** Pedido del
jugador (verbatim): "ahora toda la mercancia va para la capitana, la mercancia se queda en la nave que
descubre el pecio". El evento de salvamento nombra el casco que estaba encima del pecio; la pantalla
carga la bodega de ESE casco (capitana, escolta viva o casco de un mando aparcado) y el aviso dice su
nombre. Si quien lo encuentra es la capitana, el aviso es el de siempre.

## Tasks

- [x] T1 — S379: el pecio lleva la bodega. `defeatedHold` deja de repartir al hundir (el defecto de
  `commerce.sunkCargoShare` pasa a 1), el pecio del enemigo y el pecio propio guardan el manifiesto,
  y `updateWorld` lo cobra al navegar encima. Ruta: inline.
- [x] T2 — S379/S380/S381: los tests viejos que fijaban el 35 % (`test/cargo-loot.test.js`,
  `test/commerce.test.js` ×2, `test/prize-value.test.js`) se reescriben a la regla nueva, con el OK
  explícito del jugador. Ruta: inline.
- [x] T3 — S379: la pantalla dice lo que pasó. El aviso del pecio propio y el del cargamento cobrado
  nombran la bodega, no solo el oro. i18n es/en. Ruta: inline. Commit `d213ac8` (con T1 y T2); versión 0.19.0 en `8973e7a`.

## Log

L1 (pedido, verbatim): "vamos a potenciar el comercio, los barcos cuando se hunden conservan todo lo
que lleva en la bodega, cuando rescatas el pecio, recibes todo que que llevaba en la bodega, ya sea
nave enemiga o propia, si un barco se rinde, tambien conserva lo que lleva en la bodega."

L2 (aclaración, verbatim): "los pecios de mis barcos hundidos igual".

L3 (pregunta del jugador, verbatim): "el 35% es configurable?". Medido: sí. `src/model/settings.js:186`
declara el campo `commerce.sunkCargoShare`, escala porcentual, mínimo 0, máximo 1, paso 0,05, y
`applySettings` lo escribe en la constante viva `COMMERCE.sunkCargoShare` (`src/model/commerce.js:32`,
valor de fábrica 0,35). El jugador resolvió (verbatim): "si no lo es, hazlo configurable", que con la
medición encima significa: dejarlo configurable y subir el defecto a 100 %.

L4 (decisión del jugador, entre tres opciones): actualizar los 4 tests viejos a la regla nueva y dejar
el ajuste con defecto 100 %.

L5 (defecto medido antes de tocar nada, y su causa). El jugador reportó (verbatim): "cuando me hunden
la capitana y me sale el dialogo de volver al hastillero, cuand le clickeo, aparezco en el astillero,
pero al ir al mar este es nuevo, el antiguo desaparece, el mar no debe de cambiar". Medido con
`createWorld` + `purseAfterLoss` + `deserializeWorld`: un mar con 10 encuentros, semilla 1234 y
casco en (210, 70) vuelve como "SIN MAR" — `purseAfterLoss` (`src/model/loss.js:93`) deja solo
`gold` y un `world` reducido a `LEVEL_FIELDS` + `EMPIRE_FIELDS` (`loss.js:46-54`), y el pecio, los
tesoros, los enemigos vivos, la niebla y el casco se van con el viaje. Es un defecto abierto, no parte
de esta feature: queda anotado aquí porque se midió mientras se exploraba esta.

L6 (cierre, medido). `defeatedHold(hold,"sunk").cargoKg` = `hold.cargoKg` (antes 35 %). Un pecio de
2800 kg con manifiesto de vino y trigo, con el casco encima, devuelve `salvaged[0].cargoKg` = 2800 kg y
120 de oro. `npm test` 1812/0. Servidor en `http://localhost:8765` sirviendo 0.19.0 · `d213ac8` ·
árbol limpio.

L7 (pedidos nuevos del jugador, verbatim, pendientes de ficha propia): "vamos a hacer que en la
configuracion podamos seleccionar que paneles ver o no ver en el mapa" y "tambien vamos a crear la
funcionalidad de import/export configuration". No se tocaron todavía.

L8 (pedido, verbatim): "otra cosa, ahora toda la mercancia va para la capitana, la mercancia se queda
en la nave que descubre el pecio". Defecto confirmado: `salvageCargo` cargaba siempre sobre
`state.runtimeShip` (la capitana). Arreglado en S382: `updateWorld` reporta `hullId` del casco que
encontró el pecio (`finder`), y la pantalla carga ahí.

L9 (evidencia medida en el navegador). Pecio de vino de 10 unidades plantado sobre la escolta `e1`,
con la capitana `c1` a 200 m: la flota queda `[{c1, 0 kg}, {e1, 2800 kg}]` y el aviso dice "El Sombra
rescató 2800 kg del pecio: la carga va en su bodega." Dos defectos propios corregidos en la medición:
el aviso de oro del mismo frame tapaba el de la carga (ahora `cargoBannerUntil` le da prioridad), y el
número del aviso leía `picked.cargoKg` (1000) en vez de lo que la bodega ganó (2800).

L10 (trampa de medición, para no repetirla). Editar `barcos:game:v1` con la página ABIERTA y luego
recargar no sirve: el `unload` de la página vieja reescribe el save y pisa la edición. Medido: el pecio
plantado así desaparecía. Hay que inyectarlo en la CARGA siguiente (`addInitScript` antes del
`reload`), que es lo que usó la medición buena.
