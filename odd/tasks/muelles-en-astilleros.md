# Muelles en los astilleros (S289-S294)

Feature nueva. Los barcos no pasan por encima de un astillero: tiene un muelle sólido, y los
barcos amarrados en él se ven en su plaza del mapa. Rama `design`.

## Specs

S289. **Ningún casco cruza el muelle de un astillero.** Pedido (verbatim): "ahora vamos a hacer que
los barcos no puedan pasar por encima de los astilleros". El muelle es un disco sólido dentro del
anillo de amarre. Un casco que se acerca se empuja hacia afuera, sea de quien sea.
Decisión (elegida entre tres): **muelle medio**, dos tercios del anillo de amarre (`mooringM`).

S290. **Los barcos amarrados en un astillero se ven en el mapa, cada uno en su plaza.** Pedido
(verbatim): "unos muelles en los astilleros donde los barcos que esten en el astillero se puedan
ver amarrados en el mapa". Las plazas se reparten alrededor del muelle, con la proa hacia él.
Decisión (elegida entre dos): **sólo tus barcos** se dibujan amarrados en el mar. Los enemigos no
atracan a la vista.

S291. **Un barco amarrado ocupa una plaza, y la libera al zarpar.** Al entrar en el anillo de
amarre, la capitana toma la plaza libre más cercana. Al zarpar, la deja libre. Una plaza nunca la
ocupan dos barcos.

S292. **Si hay más barcos que plazas, sobran a un segundo anillo.** Decisión (elegida entre dos):
**segundo anillo**. Todos los amarrados se ven; ninguno se queda sin dibujo.

S293. **El muelle bloquea a enemigos y a tus barcos por igual.** La regla no distingue bandos: un
enemigo tampoco cruza el muelle de un astillero.

S294. **Lo que ya funciona no cambia.** Entrar al anillo sigue amarrando a la capitana como hoy
(`quayFor`, S192). Atracar, reparar y comprar no cambian de regla; sólo cambia dónde se ven los
barcos y que no se cruza el muelle.

S295. **En el modo vigía, la capitana amarrada se dibuja sólo en su plaza, nunca también en su
posición del mundo (el ancla).** Decisión del jugador (elegida entre dos, verbatim): "Dibujar sólo
en su plaza".

## Tasks

- T1 — S289, S293: `src/model/collision.js` admite obstáculos fijos (el muelle), además de los
  cascos, con tests en `test/collision.test.js`. Ruta: inline. Commit: pendiente.
- T2 — S290, S291, S292: geometría de muelle y plazas de amarre (módulo puro
  `src/model/quay.js`) con tests. Ruta: inline. Commit: pendiente.
- T3 — S291: asignar plaza al amarrar y liberarla al zarpar en `src/model/fleet.js`. Ruta: inline.
  Commit: pendiente.
- T4 — S290, S292: dibujo de los cascos amarrados en `src/ui/sea.js`, primer y segundo anillo. Ruta:
  inline. Commit: pendiente.
- T5 — S289–S294: smoke de navegador que mide que el barco no cruza el muelle y que el amarrado se
  ve en su plaza. Ruta: inline. Commit: pendiente.
- T6-part — S295: en `src/ui/sea.js` el vigía no dibuja el casco de pie en su posición del mundo
  cuando ese casco ya se dibuja amarrado en su plaza; smoke en `scripts/smoke-quay-moored.mjs`.
  Ruta: inline. Commit: pendiente.

## Log

L1 (pedido, verbatim): "ahora vamos a hacer que los barcos no puedan pasar por encima de los
astilleros vamos a hacer unos muelles en los astilleros donde los barcos que esten en el astillero se
puedan ver amarrados en el mapa hazme una propuesta de como quedaria".

L2 (propuesta aprobada, verbatim: "ok"). Decisiones del jugador: muelle **medio**; amarrados
dibujados **sólo tuyos**; sobrantes en **segundo anillo**.

L3 (estado medido antes de tocar). `src/model/collision.js` ya separa cascos entre sí
(`separateHulls`, S283-S288). Ningún obstáculo fijo existe todavía. Los astilleros están en
`src/data/naval-data.js:1014+` con `mooringM` 110-160 m. Los amarrados se leen de `yardOf` en
`src/model/fleet.js:135`. El ancla se dibuja en `src/ui/sea.js:1626` y tapa a la capitana amarrada
(`src/ui/sea.js:2221`).

L4 (decisión del jugador, verbatim: "Dibujar sólo en su plaza"). En el modo vigía la capitana
amarrada se dibujaba dos veces: una en su plaza (`drawMooredHulls`) y otra en su posición del mundo,
el ancla (`drawPlayerShip`). Ahora se dibuja sólo en su plaza (S295).
