import assert from "node:assert/strict";
import test from "node:test";

import { advanceRng, createWorld, deserializeWorld, serializeWorld, updateWorld } from "../src/model/world.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * S307: the fight's cursor survives the save, and S309: the seed is chosen by the caller.
 *
 * A cursor that reset on load would make every reloaded voyage throw different dice, which is the
 * same defect as using `Math.random` — only harder to see, because it would look like bad luck.
 */

const ship = toRuntimeShip(
  buildShip(
    {
      hullId: "galeon-pequeno",
      batteries: [],
      crew: { marino: 34, artillero: 10, soldado: 26 },
      days: 45,
      cargoKg: 0,
      ballastKg: 0,
      equipmentKg: 0,
      reserveKg: 0,
    },
    12000,
  ),
  { name: "Capitana" },
);

const fleet = { v: 1, ships: [ship], captainId: ship.id };

test("S307: the cursor survives a save and a load", () => {
  const world = createWorld(777, ship, 5000, fleet);
  // Spend a few draws the way a fight would, so the cursor is not still the fresh one.
  const spent = { ...world, rngState: advanceRng(advanceRng(advanceRng(world.rngState).state).state).state };
  const loaded = deserializeWorld(serializeWorld(spent));
  assert.equal(loaded.rngState, spent.rngState, "a reloaded voyage must keep its dice");
});

test("S307: the same volley is fired before and after a save", () => {
  const world = createWorld(2024, ship, 5000, fleet);
  const loaded = deserializeWorld(serializeWorld(world));

  const draw = (from) => {
    let state = from.rngState;
    const out = [];
    for (let i = 0; i < 6; i += 1) {
      const step = advanceRng(state);
      state = step.state;
      out.push(step.value);
    }
    return out;
  };
  assert.deepEqual(draw(loaded), draw(world), "saving must not change what the guns roll");
});

test("S307: the tick leaves the cursor alone, so the fight owns it during play", () => {
  // Measured in both modes: ten minutes of sea spend NO draws. `updateWorld` only rolls when it
  // seeds (the opening garrison, a zone cap, a corsair wave), and a settled sea does not. That is
  // the good case for a fight: during play the cursor belongs to the guns alone, so the volleys of
  // a voyage are reproducible from the sea's seed plus the order the player fired in.
  let world = createWorld(4711, ship, 5000, fleet);
  const before = world.rngState;
  for (let i = 0; i < 6000; i += 1) world = updateWorld(world, {}, 0.1);
  assert.equal(world.rngState, before, "a settled sea must not spend the fight's draws");

  // And the cursor it carries is a real one, which the save keeps exactly.
  assert.ok(Number.isFinite(world.rngState), "a stepped sea still has a live cursor");
  const reloaded = deserializeWorld(serializeWorld(world));
  assert.equal(reloaded.rngState, world.rngState, "the save carries it exactly");
});

test("S309: the same seed opens the same sea, so a seed can come from outside", () => {
  // This is what lets a server (or a test) choose the sea instead of the browser's clock.
  const one = createWorld(90210, ship, 5000, fleet);
  const other = createWorld(90210, ship, 5000, fleet);
  assert.equal(serializeWorld(one), serializeWorld(other), "one seed, one sea");
});
