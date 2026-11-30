# Formaciones de combate: una tecla que cambia cómo navega la escuadra

Hoy la escuadra navega en una sola formación: la capitana adelante y el resto en dos columnas detrás de ella. En combate eso significa que casi todo el fuego enemigo lo recibe la capitana, porque es la que va primero y la que más cerca queda de los enemigos. El jugador quiere una formación de combate, y quiere que la tecla vaya ciclando entre formaciones para que después se puedan agregar más.

## Specs

S213. **Hay formaciones de navegación, y una tecla las cambia.** Pedido (verbatim): "lo que quiero es una tecla que al apretar, la capitana reduzca la velocidad y el resto de la flota le adelante hasta alcanzar la misma distancia que tenia a la capitana, adelantada a ella, esto sera una formacion de combate, implementalo de tal forma que mas adelante podamos tener mas formaciones de combate diferente".

- **S213-A, la formación actual es la de navegación.** Decisiones del jugador (verbatim): "ahora tendriamos la formacion de navegacion" y "y quisieramos la formacion de combate". La formación que existe hoy —capitana adelante, el resto en dos columnas detrás— se llama **navegación** y es la de partida.
- **S213-B, la tecla cicla entre formaciones.** Una tecla libre (**F**) recorre la lista de formaciones en orden y vuelve a empezar. El aviso dice a cuál se pasó. La lista es un dato, no código suelto: agregar una formación es agregar una entrada.
- **S213-C, la formación de combate adelanta a la escuadra.** En la formación de combate la capitana afloja y el resto de la flota la adelanta hasta quedar **a la misma distancia que tenía, pero por delante**: la estación de cada casco se refleja sobre la capitana, conservando su distancia y su separación lateral. La capitana deja de ser la que va primero, que es la causa del fuego que recibe.
- **S213-D, la capitana reduce la velocidad de verdad.** No alcanza con mover las estaciones: la capitana navega más despacio mientras la formación de combate está puesta, para que la escuadra pueda adelantarse. La reducción es una parte declarada de la formación, no un número escondido en la pantalla.
- **S213-E, la formación es de la escuadra del timón.** Cada formación afecta a la escuadra que el jugador gobierna; las escuadras aparcadas conservan la suya. La elección vive en el mundo guardado, así que sobrevive a una recarga.
- **S213-F, cambiar de formación no teletransporta a nadie.** La estación cambia y cada casco navega hacia la nueva con su propia velocidad, como ya hace hoy al recuperar su puesto. Nada aparece de golpe.

## Tasks

- T120 — S213-A/B: `src/model/formation.js` pasa a tener una lista de formaciones con id, nombre traducible y su función de estación; la de navegación es la que ya existe. Ruta: inline.
- T121 — S213-C/D: la formación de combate (estaciones reflejadas y la capitana más lenta). Ruta: inline.
- T122 — S213-B/E: la tecla F, el aviso, el guardado y el HUD. Ruta: inline.
- T123 — tests de la regla pura y un smoke que mida que la escuadra se adelanta. Ruta: inline.

## Log

L1. Pedido (verbatim): "cuando entro en combate, la mayoria del fuego se lo lleva la capitana porque va la primera, lo que quiero es una tecla que al apretar, la capitana reduzca la velocidad y el resto de la flota le adelante hasta alcanzar la misma distancia que tenia a la capitana, adelantada a ella, esto sera una formacion de combate, implementalo de tal forma que mas adelante podamos tener mas formaciones de combate diferente, o inventate tu otras formaciones de combate, que segun vaya dando a la tecla aparezcan".

L2. Decisiones del jugador (verbatim): "ahora tendriamos la formacion de navegacion" y "y quisieramos la formacion de combate". Con eso, la formación existente queda nombrada y la nueva es la de combate; no se inventan formaciones que el jugador no pidió.

L3 (evidencia del modelo actual). `src/model/formation.js`: `formationOffset(index)` da la estación de cada casco en el marco de la capitana —`x` negativo es popa, `y` es través—, y `escortStation(captain, index)` la lleva a coordenadas del mundo. `stepEscort` ya sabe navegar hacia una estación con la propia velocidad del casco, con un margen de alcance (`catchUpSpeed`) y una banda muerta (`stationToleranceM`), así que cambiar de formación es cambiar la estación, no el motor.

L4 (implementación). Todo en el árbol de trabajo, sin commit. `npm test` **1243/1243**.

- **La lista, en el modelo** (`src/model/formation.js`): `FORMATIONS` con id, `nameKey`, `station(index)` y `captainSpeedShare`; `formationById` tolera un guardado viejo o un id roto y cae a navegación; `nextFormation` cicla y da la vuelta. Agregar una formación es agregar una entrada, sin tocar la pantalla.
- **La de combate** refleja la estación sobre la capitana: `{ x: -offset.x, y: offset.y }`. Misma distancia, mismo través, por delante. Y `captainSpeedShare: 0.6`, porque una capitana a vela plena no se deja pasar.
- **El mundo** (`src/model/world.js`): la vela de la capitana se multiplica por `captainSpeedShare`, y las estaciones de la escuadra salen de la formación en curso. La formación se guarda y se lee con el mundo, así que sobrevive a la recarga.
- **La pantalla** (`src/ui/sea.js`): tecla **F** (libre: W/A/S/D, C, G, V, Q, E, 1-3, T, R estaban ocupadas), aviso del cambio, y un badge junto al del tiempo que se pinta ámbar en combate.
- **Seis tests** en `test/formation-modes.test.js`.

L5 (medido en el navegador). Con vela puesta y una escort:

```
navegacion: capX 210, 0.00 kn, rel -120   (la escort va 120 m detrás)
combate, 6s: capX 534, 3.47 kn, rel +69   (la escort va 69 m ADELANTADA)
```

L6 (un tropiezo mío). Al insertar los textos en `en.js` me comí una coma y el archivo dejó de parsear: nueve tests en rojo de golpe. Lo detectó `node --check` sobre los archivos tocados, no la suite. Queda anotado porque el patrón se va a repetir: **después de tocar un i18n, parsearlo**.

L7 (límite). La formación de combate se midió con la escuadra del timón. Las escuadras aparcadas conservan su estación de navegación: S213-E dice que la formación es de la escuadra que el jugador gobierna, y no hay todavía una pantalla para darle una a cada una.

L8 (el badge no se veía). El jugador reportó "cuando miro el browser no funciona el juego". Verificado: el servidor de desarrollo **estaba caído** (lo mató un script de prueba), y con el servidor arriba el flujo completo funciona sin errores —astillero, compra, mar—. Pero al revisarlo apareció un defecto real: el badge de formación existía con su texto y estaba pegado en la esquina `(0,0)`, encima del mapa, porque `.hud` es `position: fixed` **sin coordenadas** y `.hud-time` le daba las suyas; mi `.hud-formation` no. Ahora va debajo del badge de tiempo, centrado, y cambia a ámbar en combate. Medido: `{texto: "Navegación", x: 655, y: 104}` → tras F, `{texto: "Combate", x: 662, y: 104}` con la clase `is-battle`.

L9 (lección). El smoke que escribí para S213 miraba el **estado guardado**, no la pantalla, así que no podía ver un badge invisible. Un elemento con el texto correcto y `getBoundingClientRect()` en `(0,0)` pasa cualquier aserción sobre `textContent`.
