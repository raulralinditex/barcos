import test from "node:test";
import assert from "node:assert/strict";
import { createWorld, currentShipyard, withPlacedYards } from "../src/model/world.js";
import { arrivalAtYard, tradeOrder } from "../src/model/orders.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * S435: a merchant's arrival is the distance at which the yard actually takes her in.
 *
 * The player reported it (verbatim): "los barcos mios todavia se encayan en la costa, las misiones de
 * comercio terminan con un barco encayado en la playa sin continuar con su mision".
 *
 * Measured: a yard's `mooringM` is 160 and `ARRIVAL_RADIUS_M` is 60. Between them there is a BAND of
 * a hundred metres where the port already treats her as tied up — `currentShipyard` answers the yard,
 * so the shipyard lists her and she can be repaired — but her trade order does NOT count as arrived.
 * A merchant that reached that band stopped, the mission's own step asked the yard for the phase and
 * got nothing (she is not "at" the port by the order's reckoning), and she sat there for ever.
 *
 * The rule: the two distances are the same one, taken from the yard. If the port says she is in, the
 * order says she arrived.
 */

const design = buildShip(
  {
    hullId: "galeon-pequeno",
    batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
    crew: { marino: 30, artillero: 6, soldado: 12 },
    days: 45,
    cargoKg: 0,
    ballastKg: 3_000,
    equipmentKg: 2_500,
    reserveKg: 1_500,
  },
  8000,
);
const captain = { ...toRuntimeShip(design, { name: "Alfa" }), id: "capA", commandId: "capA", yardId: null };
const fleet = { v: 1, captainId: "capA", ships: [captain] };
const world = withPlacedYards(createWorld(4242, captain, 0, fleet, "batalla-nivel"));

test("S435: the order's arrival radius is the yard's own mooring radius", () => {
  const yard = world.shipyards.find((entry) => entry.id === "cala-del-abismo");
  assert.ok(yard, "the fixture needs a placed yard");
  const order = tradeOrder(yard.id, { x: yard.x + 2000, y: yard.y }, world);
  assert.ok(order, "a known yard gives a trade order");
  assert.equal(
    order.radiusM,
    yard.mooringM,
    `the order must carry the yard's radius (${yard.mooringM}), it carries ${order.radiusM}`,
  );
});

test("S435: no band exists between \"the port has her\" and \"she arrived\"", () => {
  const yard = world.shipyards.find((entry) => entry.id === "cala-del-abismo");
  const order = tradeOrder(yard.id, { x: yard.x + 2000, y: yard.y }, world);
  // Walk out from the anchor and check the two rules agree at every step, including the exact edge.
  const steps = [0, 10, 50, 100, 150, yard.mooringM - 1, yard.mooringM, yard.mooringM + 1, 300];
  for (const distance of steps) {
    const at = { x: yard.x + distance, y: yard.y };
    const portHasHer = Boolean(currentShipyard(at, world));
    const arrived = arrivalAtYard(at, order);
    assert.equal(
      arrived,
      portHasHer,
      `at ${distance} m the port says ${portHasHer} and the order says ${arrived}: the two must agree`,
    );
  }
});

test("S435: an order from a sea with no map still answers a usable radius", () => {
  // The authored table is the fallback for a caller that has no world, and it has no `mooringM`.
  // A missing radius must not make the arrival test refuse every arrival.
  const order = tradeOrder("cala-del-abismo", { x: 0, y: 0 }, null);
  assert.ok(order, "the authored yard still gives an order");
  assert.ok(Number.isFinite(order.radiusM) && order.radiusM > 0, "and a usable radius");
  assert.equal(arrivalAtYard({ x: order.x, y: order.y }, order), true, "standing on her anchor is arriving");
});
