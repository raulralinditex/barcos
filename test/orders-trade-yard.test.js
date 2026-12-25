import test from "node:test";
import assert from "node:assert/strict";
import { SHIPYARDS, shipyardById } from "../src/data/naval-data.js";
import { currentShipyard, withPlacedYards } from "../src/model/world.js";
import { arrivalAtYard, tradeOrder } from "../src/model/orders.js";

/**
 * S405: the trade order points at the yard of THIS sea, not at the authored table.
 *
 * The player reported (verbatim): "la mision de comercio no funciona, no llega a ningun puerto,
 * cuando elige ella marca un punto en el mar y cuando llega ahi permanece sin moverse".
 *
 * The order used `shipyardById`, which reads `SHIPYARDS` — the table written when the sea was an
 * empty disc. The sea places her yards on the beaches of her own map, so the order sent the
 * merchant to a point of open water: she arrived, the mission found no yard there, nothing was
 * bought, and she stayed still. The two sides have to resolve the SAME yard.
 */

// A seed whose placement actually moves a yard, so the test is about the rule and not about a map
// that happens to agree with the table.
const movedYard = (() => {
  for (const seed of [1, 2, 3, 4, 5, 7, 77, 1234, 2026, 4242, 9876]) {
    const world = withPlacedYards({ seed });
    const placed = (world.shipyards ?? []).find((yard) => {
      const authored = shipyardById(yard.id);
      return authored && Math.hypot(yard.x - authored.x, yard.y - authored.y) > 1;
    });
    if (placed) return { seed, world, placed, authored: shipyardById(placed.id) };
  }
  return null;
})();

test("S405: hay una semilla cuyo mapa coloca un astillero fuera de la tabla", () => {
  assert.ok(movedYard, "ninguna semilla movió un astillero: el test no probaría nada");
});

test("S405: la orden apunta al atraque que el mapa reconoce como ese astillero", () => {
  const { world, placed } = movedYard;
  const from = { x: placed.x + 900, y: placed.y };
  const order = tradeOrder(placed.id, from, world);
  assert.ok(order, "una orden a un astillero del mapa tiene que existir");
  assert.equal(order.kind, "trade");
  assert.equal(order.yardId, placed.id);
  // The point is the yard's own anchor on THIS sea...
  assert.equal(order.x, placed.x);
  assert.equal(order.y, placed.y);
  // ...and that is exactly the water the sea calls her quay.
  const there = currentShipyard({ x: order.x, y: order.y }, world);
  assert.equal(there?.id, placed.id, "la orden tiene que apuntar a donde el mar dice que está el astillero");
});

test("S405: la orden vieja apuntaba a la tabla, y ése era el defecto", () => {
  const { world, placed, authored } = movedYard;
  // The authored coordinate is a real, different point: a merchant sent there is in open water.
  assert.ok(Math.hypot(placed.x - authored.x, placed.y - authored.y) > 1);
  const atAuthored = currentShipyard({ x: authored.x, y: authored.y }, world);
  assert.notEqual(atAuthored?.id, placed.id, "el punto de la tabla no es el atraque de este mapa");
});

test("S405: llegar al atraque del mapa es llegar de verdad", () => {
  const { world, placed } = movedYard;
  const from = { x: placed.x + 900, y: placed.y };
  const order = tradeOrder(placed.id, from, world);
  assert.equal(arrivalAtYard(from, order), false, "a 900 m no ha llegado");
  assert.equal(arrivalAtYard({ x: placed.x, y: placed.y }, order), true, "en el atraque sí");
});

test("S405: sin mundo, la tabla sigue siendo el respaldo", () => {
  const yard = SHIPYARDS[0];
  const order = tradeOrder(yard.id, { x: yard.x + 100, y: yard.y });
  assert.ok(order);
  assert.equal(order.x, yard.x);
  assert.equal(order.y, yard.y);
});
