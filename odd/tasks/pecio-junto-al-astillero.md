# El pecio aparece junto al astillero (S280)

Reporte del jugador con la partida en curso.

## Specs

S280. **El pecio de un casco propio queda donde se hundió, nunca en su estación de formación.** Una
presa que se une a la escuadra aparece donde fue capturada, no junto a la capitana. Pedido
(verbatim): "todavia de vez en cuando cuando barcos enemigos hunden barcos mios, aparecen todavia el
dibulo del barco hundido cerca del astillero principal".

## Tasks

- T1 — S280: `prizeJoiningSquadron` acepta la posición de captura y `joinSquadron` la pasa, más
  `test/wreck-position.test.js`. Ruta: inline. Commit: pendiente.

## Log

L1 (verbatim): "todavia de vez en cuando cuando barcos enemigos hunden barcos mios, aparecen todavia
el dibulo del barco hundido cerca del astillero principal".

L2 (causa medida). `joinSquadron(prize, encounter)` (`src/ui/sea.js:4120`) recibía el encuentro —que
sabe dónde estaba el enemigo— y **no lo usaba**: llamaba a `prizeJoiningSquadron` sin posición, y esa
función colocaba la presa en su estación de formación alrededor de la capitana (`createEscort` →
`escortStation`). Con la capitana amarrada en su puerto, la presa aparecía junto al astillero. Si la
hundían antes de que la formación la moviera, `leaveWreck` (`:4268`) leía esa estación y dejaba el
pecio en el puerto: el dibujo que el jugador seguía viendo.

El «de vez en cuando» encaja: la ventana es entre la captura y el primer tick en que el mundo mueve la
escolta hacia su estación. Fuera de esa ventana la posición es real y el pecio cae bien.

L3 (verificación). `test/wreck-position.test.js` (5 tests, RED observado en el caso de la presa).
`npm test` **1469 pass / 0 fail`. Medido en navegador que una escolta con posición guardada conserva
la suya (3169 m del puerto), así que el otro camino ya estaba bien.
