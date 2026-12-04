# La capitana que pierde el foco no se para

Al cambiar de capitana, la que suelta el timón tiene que seguir como si no lo hubiera perdido: su
destino hasta llegar, su velocidad durante un margen configurable.

## Specs

S264. **Una capitana que pierde el foco no se para.** Reporte (verbatim): "cuando tenemos dos capitanas a una con una
velocidad o un destino, y cambiamos a otra capitana, la primera se para, si cambiamos a otra capinata la primera
tiene que seguir como si no hubiera perdido el foco durante un tiempo digamos 10 segundo o similar, estos 10
segundos configurables". Decisiones del jugador (verbatim): qué conserva = "Conserva todo lo que tenía"; pasados
los 10 s = "El destino sigue, la velocidad caduca".

- **S264-A, la capitana aparcada conserva todo lo que tenía.** Al soltar el timón, su velocidad y su destino pasan
  a su registro de escuadra en vez de perderse. Hoy el aparcamiento escribe `turn: 0` a mano y tira el destino.
- **S264-B, un destino se sigue hasta llegar, sin caducar.** Si la capitana navegaba a un punto o a recoger boyas,
  sigue haciéndolo hasta llegar (o hasta que el jugador vuelva a tomar su timón y le dé otra orden). El margen de
  S264-C no lo corta: el jugador lo eligió así.
- **S264-C, una velocidad sola caduca al vencer el margen.** Si lo único que tenía era velocidad, la mantiene
  durante `handoverGraceS` segundos de tiempo de mundo y después vuelve a su reposo. El margen es configurable y
  su valor de fábrica es 10 s.
- **S264-D, el margen corre por capitana y se reinicia al volver a soltarla.** Cada capitana aparcada lleva su
  propio reloj, contado en tiempo de mundo (así lo acelera el ×2 igual que todo lo demás). Volver a tomar su
  timón y soltarlo de nuevo arranca el margen otra vez.
- **S264-E, la capitana que entra al timón conserva lo suyo, no lo de la anterior.** Hoy hereda su
  `order.throttle` rancio, que vale 0 si nunca fue pilotada, y eso la deja parada al tomar el mando. Toma el timón
  con su propia velocidad y su propio destino.

S265. **El margen es un número de la pantalla de configuración.** Decisión del jugador: "estos 10 segundos
configurables".

- **S265-A, vive en el bloque de la escolta.** `handoverGraceS` es un campo del bloque `ESCORT`
  (`src/model/formation.js`), que ya es el bloque de lo que hace una escuadra que no lleva el timón: no hay que
  crear bloque, ni grupo, ni tarjeta nuevos.
- **S265-B, la pantalla lo muestra en segundos y lo recorta.** Rango y paso como los demás campos de tiempo, con
  su etiqueta en los dos idiomas, y sin cambiar el número de tarjetas que la pantalla dibuja.
- **S265-C, cero significa que no hay margen.** Con el campo en 0 la capitana aparcada se para en el acto, que es
  el comportamiento de hoy: el jugador puede apagar la regla sin tocar código.

## Tasks

- [x] T1 — S264-A/B/E: el registro de escuadra lleva su orden completa y su destino, y la capitana entrante no
  hereda lo de la anterior. Ruta: worker.
- [x] T2 — S264-C/D: el margen por capitana en el paso del mundo, con su reloj y su caducidad. Ruta: worker.
- [x] T3 — S265-A/B: `handoverGraceS` en `ESCORT`, en `SETTINGS_FIELDS` y en el i18n de los dos idiomas. Ruta: worker.
- [x] T4 — verificación: `npm test`, el smoke de la capitana inactiva y uno nuevo del margen. Ruta: inline.

## Log

L1 (verbatim): "cuando tenemos dos capitanas a una con una velocidad o un destino, y cambiamos a otra capitana, la
primera se para, si cambiamos a otra capinata la primera tiene que seguir como si no hubiera perdido el foco
durante un tiempo digamos 10 segundo o similar, estos 10 segundos configurables"

L2 (decisiones del jugador, dos respuestas): qué conserva = "Conserva todo lo que tenía"; pasados los 10 s =
"El destino sigue, la velocidad caduca".

L3 (evidencia del estado actual, medida en el código antes de tocar nada). El defecto son **tres** cosas distintas,
y las tres están en el mismo aparcamiento:

1. `chooseSquadron` (`src/ui/sea.js:3253-3259`) aparca la escuadra con
   `order: { throttle: state.ui.throttle, turn: 0 }`. El `turn: 0` es literal: la capitana que soltaba un destino
   perdía el gobierno y se iba recta.
2. `state.activeOrder = null` (`sea.js:3278`) tira el destino. Y un destino no vive en `state.ui.throttle`: lo que
   da la vela es `steerTowards`, que devuelve `throttle: 1` (`src/model/orders.js:114`). Así que una capitana con
   destino se aparcaba con la vela de `state.ui.throttle`, que en ese caso vale **0**.
3. La capitana **entrante** toma el timón con `state.ui.throttle = incoming.order.throttle`
   (`sea.js:3275`), que vale 0 si nunca fue pilotada. Eso la dejaba parada al recibir el mando.

Lo que NO es el defecto, y por eso la regla es pequeña: las escuadras aparcadas **ya** navegan solas con su
`order` (`stepSquadron`, `src/model/world.js:1268-1286`, y el bucle de `world.js:817-820`), y `test/sea-squadrons.test.js:119`
ya lo fija. El mundo se pisa una sola vez con la entrada de la capitana activa (`sea.js:4631`), y cada aparcada lee
la suya. Nada que reescribir ahí.

L4 (por qué el margen es de tiempo de mundo). Todo lo que la escuadra hace corre sobre el reloj del mundo, y el ×2
lo acelera: el margen tiene que hacer lo mismo, o con el tiempo acelerado duraría la mitad en la práctica. El
reloj vive en el registro de la escuadra y lo avanza `updateWorld`, que es el único sitio que ve `dt`.

L5 (por qué `ESCORT` y no un bloque nuevo). `test/settings.test.js` recorre `DESIGN_BLOCKS` y falla si un número de
`ESCORT` no está en `SETTINGS_FIELDS`; `test/settings-i18n.test.js` falla si falta una etiqueta o un nombre de
grupo. `scripts/smoke-settings.mjs` cuenta **tarjetas** (25), así que un campo nuevo en un grupo existente no la
mueve. Un bloque nuevo costaría tarjeta, grupo y etiqueta de grupo para un solo número.

L6 (el arreglo, y las tres piezas que hizo falta tocar).
1. **El aparcamiento guarda la orden viva** (`chooseSquadron`): con un destino, la vela y el timón salen de
   `steerTowards`, no del teclado; el destino viaja en `order.destination`; y el margen arranca de nuevo en
   `order.graceLeftS`. Su orden viva se aparca además en `state.captainOrders`, porque la llegada y la ronda de
   boyas necesitan los encuentros del agua y sólo la pantalla los tiene.
2. **El paso de la escuadra aparcada obedece la orden completa** (`stepSquadron` + `sailFor` en `orders.js`): un
   destino manda sobre el margen y se navega hasta llegar; una velocidad sola necesita margen.
3. **La capitana entrante no hereda lo ajeno**: toma la vela de su propio registro y su destino de
   `captainOrders` o, si no lo hay, se reconstruye con `orderFromDestination`.

L7 (dos defectos que encontré midiendo, y eran del camino del guardado, no del reporte).
- `world.order` **no se escribía nunca**: el mar sólo llevaba la vela y el timón del modelo, así que un guardado
  tomado justo después de un cambio de mando no sabía quién navegaba adónde. Ahora `saveGame` lo escribe, con el
  destino si hay orden viva.
- `normaliseOrder` descartaba `graceLeftS`, así que el reloj del margen se reiniciaba en cada tick y no caducaba
  nunca. Lo cazó el test, no la lectura.

L8 (un ciclo de imports, y cómo se rompió). `world.js` necesitaba `steerTowards` para gobernar la escuadra
aparcada, y `orders.js` leía `WORLD.pickupRadiusM` en su tope del módulo: los dos se esperaban y **todo test que
importara el mundo moría** con "Cannot access 'WORLD' before initialization". `ARRIVAL_RADIUS_M` pasó a valer 60 en
`orders.js` (el mismo número que `WORLD.pickupRadiusM`), y un test nuevo los ata: si alguien mueve uno, el test
avisa.

L9 (verificación observada). `npm test` **1438 pass / 0 fail** (9 nuevos en `test/handover-grace.test.js`).
`scripts/smoke-handover.mjs` (nuevo, 4 casos) en OK, con su RED medido: revirtiendo el aparcamiento a
`{ throttle: state.ui.throttle, turn: 0 }` vuelven a fallar S264-A y S264-B con "she makes 0 kn". Regresión en
verde: `smoke-inactive-captain`, `smoke-settings`, `smoke-command-handover`.

L10 (un rojo preexistente, no mío). `scripts/smoke-handover-drag.mjs` falla con "a captain must not be draggable,
found 1" **también con este cambio revertido** (`git stash`): es preexistente. No se tocó.

L11 (nota de proceso). El worker delegado se colgó 4 min tras un `bash` sin escribir nada (segunda vez seguida).
La ficha ya estaba escrita, así que el trabajo se hizo inline. Dos trampas del harness que costaron tiempo y quedan
medidas: un `addInitScript` sin guarda re-siembra el fixture en cada navegación, y un mundo escrito a mano que no
trae lo que `deserializeWorld` exige se descarta en silencio — para sembrar un mar con dos capitanas hay que
construirlo con `createWorld(seed, captain, 0, fleet)` y darle a la segunda `commandId: id` y `yardId: null`.
