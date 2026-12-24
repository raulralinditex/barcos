# Feature: el mar no cambia cuando hunden la capitana

Rama `map`. Cierra el defecto reportado al volver del hundimiento: el mar se regeneraba.

## Specs

S383. **El mar sobrevive al viaje perdido.** Pedido del jugador (verbatim): "cuando me hunden la
capitana y me sale el dialogo de volver al hastillero, cuand le clickeo, aparezco en el astillero,
pero al ir al mar este es nuevo, el antiguo desaparece, el mar no debe de cambiar".

- `purseAfterLoss` deja de reducir el mundo a nivel+imperio: sobrevive TODO el mar (semilla, islas,
  puertos, pecios con su bodega, tesoros, enemigos vivos, niebla, relojes de zona).
- Muere solo lo del viaje: el combate, las reservas por casco, la orden, las escuadras y el casco
  (nadie navega).
- `deserializeWorld` acepta un mar sin casco: era el segundo motivo del mar nuevo, porque rechazaba
  el save y el arranque dibujaba otro.

## Tasks

- [x] T1 — S383: `VOYAGE_FIELDS` y `survivingWorld` en `src/model/loss.js`; el mar entero sobrevive.
- [x] T2 — S383: `deserializeWorld` acepta `ship` ausente o vacío y ancla en (0,0).
- [x] T3 — S383: los 4 tests viejos que fijaban «el mar muerto se va» se reescriben a la regla nueva
  con el OK explícito del jugador.
- [ ] T4 — S384: el modo conquista por defecto (`src/model/modes/index.js`), con los tests viejos
  diciendo el modo que prueban. Delegado a worker.

## Log

L1 (pedido, verbatim): "cuando me hunden la capitana y me sale el dialogo de volver al hastillero,
cuand le clickeo, aparezco en el astillero, pero al ir al mar este es nuevo, el antiguo desaparece, el
mar no debe de cambiar."

L2 (causa medida). `purseAfterLoss` (`src/model/loss.js:93`) dejaba `{gold, world}` con el mundo
reducido a `LEVEL_FIELDS`+`EMPIRE_FIELDS`: medido con un mar de 10 encuentros y semilla 1234, el
resultado era «SIN MAR». Y `deserializeWorld` (`src/model/world.js:2026`) exigía `data.ship` con
coordenadas finitas, así que un mar sin flota se rechazaba y el arranque lo dibujaba nuevo.

L3 (decisión del jugador, entre tres opciones): actualizar los 4 tests viejos a la regla nueva.

L4 (pedido, verbatim): "pon el modo conquista por defecto". Decisión de diseño tomada en la misma
línea: un juego NUEVO juega conquista; un SAVE que nombra su modo conserva el suyo. El cambio de
defecto dejó 20 tests rojos que probaban el modo por nivel sin nombrarlo; se ajustan esos tests, no
el comportamiento.
