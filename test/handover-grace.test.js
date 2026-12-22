/**
 * S264: a captain who loses the helm does not stop.
 *
 * The player reported it (verbatim): "cuando tenemos dos capitanas a una con una velocidad o un
 * destino, y cambiamos a otra capitana, la primera se para, si cambiamos a otra capinata la primera
 * tiene que seguir como si no hubiera perdido el foco durante un tiempo digamos 10 segundo o
 * similar, estos 10 segundos configurables".
 *
 * Her decisions (verbatim): what the parked captain keeps = "Conserva todo lo que tenía"; after the
 * margin expires = "El destino sigue, la velocidad caduca".
 *
 * Three parts, and each one has its case here:
 *   A. the parked record keeps her whole order, destination included;
 *   B. a destination outlives the helm and is sailed to the end;
 *   C. a bare speed is a grace in world seconds, and it runs out.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { ESCORT } from "../src/model/formation.js";
import { ARRIVAL_RADIUS_M, ORDER, destinationOf, reachedDestination, sailFor } from "../src/model/orders.js";
import { afloatSquadrons, createWorld, deserializeWorld, serializeWorld, updateWorld, WORLD } from "../src/model/world.js";

/** A world with a captain under the helm and a second one parked, at the given place. */
function twoCaptains({ parkedOrder, parkedAt = { x: 300, y: 300 } } = {}) {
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

test("S264-A: a destination survives the switch into the parked record", () => {
  // What the sea has in hand when the player takes another helm: a live order.
  const live = { kind: ORDER.destination, x: 2600, y: 0, distanceM: 600, arrived: false };
  const kept = destinationOf(live);
  assert.deepEqual(kept, { kind: "destination", x: 2600, y: 0 });
  // A pick-up keeps the ids of its round, or the parked captain would work the buoys forever.
  const round = destinationOf({ kind: ORDER.pickUp, x: 100, y: 100, targetId: 42, ids: [42, 43] });
  assert.deepEqual(round, { kind: "pickUp", x: 100, y: 100, targetId: 42, ids: [42, 43] });
  // An order that is not an order is no trip at all.
  assert.equal(destinationOf(null), null);
  assert.equal(destinationOf({ kind: "destination", x: Number.NaN, y: 0 }), null);
  assert.equal(destinationOf({ kind: "nonsense", x: 1, y: 1 }), null);
});

test("S264-B: a parked captain under a destination keeps sailing it and arrives", () => {
  const world = twoCaptains({
    parkedOrder: { throttle: 0, turn: 0, destination: { kind: "destination", x: 900, y: 600 } },
  });
  // A parked captain with the sail at zero and a destination is the exact defect the player hit:
  // before S264 she was hove to, because the destination was thrown away when the helm changed.
  const before = afloatSquadrons(world).find((squadron) => squadron.id === "b");
  assert.equal(before.ship.currentSpeedKn, 0);
  const after = stepParked(world, 200);
  assert.ok(after.ship.currentSpeedKn > 1, `she must make way under her own trip, she makes ${after.ship.currentSpeedKn}`);
  assert.ok(after.ship.x > before.ship.x + 50, `she must close the distance, she moved to x=${after.ship.x}`);
});

test("S264-B: the grace does not cut a destination short, however small it is", () => {
  const world = twoCaptains({
    parkedOrder: { throttle: 0, turn: 0, graceLeftS: 0, destination: { kind: "destination", x: 900, y: 600 } },
  });
  const after = stepParked(world, 200);
  assert.ok(after.ship.currentSpeedKn > 1, "a trip is an order, not a grace: zero grace does not stop her");
});

test("S264-C: a bare speed is kept for the grace and then let go", () => {
  const world = twoCaptains({ parkedOrder: { throttle: 1, turn: 0, graceLeftS: ESCORT.handoverGraceS } });
  // Half the grace: she is still sailing.
  const halfway = stepParked(world, Math.round((ESCORT.handoverGraceS / 2) / 0.1));
  assert.ok(halfway.ship.currentSpeedKn > 0.5, `she must still be under way at half the grace, she makes ${halfway.ship.currentSpeedKn}`);
  // Past the grace: she is hove to. The grace is world seconds, and the sea counts them.
  const spent = stepParked(world, Math.round((ESCORT.handoverGraceS + 3) / 0.1));
  assert.equal(spent.order.throttle, 0, "the grace ran out, so the sail comes down");
  assert.equal(spent.order.graceLeftS, 0, "the clock is spent and stays spent");
});

test("S264-D: the grace is world time, so the fast-forward spends it faster", () => {
  // The sea steps the world `timeScale` times per frame, so the same real second spends more of
  // the grace at x2. Two worlds, one stepped twice as long in world time.
  const world = twoCaptains({ parkedOrder: { throttle: 1, turn: 0, graceLeftS: 10 } });
  let slow = world;
  for (let i = 0; i < 50; i += 1) slow = updateWorld(slow, { throttle: 1 }, 0.1);
  let fast = world;
  for (let i = 0; i < 100; i += 1) fast = updateWorld(fast, { throttle: 1 }, 0.1);
  const slowLeft = afloatSquadrons(slow).find((squadron) => squadron.id === "b").order.graceLeftS;
  const fastLeft = afloatSquadrons(fast).find((squadron) => squadron.id === "b").order.graceLeftS;
  assert.ok(slowLeft > fastLeft, `world time must spend the grace, ${slowLeft} against ${fastLeft}`);
  // Accumulated float time, so the clock is compared with a tolerance and not by identity.
  assert.ok(Math.abs(slowLeft - 5) < 0.05, `half the grace must be left, ${slowLeft} is not 5`);
  assert.ok(fastLeft < 0.05, `a grace spent twice over must be gone, ${fastLeft} is not 0`);
});

test("S265-C: a grace of zero is the rule switched off, and she stops at once", () => {
  const world = twoCaptains({ parkedOrder: { throttle: 1, turn: 0, graceLeftS: 0 } });
  const after = stepParked(world, 5);
  assert.equal(after.order.throttle, 0);
  assert.equal(after.ship.currentSpeedKn, 0, "with no grace she is hove to from the first tick");
});

test("S264-D: a save keeps the trip and the clock, and an old save opens as it did", () => {
  const world = twoCaptains({
    parkedOrder: {
      throttle: 0,
      turn: 0,
      graceLeftS: 4.5,
      destination: { kind: "destination", x: 900, y: 600 },
    },
  });
  const reloaded = deserializeWorld(serializeWorld(world));
  const parked = afloatSquadrons(reloaded).find((squadron) => squadron.id === "b");
  assert.equal(parked.order.destination.x, 900, "the trip rides with the save");
  assert.equal(parked.order.graceLeftS, 4.5, "and so does her clock");

  // A save written before this rule has neither field: she opens hove to, exactly as she was.
  const old = twoCaptains({ parkedOrder: { throttle: 0, turn: 0 } });
  const oldParked = afloatSquadrons(deserializeWorld(serializeWorld(old))).find((squadron) => squadron.id === "b");
  assert.equal(oldParked.order.destination, undefined);
  assert.equal(oldParked.order.throttle, 0);
});

test("S264-B: arrival is the world's own radius, not a second number", () => {
  // The two modules must agree: the sea pays a treasure at 60 m and a trip ends at the same mark.
  assert.equal(ARRIVAL_RADIUS_M, WORLD.pickupRadiusM, "a destination ends where the sea pays a buoy");
  assert.equal(reachedDestination({ x: 1000, y: 0 }, { x: 1030, y: 0 }), true);
  assert.equal(reachedDestination({ x: 1000, y: 0 }, { x: 1200, y: 0 }), false);
  assert.equal(reachedDestination(null, { x: 1, y: 1 }), false);
});

test("S264-E: sailFor answers the three cases in the order the player chose", () => {
  const ship = { x: 0, y: 0, heading: 0 };
  // A trip wins over the grace: it is an order, not a favour.
  assert.deepEqual(
    sailFor(ship, { throttle: 0, turn: 0, destination: { kind: "destination", x: 500, y: 0 } }, { graceLeftS: 0 }),
    { turn: 0, throttle: 1 },
  );
  // A bare speed needs a grace that has not run out.
  assert.equal(sailFor(ship, { throttle: 1, turn: 0.5 }, { graceLeftS: 3 }).throttle, 1);
  assert.equal(sailFor(ship, { throttle: 1, turn: 0.5 }, { graceLeftS: 0 }).throttle, 0);
  // A broken order is a hull hove to, never a throw.
  assert.deepEqual(sailFor(ship, null, { graceLeftS: 5 }), { turn: 0, throttle: 0 });
});
