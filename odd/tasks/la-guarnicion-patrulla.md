# La guarnición patrulla su agua

Estado: abierta (S421-S423). Rama: `multimap`.

Los barcos enemigos quedan varados en la costa y solo se mueven si ven un barco del jugador.
Arreglo del varado (defecto) + patrulla con radio configurable alrededor de su astillero
(comportamiento nuevo, sube la dificultad).

## Specs

S421. **La correa apunta a agua, no al astillero.** Reporte del jugador (verbatim): "ahora, todos los barcos enemigos estan varados en la costa".
- Cuando una vela de guarnición se aleja más allá de `GARRISON_PATROL_M`, el rumbo de vuelta apunta a agua navegable cerca de su astillero, no a la coordenada del astillero: los astilleros se plantan en la playa a propósito (`placeYardsOnBeaches`), así que "volver a casa" era "meterse en la arena".
- Un casco que ya está en seco no se queda clavado: recibe el mismo deslizamiento de S397 que un casco a flote, o un rumbo forzado hacia afuera.

S422. **La guarnición navega alrededor de su astillero.** Comportamiento nuevo, decisión del jugador (opción): "Varado + loiter con radio (recomendado)" y "Radio medio y configurable".
- En vez de un rumbo fijo sorteado al nacer, una vela sin pelea se mueve por la banda de agua que rodea su astillero, a un radio de patrulla configurable (por defecto 600 m, `SETTINGS_FIELDS`, grupo `world`, 100-1800 m).
- El radio de patrulla es menor que la correa: la patrulla contiene a la vela antes de que la correa tenga que intervenir.
- Sigue sin haber persecución fuera de `COMBAT.engageRadiusM`: patrullar no es buscar pelea.

S423. **Un casco aground nunca termina un tick sobre tierra.** Vale para enemigos y para el jugador.
- Ninguna vela de guarnición, en 900 ticks sin nadie cerca, puede quedar con `runsAgroundAt` verdadero.

## Tasks

- T1 — S421: `nearestWater` en la correa (`src/model/world.js`), deslizamiento para casco en seco (`src/model/depth-rule.js`). Ruta: worker, test-first.
- T2 — S422: estado de patrulla en el paso de deriva (`src/model/world.js`), constante + `SETTINGS_FIELDS` + i18n es/en. Ruta: worker, test-first.
- T3 — S421-S423: tests de modelo nuevos y `test/guarnicion-patrulla.test.js` extendido.
- T4 — Verificación: `npm test`, `smoke-sea-drift`, `smoke-sea`, `smoke-garrison`, `smoke-sea-squadrons`.

## Log

L1 (pedido original, verbatim): "ahora, todos los barcos enemigos estan varados en la costa, y solo se mueven si ven a un barco mio, que habria que hacer para que estos barcos tuvieran un poco de movimiento alrededor de su astillero?".

L2 (decisiones del jugador, opciones elegidas): alcance "Varado + loiter con radio (recomendado)"; radio "Radio medio y configurable".

L3 (investigación read-only, evidencia): no hay estado de patrulla en ningún lado; el rumbo de deriva se sortea una vez al nacer (`world.js:785-788`) y solo lo reescriben la correa, la zona segura y el desenganche. Los únicos estados de la IA de combate son huir/acercarse/mantener el través (`combat.js:866-878`) y solo existen dentro de `COMBAT.engageRadiusM = 620` (`combat.js:29`). El varado tiene tres causas: la correa apunta al astillero que está en la playa (`world.js:1148`), el nacimiento usa el primer punto que limpia el calado (`world.js:775`), y `depth-rule.js:203-206` no da deslizamiento a un casco ya en seco. La persecución conserva `currentSpeedKn` con `x,y` rechazados (`sea-combat.js:502-509`): dibujada contra la costa, motor encendido, sin avanzar. Los documentos de diseño nunca pidieron patrulla: la correa fue contención (S259), no comportamiento.

## Cierre

Versión **0.23.0** (comportamiento nuevo, sin romper saves).

RED medido, con el arnés de los tests nuevos contra el árbol base: **5 pass / 4 fail**, y la aserción que importa es textual — `seed 42: these sails ended a tick aground (id: ticks) [[3,396]]`: una vela pasaba 396 de 900 ticks encallada. Con el arreglo: 0 en las tres semillas medidas (7, 42, 4242).

**Las dos causas del varado**, medidas:
1. La correa apuntaba a `origin`, la coordenada del astillero — que `placeYardsOnBeaches` planta en la playa a propósito — y devolvía ese paso **antes** de la compuerta de calado. Era el único rumbo del juego autorizado a encallar. Ahora ancla en `nearestWater` del astillero con el calado del casco y pasa por `gateByDepth` como cualquier otro paso.
2. Nada reescribía nunca el rumbo de deriva sorteado al nacer, así que una vela sin pelea sostenía un rumbo contra la costa para siempre.

**La patrulla** (S422): `patrolStep` da a la vela sin pelea un loiter alrededor del agua de su astillero, a `garrisonLoiterM()` (600 m por defecto, campo de configuración grupo `world`, 100-1800, i18n es/en). El radio queda por debajo de la correa de 1800 m, y patrullar no es perseguir: sigue sin haber pelea fuera de `COMBAT.engageRadiusM`.

**Decisión de implementación**: S421 permitía "el deslizamiento de S397 **o** un rumbo forzado hacia afuera". Se tomó el rumbo (`seawardBearing`, nuevo en `depth-rule.js`) porque la ruta del deslizamiento cambia la semántica documentada de `gateByDepth` y rompe dos aserciones de `test/s397-invariants.test.js`, fuera de las superficies de esta unidad.

`npm test` **1926/1926** (1918 previos + 8 nuevos). Smokes en verde: `smoke-sea-drift`, `smoke-sea`, `smoke-sea-squadrons`, `smoke-fort-garrison`.
