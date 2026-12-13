# El azar del combate vive en el mundo, no en el navegador (S306-S309)

Primer paso de multijugador: sin esto, dos clientes no pueden coincidir en quién ganó un combate.

## Specs

S306. **El azar del combate sale del mundo.** Un cursor determinista, avanzado y devuelto por
`world.rngState`, es el único azar que decide si un disparo acierta. Ningún resultado de combate usa
`Math.random()`.

S307. **El cursor se guarda y se reanuda.** `rngState` viaja en el guardado, así que una partida
recargada sigue la misma secuencia de disparos que antes de guardar.

S308. **La salpicadura no gasta azar.** La posición de la salpicadura de un tiro que falla es
decoración: no decide nada y no consume el cursor. Dibujarla con un número derivado del cursor
gastaría una tirada por cada tiro fallado, y con ello el combate dejaría de ser reproducible por la
basura visual.

S309. **El seed del mundo lo elige quien llama.** `sea.js` sigue eligiendo un seed nuevo con el reloj
al abrir un mar nuevo (es lo que hace que dos partidas no sean iguales), pero la función que construye
el mundo recibe el seed, no lo inventa.

## Tasks

- [x] T1 — S306, S308: `advanceRng(state)` y `spreadRng(world, salt)` en `src/model/world.js`, más
  `test/rng-combat.test.js` (RED primero). Ruta: inline.
- [x] T2 — S306: `sea.js` usa el cursor del mundo para el combate y un `fxRnd` para la salpicadura.
  Ruta: inline.
- [x] T3 — S307, S309: el cursor sobrevive guardado y recarga; `nextConquestSea` recibe el seed. Ruta:
  inline.
- [x] T4 — verificación: `npm test` completo y los smokes de combate. Ruta: inline.

## Log

L1 (pedido, verbatim): "ok, hagamos eso primero y luego nos volvemos a preguntar las posibilidades",
tras la propuesta de "llevar el azar del combate al modelo, con tests".

L2 (estado medido antes de tocar nada). El modelo **ya está limpio**: `fireBroadside(combatant, side,
distanceM, rnd)` (`src/model/combat.js:617`) recibe el generador inyectado, y `damageRoll`
(`combat.js:584`) es una fórmula sin azar. `createEnemyCombatant` se construye su propio rng desde
`encounter.id ^ worldSeed` (`combat.js:251`). El único punto sucio es `src/ui/sea.js:3169`:
`const rnd = () => Math.random();`, que la UI le pasa a nueve llamadas del modelo (`fireBroadside`,
`escortFire`, `fortFire`, `occupierFire`, `aiStep`). `Math.random` en `src/model/` aparece sólo en
`shipyard.js:127` (id de un casco comprado), fuera del tick.

L3 (por qué importa, medido). El estado de una partida serializa en **1,9 KB** tras un minuto de
simulación con 10 encuentros, así que el peso no es el problema para red. Lo que rompe la
reproducibilidad es el azar del combate y el seed por reloj. Con el azar dentro del mundo, dos
clientes con el mismo seed y los mismos `dt` coinciden.

L4 (suposición mía, corregible). La salpicadura no gasta azar (S308). Es decoración: si consumiera el
cursor, el orden de los tiros fallados cambiaría la secuencia de aciertos, y el combate dejaría de
depender sólo de lo que importa.

L5 (dos aserciones mías que la medición corrigió, no el código). Escribí dos tests con una suposición
falsa y los corregí contra lo medido:
1. Supuse que `createWorld(seed)` dejaba `rngState === seed`. No: siembra los encuentros y gasta
   tiradas. Lo que importa es que el seed se guarde y el cursor sea reproducible desde él.
2. Supuse que cada tick gastaba tiradas. Medido en los dos modos: **diez minutos de mar no gastan
   ninguna**. `updateWorld` sólo tira al sembrar (guarnición de apertura, tope de zona, oleada de
   corsarios), y un mar ya sembrado no siembra. Eso es la mejor noticia para el combate: durante la
   partida el cursor es de los cañones y de nadie más.

L6 (una regresión mía, encontrada por los smokes y arreglada). Mi primer reemplazo de las
salpicaduras tocó sólo el primer `(rnd() - 0.5)` de cada línea, así que las seis salpicaduras
quedaron con el segundo eje huérfano: `pageerror: rnd is not defined`, y con eso el combate entero
se caía (`smoke-combat`, `smoke-autofire`, `smoke-gunnery` rojos). Los tres verdes después del
arreglo. `smoke-ammo-switch` sigue rojo **sin** mis cambios: verificado con `git stash push -u`.

L7 (verificación observada). `npm test` **1588 pass / 0 fail** (12 nuevos: 8 en
`test/rng-combat.test.js`, 4 en `test/rng-save.test.js`). Smokes de combate verdes: `smoke-combat`,
`smoke-autofire`, `smoke-gunnery`, `smoke-fort-combat`, `smoke-danger`. Preexistente sin tocar:
`smoke-ammo-switch`, `smoke-yard-retake`.
