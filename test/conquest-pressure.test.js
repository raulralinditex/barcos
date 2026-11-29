/**
 * S218: the enemy takes a conquered yard back.
 *
 * The player's decision (verbatim): "2->son atacables, se pueden recuperar". A conquered port is
 * not a trophy on a shelf: while one is theirs again, the map is not won.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { enemyPressure, hasContestedYards, PRESSURE } from "../src/model/conquest-pressure.js";
import { conquerYard, createYards, mapWon, ownerOf, OWNER } from "../src/model/yards.js";

const HOME = "puerto-casa";
const AWAY = "ensenada-abierta";
const FAR = "cala-del-abismo";

/** A map where the player has taken everything. */
const taken = () => conquerYard(conquerYard(createYards(3), AWAY), FAR);

/** The first time (in the mode's own step) at which the enemy takes a yard back. */
function firstRetake(world, options = {}) {
  const step = options.everyS ?? PRESSURE.everyS;
  for (let t = step; t <= step * 2000; t += step) {
    const result = enemyPressure({ ...world, timeS: t }, options);
    if (result.taken) return { ...result, timeS: t };
  }
  return null;
}

test("S218: a yard the player took can be taken back", () => {
  const found = firstRetake({ yards: taken(), seed: 7 });
  assert.ok(found, "the enemy must try, or a conquered map would be permanent");
  assert.equal(ownerOf(found.yards, found.taken), OWNER.enemy);
});

test("S218: the home port is never taken", () => {
  // Losing her own port to a die roll would end the game out of nowhere.
  const map = taken();
  for (let seed = 1; seed <= 60; seed += 1) {
    const found = firstRetake({ yards: map, seed });
    if (found) assert.notEqual(found.taken, HOME, `seed ${seed} took the home port`);
  }
});

test("S218: a map the player has not conquered is never attacked", () => {
  // Nothing to retake: the enemy already holds everything but her port.
  const fresh = createYards(3);
  assert.equal(firstRetake({ yards: fresh, seed: 7 }), null);
  assert.equal(hasContestedYards(fresh), false);
});

test("S218: a retaken yard takes the victory away", () => {
  assert.equal(mapWon(taken()), true);
  const found = firstRetake({ yards: taken(), seed: 7 });
  assert.ok(found);
  assert.equal(mapWon(found.yards), false, "the map is not hers while one yard is the enemy's");
});

test("S218: the same seed and time always give the same answer", () => {
  const world = { yards: taken(), seed: 11, timeS: 480 };
  const a = enemyPressure(world);
  const b = enemyPressure(world);
  assert.deepEqual(a.taken, b.taken, "a rule that reads a seed must be deterministic");
});

test("S218: nothing happens between attempts, and never before the first one", () => {
  const world = { yards: taken(), seed: 7, timeS: 1 };
  assert.equal(enemyPressure(world).taken, null, "no attempt before the first window");
  // A time that is not a multiple of the step is not a window either.
  const between = { ...world, timeS: PRESSURE.everyS + 1 };
  assert.equal(enemyPressure(between).taken, null);
});

test("S218: a chance of zero never takes anything, and one always does", () => {
  const world = { yards: taken(), seed: 7, timeS: PRESSURE.everyS };
  assert.equal(enemyPressure(world, { chance: 0 }).taken, null);
  assert.ok(enemyPressure(world, { chance: 1 }).taken, "a certain attempt must land");
});

test("S218: broken input never throws", () => {
  for (const bad of [null, undefined, {}, { yards: null }]) {
    const result = enemyPressure(bad);
    assert.equal(result.taken, null);
  }
});
