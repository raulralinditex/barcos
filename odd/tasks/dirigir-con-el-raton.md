# Dirigir la capitana con el ratón

Estado: abierta (S469-S472). Rama: `pesca`.

Hoy hay tres gestos sobre el mar: **clic** da un destino a la capitana, **arrastrar** mueve la cámara
(mirar, no ordenar — S378), y el teclado lleva el timón. El jugador quiere un cuarto: **clic y
arrastrar da el destino, y el destino se mueve con el ratón**, para llevar la capitana sin teclas.

## Specs

S469. **Clic y arrastrar dirige a la capitana.** Pedido del jugador (verbatim): "si cliqueo y dejo el boton apretado, muevo el lugar de destino de la capitana, con lo que puede dirigir a la capitana con el raton, en vez de con las teclas".
- El gesto nace donde nace un clic: **apretar y mover**. Mientras el botón está apretado, el destino se **recalcula** con el puntero.
- Soltar deja el destino donde quedó el puntero. Es una orden, no una mirada.

S470. **El arrastre de cámara no se pierde.** El gesto que ya existe (S378) mueve la vista y **no ordena nada**: *"si arrastrar, el mapa queda donde quede, pero si luego haces un click simple la capitana va donde des el click"*.
- Los dos gestos no pueden ser el mismo: el jugador los quiere distintos.
- La distinción es **dónde empieza** el gesto: sobre agua navegable con una capitana que puede recibir órdenes → dirigir; sobre el mapa como lienzo (o con la capitana ocupada) → mirar.
- El jugador elige cuál es cuál con una tecla modificadora o un interruptor, y la ficha se cierra con su decisión escrita.

S471. **Dirigir con el ratón no dibuja la X del destino.** Pedido del jugador (verbatim): "cuando muevo la capitana con el raton, no es necesario marcar con una x en un circulo el destino".
- Mientras se dirige con el ratón, el marcador del destino (la X del círculo) **no se pinta**: el puntero ya dice dónde está el destino.
- Al soltar, el marcador vuelve a su comportamiento normal para ese destino.

S472. **La orden es la misma que la del clic.** Dirigir con el ratón no inventa una orden nueva: produce el mismo destino que un clic (`destinationOrder`), con las mismas reglas — agua navegable, calado, astillero si apunta a uno.
- Un arrastre que termina sobre tierra no da una orden imposible: se descarta, o se recorta al agua más cercana, con la regla que ya exista para el clic.
- El gesto no gasta tiradas del azar ni toca el tiempo del juego.

## Tasks

- T1 — S469/S472: el gesto de dirigir, en el modelo puro: de puntero a destino, con las reglas del clic. Test primero.
- T2 — S470: la distinción entre dirigir y mirar, con la decisión del jugador sobre cómo se eligen.
- T3 — S471: el marcador del destino no se pinta mientras se dirige.
- T4 — Verificación: `npm test`, `smoke-sea`, `smoke-minimap-camera`, y un smoke nuevo del gesto.

## Log

L1 (pedido, verbatim): "ahora si cliqueo con el boton izq del mouse en una parte del mapa, la capitana seleccionada va a ese sitio, la nueva funcionalidad es si cliqueo y dejo el boton apretado, muevo el lugar de destino de la capitana, con lo que puede dirigir ala capitana con el raton, en vez de con las teclas, cuanque muevo la capitana con el raton, no es necesario marcar con una x en un circulo el destino".

L2 (el estado que se extiende): el clic da destino (`giveDestinationAt`), el arrastre mueve la cámara y se marca `state.chartDrag` para que el clic que sigue no ordene (`endChartDrag`, S378). El marcador del destino se pinta en `drawSea`.
