/**
 * S222: the squadron an enemy shipyard keeps in her own water.
 *
 * The player asked for it (verbatim): "los barcos enemigos se reponen en una zona, si hay algun
 * astillero enemigo en esa zona, y se reponen despues de un tiempo de delay configurable, cada
 * astillero enemigo, crea un numero configurable de barcos, y se reponen con un delay, si el
 * astillero enemigo cae, no se vuelven a reponer los enemigos de ese astillero, si el astillero
 * es recuperado, vuelven a aparecer los barcos de ese astillero".
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  CORSAIRS,
  GARRISON,
  advanceGarrisonClock,
  corsairCount,
  producingYards,
  zoneGarrison,
  zoneOfYard,
} from "../src/model/garrison.js";
import { conquerYard, createYards, loseYard } from "../src/model/yards.js";

const HOME = "puerto-casa";
const ENEMY_YARD = "ensenada-abierta";
const NEUTRAL_YARD = "cala-del-abismo";
const ENEMY_ZONE = "abierto";
const HOME_ZONE = "costera";

test("S222-A: each shipyard sits in one zone of water", () => {
  assert.equal(zoneOfYard(HOME).id, HOME_ZONE);
  assert.equal(zoneOfYard(ENEMY_YARD).id, ENEMY_ZONE);
  assert.equal(zoneOfYard("no-existe"), null);
});

test("S222-A: only an enemy yard produces, and only in her own water", () => {
  const map = createYards(3);
  assert.deepEqual(producingYards(map, ENEMY_ZONE), [ENEMY_YARD]);
  assert.deepEqual(producingYards(map, HOME_ZONE), [], "her own port sends nobody");
  // S225-A: by default that water is the enemy's too, so it produces. The neutral kind is a
  // choice a map can make, not the default.
  assert.deepEqual(producingYards(map, "abismo"), [NEUTRAL_YARD], "an enemy yard in that water produces");
});

test("S222-B: an enemy yard keeps her number of sails, and the number is a setting", () => {
  const map = createYards(3);
  const three = zoneGarrison(map, ENEMY_ZONE, { afloat: 0, sinceLast: 999 });
  assert.equal(three.cap, 3, "three by default");
  const five = zoneGarrison(map, ENEMY_ZONE, { afloat: 0, sinceLast: 999, settings: { ships: 5, delayS: 90 } });
  assert.equal(five.cap, 5, "the setting decides how many");
});

test("S222-C: a replacement waits for the delay, and not a second less", () => {
  const map = createYards(3);
  const early = zoneGarrison(map, ENEMY_ZONE, { afloat: 2, sinceLast: GARRISON.delayS - 1 });
  assert.equal(early.maySpawn, false, "not before the delay is up");
  const ready = zoneGarrison(map, ENEMY_ZONE, { afloat: 2, sinceLast: GARRISON.delayS });
  assert.equal(ready.maySpawn, true, "and once it is, another one comes in");
  // A full zone has no room, however long she has waited.
  assert.equal(zoneGarrison(map, ENEMY_ZONE, { afloat: 3, sinceLast: 9999 }).maySpawn, false);
});

test("S222-D: a conquered yard stops sending sails", () => {
  const map = conquerYard(createYards(3), ENEMY_YARD);
  const after = zoneGarrison(map, ENEMY_ZONE, { afloat: 0, sinceLast: 9999 });
  assert.equal(after.cap, 0, "the zone belongs to nobody who sends ships");
  assert.equal(after.maySpawn, false, "and nothing is replaced, ever");
  assert.deepEqual(producingYards(map, ENEMY_ZONE), []);
});

test("S222-E: a yard the enemy retakes sends them again, from scratch", () => {
  let map = createYards(3);
  map = conquerYard(map, ENEMY_YARD);
  assert.equal(zoneGarrison(map, ENEMY_ZONE, { afloat: 0, sinceLast: 9999 }).cap, 0);
  map = loseYard(map, ENEMY_YARD);
  const back = zoneGarrison(map, ENEMY_ZONE, { afloat: 0, sinceLast: 9999 });
  assert.equal(back.cap, 3, "the full squadron again");
  assert.equal(back.maySpawn, true);
});

test("S222-F: the sails already afloat are not touched by the rule", () => {
  // The rule only answers how many and whether one may come in: it never removes anybody.
  const map = conquerYard(createYards(3), ENEMY_YARD);
  const withSurvivors = zoneGarrison(map, ENEMY_ZONE, { afloat: 2, sinceLast: 0 });
  assert.equal(withSurvivors.cap, 0);
  assert.equal(withSurvivors.room, 0, "there is no room to add, and nothing is taken away");
});

test("S222-C: the clock only runs when there is a producer and room", () => {
  // A full zone keeps her clock at zero, so the first loss waits the whole delay.
  assert.equal(advanceGarrisonClock(50, 10, { room: 0, producers: 1 }), 0, "a full zone holds her clock");
  assert.equal(advanceGarrisonClock(50, 10, { room: 1, producers: 0 }), 0, "no producer, no clock");
  assert.equal(advanceGarrisonClock(50, 10, { room: 1, producers: 1 }), 60, "room and a producer: it runs");
});

test("S222: broken input never throws and never sends anybody", () => {
  for (const bad of [null, undefined, {}, { owners: null }]) {
    const result = zoneGarrison(bad, ENEMY_ZONE, { afloat: 0, sinceLast: 9999 });
    assert.equal(result.cap, 0);
    assert.equal(result.maySpawn, false);
  }
  assert.equal(advanceGarrisonClock(null, null, {}), 0);
});

/* ---------------------------------------- S224: loose corsairs, and they are not replaced */

test("S224-C: the number of loose sails is a setting, and zero is allowed", () => {
  assert.equal(corsairCount(), CORSAIRS.ships);
  assert.equal(corsairCount({ ships: 7 }), 7);
  assert.equal(corsairCount({ ships: 0 }), 0, "a sea with no corsairs is a legal sea");
  assert.equal(corsairCount({}), CORSAIRS.ships, "a missing value falls back to the shipped one");
  assert.equal(corsairCount(null), CORSAIRS.ships);
});

test("S224-C: broken input never throws", () => {
  for (const bad of [undefined, { ships: null }, { ships: -5 }, { ships: "muchos" }]) {
    assert.ok(corsairCount(bad) >= 0);
  }
});
