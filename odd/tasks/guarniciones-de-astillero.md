# Guarniciones de asalto: los enemigos salen de los astilleros enemigos

Hasta ahora los enemigos son un cupo por zona: cada agua mantiene tres velas, y se reponen al instante de lo que hundís. El jugador quiere otra cosa, y es más interesante: cada astillero enemigo **produce** su propia escuadrón, con un número y un retardo configurables. Si el astillero cae, deja de producir. Si el enemigo lo recupera, vuelve a producir.

## Specs

S222. **Los enemigos de una zona salen del astillero enemigo de esa zona.** Pedido (verbatim): "los barcos enemigos se reponen en una zona, si hay algun astillero enemigo en esa zona".

- **S222-A, cada astillero enemigo produce los barcos de su zona.** Un astillero pertenece a la zona de agua donde está (`shipyardZone`), y es el que decide cuántos enemigos hay en ella. Una zona sin astillero enemigo no produce nada: es agua vacía.
- **S222-B, el número es configurable, por astillero.** Pedido (verbatim): "cada astillero enemigo, crea un numero configurable de barcos". El número es un ajuste, no una constante escondida, y vale para todos los astilleros.
- **S222-C, la reposición tiene un retardo configurable.** Pedido (verbatim): "se reponen despues de un tiempo de delay configurable". Un barco perdido no aparece al instante: el astillero tarda un tiempo en poner otro en el agua. Ese retardo es lo que convierte la zona en algo que se puede despejar.
- **S222-D, si el astillero cae, deja de reponer.** Pedido (verbatim): "si el astillero enemigo cae, no se vuelven a reponer los enemigos de ese astillero". Conquistar un astillero limpia su zona para siempre, y eso es lo que hace que conquistar valga.
- **S222-E, si lo recuperan, vuelve a reponer.** Pedido (verbatim): "si el astillero es recuperado, vuelven a aparecer los barcos de ese astillero". Un astillero recuperado por el enemigo vuelve a producir, con su escuadrón completo y desde cero.
- **S222-F, lo que ya está en el agua no desaparece.** Conquistar un astillero no hunde a las velas que ya navegan: dejan de reponerse las perdidas, y las vivas se quedan hasta que las hundas o se alejen. Lo mismo al revés: un astillero recuperado empieza a reponer, no teletransporta una flota.

S223. **El modo batalla por nivel no cambia.** Su cupo por zona y su curva de nivel siguen exactamente como están: el productor por astillero es del modo conquista.

## Tasks

- T129 — S222-A/B/C: el modelo puro de la guarnición (cuántos, cada cuánto, de qué astillero), con su test. Ruta: inline.
- T130 — S222-D/E/F: el modo conquista responde con sus guarniciones, y `updateWorld` repone desde ellas en vez del cupo por zona. Ruta: inline.
- T131 — S222-B/C: el número y el retardo en la pantalla de ajustes, con su rama y sus textos. Ruta: inline.
- T132 — verificación: tests, y medir en el navegador que la zona se vacía y no se repone tras conquistar. Ruta: inline.

## Log

L1. Pedido (verbatim): "los barcos enemigos se reponen en una zona, si hay algun astillero enemigo en esa zona, y se reponen despues de un tiempo de delay configurable, cada astillero enemigo, crea un numero configurable de barcos, y se reponen con un delay, si el astillero enemigo cae, no se vuelven a reponer los enemigos de ese astillero, si el astillero es recuperado, vuelven a aparecer los barcos de ese astillero".

L2 (evidencia del estado actual). `updateWorld` (`src/model/world.js:889-900`) repone hasta `mode.enemiesPerZone(world)` por zona, al instante. En conquista ese tope es la constante `CONQUEST.enemiesPerZone = 3` y `stamp()` marca cada enemigo con `level: 1`. Los tres astilleros del catálogo están en tres zonas distintas (`puerto-casa` → costera, `ensenada-abierta` → abierto, `cala-del-abismo` → abismo), así que "el astillero de la zona" es una relación uno a uno hoy, y la regla tiene que tolerar que mañana haya dos en la misma agua.

L3 (implementado y medido). `npm test` **1283/1283**. Nueve tests en `test/garrison.test.js`.

- **`src/model/garrison.js`**: el modelo puro. `producingYards` (sólo un astillero enemigo produce, y sólo en su agua), `zoneGarrison` (cuánto cabe y si puede entrar uno más), `advanceGarrisonClock` (el reloj sólo corre con productor y espacio).
- **El modo** expone `zoneGarrison` y lee sus números del bloque de ajustes; el mundo pregunta al modo, así que no sabe nada de guarniciones.
- **El mundo** guarda un reloj por zona (`garrisonClock`) y repone **de a uno por retardo**.

Medido en el navegador... mejor dicho, en Node con el mundo real:

```
t=10..90s   enemigos=0   (el retardo)
t=100s      enemigos=1
t=110s      enemigos=2
t=120s      enemigos=3   (el escuadrón completo)
t=130s+     enemigos=3   reloj=0  (llena: el reloj se detiene)
```

Y los tres casos que pediste, comprobados:
- **conquistar** el astillero: 120 s y **0** enemigos;
- **recuperarlo**: vuelven los 3.

L4 (tres ciclos de importación, y la salida). `conquest → garrison → world → modes → conquest`. El mundo importa los modos, los modos importan conquista, y conquista necesitaba la guarnición, que importaba el mundo para saber la zona de un astillero. Se resolvió en tres pasos:
1. la zona de cada astillero es un **dato del mapa**, no una consulta al mundo (tabla `ZONE_OF_YARD`);
2. el módulo de guarnición se **inyecta** desde el arranque (`bindGarrison`), no se importa;
3. el modo tiene sus propios defaults (`garrisonShips`, `garrisonDelayS`) para poder responder sin el módulo.

L5 (lo que falta). El número de barcos y el retardo son del modo (`CONQUEST.garrisonShips`, `garrisonDelayS`), **todavía no están en la pantalla de ajustes**. La regla los lee del bloque vivo, así que agregarlos es declarar dos campos, como se hizo con `yards` en S220.

L6 (los ajustes en pantalla). Los dos números que faltaban ya están: **"Barcos por astillero enemigo"** (1..12, por defecto 3) y **"Espera entre barcos (segundos)"** (5..600, por defecto 90), en el grupo Conquista junto al tamaño del mapa. Medido: con `ships=5` la zona admite 5; con `delayS=300` y 30 s transcurridos, no repone.

Los textos los insertó un script que **valida el archivo y revierte si no parsea**, en vez de una edición a mano. Es la deuda de L13 en `modo-conquista.md` (tres comas olvidadas, nueve tests rojos cada vez) y esta vez no hubo cuarta.

L7 (el "mar vacío": dos causas, una arreglada). El jugador reportó (verbatim): "a veces cuando estando en el astillero le doy al boton ir al mar, me sale el mar vacio". Medido, eran dos cosas distintas:

1. **El retardo frenaba el arranque.** Una zona sin reloj previo se consideraba "recién perdida" y esperaba los 90 s para poblarse: al abrir, el agua enemiga tenía 0 y llegaba a 1 a los 100 s. **Arreglado**: una zona sin reloj es una zona donde nadie peleó todavía, así que abre con su escuadrón completo; el retardo es sólo para REPONER. Verificado: la zona enemiga abre con 3, y tras hundir 2 repone de a uno (t=100 → 2, t=110 → 3).

2. **La zona del puerto propio no tiene enemigos, por diseño.** `costera` es donde está `puerto-casa`, que es del jugador: por la regla que él mismo pidió ("se reponen si hay algún astillero enemigo en esa zona"), esa agua está vacía. No es un defecto, es la consecuencia. Pero significa que **el mar arranca vacío** y el jugador no tiene nada que hacer hasta navegar a `abierto`.

Medido en las tres zonas: `costera` 0, `abierto` 3, `abismo` 0 (el neutral no manda escuadrón).
