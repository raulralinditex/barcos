# Guarnición del astillero: comprar artilleros y soldados para su defensa

Feature: el astillero tiene dotación propia (artilleros y soldados) que hoy nadie puede subir,
sólo baja por bajas. El jugador quiere comprarla desde un panel como el de aparejos, con techo
configurable, y que esos soldados luchen en el abordaje.

## Specs

S1. **El panel existe y es del astillero.** Pedido (verbatim): "el astillero tambien necesita
artilleros y soldados, deberia poder comprar artilleros y soldados para la defensa como en un
barco, si tubiera un panel como el de aparejos, pero para el astillero, estaria mucho mejor".
La sala «Astillero» ofrece, junto a Reparar y Comprar cañón, una lista de roles con cantidad y
precio de contratación, en la forma de la lista de dotación del panel de aparejos.

S2. **Se compra al precio de contratación, por rol.** Decisión del jugador: los artilleros a 45
y los soldados a 35, los mismos precios del resto del juego (`CREW_ROLES`). El total es
`crewHirePrice` del lote, sin precio propio para el astillero.

S3. **Los dos topes son configurables.** Decisión del jugador (verbatim): "Techo configurable
para los dos". Dos campos en la pantalla de configuración, en el bloque del astillero: tope de
artilleros y tope de soldados. Sus valores de fábrica son la dotación con que nace un astillero
(`FORT.gunners` y `FORT.soldiers`), de modo que sin tocar nada el astillero no crece.

S4. **No se compra por encima del tope ni sin oro.** Una compra que pase el tope se recorta a lo
que cabe; una que no se pueda pagar no se aplica y no cobra nada. Comprar 0 no hace nada.

S5. **Más artilleros sirven más cañones; más soldados aguantan más.** La dotación decide qué
piezas puede servir el astillero (`crewedPieces`, media pieza por hombre) y el umbral al que se
rinde (`garrisonSurrenderPct`, que baja con los soldados). Comprar cambia las dos cosas.

S6. **Los soldados de la guarnición luchan en el abordaje.** Decisión del jugador (verbatim):
"Además, que luchen en el abordaje". Un astillero cuya dotación llega al umbral de rendición no
se entrega sola: hay que abordarla. La regla es la que el juego ya tiene para las naves
(`boardingOdds`/`canBoard`): la party de abordaje son los soldados del jugador contra los hombres
que le quedan al astillero. Sin soldados, o en inferioridad, el astillero no cae: el jugador
sigue batiéndola o trae infantería.

S7. **La dotación sobrevive al guardado.** Lo comprado se lee igual tras recargar, y un guardado
escrito antes de esta regla abre con la dotación que tenía.

## Tasks

- T1 | S1-S7 | RED tests en `test/fort-garrison.test.js` | pending
- T2 | S2,S3,S4 | modelo: `buyFortCrew` en `src/model/fort.js` y bloque `FORT_GARRISON` en settings | pending
- T3 | S1,S4 | panel de guarnición en `index.html` + `renderFort`/handler en `src/ui/app.js` | pending
- T4 | S1,S2 | i18n es/en de las filas y del aviso de compra | pending
- T5 | S5,S6 | abordaje del astillero: el umbral deja de entregarla sola | pending
- T6 | S1-S7 | `npm test` y medir en el navegador | pending

## Log

L1 (verbatim): "otra cosa, el astillero tambien necesita artilleros y soldados, deberia poder comprar artilleros y soldados para la defensa como en un barco, si tubiera un panel como el de aparejos, pero para el astillero, estaria mucho mejor"

L2 (decisiones del jugador, dos respuestas): tope = "Techo configurable para los dos"; el efecto = "Además, que luchen en el abordaje".

L3 (evidencia del estado actual). `fort.crew` se crea con `FORT.gunners: 12` y `FORT.soldiers: 200` (`src/model/fort.js:167`), `initialCrew` 212, y `condition.crew` es la fórmula de hombres vivos sobre ese inicial. **Ninguna ruta sube la dotación**: las únicas escrituras son la creación, las bajas (`applyCasualties`) y el reinicio de ocupantes (`damageOccupiedFort`, que deja 12 y 90). `crewHirePrice` (`src/model/economy.js:71`) ya cobra por rol y `CREW_ROLES` ya trae `hireGold`. El panel de aparejos que el jugador pone de modelo es `#crew-list` (`index.html:183`) con `renderCrew` (`src/ui/app.js:608`): una fila por rol con cantidad y `shipyard.crewTerms`. El astillero tiene su propia sala (`#fort-panel`, `index.html:231`) con Reparar y Comprar cañón, y `buyFortGun` (`fort.js:132`) es el patrón de compra a copiar.

L4 (sobre S6: hoy no hay abordaje del astillero). Cuando la dotación de un astillero llega al umbral, `applyCasualties` la deja `surrendered` y `activeYardAttackable()` pasa a `false`, así que `stormed` (`sea.js:2855`) conquista el astillero en ese mismo frame: el jugador entra sin abordar nada. El único abordaje del juego es el de una nave rendida (`canBoard`, `src/model/boarding.js:143`), y no se le pregunta al astillero. S6 es, entonces, una mecánica nueva y no un cableado: reusa la regla de probabilidades que ya existe, pero hay que meterla en el camino de conquista del astillero.
