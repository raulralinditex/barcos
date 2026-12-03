# Seis astilleros: uno propio, dos neutrales, tres enemigos

Feature: el modo conquista siembra un mapa de seis astilleros — el del jugador, dos neutrales
donde se comercia y se repara, y tres enemigos. Los neutrales se abren como puerto pero no son
tuyos. Los colores del mapa dicen de quién es cada uno de un vistazo.

## Specs

S251. **El mapa tiene seis astilleros: 1 propio, 2 neutrales, 3 enemigos.** Pedido (verbatim):
"en el modo conquista, vamos a poner 6 astilleros, uno el mio, dos neutrales para poder comerciar
y reparar, pero nada mas, y tres enemigos". El catálogo pasa de tres astilleros a seis, con nombre,
posición, mercado y zona propios para los tres nuevos.

S252. **Un neutral se abre como puerto: comerciar y reparar, nada más.** Decisión del jugador
(verbatim): "Entrar, comerciar y reparar; nada más". Un astillero neutral se puede entrar, vender y
comprar mercancía, y reparar el casco. No se puede construir una nave en él, ni reformar, ni
zarpar de él como si fuera propio. Sigue siendo ajeno: no cuenta para la conquista.

S253. **Los neutrales no son objetivos.** A un neutral no se le dispara: no tiene guarnición que
rendir en el mapa por defecto y no entra en la cuenta de "astilleros que faltan". La conquista se
gana tomando los tres enemigos, no los neutrales.

S254. **Los colores del mapa dicen de quién es cada astillero.** Pedido (verbatim): "pongamos los
enemigos en rojo, los neutrales azules y los mios verdes". El aro del astillero en el minimapa y
la bandera que iza usan ese código: rojo enemigo, azul neutral, verde propio.

S255. **Un guardado anterior sigue abriendo.** Un guardado escrito con tres astilleros abre sin
romperse: los astilleros que el registro no conoce no aparecen como si fueran del jugador.

## Tasks

- T1 | S251 | RED tests del mapa de seis y de la siembra | done | 9 tests, RED observado antes del código
- T2 | S251 | los tres astilleros nuevos en el catálogo, con mercado y zona | done | `caleta-de-sal`, `rada-del-mediodia`, `fondeadero-del-fin`
- T3 | S251 | `startingOwnership`: 1 propio, 2 neutrales, 3 enemigos | done | también `createYards({neutralYards})` y el bloque vivo de settings
- T4 | S252 | `yardEnterable`/`yardIsUsable`: el neutral abre puerto pero no es propio | done
- T5 | S253 | los neutrales fuera de la conquista y de los objetivos | done | `enemyYards` y `progress` corregidos
- T6 | S254 | el color por dueño en el minimapa y en la bandera | done | `src/model/yard-colour.js`
- T7 | S255 | compatibilidad de guardado | done | test S255
- T8 | S251-S255 | `npm test` y medir en el navegador | done | 1401/1401; `smoke-six-yards` ok

## Log

L1 (verbatim): "en el modo conquista, vamos a poner 6 astilleros, uno el mio, dos neutrales para poder comerciar y reparar, pero nada mas, y tres enemigos"

L2 (verbatim): "pongamos los enemigos en rojo, los neutrales azules y los mios verdes"

L3 (decisiones del jugador, dos respuestas): neutrales = "Entrar, comerciar y reparar; nada más"; mapa = "Crear los 3 que faltan".

L4 (evidencia del estado actual). El catálogo tiene **tres** astilleros: `puerto-casa` (0,0, `home`), `ensenada-abierta` (2400,0) y `cala-del-abismo` (4600,0), cada uno con su `market` por zona. `startingOwnership` (`src/model/modes/conquest.js:95`) siembra el primero del jugador y **todos** los demás enemigos (S225-A). Y hoy un neutral no es puerto: `yardEnterable` (`src/model/yards.js`) exige `ownerOf === "player"`, y `yardIsUsable` también, así que un neutral no abre nada — que es justo lo que S252 cambia. El color del minimapa vive en `drawMinimap` (`src/ui/sea.js:2676`): un solo `#a9955f` para todo astillero, rojo sólo cuando el fuerte está en manos enemigas; la bandera la decide `yardFlagFor` (`src/model/flag.js:67`), que hoy sólo distingue "tuya" de "de otro".

L5 (lo que apareció al implementar, y era más de lo que el pedido decía). Tres reglas existentes suponían un mapa donde todo lo que no era del jugador era enemigo, y con neutrales eso deja de ser cierto:

1. **`enemyYards` devolvía "todo lo que no es mío"**, incluidos los neutrales. Contaba cinco objetivos donde hay tres. Ahora filtra `owner === enemy`, y hay un `neutralYards` nuevo.
2. **`progress` contaba los seis astilleros como objetivo de la conquista.** Con dos neutrales, que nunca son del jugador, el mapa se volvía **imposible de ganar**. Ahora el objetivo excluye los neutrales.
3. **`createYards` sembraba todo enemigo** y su valor por defecto era 3, así que el mar nacía con tres astilleros y mis dos neutrales se comían a los enemigos. Se alineó con la siembra del modo y acepta `neutralYards`.

Y uno más que sólo se veía en el navegador: el **bloque vivo de settings** fijaba `yards: 3` con `max: 3`, así que `mapYards()` devolvía seis pero el mapa nacía con tres y el rango no dejaba crecerlo. Se subió a 6 y se agregó `neutralYards` como campo configurable.

Cuatro tests existentes se rompieron por el cambio de tamaño del mapa (S153-C, S214-C, S214-B, S215-D, S134, market-standing). Los revisé uno por uno: eran supuestos sobre tres astilleros, no reglas. Los de conquista se actualizaron al mapa nuevo; el de market-standing asumía que un bien se comerciaba en **todos** los astilleros, que con seis ya no pasa — ahora busca el de mayor alcance. Y un test de "nunca tira" comprobaba `even` donde la regla real es "nunca tira": con seis astilleros `puerto-casa` ya no es el precio del medio. Se corrigió el test, no la regla.

Medido en el navegador: un mar de conquista nuevo siembra `{player: 1, neutral: 2, enemy: 3}` sobre los seis del catálogo, los tres colores son distintos, y el astillero neutral abre su pantalla con mercado.
