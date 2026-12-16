# La munición importa: se puede cargar donde sirve, y el juego lo dice

Rama `map`. Dos frentes que el jugador pidió juntos y que hay que poder comparar por separado:

- **Fidelidad**: los números que hoy son inventados o están mal, contra las fuentes de artillería del
  XVII. Es corrección de datos, verificable.
- **Diseño**: la munición que sirve para capturar existe y no está al alcance del jugador, ni hay nada
  que se lo diga. Eso es lo que rompe la experiencia, y la historia no lo arregla.

La medición de antes está en `odd/measurements/ammo-antes.json`, sacada con
`node scripts/measure-ammo.mjs`. La de después va en el mismo formato, para que la comparación sea
número contra número y no impresión contra impresión.

## Specs

### Fidelidad (F)

F1. **La cadencia es la del tratado.** Hayhurst, transcribiendo la práctica del XVII: *"about 10-12
times per hour for the larger pieces and 15 per hour for the smaller guns"*. O sea 300-360 s por
disparo en las piezas grandes y 240 s en las chicas. Ninguna pieza del catálogo puede disparar más de
15 veces por hora. Hoy el `medio-canon-32` dispara 20 y el `falconete` 51.

F2. **El alcance del pedrero es el de la arqueología, no el del catálogo.** Ortega Pereyra, sobre los
pecios del XVI en América: *"los verdaderos falcones y falconetes pedreros ... lanzaban proyectiles de
piedra con un alcance eficaz de alrededor de 400 metros"*. Hoy el pedrero alcanza 260 m: está al
revés, la pieza de piedra alcanza MENOS que un falconete de 1 lb.

F3. **El alcance de la culebrina es el de Norton.** *The Gunner* (1628), para el culverin: 400 yardas
de punto blanco (366 m) y 2100 de máximo. Hoy tiene 460 m de "alcance eficaz", que es más que su
propio punto blanco histórico. El alcance eficaz del juego es el punto blanco, no el máximo: un tiro
más allá del punto blanco no es apuntable con ánima lisa (Guilmartin, Walton).

F4. **Los alcances de los tratados son idealizados, y el código lo dice.** Walton: los tratados dan
alcances *"more often than not idealized"*; Guilmartin: con ánima lisa y proyectil esférico la
pregunta del alcance máximo es "esencialmente irrelevante". Cada valor corregido lleva su procedencia
en el dato, para que nadie lo confunda con una medición.

F5. **Nada de esto toca la captura.** La rendición depende de la tripulación (`garrisonSurrenderPct`),
no del casco. Corregir cadencia y alcance no puede cambiar quién se rinde, y hay un test que lo fija.

### Diseño (D)

D1. **La munición especializada se puede cargar donde sirve.** Hoy `bala-piedra` la acepta UNA pieza
(el pedrero) y `cadena` seis, todas ligeras; los cañones que el jugador realmente monta (32, 40, 60)
sólo aceptan hierro y metralla. Un proyectil que el catálogo vende y casi nadie puede disparar es
contenido muerto.

D2. **La munición antipersonal es alcanzable en combate.** La metralla es la herramienta de captura
(80 % tripulación) y hoy su alcance es 162 m con un cañón de 32: es un alcance de abordaje, no de
duelo. El jugador tira hierro porque la metralla no llega, y el hierro HUNDE (2,4 andanadas) antes de
que el enemigo se rinda (82). La munición de casco le quita la captura, y no hay nada que se lo diga.

D3. **El jugador sabe qué munición sirve para qué.** Hoy no hay ninguna señal: la descripción del
catálogo dice "finalidad antipersonal" y nada más. El juego tiene que decir, en el momento de
elegir, qué hace cada munición contra el casco, el aparejo y la tripulación, y cuál rinde en vez de
hundir. Sin eso la decisión no existe, sólo hay una opción correcta oculta.

D4. **La captura premia la munición que la hace posible.** Un enemigo rendido se puede tomar; uno
hundido, no. El juego ya lo sabe (`status === "surrendered"`), pero no lo usa para enseñar nada. La
señal de D3 tiene que nombrar la captura como la razón de tirar a la gente y no al casco.

D5. **Ninguna munición es decorativa.** Toda munición del catálogo tiene al menos una pieza que la
carga y un uso que se pueda explicar en una línea. Un test lo verifica para todas, no para una.

D6. **El modo solo no se pierde.** Todo esto corre en el modelo puro, en el navegador sin servidor
(S345), y no toca el azar: el reparto de daño no gasta ninguna tirada del cursor del mundo (S308).

## Tasks

- [ ] T1 — F1: la cadencia del tratado en `src/data/naval-data.js`, con test que la verifica para
  TODAS las piezas (ninguna supera 15/hora) y que la recarga del juego sigue comprimiendo el tiempo
  igual.
- [ ] T2 — F2, F3, F4: los alcances corregidos (pedrero 400 m, culebrina 366 m) con su procedencia en
  el dato, y el test que fija que el alcance eficaz es el punto blanco.
- [ ] T3 — F5: el test que prueba que corregir cadencia y alcance no cambia quién se rinde.
- [ ] T4 — D1, D5: la tabla de compatibilidad pieza↔munición, con el test que exige que ninguna
  munición quede sin pieza y que los cañones del jugador tengan al menos dos municiones útiles.
- [ ] T5 — D2: el alcance de la metralla en combate, con el test que mide cuántas andanadas tarda en
  rendir contra cuántas tarda en hundir, y exige que rendir sea alcanzable.
- [ ] T6 — D3, D4, D6: la señal al jugador (qué hace cada munición y cuál captura) en el panel de
  combate, con su test de modelo y el smoke del panel.
- [ ] T7 — la comparación: `node scripts/measure-ammo.mjs despues` contra
  `odd/measurements/ammo-antes.json`, y la tabla de antes/después en esta ficha.

## Log

L1 (pedido, verbatim): "veo poca diferencia para capturar una nave el usar una municion u otro, dime
la logica que lleva esto".

L2 (pedido, verbatim): "ahora lo tenemos con datos historicos o reales, correcto?".

L3 (pedido, verbatim): "hazme una investigacion real, y luego decidimos".

L4 (pedido, verbatim): "vamos por las dos, y cuando esten hechas comparamos los resultados con los
actuales".

L5 (la investigación, con fuentes). Primarias: Robert Norton, *The Gunner* (1628), tabla de piezas con
calibre, proyectil y alcance; Thomas Binning, *A Light to the Art of Gunnery* (1675); John Smith, *The
Sea-Man's Grammar* (1627); William Falconer, *Dictionary of the Marine* (1780) para las definiciones
de proyectil; Hayhurst, "The Use of Cannon in the Civil War" (Derbyshire Archaeological Society),
que transcribe la tabla de Norton y da la cadencia. Secundarias: Steven A. Walton, "Perceptions of the
performance of cannon shot before 1700"; Kelly DeVries, "The Effectiveness of Fifteenth-Century
Shipboard Artillery"; Guilmartin, "Appendix 2"; Joseph Eliav, "Tactics of Sixteenth-century Galley
Artillery" (Mariner's Mirror, 2013); Ortega Pereyra, "Aproximaciones a la artillería de los pecios
del siglo XVI en América" (2022) para el alcance del pedrero.

**Lo que la historia CONFIRMA del juego**: el reparto cualitativo es correcto. Falconer, textual:
"chain-shot ... principally designed to destroy the masts and rigging"; "case-shot ... to scour the
decks of the enemy". El juego tiene cadena 86 % aparejo y metralla 80 % tripulación. Bien.

**Lo que la historia CORRIGE**: la cadencia (el juego dispara 1,3-3,4x más rápido), el alcance del
pedrero (260 m contra los ~400 m de la arqueología) y el de la culebrina (460 m contra 366 m de punto
blanco).

**Lo que la historia NO puede resolver**, y por eso hay una segunda feature: los porcentajes de
`damageSplit` son balance, no dato. Walton y Guilmartin coinciden en que los alcances de los tratados
son idealizados y que el alcance máximo no significaba nada con ánima lisa. La historia no dice si la
metralla debe rendir en 15 andanadas o en 25. El problema que reportó el jugador es de accesibilidad y
de señal, no de fidelidad.

L6 (la línea base, medida). `odd/measurements/ammo-antes.json`, con `node scripts/measure-ammo.mjs
antes`. Los números que importan, contra un galeón de guerra (dureza de casco 2,71, 180 de tripulación,
30 soldados, umbral de rendición 34 % = 61 almas):

- `medio-canon-32` + hierro: alcance 360 m, hunde en 2,4 andanadas, rinde en 81,9.
- `medio-canon-32` + metralla: alcance 162 m, hunde en 89, rinde en 14,6.
- `canon-60` + hierro: alcance 400 m, hunde en 1,3, rinde en 43,7.
- `canon-60` + metralla: alcance 180 m, hunde en 47,5, rinde en 7,8.
- `bala-piedra`: la carga UNA pieza de once. `cadena`: seis, todas ligeras.

O sea: el hierro hunde antes de que el enemigo se rinda, así que **la munición de casco impide la
captura**, y la munición que la permite no llega a distancia de duelo.

L7 (las dos hechas, y la comparación medida). Commits en rama `map`. `npm test` **1724/0** (7 tests
nuevos de fidelidad en `test/guns-fidelity.test.js`, 7 de diseño en `test/ammo-design.test.js`).

**Fidelidad (F1-F5), con la fuente en el dato.** La cadencia pasó a la banda del tratado: ninguna pieza
supera 15 disparos/hora y las grandes están en 10-12. El pedrero pasó de 260 a 400 m (Ortega Pereyra,
pecios del XVI). La culebrina de 460 a 366 m (Norton: 400 yardas punto blanco) y los cañones a las 500
yardas de Norton (457 m). Cada valor corregido lleva su cita en un campo `source` nuevo, y no en `note`:
`note` es copy traducible (S11) y una bibliografía no es copy.

**Un supuesto mío que la fuente desmintió dos veces.** Asumí que la culebrina superaba al cañón. Norton
da al cañón 500 yardas y a la culebrina 400: la culebrina NO alcanza más. Lo que compra es un proyectil
más liviano y un cañón más largo para su peso. El test que escribí con la historia cómoda falló dos
veces hasta que fijé el hecho de la fuente.

**Diseño (D1-D6), que es lo que arregla la queja.** `bala-piedra` pasó de 1 portador a 2 y `cadena` de
6 a 9: los cañones que el jugador realmente monta (32, 40, 60) ya aceptan cadena, y el 32 acepta además
piedra. La metralla pasó de `rangeFactor` 0.45 a 0.6: en un 32 pasa de 162 m a 274 m, que es distancia
de duelo y no de abordaje. Y el banner de munición ahora dice qué hace cada tiro y si captura, con
`ammoGuidance` derivado del mismo `damageSplit` que usan los cañones, así que la guía no puede mentir.

**La comparación, que es lo que el jugador pidió:**

| | antes | después |
|---|---|---|
| `bala-piedra`: piezas que la cargan | 1 de 11 | 2 de 11 |
| `cadena`: piezas que la cargan | 6 de 11 | 9 de 11 |
| 32 lb + metralla: alcance | 162 m | **274 m** |
| 32 lb + piedra | no cargable | 411 m, rinde en 15,6 |
| 32 lb + cadena | no cargable | 320 m |
| 60 lb + cadena | no cargable | 320 m, hunde en 20,8 |
| cañón de 32: cadencia | 20 /hora | 10 /hora |
| culebrina: cadencia | 24 /hora | 12 /hora |
| pedrero: alcance | 260 m | 400 m |

**Lo que NO cambió, y es correcto**: las andanadas para hundir con hierro (2,4 en un 32) y para rendir
con metralla (14,6) son las mismas. La diferencia no estaba en los números del reparto de daño — que ya
eran correctos — sino en que la munición que rinde **no se podía cargar** y **no llegaba**.

Verificación: `npm test` 1724/0. Tres sabotajes con su rojo: quitar cadena de los cañones falla con
"canon-40 carries only 2 rounds"; devolver la metralla a 0.45 falla con "grape reaches 206 m: too close
to be a choice"; hacer que la guía diga que el hierro captura falla con "iron claims to capture, and
iron sinks hulls". Smokes `smoke-sea` y `smoke-combat` sin errores de página.

**Siete tests existentes que pinnaban la tabla vieja de compatibilidad** (S2, S65, S68, S70, S127) se
actualizaron con autorización explícita del jugador: la regla que prueban (una pieza no dispara lo que
no carga) sigue intacta, sólo cambió QUÉ pieza ejemplifica el caso, porque D1 hizo que el 32 y el 60
aceptaran cadena a propósito y con fuente.
