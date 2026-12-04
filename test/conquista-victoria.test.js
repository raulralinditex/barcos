/**
 * S260: the conquest is won when there is no enemy shipyard AND no enemy sail afloat.
 *
 * The player asked for the missing screen (verbatim): "en modo conquista cuando acabas con todos
 * los astilleros enemigos y barcos enemigos, falta una pantalla de victoria", and chose the two
 * halves together (verbatim): "Al tomar el último astillero y hundir la última vela".
 *
 * So there are two rules here, and each one alone is not a victory: the map (S215-B, `conquestWon`)
 * and the water. The tests pin the four combinations plus the shape of the water's answer.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { conquestDecided, sailCensus, sailsAfloat, startingOwnership, mapYards } from "../src/model/modes/conquest.js";
import { modeOf } from "../src/model/modes/index.js";
import { createWorld, deserializeWorld, serializeWorld } from "../src/model/world.js";

/** A map every yard of which is the player's, which is the half the map contributes. */
function everyYardMine() {
  const map = startingOwnership();
  for (const yardId of mapYards()) map.owners[yardId] = "player";
  return map;
}

/** A map with the enemy still holding a yard. */
function enemyStillHoldsAYard() {
  const map = startingOwnership();
  map.owners[mapYards()[1]] = "player";
  map.owners[mapYards()[2]] = "player";
  return map;
}

/** One enemy sail in the water, in whatever state the test asks for. */
function sail({ status, type = "enemy", id = 7 } = {}) {
  return {
    id,
    type,
    x: 100,
    y: 100,
    zoneId: "costera",
    drift: { heading: 0, speedKn: 2 },
    ...(status ? { combat: { status } } : {}),
  };
}

test("S260: an empty or broken world is not a victory", () => {
  for (const bad of [null, undefined, {}, { yards: null }, { encounters: [] }]) {
    assert.equal(conquestDecided(bad), false);
  }
});

test("S260-A: the map alone is not enough while a sail is still in the water", () => {
  const world = { yards: everyYardMine(), encounters: [sail({ status: "fighting" })] };
  assert.equal(conquestDecided(world), false, "the last yard is taken but the water is not clean");
});

test("S260-A: the water alone is not enough while a yard is the enemy's", () => {
  const world = { yards: enemyStillHoldsAYard(), encounters: [sail({ status: "sunk" })] };
  assert.equal(conquestDecided(world), false, "the water is clean but the map is not hers");
});

test("S260: no enemy yard and no enemy sail is the victory", () => {
  const world = { yards: everyYardMine(), encounters: [] };
  assert.equal(conquestDecided(world), true);
  // A wreck is the sea's, not the enemy's: a beaten hull that left one behind is not a threat.
  assert.equal(conquestDecided({ ...world, encounters: [sail({ type: "wreck" })] }), true);
  // Nor is a treasure.
  assert.equal(conquestDecided({ ...world, encounters: [sail({ type: "treasure" })] }), true);
});

test("S260-B: a sail that struck or went down does not block the victory", () => {
  const world = { yards: everyYardMine() };
  for (const status of ["sunk", "surrendered"]) {
    assert.equal(conquestDecided({ ...world, encounters: [sail({ status })] }), true, `a ${status} sail`);
  }
});

test("S260-B: a sail nobody has fired at yet still blocks it", () => {
  // A sail the player has not engaged carries no live combat: the sea creates it on the first
  // volley. Reading that as "not fighting, so not there" would call a victory with the enemy
  // fleet untouched.
  const world = { yards: everyYardMine(), encounters: [sail()] };
  assert.equal(sailsAfloat(world), 1);
  assert.equal(conquestDecided(world), false);
});

test("S260-B: the water counts every sail still under way, whatever her flag", () => {
  const world = {
    yards: everyYardMine(),
    encounters: [
      sail({ id: 1, status: "fighting" }),
      { ...sail({ id: 2 }), garrison: true, originYardId: "cala-del-abismo" },
      { ...sail({ id: 3, status: "fighting" }), corsair: true },
      sail({ id: 4, status: "sunk" }),
      sail({ id: 5, type: "wreck" }),
    ],
  };
  assert.equal(sailsAfloat(world), 3, "the fighting sail, the garrison and the corsair");
  assert.equal(conquestDecided(world), false);
});

test("S260-D: the level mode has no victory of her own", () => {
  const world = createWorld(7, { id: "cap", hullId: "patache", speedKn: 6 }, 0, null, "batalla-por-nivel");
  assert.equal(modeOf(world).id, "batalla-por-nivel");
  assert.equal(modeOf(world).won, undefined, "the coast is played by levels, not won as a map");
});

test("S260: the conquest mode answers the screen through her own object", () => {
  const world = createWorld(7, { id: "cap", hullId: "patache", speedKn: 6 }, 0, null, "conquista");
  assert.equal(modeOf(world).id, "conquista");
  assert.equal(typeof modeOf(world).won, "function");
  assert.equal(modeOf(world).won(world), false, "a fresh map is not a victory");
});

test("S260-C: the victory is announced once per game, and the save keeps that fact", () => {
  // The map stays won forever, so a latch that only lives in the frame came back on every sail
  // out. The announcement is a fact of the world, and the world is what the save keeps.
  const world = {
    mode: "conquista",
    seed: 7,
    rngState: 7,
    nextId: 10,
    gold: 0,
    timeS: 0,
    ship: { x: 210, y: 70, heading: 0, currentSpeedKn: 0, speedKn: 5, id: "cap" },
    escorts: [],
    encounters: [],
    yards: everyYardMine(),
    order: { throttle: 0, turn: 0 },
    squadrons: [],
    victoryAnnounced: true,
  };
  const reloaded = deserializeWorld(serializeWorld(world));
  assert.equal(reloaded.victoryAnnounced, true, "a reload must not announce the same victory again");
  // A sea that never won carries nothing: the field is additive, so an old save opens as it was.
  const plain = deserializeWorld(serializeWorld({ ...world, victoryAnnounced: undefined }));
  assert.equal(plain.victoryAnnounced, undefined);
});

/* ---------------------------------------------------------------- S266: the census */

test("S266: the census counts every enemy sail afloat, by zone, and agrees with the victory", () => {
  const world = {
    yards: everyYardMine(),
    encounters: [
      { id: 1, type: "enemy", zoneId: "costera" },
      { id: 2, type: "enemy", zoneId: "costera", combat: { status: "fighting" } },
      { id: 3, type: "enemy", zoneId: "abierto", garrison: true },
      { id: 4, type: "enemy", zoneId: "abismo", corsair: true },
      { id: 5, type: "enemy", zoneId: "abismo", combat: { status: "sunk" } },
      { id: 6, type: "enemy", zoneId: "abierto", combat: { status: "surrendered" } },
      { id: 7, type: "wreck", zoneId: "costera" },
      { id: 8, type: "treasure", zoneId: "costera" },
    ],
  };
  const census = sailCensus(world);
  assert.equal(census.total, 4, "the four still under way");
  assert.deepEqual(census.byZone, { costera: 2, abierto: 1, abismo: 1 });
  // The census and the victory read the SAME water: if they ever disagreed, the player would be
  // told she is one sail away from winning with the count already at zero.
  assert.equal(census.total, sailsAfloat(world));
  // A clean water is a census of nothing, and the victory that comes with it.
  assert.deepEqual(sailCensus({ ...world, encounters: [] }), { total: 0, byZone: {} });
  assert.equal(conquestDecided({ ...world, encounters: [] }), true);
});

test("S266: a broken sea has no census instead of throwing", () => {
  for (const bad of [null, undefined, {}, { encounters: null }, { encounters: [null, "x"] }]) {
    assert.deepEqual(sailCensus(bad), { total: 0, byZone: {} });
  }
});
