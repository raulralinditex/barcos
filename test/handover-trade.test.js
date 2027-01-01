/**
 * S406: a parked merchant keeps her TRADE trip, not just any trip.
 *
 * The player reported it (verbatim): "tengo una capitana haciendo misiones de comercio, cuando la
 * tengo seleccionada va de un astillero a otro, entra en el astillero y comercia, pero si esta en
 * el mar llendo a un astillero y selecciono otra capitana, la primera despues de estar un tiempo,
 * pierde el destino y se queda quieta, si la vuelvo a seleccionar, sin hacer nada, vuelve a navegar
 * hacia su destino".
 *
 * S264-A made a DESTINATION outlive the helm, and the sea writes a trade order in the same shape
 * (`destinationOf` answers kind "trade" with the yard's id). The squadron's record normaliser only
 * knew "pickUp" and "destination", so it dropped the merchant's trip on the very first tick she
 * sailed without the helm: she kept the handover grace and then came to rest. The trip is the
 * mission's, so it must survive exactly as a plain destination does (S264-B: a trip is an order,
 * not a grace).
 */

import test from "node:test";
import assert from "node:assert/strict";

import { ESCORT } from "../src/model/formation.js";
import { ORDER, destinationOf, tradeOrder } from "../src/model/orders.js";
import { afloatSquadrons, createWorld, shipyardsOf, updateWorld } from "../src/model/world.js";

/** A sea with the helm on "a" and a second captain parked at the given place. */
function twoCaptains({ parkedOrder, parkedAt = { x: 300, y: 300 } }) {
  const world = createWorld(7, { id: "a", hullId: "galeon-pequeno", speedKn: 6 }, 0, null);
  return {
    ...world,
    activeId: "a",
    squadrons: [
      {
        id: "b",
        ship: { id: "b", hullId: "galeon-pequeno", x: parkedAt.x, y: parkedAt.y, heading: 0, currentSpeedKn: 0, speedKn: 6 },
        escorts: [],
        order: parkedOrder,
      },
    ],
  };
}

/** The parked squadron, as the world carries her after `steps` ticks. */
function stepParked(world, steps, dt = 0.1) {
  let next = world;
  for (let i = 0; i < steps; i += 1) next = updateWorld(next, { throttle: 1 }, dt);
  return afloatSquadrons(next).find((squadron) => squadron.id === "b");
}

/** The trip a merchant parked at that place is on: a real yard of that sea, as the sea names it. */
function tradeTrip(world, from = { x: 300, y: 300 }) {
  const yard = shipyardsOf(world).find((entry) => entry && typeof entry.id === "string") ?? null;
  assert.ok(yard, "the sea must have yards to trade with");
  const order = tradeOrder(yard.id, from, world);
  assert.ok(order, "the yard of the sea must resolve into an order");
  return destinationOf(order);
}

test("S406: a trade trip survives the first tick without the helm", () => {
  const world = twoCaptains({ parkedOrder: { throttle: 0, turn: 0, graceLeftS: ESCORT.handoverGraceS } });
  const trip = tradeTrip(world);
  const parked = {
    ...world,
    squadrons: [{ ...world.squadrons[0], order: { ...world.squadrons[0].order, destination: trip } }],
  };
  const after = stepParked(parked, 1);
  assert.deepEqual(after.order.destination, trip, "the merchant's trip must not be dropped by the record");
  assert.equal(after.order.destination.kind, ORDER.trade);
  assert.equal(after.order.destination.yardId, trip.yardId);
});

test("S406: a parked merchant sails her trade trip past the handover grace", () => {
  const world = twoCaptains({ parkedOrder: { throttle: 0, turn: 0, graceLeftS: ESCORT.handoverGraceS } });
  const trip = tradeTrip(world);
  const parked = {
    ...world,
    squadrons: [{ ...world.squadrons[0], order: { ...world.squadrons[0].order, destination: trip } }],
  };
  const before = afloatSquadrons(parked).find((squadron) => squadron.id === "b");
  const after = stepParked(parked, Math.round((ESCORT.handoverGraceS + 20) / 0.1));
  assert.deepEqual(after.order.destination, trip, "the trip outlives the grace, it is an order and not a favour");
  assert.ok(
    after.ship.currentSpeedKn > 1,
    `she must still make way on her trip after the grace, she makes ${after.ship.currentSpeedKn}`,
  );
  assert.ok(
    Math.hypot(trip.x - after.ship.x, trip.y - after.ship.y) < Math.hypot(trip.x - before.ship.x, trip.y - before.ship.y),
    "she must be closing on the yard she was sent to",
  );
});
