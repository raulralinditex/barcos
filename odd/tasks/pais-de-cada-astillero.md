# Cada astillero es de un país, y vende lo suyo

Rama `map`. Hasta hoy el país era **una** preferencia global del jugador (S26): se elegía con la
flota vacía y filtraba todo el catálogo. Ahora el país es una propiedad de CADA astillero, y el
catálogo que ves es el del astillero en el que estás.

## Specs

S351. **Cada astillero tiene una nación, y las tres son distintas.** El pedido del jugador (verbatim):
"si yo soy de un pais, y los enemigos son de otro, los astilleros neutrales seran de otros paises que
no sean los dos anteriores". Con cuatro países (`COUNTRIES`: inglaterra, espana, portugal,
paises-bajos) la regla es: el del jugador es el que ella eligió (S26); el del enemigo es **el
siguiente de la lista, cíclico**; los neutrales son **los que quedan, en orden de lista**. Ejemplos,
con la lista en su orden: jugador inglaterra → enemigo espana → neutrales portugal, paises-bajos.
Jugador paises-bajos → enemigo inglaterra (cíclico) → neutrales espana, portugal. La nación es una
función pura del país del jugador: el mismo país, las mismas naciones.

S352. **Si sobran astilleros neutrales, las naciones se repiten.** El mapa permite hasta 4 neutrales
(`settings.js` `CONQUEST.neutralYards` max 4) y después del jugador y el enemigo sólo quedan 2 países.
Un neutral que no encuentra país libre toma el siguiente de la lista de libres, empezando de nuevo. El
ajuste del mapa nunca se rompe; dos astilleros distintos pueden vender lo mismo.

S353. **El catálogo es el del astillero, no el del jugador.** Comprar en un astillero ofrece los
cascos y las piezas de SU nación (`availableHulls(nacion)`, `availablePieces(nacion)`). El astillero
propio vende la nación del jugador. Un neutral vende la suya. Esto es lo que hoy no pasa: `app.js`
filtra con `state.country` y nunca consulta el astillero.

S354. **La nación no es el dueño.** Un astillero conserva su nación cuando cambia de manos. Es la
razón de ser de la feature, en palabras del jugador (verbatim): "si consigo un astillero enemigo,
entonces podre comprar barcos del pais enemigo". `ownerOf` dice de quién es; la nación dice qué vende.
Una yard tomada sigue vendiendo la nación que tenía de enemiga.

S355. **La bandera de un astillero es la de su nación.** Hoy el neutral se deriva por resta
(`flag.js` `yardFlagFor`: `foreign[1]`), que asume UN solo país neutral. Con una nación por astillero,
cada bandera sale de la suya, y dos neutrales de países distintos ondean colores distintos.

S356. **El país del jugador sigue eligiéndose como manda S26.** El selector existe, se guarda en
`barcos:country:v1`, y sólo se puede cambiar con la flota vacía (`canChangeCountry`). Lo que cambia es
que de esa elección se derivan las naciones de los demás astilleros (S351), no que el jugador deje de
elegir.

S357. **Un loadout a medio construir se reconcilia contra el astillero en el que estás.**
`reconcileLoadout` (S26) sigue existiendo y sigue siendo el que arregla un casco o unas piezas
ilegales, pero el país contra el que reconcilia es la nación del astillero abierto, no el país global.
Cambiar de país con la flota vacía reconcilia contra el astillero propio.

## Tasks

- [x] T1 — S351, S352, S354: la nación de cada astillero como función pura del país del jugador, en un
  módulo del modelo, con su test. Sin UI y sin catálogo: sólo la regla y sus consultas
  (`nationOfYard(yards, yardId, playerCountry)`).
- [x] T2 — S353, S357: el catálogo del astillero abierto usa su nación, y la reconciliación del
  loadout apunta a esa nación. En `src/ui/app.js`.
- [x] T3 — S355: la bandera de cada astillero sale de su nación. En `src/model/flag.js` y
  `src/ui/sea.js`.
- [x] T4 — S356: verificación de que el selector de país y su bloqueo con flota no vacía siguen
  intactos, con su test.

## Log

L1 (pedido, verbatim): "de los astilleros, si yo soy de un pais, y los enemigos son de otro, los
astilleros neutrales seran de otros paises que no sean los dos anteriores, en esos astilleros
neutrales se podran comprar barcos de esos paises, asi, si consigo un astillero enemigo, entonces
podre comprar barcos del pais enemigo."

L2 (decisión del jugador, verbatim de la opción elegida): "Derivadas del país del jugador" — el enemigo
y los neutrales se derivan de la elección del jugador, así siempre son distintos. Costo aceptado: si
cambia el país del jugador con la flota vacía, las naciones de los astilleros se reacomodan.

L3 (decisión del jugador, verbatim de la opción elegida): "Se repiten naciones" — con más neutrales que
países libres, las naciones se repiten en vez de recortar el ajuste del mapa.

L4 (estado del repositorio al abrir). Rama `map`, commit `66a2fbe`, árbol limpio, `npm test` 1746/0.
El país vive en `barcos:country:v1` (`app.js:122`, `sea.js:228`), `state.country` (`app.js:151`), y lo
leen `availableHulls`/`availablePieces` (`app.js:444-445`, usados en `:487`, `:517`, `:1261`, `:1700`).
Ningún astillero lleva país: `SHIPYARDS` sólo tiene `id`, `nameKey`, `x`, `y`, `mooringM`, `home`,
`market`. El dueño vive aparte, en `{owners, forts}` (`yards.js`), y lo leen `ownerOf`,
`yardEnterable`, `yardIsUsable`, `yardPortClosed`, `conquerYard`, `loseYard`. `yardFlagFor`
(`flag.js:67-77`) deriva el país neutral por resta y asume uno solo.

Datos que acotan la feature: 4 países, 15 cascos (inglaterra 6, espana 5, portugal 2, paises-bajos 3;
`gran-galeon` es de España y Portugal), 11 piezas. Un astillero portugués vende 2 cascos y 10 piezas.
Mapa por defecto: 6 astilleros = 1 jugador + 2 neutrales + 3 enemigos (`CONQUEST` en `settings.js`).
Un astillero neutral ya es enterable hoy (`yardEnterable`, `yards.js:314-323`), así que la feature no
queda muerta al nacer: el catálogo neutral ya abre, lo que vende es el país equivocado.

L5 (decisión del jugador, verbatim de la opción elegida): "El astillero tomado conserva la nación que
tenía" — la nación es del LUGAR, no del dueño. Esto agrega S358 y obliga a que el mapa recuerde cómo
fue dibujada.

L6 (un defecto que encontraron mis propios tests, y la corrección). Mi primera versión derivaba la
nación del dueño ACTUAL, así que un astillero tomado pasaba a vender lo tuyo y el pedido literal
("podre comprar barcos del pais enemigo") quedaba sin cumplir. La segunda versión reconstruía el mapa
fundacional a partir de la FORMA del registro (`owners`), y ahí había dos agujeros: si tomabas un
neutral, la cuenta de neutrales cambiaba y el mapa se releía mal; y si tomabas un enemigo, la forma lo
leía como tuyo. La reconstrucción no alcanza.

La tercera versión es la que quedó: el mapa **guarda** su mapa fundacional en `yards.founding`,
escrito una vez al nacer (`createYards`, `startingOwnership`) y nunca reescrito. `foundingOwnersOf`
lo lee; un save viejo sin ese campo cae al respaldo por forma, que es exacto mientras nadie haya
tomado nada — y eso queda documentado como lo que es, un mejor esfuerzo.

L7 (una trampa que ya estaba documentada en el proyecto). El respaldo leía `neutralYards` con
`Number(null)`, que da **0** y no `NaN`, así que un plan ausente se leía como "cero astilleros
neutrales" y convertía todo neutral en enemigo. Es exactamente la lección de S282 en `world.js`. Ahora
un valor tiene que SER número para ganarle a la forma del mapa.

L8 (hecho). T1-T4 cerradas. `npm test` **1758/0** (12 tests en `test/yard-nation.test.js`; sabotaje
comprobado: quitar el filtro del enemigo en `neutralCountries` rompe 3).

Medido en navegador real, mapa de conquista, jugador inglés (`seed` 7):

| astillero | nación | cascos que ofrece |
|---|---|---|
| puerto-casa (mío) | inglaterra | galeon-pequeno, galeon-guerra, gran-buque-real, barca-costera, pinaza, bark-armado |
| ensenada-abierta (neutral) | portugal | carabela-latina, gran-galeon |
| cala-del-abismo (neutral) | paises-bajos | jacht, fluyt, gran-mercante |
| caleta-de-sal (ENEMIGO, tomado por mí) | espana | patache, zabra, nao-armada, galeaza, gran-galeon |

La última fila es el pedido: antes de tomarlo vendía lo español como enemigo, y después de tomarlo
sigue vendiendo lo español. Smokes `smoke-sea`, `smoke-conquest-map`, `smoke-mode-save`: los tres OK.

L9 (bug reportado jugando, verbatim): "desde el ultimo cambio en los astilleros ahora funcionan mal,
he conquistado un astillero, primero, entre en el, pero no me mostraba mis barcos, luego me los
mostro, pero no habia capitana, luego cree una catitana, se di a zarpar, aparecieron las naves en eel
mar, pero volvieron a desaparecer, entre en el astillero y me habia desaparecido la capitana otra vez".

**La causa, medida, y era mía.** `reconcileCaptainPosition` (`src/model/fleet.js:83`) leía la posición
con `shipyardAt`, que recorre la tabla AUTORAL. El astillero que el jugador conquistó se dibuja y se
abre en la posición COLOCADA (`caleta-de-sal` está en 1624,-225; la tabla la tiene en 700,900), así que
ningún anillo autoral contenía a la capitana: el arranque la leía como "a flote" y escribía
`yardId: null` encima de su amarre. De ahí toda la secuencia del reporte: el astillero no listaba sus
barcos, la capitana desaparecía, y volvía a desaparecer al reentrar. `seaPositionFor` tenía el mismo
defecto desde el otro lado: astillero→posición.

Es la MISMA familia que S348, en los módulos que dejé sin conectar: `fleet.js` es modelo puro y no
recibe el mundo, así que se le pasa la tabla por parámetro opcional (`{ yards }`), con la autoral como
respaldo para no romper los tests existentes ni los llamadores que no la tienen.

**Y un segundo defecto, mío también**: `app.js` no tiene `state.world`, así que `shipyardsOf(state.world)`
devolvía la tabla autoral y el arreglo no hacía nada en la pantalla. El accesor `placedYards()`
reconstruye la colocación del seed del save del mar, que es lo único que la pantalla tiene: el save
guarda ids y propiedad, no coordenadas.

Verificación: `npm test` **1759/0** (un test nuevo que pinnea el defecto: sin la tabla colocada la
capitana se lee a flote, con ella conserva el amarre; y `seaPositionFor` devuelve la posición
colocada). Reproducido antes del arreglo en navegador real (`yard=null` con la capitana sembrada
atracada), y después (`yard=caleta-de-sal`, panel mostrándola como capitana). Ciclo completo verificado
en el modelo: atracada → zarpa (`null` + `stationYardId`) → arranque del mar (sigue en el mar) → vuelve
al astillero (recupera su amarre). Smokes `smoke-sea`, `smoke-conquest-map`, `smoke-mode-save`,
`smoke-anchor-yard`, `smoke-quay-moored`: los cinco OK.

L10 (tres síntomas reportados jugando, verbatim): "ahora una vez rendido el astillero, la primera vez
que entro no veo los barcos en el tab de la flota, salgo y vuelvo a entrar y ya veo los barcos, pero
con dos capitanas en vez de una" y "tambien despues si intento volver a entrar a ese astillero que ya
es mio, la capitana no aparece, si salgo y vuelvo a entrar ya aparece".

**Una sola causa, medida, y los tres síntomas son la misma cadena.** `stationYardId` marca un casco
"colocado en el ancla del astillero del que zarpó", así que una posición dentro del anillo de ESE
astillero no significa amarre (S255). La regla es correcta para una capitana que acaba de zarpar y
estaba protegiendo también a la que **entró** al astillero: nada distinguía "estoy acá porque zarpé" de
"estoy acá porque abrí la tienda".

La cadena, reproducida en navegador real:
1. Rendís el astillero, entrás. `reconcileCaptainPosition` protege a la capitana por `stationYardId` →
   `captainYardId` null → `moorSavedSquadron` sale sin atracar → `shipsAtYard` 0 → **panel vacío**.
2. Comprás una nave. `addCaptain` no encuentra capitana local, así que la nueva toma el mando →
   **dos capitanas**.
3. Volvés a entrar y la capitana no aparece, hasta el segundo arranque: el primer arranque gastaba un
   `saveFleet` que reescribía el estado, y sólo el segundo lo veía.

**Decisión del jugador (verbatim de la opción elegida)**: "Entrar al astillero atraca la capitana" —
entrar a puerto es atracar; `stationYardId` se gasta al entrar. Agrega S359.

**El arreglo**: `enterYard(fleet, yardId, captainId)` en `src/model/fleet.js` gasta el `stationYardId`
de todo el escuadrón y llama a `moorSquadron`. En `src/ui/app.js` corre en el arranque, apenas se lee
el astillero del hash y ANTES de resolver la pantalla, así la flota que dibujan los paneles es la
atracada. La regla del mar no se toca: zarpar sigue funcionando, y una capitana en el mar sigue
protegida por `stationYardId` mientras no entre a puerto.

Verificación: `npm test` **1760/0** (un test nuevo, RED observado: `enterYard` no existía). Reproducido
antes y después en navegador real con la secuencia completa (rendir, entrar, comprar, salir, volver):
antes el panel decía "Ninguna nave atracada aquí" y la compra creaba una segunda capitana; después la
capitana aparece en la primera entrada y la compra queda como ESCOLTA suya, con una sola capitana.
Smokes del mar, conquista, guardado, ancla y atraque: OK.

L11 (dos reportes jugando, verbatim): "como manejamos la capitana esta roto, ahora no puedo tener
varias capitanas con su propia flota en el mar, ademas, si me matan una capitana y su flota en el mar
me sale el mensaje de capitana hundida volver al astillero, y se me resetea el juego, si tengo otra
capitana el juego no se ha perdido, simplemente me tiene que salir un mensaje de capitana hundida, me
puede dar la opcion de volver al astillero, pero no resetear el juego".

**Regresión mía, de `enterYard`.** S359 atracaba a la capitana al abrir un astillero, pero sin mirar
DÓNDE estaba: abrir la tienda para gestionar la flota sacaba del mar a la capitana activa, así que no
se podían tener varias capitanas navegando. Medido: capitana en (5000,5000) abriendo un astillero en
(1624,-225) quedaba atracada. El arreglo: `enterYard` recibe la posición del mar y el astillero
colocado, y sólo atraca si el casco está DENTRO del anillo (`mooringM`). Un llamador sin posición
conserva la conducta vieja (caminó adentro, está acá).

**Segundo defecto, independiente**: `showGameOver` (`sea.js:4667`) leía `state.playerCombat.status`
sin guarda. Cuando la última capitana se hunde no queda combatiente, y leer `.status` de nada rompía el
bucle de frames: el jugador veía un mar congelado en vez de la tarjeta. Ahora usa `?.status ?? null`.

**Lo que NO era un defecto, verificado en navegador real**: el modelo ya hace lo correcto. Con la
capitana activa hundida y otra viva, `squadronStatus` sobre la línea completa responde `over:false`, y
`handOverCommand` pasa el mando con `reason: "switched-squadron"`. Medido: overlay de derrota `false`,
sin errores de página. Y `withoutLostHulls` borra sólo lo hundido, nunca el resto de la flota (S360).

Verificación: `npm test` **1766/0** (6 tests nuevos en `test/capitana-hundida.test.js`: la línea
completa, el mando que pasa, el borrado que no resetea, el último capitán que sí termina la partida, y
la regresión de abrir un astillero). Smokes del mar, conquista, guardado y ancla: OK.

L12 (bugs jugando, verbatim): "acabo de entrar por primera vez a un astillero conquistado, y no veo
mis naves en el", "puedo entrar dandole con el raton encima del ancla, pero el barco cuando pasa por
encima no habre el astillero", "creo que ya encontre el error, cuando entro apunta a puerto de casa en
vez de al astillero que acabo de conquistar", "acabo de perder una flota cuando he ido a un astillero,
seleccionado una capitana y salido al mar, la otra flota que tenia con otra capitana me ha
desaparecido", "c2 no aparece en el mapa".

**Una raíz, seis síntomas.** El juego tiene TRES recorridos para TRES preguntas y cada recorrido
resuelve por su cuenta:

| | tabla AUTORAL (coordenadas del disco viejo) | tabla COLOCADA (el mapa real) |
|---|---|---|
| Q1 ¿dónde está esta capitana? | `yardOf`, `captainYardId`, `watcherStand` | `currentShipyard`, `captainYard`, `mooredShipyard` |
| Q2 ¿qué astillero es esta id? | `shipyardById`, `shipyardAt`, `zoneOfYard`, `recallOrder` | `shipyardIn`, `shipyardsOf`, `activeYardId` |
| Q3 ¿quién lleva el timón? | `captainAtHelm` | `afloatSquadrons` |

**S362 (hecho)**: `deserializeWorld` reconstruye `world.shipyards` del seed. Sin eso, el mundo que
recibían la física y las pantallas **no tenía astilleros**, así que `currentShipyard` caía a la tabla
autoral: el barco pasaba sobre el ancla y no abría (el ratón sí, porque resuelve por su cuenta).

**S363 (hecho)**: `purseAfterLoss` conserva `yards`. Antes, perder la flota borraba todos los
astilleros conquistados — el jugador lo describe como "se resetea la partida".

**S364 (hecho)**: `enterYard` sólo atraca si el casco está dentro del anillo; sin eso, abrir cualquier
astillero sacaba del mar a la capitana activa.

**Pendiente, identificado y con nombre (la unificación)**: `shipyardAtIn` (`fleet.js:35`) conserva el
fallback a la tabla autoral cuando no recibe `yards`; `zoneOfYard` (`garrison.js:43`) lee una tabla
id→zona escrita a mano mientras el astillero se dibuja en la colocada; `mergeSeaFleet` (`fleet.js:769`)
borra `stationYardId` y `harbourAnchor` (`world.js:471`) exige ese campo para colocar una capitanía que
el mar no tiene registrada — así desaparece una flota entera. `world.activeId` y `fleet.captainId` se
escriben los dos y divergen.

L13 (bug jugando, verbatim): "teniendo una capitana en el mar, he ido a por otra capitana de un
astillero y la primera se ha movido al astillero tambien".

**S366.** `enterYard` atracaba a la capitana de la FLOTA si su posición caía dentro del anillo del
astillero abierto. El mar guarda UNA sola posición — la del timón — y leerla como "esta capitanía
está en el agua de este puerto" arrastraba a una capitana que navegaba en otro sitio.

El vínculo real es la estación: `stationYardId` nombra el astillero del que zarpó, así que volver a
entrar en ESE astillero es su llegada (S359). Sin estación no está en este puerto, diga lo que diga el
anillo, y se la deja donde el mar la tiene.

Verificación: `npm test` **1775/0**. Reproducido antes (`c1=caleta-de-sal` tras entrar) y después
(`c1=MAR`), y confirmado en el navegador con el módulo recargado. Un test mío anterior (S360) quedó
corregido: asumía que estar dentro del anillo bastaba, que es exactamente el error que S366 deshace.

L14 (bugs jugando, verbatim): "cuando me matan la capitana se resetea el juego y cambia el mapa" y
"los barcos se quedan bloqueados en las playas, vamos a hacer que en vez de quedarse bloqueados
resvalen y no pierdan a la flota".

**S368, el mapa que cambiaba al morir.** `survivingWorld` conservaba `level`, `levelVictories`, `mode`
y `yards`, pero **no el `seed`**. Sin semilla el juego sortea un mundo nuevo: islas distintas,
astilleros en otros sitios. Y peor: conservaba `yards` sin la semilla, así que los puertos del jugador
volvían flotando sobre una costa que nunca los tuvo. Ahora sobreviven `seed`, `conquestLevel` y
`levelEnemies` junto con el imperio. Lo que sigue muriendo con el viaje: los cascos, los enemigos y la
niebla.

**S368, los barcos clavados en la playa.** Medido: un casco apoyado en la orilla conservaba sus 5 kn y
avanzaba **0 m**, cuadro tras cuadro, para siempre. La causa no era la puerta —`gateByDepth` frenaba
bien— sino `stepHull`, que devolvía la posición vieja **con la velocidad intacta**: el barco empujaba
la arena sin gastar su manera. Ahora la velocidad que pasa al tick siguiente es la que REALMENTE hizo,
medida sobre el paso que quiso y el que obtuvo. Agua abierta no cuesta nada (proporción 1) y la arena
cuesta exactamente lo que cuesta. Medido después: 5 kn → 0,13 → 0 en dos segundos.

**Cuatro fixtures obsoletos, y el patrón.** Al hacer que el barco frene de verdad, cuatro tests viejos
revelaron que sus barcos estaban **dentro de una isla** (medido: −24,5 m de profundidad en `2000,0`):
`oars-sea` (medía olas sobre un barco encallado), `handover-grace` ×2 (viaje y gracia desde tierra) y
el destino de esos viajes (`2400,0`, también tierra). Antes "pasaban" porque la puerta dejaba navegar
por la arena — el bug S342. Se corrigieron moviendo los escenarios a agua legal, sin cambiar lo que
cada uno mide.

Verificación: `npm test` **1780/0** (6 tests nuevos en `test/varado-en-la-playa.test.js`). El test de
S208 que decía "el seed no sobrevive" se actualizó: ahora pinnea lo contrario, que es la regla nueva.
