# Juego de barcos — pendientes

Estado: las peticiones anteriores están cerradas. Lo que sigue abierto es lo de esta lista.

## Cerrado (ya no es pendiente)

- Barritas de estado y reparación: `estado-y-reparacion.md` (S21-S25, S40).
- Reparar las demás naves de la flota (era un pendiente de S22): cerrado por S24.
- `scripts/smoke-wind.mjs` flaky: arreglado en `efd1469` con OK del usuario.
- Pregunta de `tiempo.md` (¿volver a ×1 al enganchar?): cerrada por S43.
- Barritas y minimapa de las escoltas, escala por valor, reparación parcial, tiempo ×1 al enganchar y los botones "Añadir a la flota" / "Zarpar": `estado-flota-y-reparacion-parcial.md` (S42-S46).
- Zoom de la imagen del casco por clic en vez de hover: `imagenes-por-casco.md` (S41).
- Precio de reparación topado a la bolsa: `estado-y-reparacion.md` (S45, L35-L36).
- Disparo automático de la capitana (check en el Astillero) y radio de giro por tonelaje: `disparo-automatico-y-giro.md` (S47, S48).
- Reparación automática al pasar por el ancla (S49) y el ancla que abre el Astillero con el enlace "Volver al astillero" quitado (S51): `estado-y-reparacion.md` y `ancla-abre-astillero.md`.
- Reformar un barco de la flota en el constructor, con reembolso parcial y el botón "Capitana" aparte (S50): `reforma-de-flota.md`.
- Artilleros que dotan cañones, recarga acelerada hasta ×1,3 y cañones disponibles según la dotación, configurable por tipo de pieza: `artilleros-y-recarga.md` (S53).
- Tramo de daño reciente en las barras de condición, que resuelve "el daño al enemigo no se ve en su barra" (S52): `barras-de-dano.md`.
- Barritas de escolta amontonadas (se muestran sólo con la escolta a tiro) y precio mínimo de reparación de un doblón: `escoltas-a-tiro-y-precio-minimo.md` (S54, S55).
- Largo de las barras por aguante real del casco, daño de cada zona configurable, botín del pecio configurable en %, venta de naves propias y captura de enemigos rendidos: `escala-y-configuracion.md` (S59-S64).



### `smoke-settings.mjs`: estaba rojo, ya está verde (S263, commit `1d2a6ae`)

Estuvo rojo desde antes de S260 por dos causas distintas:

1. Esperaba **23 bloques** de ajustes y había **25**: faltaban «Conquista» y «Niveles» en su cuenta.
2. Sus dos casos de viento leían `0,00 kn` con bonus del 20 % y del 200 %, así que la aserción de
   velocidad fallaba aunque el campo estuviera bien.

Arreglado en `1d2a6ae` (`odd/tasks/smoke-ajustes-rojo.md`, S263), con OK del usuario por ser un test
que ya existía. Medido al cerrar S277: `node scripts/smoke-settings.mjs` imprime **SMOKE OK**.

### El astillero en el minimapa con su estado: cerrado (S303-S305)

Único punto abierto de S74 (`escala-y-configuracion.md`, L33 punto a), cerrado por
`astillero-en-el-minimapa.md`. La barra de guarnición se pintaba **sobre el astillero equivocado**:
estaba condicionada a `yard.home` pero leía `state.fortCombat`, que es el astillero activo —el que
está en pelea, o el que la capitana tiene debajo—, así que un puerto enemigo bajo asedio no mostraba
nada y su barra podía aparecer sobre el puerto de casa. Ahora cada astillero lee su propio registro
(`state.yards.forts[yardId]`), la barra mide lo que le queda de su dotación (los ocupantes si está
tomado), y sólo se dibuja cuando hay pelea que contar. `smoke-minimap-fort.mjs` estaba rojo desde
S254 y quedó al día.

### La ficha de estadísticas de la nave desapareció

**Cerrado por S141** (`comercio-y-astilleros.md`). Al quitar el diálogo de botadura (S46) se perdió la ficha que mostraba casco, eslora, desplazamiento, velocidad, dotación, artillería y coste antes de zarpar. Ahora el panel del buque muestra las seis cosas que no se veían en ningún otro lado —casco, país, eslora, desplazamiento, provisiones y mercancía— en el bloque «Ficha del casco» (`#hull-sheet`), siempre a la vista en las tres pantallas que comparten el constructor.

### Ajustar la maniobra de los cascos pesados

El radio de giro ahora cae con el peso (S48): el gran galeón gira al 35 % del giro base y la barca costera al 160 %. Los enemigos pesados también maniobran peor, así que cerrar distancia con ellos puede ser lento. La curva (`TURNING` en `src/model/turning.js`) no está en la pantalla de configuración. Si se quiere afinarla o usar la masa embarcada en vez del desplazamiento del casco, es una petición aparte.


### La velocidad del enemigo no usa el modelo de masas (cerrado como causa, abierto como regla)

Con S57 el enemigo comparte la física del casco con el jugador (giro, aceleración, viento, timón y límite del mundo), pero su **velocidad máxima** sigue siendo `referenceSpeedKn` del casco vacío, no el modelo de masas que usa el jugador. Medido: el mismo casco cargado como jugador navega 1,20× a 1,35× más rápido que ese enemigo. Es la única regla donde el enemigo está en desventaja. Decisión del usuario en S57: no tocarla por ahora. Igualarla lo haría más difícil de alcanzar y de hundir.

Con S58 esto ya no hace que el enemigo desaparezca: un enemigo en combate no se borra, se desengancha a 4600 m y sigue en el mar (`artilleros-y-recarga.md`, L24-L30). El usuario describió justamente ese efecto: "la velocidad es menor, con lo que cuando aumenta la distancia se desengancha". Queda abierto sólo como decisión de equilibrio.

### Guardado con el almacenamiento del navegador deshabilitado

El guardado atrapa el error y sigue; con S51 el mar navega al Astillero al pasar por el ancla aunque no haya podido guardar el viaje. Es el comportamiento de siempre del guardado, ahora en un momento más visible.

### Equilibrar el combate tras la regla de artilleros

Cerrado por S56: el enemigo ya no cobra el tope de recarga por disparar un solo costado (`artilleros-y-recarga.md`, L11-L16). El bonus ahora se mide contra la batería dotada entera y los enemigos vuelven exactamente al ritmo anterior. Lo que sigue en pie de S53: la falta de artilleros **quita cañones** (con 3 artilleros para 20 cañones, −31 % de daño), por decisión del usuario. Si se quiere afinar, es con la pantalla de configuración o con una petición aparte.

### Sin test unitario del bucle del mar

La sincronización de las escoltas con el mundo vive en `src/ui/sea.js` y sólo la cubren smokes de navegador, no `npm test`.

## Cerrado: el comercio (S112-S122, `comercio-y-astilleros.md`)

El pendiente grande quedó cerrado. El resumen de lo que cambió, para que no haya que releer la ficha entera:

- **Astilleros por zona como datos** (S112): `SHIPYARDS` en `src/data/naval-data.js`; la zona se deriva de la posición, no se escribe a mano.
- **Comprar barato donde hay, vender caro donde falta** (S113, S114): mercancías declaradas, precio por zona y por lado, manifiesto en la bodega y capacidad real.
- **Los enemigos llevan carga** (S115, S116): botín entero al rendirse, un porcentaje al hundirse, y la carga de un casco propio se va con él.
- **Naufragio o pérdida total** (S117): interruptor en Configuración; el pecio espera en el astillero y se reflota pagando.
- **El mercado tiene memoria** (S119): stock por puerto, precio derivado del stock y recuperación por reloj de juego.
- **Dos cascos iguales no comparten identidad** (S120) y **un casco seco compra sus rondas en el astillero** (S121), con las recámaras de las escoltas viajando en el guardado del mar (S122).

Las tres preguntas que bloqueaban el comercio se contestaron en esa ficha (L1-L14), no acá: este documento deja de ser el lugar donde vive el comercio.

## Estado del repositorio

Medido al cerrar S279.

- Rama **`design`**. Merge y PR los hace el usuario.
- `npm test`: **1464 pass / 0 fail**. Hay **121** `scripts/smoke-*.mjs`.
- Para jugar: `/usr/bin/python3 -m http.server 8765` en la raíz y abrir
  `http://localhost:8765/index.html`. **`python3` a secas falla** en este repo: el shim de asdf no
  tiene versión fijada y sale con código 126.
- Los smokes necesitan ese servidor y `npx playwright install chromium` la primera vez.
- `git` pasa por un wrapper que falla con 401: usar `/usr/bin/git`.
- Regla global vigente: no editar tests existentes sin confirmación explícita del usuario.
- Verificación completa: `npm test` y los smokes `scripts/smoke-*.mjs`, uno por vez (tardan de 2 s a
  36 s cada uno). En macOS no existe el comando `timeout`: no usarlo como prefijo.
- **Correr un smoke sin pipe**: `node scripts/x.mjs | tail -3` devuelve el código de salida de `tail`,
  no del smoke, así que un rojo **parece** verde.
- Todos los smokes del mar y de ajustes están verdes tras S279. `smoke-escort-hud` dejó de ser flaky
  al arreglar su fixture.

## Cerrado: los dos smokes de ajustes que estaban rojos (S279, commit `7909a24`)

Reproducidos al cerrar S168 y vueltos a medir al cerrar S277. Los dos eran **consecuencia de S168**,
que convirtió los campos de ajustes en casillas y los repartió por ramas. Ninguno era un bug del juego:

1. **`scripts/smoke-settings.mjs`** — ya estaba verde desde `1d2a6ae` (S263); la nota solo no se había
   actualizado.
2. **`scripts/smoke-autofire.mjs`** — hacía `field.fill("0")` sobre `combat.autofire`, que desde S168
   es un checkbox: `fill` no aplica y da timeout de 30 s. Ahora lo lee como casilla y prueba sus dos
   estados con `uncheck()`/`check()`, abriendo antes la rama `fight`.
3. **`scripts/smoke-refit-autosave.mjs`** — hacía `uncheck()` sobre `refit.autoSave` sin abrir la rama
   `yard`, y `config.html` abre en `sea`: timeout de 30 s. Ahora abre la rama primero.

**La trampa del harness, que es lo que hacía estos dos difíciles de ver**: `config.html` abre en la
rama `sea`, y los campos de las otras ramas están en el DOM pero **no visibles**. Leer atributos con
`evaluate()` no pide visibilidad; hacer `fill`/`check`/`uncheck` sí, y Playwright espera 30 s antes de
fallar.

## Cerrado: los cuatro smokes del mar que estaban rojos (S279, commit `888213c`)

Medidos al cerrar S277 y verificados con `git stash push -u`: los cuatro fallaban **idénticamente sin
los cambios de la sesión**, así que no eran regresiones. Los cuatro eran **fixtures**, no bugs del
juego. Tres causas, todas ya conocidas de otras fichas:

1. **`scripts/smoke-wind.mjs`** — «down=0m head=0m»: la capitana estaba **amarrada** (`yardId` sin
   definir ⇒ el mar abría en modo espectador, sin timón). Su `world.ship` tampoco llevaba el casco.
2. **`scripts/smoke-autofire.mjs`** — mismo `yardId` y mismo `world.ship` incompleto, más su bloque de
   ajustes (`fill()` sobre un checkbox bajo la rama `fight`, consecuencia de S168).
3. **`scripts/smoke-handover-drag.mjs`** — afirmaba «a captain must not be draggable», pero **S210
   cambió esa regla a propósito** (`917ef4e`): una capitana se arrastra sobre otra para degradarla.
4. **`scripts/smoke-visible-escorts.mjs`** — contaba el relleno procedural del casco (`#3c5a7a`), que
   el pack ilustrado no pinta: `drawAtlasHull` deja la forma procedural solo como respaldo. El smoke
   ahora pide el pack clásico, que es el dibujo que mide.

## Cerrado: las escoltas hacían bolutas (S96)

Reporte (verbatim): "los barcos que siguen a la capitana parece que no siguen las normas de la velocidad, hacen muchas bolutas".

Medido antes del arreglo, con la capitana sosteniendo 6,00 kn: la velocidad de la escolta serruchaba entre **5,64 y 6,44 kn** en un ciclo de ~2 s (banda 0,80), y al entrar en estación frenaba hasta **3,15 kn**. En el navegador real la banda era de 3,83 kn.

Dos causas, las dos en `stepEscort` (`src/model/formation.js`):
1. El blanco de velocidad era `capitana + cierre`, y el término de cierre caía a cero dentro de la tolerancia. Así el blanco quedaba **por debajo** de la velocidad de la capitana y la escolta frenaba, caía atrás, volvía a acelerar y volvía a frenar.
2. Dentro de la tolerancia la escolta dejaba de gobernar por completo: sólo navegaba recta con el rumbo que tuviera. Un casco apuntado al través se iba de lado hasta salir de la tolerancia y tenía que volver — el lazo que se veía como bolutas.

Arreglo (decisión del usuario: "Velocidad estable, rumbo siempre corregido"): zona muerta en el blanco de velocidad, medida desde el borde de la tolerancia, y el rumbo se corrige siempre (a media caña dentro de la tolerancia).

Evidencia: `test/escort-steady.test.js` (4 tests) con RED observado — el serrucho fallaba con banda 1,05 kn. Después: banda **0,00 kn** en el modelo y **0,09 kn** en el navegador, con la escolta a 0 m de su estación. `npm test` 637/637. Smokes `smoke-fleet`, `smoke-escort-dock`, `smoke-escort-hud` y `smoke-formation` verdes.

## Cerrado: `smoke-escort-hud.mjs` (S279)

Estuvo rojo desde antes de S277. **No era un bug del juego**: el fixture sembraba un mar que no podía
pelear. Cuatro defectos, todos en el script:

1. **La capitana estaba amarrada.** `toRuntimeShip` deja `yardId` sin definir, y eso se lee como
   MOORED: el mar abría en modo espectador, sin combatiente propio. Medido: el canvas mostraba solo
   **dos** longitudes de barra (105 y 78) en vez de las tres del escenario, porque el tercer casco
   nunca entraba en la pelea. `yardId: null` es «en la mar». Misma trampa que S263 arregló en
   `smoke-settings`.
2. **`enemy()` daba a todos los enemigos `id: 901`**, así que el segundo pisaba al primero.
3. **`seaWorld().ship` no llevaba `id`/`hullId`/`crew`/`batteries`/`guns`**: el mar construye el
   combatiente de la capitana desde ese registro, así que iba sin cañones ni identidad.
4. **La dureza del enemigo se calculaba sin su factor de nivel.** El juego la multiplica por
   `toughnessForLevel(level)` (`src/model/combat.js:300`); el test usaba `hullToughness(hull)` pelado,
   un número que el juego nunca usa.

Con los cuatro corregidos el smoke reporta **exactamente 108 / 94 / 70 px**, que es lo que el modelo
siempre predijo: la regla de S59 nunca estuvo mal, el fixture sí. Verde y estable en tres corridas
seguidas; `npm test` 1464/0.
