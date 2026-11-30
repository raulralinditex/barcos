# Modo conquista: ganar el mapa, astillero por astillero

Un modo de juego nuevo. El jugador arranca con un astillero propio; los demás son enemigos o neutrales y hay que conquistarlos todos para vencer. Los conquistados pasan a ser suyos —repara, compra y zarpa desde ellos— y el enemigo puede recuperarlos.

## Specs

S214. **Hay un modo de juego "conquista".** Pedido (verbatim): "vamos a crear otro modo de juego, conqusta, yo parto con un astillero y existen otros astilleros enemigos o neutrales, tengo que conquistarlos todos para vencer la partida".

- **S214-A, el modo existe y se elige donde se eligen los demás.** Entra en el registro de modos con su id, su nombre y su descripción traducibles, y aparece en la pantalla de reinicio junto a "batalla por nivel". Un guardado viejo sigue abriendo en el modo que jugaba.
- **S214-B, la partida arranca con un astillero propio.** El jugador empieza siendo dueño de su puerto base; todos los demás están en manos ajenas.
- **S214-C, tres astilleros en total por defecto, y configurable.** Decisión del jugador (verbatim): "1-> tres en total por defecto, pero configurable". El número es un ajuste, no una constante escondida, y el modo lo lee.
- **S214-D, cada astillero tiene dueño y guarnición.** El estado de conquista que hoy vive en un solo fuerte pasa a ser por astillero: quién lo tiene, cuánta guarnición le queda y si está en pie. Batir su guarnición lo conquista.

S215. **Un astillero conquistado es tuyo.**

- **S215-A, se puede usar.** Decisión del jugador (verbatim): "B" — batir la guarnición y quedarse con el astillero. Un puerto conquistado deja reparar, comprar y zarpar desde él, como el puerto base.
- **S215-B, cuenta para la victoria.** La partida se gana cuando todos los astilleros del mapa son del jugador.
- **S215-C, el enemigo puede recuperarlo.** Decisión del jugador (verbatim): "2->son atacables, se pueden recuperar". Un astillero conquistado no es intocable: el enemigo puede volver a tomarlo, y entonces deja de contar para la victoria.
- **S215-D, la victoria se comprueba sola.** El modo la declara cuando el último astillero pasa a manos del jugador, y la pantalla la anuncia como ya anuncia el fin de una travesía perdida.

## Tasks

- T124 — S214-A: el modo `conquista` en `src/model/modes/`, registrado, con sus textos. Ruta: inline.
- T125 — S214-C/D: el estado por astillero (dueño y guarnición) y el ajuste del número de astilleros. Ruta: writer.
- T126 — S214-B/S215-A: el arranque del modo y el uso de un astillero conquistado. Ruta: writer.
- T127 — S215-B/C/D: la victoria, la recuperación por el enemigo y el anuncio. Ruta: writer.
- T128 — tests y smoke del modo. Ruta: inline + writer.

## Log

L1. Pedido (verbatim): "vamos a crear otro modo de juego, conqusta, yo parto con un astillero y existen otros astilleros enemigos o neutrales, tengo que conquistarlos todos para vencer la partida".

L2. Decisiones del jugador (verbatim): "B, 1-> tres en total por defecto, pero configurable, 2->son atacables, se pueden recuperar". Es decir: se conquista batiendo la guarnición y el puerto pasa a ser suyo; tres astilleros por defecto, configurable; y los conquistados pueden ser recuperados por el enemigo.

L3 (evidencia del estado actual). `src/model/modes/index.js` ya tiene el registro: un modo responde `enemiesPerZoneCap`, `stamp`, `seed`, `advance` y `progress`, y no guarda estado propio. `registerMode` permite añadir uno sin tocar `world.js` ni las pantallas. El estado de conquista existe pero para **un solo** astillero: `state.fortCombat` en `sea.js`, con `occupyFort`, `fortHeldByEnemy`, `fortRecovered` y `damageOccupiedFort` en `src/model/fort.js`. Hay tres astilleros en el mapa (`puerto-casa`, `ensenada-abierta`, `cala-del-abismo`), así que el modo conquista necesita que ese estado deje de ser único.

L4 (primera entrega: el modo y el mapa). `npm test` **1251/1251**. Ocho tests en `test/conquest-mode.test.js`.

- **`src/model/modes/conquest.js`**: el modo, con `CONQUEST.yards` (3 por defecto, configurable), `startingOwnership` (uno propio, el resto enemigo), `conquestWon`, `ownedByPlayer`, `heldByEnemy` y `progress`. Registrado en `modes/index.js`, así que aparece en la pantalla de reinicio sin tocar el HTML.
- **Textos es/en** con nombre y descripción.
- **Verificado en el navegador**: el diálogo de reinicio ofrece "Batalla por nivel" y "Conquista", y un mundo de conquista se siembra con `puerto-casa` del jugador y los otros dos enemigos.

L5 (dos tropiezos, ambos del contrato del modo).
1. **`advance` devolvía un booleano.** La interfaz dice que devuelve el mundo siguiente o `null`, y `updateWorld` lo usa así: mi `conquestWon(...)` devolvía `true`, que el mundo tomó por "el mundo siguiente" y **borró el mar entero**. Ahora devuelve `null`: una conquista no siembra un mapa nuevo al ganarla, la victoria es una pregunta que la pantalla hace con `conquestWon`.
2. **Ciclo de importación.** `conquest.js` importaba `seedLevel` de `world.js`, que a su vez importa los modos: `Cannot access 'conquest' before initialization`. El modo ya no siembra las velas —eso es del mundo— y sólo aporta lo suyo, que es el mapa.

L6 (lo que falta para que el modo se JUEGUE, no sólo exista). El registro, el mapa y la elección están hechos. Falta lo grande, y es donde el trabajo real está:
- **`fortCombat` es un solo objeto y aparece 50 veces en `sea.js`.** Conquista necesita uno por astillero. Ese es el cambio de fondo (T125).
- **Un astillero conquistado todavía no se puede usar** (S215-A): reparar, comprar y zarpar desde él.
- **La victoria no se anuncia** y el enemigo todavía no recupera puertos (S215-C/D).
- **El ajuste del número de astilleros** no está en la pantalla de ajustes, sólo como constante del modo.

Dicho claro: el modo **existe y se elige**, pero jugarlo de punta a punta —conquistar los tres y ganar— todavía no está. Es la mitad de la T125-T127.

L7 (el disparo, y por qué costó). La conquista funciona de punta a punta: se bate la guarnición de un astillero enemigo, el puerto pasa a `player`, y **sobrevive a la recarga**. Medido en el navegador: `{dueno: "player", tuyos: 2}` antes y después de recargar.

Tres defectos reales, encontrados instrumentando en vez de adivinando:
1. **El orden del arranque.** El bloque del fuerte único (S74) reconstruía `state.fortCombat` **después** de que yo le hubiera puesto el del mapa, así que la guarnición se perdía: `fortHeldByEnemy` contestaba `false` y los cañones no tenían a quién apuntar. Una sonda en `occupiedFortTarget` lo dijo en una línea: `held=false occ=false`. La resolución del fuerte del mapa va ahora **después** de ese bloque.
2. **`activeYardId` se fijaba una sola vez**, al arrancar. Una capitana que navegaba a otro puerto seguía apuntando al fuerte del que había dejado. Ahora `refreshActiveFort()` corre cada cuadro.
3. **El fuerte estaba clavado en el origen `(0,0)`**, que era el puerto base cuando había uno solo. Con un fuerte por astillero, cada uno está en el suyo (`activeFortPosition()`), o los cañones apuntaban a agua abierta.

L8 (por qué tardé, dicho sin adornos). Mis pruebas fallaban por **errores de la prueba**, no del código, y no los distinguí al principio: ponía la capitana mirando al fuerte (de proa, donde no hay cañones), a 400 m cuando el alcance es 360, y con el fuerte por la popa. Cada "sin blanco" era correcto. La lección: cuando una prueba de disparo falla, **comprobar la geometría antes que el código**.

L9 (lo que sigue faltando). Conquistar y persistir están hechos. Falta:
- **Usar un astillero conquistado** (S215-A): reparar, comprar y zarpar desde él.
- **El enemigo recuperándolo** (S215-C): la regla existe en el modelo (`loseYard`) y no la llama nadie todavía.
- **El ajuste del número de astilleros** en la pantalla de ajustes.
- **El progreso en pantalla**: la victoria se anuncia, pero no hay un panel que diga "2 de 3".

L10 (usar el puerto y perderlo otra vez). `npm test` **1269/1269**.

- **S217, el dueño se ve.** El selector de astilleros del título dice de quién es cada puerto: `"Puerto de casa · tuya"`, `"Cala del abismo · enemiga"`. Antes, un puerto conquistado se veía igual que uno enemigo, y conquistar no cambiaba nada visible. Lee el mapa del guardado del mar, igual que el chip del nivel. Medido en el navegador.
- **S215-A, el puerto conquistado se usa.** Ya funcionaba sin cambios: `portClosed` sobre un fuerte `null` (el de un puerto propio) deja reparar, y el mercado y el zarpe trabajan por astillero desde S192. Lo que faltaba era que el juego lo DIJERA, y eso es S217.
- **S218, el enemigo recupera.** `src/model/conquest-pressure.js`: un dado determinista sobre el reloj del mundo, una ventana cada 240 s y 18 % de éxito por puerto. **El puerto base nunca se pierde** (perderlo por un dado terminaría la partida sola). Ocho tests. El mundo reporta `yardTakenBack`, el mar actualiza el mapa, rearma el fuerte del puerto perdido y avisa con un cartel.
  - Medido en el navegador: con los tres puertos conquistados y el tiempo acelerado, los dos conquistados volvieron a `enemy` y el base siguió `player`.

L11 (lo que sigue faltando). El modo conquista ya se juega: se conquista, el puerto cambia de dueño, se ve en la pantalla, se puede usar, y el enemigo lo recupera. Queda:
- **El número de astilleros en la pantalla de ajustes** (hoy es `CONQUEST.yards`, una constante del modo).
- **Un panel de progreso**: "2 de 3" no se ve en ningún lado; la victoria se anuncia por cartel y nada más.
- **Los neutrales**: el pedido original los mencionaba ("astilleros enemigos o neutrales") y hoy todos los que no son tuyos son enemigos. La decisión del jugador fue B, que no los distingue, así que queda como opción futura.

L12 (el progreso en pantalla). `npm test` **1269/1269**. El chip del título ahora cuenta astilleros en conquista: medido en el navegador con un mapa a medio conquistar, `"2 de 3 astilleros"` y el tooltip *"Conquista: tenés 2 de 3 astilleros. Cuando sean todos tuyos, ganás."* En batalla por nivel sigue diciendo "Nivel N", como siempre.

Un defecto de lectura, encontrado al probarlo: **el modo vive dentro del `world` guardado**, no en la raíz del registro. El chip leía `record.mode`, que siempre es `undefined` para una partida de conquista, así que decía "Nivel 1" mientras el jugador tenía dos de tres puertos. Ahora lo lee del mundo (`modeOfSavedRecord`).

L13 (tercera vez la misma coma). Volví a dejar sin coma la última clave de un bloque al insertar textos en `en.js`: nueve tests en rojo de golpe. Lo detectó `node --check`, que ya forma parte de mi rutina tras tocar un i18n. La lección no es "tener cuidado" —eso ya lo intenté tres veces— sino que la inserción de textos debería hacerla un script que valide, no una edición a mano.

L14 (el tamaño del mapa, configurable). `npm test` **1269/1269**. El jugador pidió "tres en total por defecto, pero configurable" y ahora lo es: el campo **"Astilleros del mapa"** aparece en la pantalla de ajustes, bajo el grupo **Conquista**, con su rango 2..3 (el catálogo tiene tres astilleros, y un mapa de uno solo no sería una conquista). Medido: con el ajuste en 2, `mapYards()` devuelve `puerto-casa, ensenada-abierta`.

El camino no fue directo, y las tres trampas son del proyecto, no mías:
1. **`settings.js` no puede importar el modo** (settings → modes → world → settings). El bloque editable se declara en `settings.js` y el modo lo lee por un puntero que se le entrega en el arranque (`bindSettingsBlocks`), no por import.
2. **`normaliseSettings` usa claves planas** (`"conquest.yards"`), no anidadas (`{conquest:{yards}}`). Mi primera prueba pasó la forma anidada y el ajuste se ignoraba en silencio.
3. **El puntero sólo existe después de `bootSettings()`**. Sin esa llamada, `mapYards` cae a su propio default y parece que el ajuste no hace nada.

Y dos tests del proyecto exigieron lo que faltaba: que todo bloque pertenezca a una rama (`settings-branches`) y que todo campo y todo grupo tengan nombre en los dos idiomas. Se agregaron la rama `sea`, el grupo y los textos.

L15 (estado del modo). Conquista está completo salvo **los neutrales**: el pedido original decía "astilleros enemigos o neutrales" y hoy todo lo que no es del jugador es enemigo. La opción B que eligió el jugador no los distingue, así que quedan como la única pieza del pedido original sin construir.

L16 (los neutrales, la última pieza del pedido). `npm test` **1274/1274**. El pedido original decía "astilleros enemigos o neutrales" y hasta ahora todo lo que no era del jugador era enemigo.

La regla, elegida por mí porque la opción B no la definía: **un neutral es un puerto que preferiría no pelear**. Tiene guarnición, pero más floja (`hullToughness` 0.55 contra 1), así que tomarlo cuesta menos que batir un enemigo. Eso le da al mapa dos ritmos en vez de una fila de asedios idénticos.

- El mapa alterna: el primero es del jugador, y después enemigo, neutral, enemigo. Con dos astilleros no hay lugar para un neutral y quedan uno de cada; con tres hay uno de cada clase.
- Un neutral cuenta como ajeno: mientras quede uno, el mapa no está ganado.
- El selector lo dice: **"Cala del abismo · neutral"**, medido en el navegador junto a "tuya" y "enemiga".
- Cinco tests nuevos en `test/yards-map.test.js`.

L17 (cierre del modo). Conquista está completo contra el pedido original: partís con un astillero, hay enemigos y neutrales, se conquistan batiendo la guarnición, el puerto pasa a ser tuyo y se usa, el dueño se ve, el enemigo puede recuperarlo, ganás con todos, y el tamaño del mapa se configura. Lo que no está y no se pidió: que un neutral se pueda convencer con oro en vez de cañonazos.
