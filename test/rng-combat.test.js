import assert from "node:assert/strict";
import test from "node:test";

import { advanceRng, createWorld, mulberry32, spreadRng } from "../src/model/world.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * S306-S308: the combat's dice belong to the world, not to the browser.
 *
 * `fireBroadside` already takes its generator as an argument (`combat.js:617`) and `damageRoll` is a
 * plain formula, so the model was never the problem: the screen handed it `Math.random`. These pin
 * the cursor that replaces it, because a fight has to be reproducible from the seed alone for two
 * clients — or two runs of the same test — to agree on who sank.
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

/* ------------------------------------------------------------ S306: one cursor */

test("S306: advanceRng gives the same value and the same next state from the same state", () => {
  const first = advanceRng(1234);
  const second = advanceRng(1234);
  assert.equal(first.value, second.value, "the same state must give the same draw");
  assert.equal(first.state, second.state, "and leave the same cursor behind");
  assert.notEqual(advanceRng(first.state).value, first.value, "the next draw must move on");
});

test("S306: advanceRng agrees with mulberry32, because it is the same generator", () => {
  // One generator, two doors onto it. If these ever disagree, the sea's spawns and the combat's
  // dice would be drawing from different sequences out of one cursor.
  for (const state of [0, 1, 777, 0xffffffff, 424242]) {
    const direct = mulberry32(state);
    const advanced = advanceRng(state);
    assert.equal(advanced.value, direct.value, `value from state ${state}`);
    assert.equal(advanced.state, direct.state, `cursor after state ${state}`);
  }
});

test("S306: a whole volley is reproducible from the seed alone", () => {
  // Two runs, same seed, same number of draws: identical. This is the property a second client
  // needs, and the reason the screen may not reach for Math.random.
  const draw = (seed) => {
    let state = seed;
    const out = [];
    for (let i = 0; i < 12; i += 1) {
      const step = advanceRng(state);
      state = step.state;
      out.push(step.value);
    }
    return out;
  };
  assert.deepEqual(draw(99), draw(99), "the same seed must give the same volley");
  assert.notDeepEqual(draw(99), draw(100), "a different seed must give a different one");
});

/* -------------------------------------------------- S307: the cursor travels */

test("S307: a fresh world records the seed it was given, and its cursor follows from it", () => {
  // `createWorld` spends draws seeding the encounters, so the cursor it leaves is NOT the seed:
  // what has to hold is that the seed is kept and the cursor is reproducible from it (S309).
  const world = createWorld(4242, ship, 5000, fleet);
  assert.equal(world.seed, 4242, "the sea keeps the seed it was opened with");
  assert.ok(Number.isFinite(world.rngState), "and leaves a live cursor for the fight");
  const again = createWorld(4242, ship, 5000, fleet);
  assert.equal(world.rngState, again.rngState, "the same seed must leave the same cursor");
});

test("S307: a world built from the same seed twice is the same sea", () => {
  // The seed is now an argument (S309) instead of a wall-clock draw, which is what makes this
  // assertion possible at all.
  const one = createWorld(31337, ship, 5000, fleet);
  const other = createWorld(31337, ship, 5000, fleet);
  assert.deepEqual(
    one.encounters.map((e) => `${e.type}:${Math.round(e.x)}:${Math.round(e.y)}`),
    other.encounters.map((e) => `${e.type}:${Math.round(e.x)}:${Math.round(e.y)}`),
    "the same seed must seed the same encounters",
  );
});

/* ------------------------------------------------- S308: decoration spends no dice */

test("S308: the splash spread does not move the world's cursor", () => {
  // The position of the splash of a missed shot is decoration. Drawing it from the combat cursor
  // would spend one draw per miss, so the order of the misses would change which shots hit.
  const world = createWorld(777, ship, 5000, fleet);
  const before = world.rngState;
  const first = spreadRng(world, 1);
  const second = spreadRng(world, 1);
  assert.equal(world.rngState, before, "spreading the splash must not touch the world");
  assert.equal(first, second, "the same world and salt must give the same splash");
});

test("S308: the splash spread still varies from shot to shot", () => {
  const world = createWorld(777, ship, 5000, fleet);
  const spread = new Set();
  for (let salt = 1; salt <= 8; salt += 1) spread.add(spreadRng(world, salt));
  assert.equal(spread.size, 8, "eight different shots must splash in eight places");
  for (const value of spread) {
    assert.ok(value >= 0 && value < 1, `a spread must be a fraction, got ${value}`);
  }
});

test("S308: the splash spread is reproducible from the world's seed", () => {
  // Two clients drawing the splash for the same shot must put it in the same place, or the same
  // miss would look different on each screen.
  const one = createWorld(5150, ship, 5000, fleet);
  const other = createWorld(5150, ship, 5000, fleet);
  assert.equal(spreadRng(one, 42), spreadRng(other, 42));
});
