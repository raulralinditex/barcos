import test from "node:test";
import assert from "node:assert/strict";
import { updateWorld, createWorld, withPlacedYards } from "../src/model/world.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * S468: in the defence formation the captain holds the centre, and she holds it NOW.
 *
 * The player reported it (verbatim): "en la formacion de defensa la capitana se puede mover
 * manualmente".
 *
 * Two ways she moved, and the model shows both:
 *   - the rudder still turned her, so she spun in place while the ring held her position;
 *   - a hull that was already under way when the formation was chosen KEPT her way. `captainSpeedShare:
 *     0` scales the throttle the helm asks for, and a hull at 8 knots is not asking for anything: she
 *     coasted 91 m before the water stopped her, carrying the centre of the ring with her.
 *
 * The rule the formation states (S454): she does not sail. She is the fixed centre. So the helm's
 * throttle AND her rudder are hers to ignore, and a hull that arrives with way sheds it in place
 * instead of sailing on.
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
  8_000,
);
const captain = { ...toRuntimeShip(design, { name: "Alfa" }), id: "capA", commandId: "capA", yardId: null };
const fleet = { v: 1, captainId: "capA", ships: [captain] };

/** A sea in the defence formation, with the captain where and how the test wants her. */
const seaIn = (fields = {}) => {
  const world = withPlacedYards(createWorld(4242, captain, 0, fleet, "batalla-nivel"));
  return { ...world, formation: "defensa", encounters: [], ship: { ...world.ship, x: 0, y: 0, heading: 0, currentSpeedKn: 0, ...fields } };
};

const sail = (world, ticks = 100, input = { throttle: 1, turn: 1 }) => {
  let next = world;
  for (let i = 0; i < ticks; i += 1) next = updateWorld(next, input, 0.1);
  return next;
};

test("S468: the helm cannot sail her, whatever the player asks", () => {
  const start = seaIn();
  const after = sail(start);
  assert.equal(after.ship.currentSpeedKn, 0, "her speed must stay at nothing");
  assert.ok(
    Math.hypot(after.ship.x - start.ship.x, after.ship.y - start.ship.y) < 1,
    `she must not move, she went ${Math.round(Math.hypot(after.ship.x - start.ship.x, after.ship.y - start.ship.y))} m`,
  );
});

test("S468: the rudder cannot turn her either", () => {
  // The centre of a ring that spins is not a centre: the escorts' stations turn with it.
  const start = seaIn();
  const after = sail(start, 100, { throttle: 0, turn: 1 });
  assert.ok(
    Math.abs(after.ship.heading - start.ship.heading) < 0.01,
    `her heading must not change, it went from ${start.ship.heading} to ${after.ship.heading.toFixed(3)}`,
  );
});

test("S468: a hull that arrives with way sheds it where she is", () => {
  // The half that was measured: 91 m of coasting carried the ring's centre away from the water she
  // was defending.
  const start = seaIn({ currentSpeedKn: 8 });
  const after = sail(start);
  const went = Math.hypot(after.ship.x - start.ship.x, after.ship.y - start.ship.y);
  assert.ok(went < 5, `she must stop where she is, she coasted ${Math.round(went)} m`);
  assert.equal(after.ship.currentSpeedKn, 0, "and she must come to rest");
});
