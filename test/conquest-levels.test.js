/**
 * S296/S297: a conquered sea comes back one level harder.
 *
 * The player asked for it (verbatim): "vamos a implementar los nivelos en el modo conquista, una
 * vez que conquistas un mar, en el dialogo de victoria se dice que vuelves al astillero, y se
 * resetea el mar con mayor dificultad, esa dificultad sera configurable en incremento de astilleros
 * enemigos, incremento de buques enemigos por astilleros y incremento de barcos independientes".
 *
 * What is pinned here is the difficulty as ONE pure function of the level (S296-B): how many
 * shipyards the map holds, how many of them are neutral, how many sails each enemy yard keeps and
 * how many loose sails the sea carries. Level 1 has to be exactly the map the game ships, the three
 * increments have to be settings, and three zeroes have to switch the climb off without breaking
 * the sea (S297-D).
 *
 * The catalogue is the ceiling (S298-B), so every expectation that grows is written against
 * `SHIPYARDS.length` and never against a fixed six: T3 adds six yards and the map has to be able
 * to take them.
 */

import test from "node:test";
import assert from "node:assert/strict";

import * as conquest from "../src/model/modes/conquest.js";
import * as garrisonModule from "../src/model/garrison.js";
import { SHIPYARDS } from "../src/data/naval-data.js";

const { CONQUEST, bindGarrison, bindSettingsBlocks, conquestPlan, mapYards, seed, startingOwnership, zoneGarrisonOf } = conquest;

/** The three increments at zero: the switch that turns the climb off (S297-D). */
const NO_GROWTH = { levelYards: 0, levelShips: 0, levelCorsairs: 0 };

/** The shipped block as a plain object, which is what a settings argument looks like. */
const SHIPPED = {
  yards: 6,
  neutralYards: 2,
  ships: 3,
  corsairs: 4,
  levelYards: 1,
  levelShips: 1,
  levelCorsairs: 1,
};

/* ------------------------------------------------- S296-B: level 1 is the shipped map */

test("S296-B: level 1 is exactly the map the game ships", () => {
  // One of the player's, two neutral, three enemy; three sails per enemy yard; four loose sails.
  assert.deepEqual(conquestPlan(1), { yards: 6, neutralYards: 2, enemyYards: 3, shipsPerYard: 3, corsairs: 4 });
  // And the map the mode seeds agrees with the plan, yard by yard.
  assert.equal(mapYards(conquestPlan(1).yards).length, 6);
});

test("S296-B: a level that is not a number is level 1, not a crash", () => {
  const one = conquestPlan(1);
  for (const junk of [undefined, null, 0, -3, "no", {}, Number.NaN, Number.POSITIVE_INFINITY, 1.9]) {
    assert.deepEqual(conquestPlan(junk), one, `«${String(junk)}» must read as level 1`);
  }
});

/* --------------------------------------- S296-C/S297: the three increments are settings */

test("S296-C: level 2 adds one yard, one sail per enemy yard and one loose sail", () => {
  const plan = conquestPlan(2);
  // The map cannot hold more yards than the catalogue has, which is what the ceiling is about.
  assert.equal(plan.yards, Math.min(SHIPYARDS.length, 7), "one new enemy yard per level");
  assert.equal(plan.shipsPerYard, 4, "one more sail per enemy yard");
  assert.equal(plan.corsairs, 5, "one more loose sail");
  // The neutral ports do not grow, and the enemy gets every yard the map added.
  assert.equal(plan.neutralYards, Math.min(2, plan.yards - 1));
  assert.equal(plan.enemyYards, plan.yards - 1 - plan.neutralYards);
  assert.equal(plan.enemyYards, Math.min(SHIPYARDS.length, 7) - 3);
});

test("S297-A/B/C: each increment moves its own number and nothing else", () => {
  const base = { ...SHIPPED, levelYards: 0, levelShips: 0, levelCorsairs: 0 };
  // A small map, so the catalogue's ceiling does not hide the growth (S298-B).
  const yardsOnly = conquestPlan(3, { ...base, yards: 2, levelYards: 1 });
  assert.equal(yardsOnly.yards, 2 + 2, "two levels above the first, one yard each");
  assert.equal(yardsOnly.shipsPerYard, 3, "the sails per yard did not move");
  assert.equal(yardsOnly.corsairs, 4, "nor the loose sails");

  const shipsOnly = conquestPlan(3, { ...base, levelShips: 2 });
  assert.equal(shipsOnly.shipsPerYard, 3 + 4);
  assert.equal(shipsOnly.yards, 6, "the map did not grow");
  assert.equal(shipsOnly.corsairs, 4);

  const corsairsOnly = conquestPlan(3, { ...base, levelCorsairs: 3 });
  assert.equal(corsairsOnly.corsairs, 4 + 6);
  assert.equal(corsairsOnly.yards, 6);
  assert.equal(corsairsOnly.shipsPerYard, 3);
});

test("S297-D: with the three increments at zero every level is the first", () => {
  const one = conquestPlan(1, { ...SHIPPED, ...NO_GROWTH });
  for (const level of [1, 2, 3, 9, 40]) {
    assert.deepEqual(conquestPlan(level, { ...SHIPPED, ...NO_GROWTH }), one, `level ${level} must equal level 1`);
  }
  // And the switch is not the same thing as a missing setting: the shipped block does climb.
  assert.notDeepEqual(conquestPlan(4), one, "the shipped increments do climb");
});

/* ---------------------------------------------- S298-B: the catalogue is the ceiling */

test("S298-B: the map never grows past the catalogue, and the sails keep climbing", () => {
  const plan = conquestPlan(999);
  assert.equal(plan.yards, SHIPYARDS.length, "the map stops at the catalogue");
  assert.ok(plan.shipsPerYard > 3, "but the sails per enemy yard do not stop");
  assert.ok(plan.corsairs > 4, "nor do the loose sails");
  // The plan's split always adds up: one of the player's, then the neutral, then the enemy's.
  for (const level of [1, 2, 5, 999]) {
    const split = conquestPlan(level);
    assert.equal(split.yards, 1 + split.neutralYards + split.enemyYards, `level ${level} does not add up`);
    assert.ok(split.neutralYards >= 0 && split.enemyYards >= 0, `level ${level} has a negative count`);
    assert.ok(split.yards <= SHIPYARDS.length, `level ${level} asks for more yards than exist`);
  }
});

/* --------------------------------- S296-A/B: the seed and the map follow the level */

test("S296-A: a save with no level opens at level 1", () => {
  // The field is absent in every save written before this rule, and in a broken one.
  assert.equal(seed({}).corsairs, 4, "no level means the level 1 sea");
  assert.equal(seed({ conquestLevel: 1 }).corsairs, 4);
});

test("S296-A/B: the seed of level 2 carries the level's loose sails and map", () => {
  const plan = conquestPlan(2);
  const world = seed({ conquestLevel: 2 });
  assert.equal(world.corsairs, plan.corsairs, "the loose sails are the level's");
  assert.equal(world.conquestLevel, 2, "and the level rides with the world");
  assert.deepEqual(Object.keys(world.yards.owners), mapYards(plan.yards), "the map is the level's");
  const owners = Object.values(world.yards.owners);
  assert.equal(owners.filter((owner) => owner === "player").length, 1, "she still starts with one port");
  assert.equal(owners.filter((owner) => owner === "neutral").length, plan.neutralYards);
  assert.equal(owners.filter((owner) => owner === "enemy").length, plan.enemyYards);
});

test("S296-B: the ownership split is the plan's, not the live settings'", () => {
  // A plan the settings screen never wrote: four yards, one neutral, and two levels of growth.
  // The map must be the plan's answer, which is the whole point of a pure plan.
  const plan = conquestPlan(3, { ...SHIPPED, yards: 4, neutralYards: 1, levelYards: 1 });
  assert.equal(plan.yards, 6);
  assert.equal(plan.neutralYards, 1);
  assert.equal(plan.enemyYards, 4);
  const map = startingOwnership(plan);
  const owners = Object.values(map.owners);
  assert.equal(owners.filter((owner) => owner === "player").length, 1);
  assert.equal(owners.filter((owner) => owner === "neutral").length, 1);
  assert.equal(owners.filter((owner) => owner === "enemy").length, 4);
});

test("S296-B: the map's size comes from the plan and not from the live block", () => {
  // The defect this pins: the live settings block used to win over the argument, so a plan
  // computed by the caller had no effect at all.
  bindSettingsBlocks(() => ({ ...SHIPPED }));
  try {
    assert.equal(mapYards(2).length, 2, "an explicit count wins over the live block");
    assert.equal(mapYards({ yards: 3 }).length, 3, "and so does an explicit block");
  } finally {
    bindSettingsBlocks(null);
  }
});

/* ----------------------------------- S297-B: the squadron of a yard is the level's */

test("S297-B: a yard of level 2 keeps one more sail in her water", () => {
  bindGarrison(garrisonModule);
  const map = startingOwnership(conquestPlan(1));
  const one = zoneGarrisonOf({ yards: map, conquestLevel: 1 }, "costera", { afloat: 0, sinceLast: 0 });
  const two = zoneGarrisonOf({ yards: map, conquestLevel: 2 }, "costera", { afloat: 0, sinceLast: 0 });
  const producers = one.producers.length;
  assert.ok(producers > 0, "the fixture needs an enemy yard in the coastal water");
  assert.equal(one.cap, producers * CONQUEST.garrisonShips, "level 1 is the shipped squadron");
  assert.equal(two.cap, producers * (CONQUEST.garrisonShips + CONQUEST.levelShips), "level 2 adds one per yard");
  // The delay does not grow: only the squadron does (S297-B).
  assert.equal(two.room, two.cap, "a full water starts empty of losses");
});
