/**
 * S404: a sail that gave up the chase keeps her drift record AND keeps sailing.
 *
 * The player reported (verbatim): "a veces se quedan dibujos de barcos sobre el mar, que no se
 * mueven ni hacen nada". S404 named the loss as "between `deserializeWorld` (which guarantees the
 * drift with `withDrift`) and the save (`serializeWorld` writes `encounters` as they are)" and asked
 * for the exact point with evidence, not a guess.
 *
 * The point, measured: the drift step is the ONLY thing in the pure model that moves a sail, and it
 * hands her over the moment she is `engaged` (`src/model/world.js:1099`) because the combat AI is
 * supposed to own her then. `stepHostileSails` owns exactly the sails that HAVE a fight
 * (`src/model/sea-combat.js:456`). So a sail that is marked `engaged` with no fight to hand her to
 * belongs to nobody: the drift step steps aside and the combat step has nothing to move. She is a
 * sail painted on the water that never moves again — the player's symptom, word for word.
 *
 * `ensureEnemyCombat` (`src/ui/sea.js:3612`) is how the game produces that state: it sets
 * `engaged = true` unconditionally, even when `createEnemyCombatant` answered `null` because the
 * hull in the save is not in the catalogue any more. A catalogue that evolves is enough.
 *
 * These tests pin the rule at the model, which is where it can be measured headlessly.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { deserializeWorld, serializeWorld, updateWorld } from "../src/model/world.js";

/** The combat record an enemy carries once `createEnemyCombatant` has built her. */
const enemyCombat = (over = {}) => ({
  kind: "enemy",
  name: "Galeón pequeño",
  status: "fighting",
  condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
  crew: { marino: 40, artillero: 8, soldado: 20 },
  initialCrew: 68,
  crewMin: 25,
  hullToughness: 1,
  pieces: [],
  maxSpeedKn: 5,
  damageDealt: { babor: 0, estribor: 0 },
  crewDamagePool: 0,
  ...over,
});

/** A save holding one enemy. `enc` is the sail as the save carries her. */
const savedSea = (enc) => ({
  v: 1,
  seed: 4242,
  rngState: 4242,
  nextId: 900,
  gold: 0,
  timeS: 30,
  ship: { x: 210, y: 70, heading: 0, currentSpeedKn: 0, speedKn: 5 },
  escorts: [],
  encounters: [{ id: 7, type: "enemy", zoneId: "abismo", hullId: "galeon-pequeno", x: 2000, y: 0, heading: 0, ...enc }],
  yards: null,
});

/** Step the sea for `seconds` of game time at a fixed frame, the way the screen does. */
const sailFor = (world, seconds) => {
  let stepped = world;
  for (let i = 0; i < Math.round(seconds * 60); i += 1) stepped = updateWorld(stepped, {}, 1 / 60);
  return stepped;
};

const enemyOf = (world) => world.encounters.find((entry) => entry.id === 7);

test("S404: a sail marked engaged with no fight to hand her to is not frozen", () => {
  // The state `ensureEnemyCombat` leaves behind when the hull cannot be built: she is told the
  // combat AI owns her, but there is no combat AI. Nobody moves her and the sea keeps her painted.
  const world = deserializeWorld(JSON.stringify(savedSea({ engaged: true, wasEngaged: true })));
  assert.ok(world, "the save must open");

  const before = enemyOf(world);
  assert.equal(before.combat, undefined, "the fixture is a sail with no fight, which is the point");

  const after = sailFor(world, 10);
  const sail = enemyOf(after);
  assert.ok(sail, "the sail must still be on the sea");
  const moved = Math.hypot(sail.x - before.x, sail.y - before.y);
  assert.ok(
    moved > 1,
    `a sail with no fight must still sail on her drift, she moved ${moved.toFixed(1)} m and is painted on the water`,
  );
});

test("S404: that sail keeps her drift record in the save she is written back to", () => {
  const world = deserializeWorld(JSON.stringify(savedSea({ engaged: true, wasEngaged: true })));
  const saved = JSON.parse(serializeWorld(sailFor(world, 10)));
  const sail = saved.encounters.find((entry) => entry.id === 7);
  assert.ok(sail, "the sail must still be on the sea after the round trip");
  assert.ok(sail.drift && typeof sail.drift === "object", "she must still carry a drift record");
  assert.ok(Number.isFinite(sail.drift.speedKn), "and a speed to sail on");
  assert.ok(Number.isFinite(sail.drift.heading), "and a heading");
});

test("S404: a sail that gave up the chase keeps her drift across the save and keeps sailing", () => {
  // The rule S404 states in the player's words. `deserializeWorld` guarantees the record with
  // `withDrift`; this pins that the sea then USES it, instead of merely carrying it.
  const world = deserializeWorld(JSON.stringify(savedSea({ engaged: false, wasEngaged: true })));
  const before = enemyOf(world);
  assert.ok(before.drift && typeof before.drift === "object", "she must come back with a drift record");

  const after = sailFor(world, 10);
  const sail = enemyOf(after);
  assert.ok(
    Math.hypot(sail.x - before.x, sail.y - before.y) > 1,
    "a sail that gave up the chase must keep sailing, not sit painted on the water",
  );
  assert.ok(sail.drift && typeof sail.drift === "object", "and keep her drift record while she sails");

  const saved = JSON.parse(serializeWorld(after)).encounters.find((entry) => entry.id === 7);
  assert.ok(saved.drift && typeof saved.drift === "object", "the record must survive the save too");
});

test("S404: a sail that IS in the fight is still the combat AI's, not the drift step's", () => {
  // The other half of the rule: the drift step must not sail a hull that has a fight to hand her to,
  // or the enemy AI and the drift record would both move her. This is the behaviour the fix keeps.
  const world = deserializeWorld(
    JSON.stringify(savedSea({ engaged: true, wasEngaged: true, combat: enemyCombat() })),
  );
  const before = enemyOf(world);
  assert.ok(before.combat, "the fixture is a sail that really is in the fight");

  const after = sailFor(world, 10);
  const sail = enemyOf(after);
  assert.equal(sail.x, before.x, "the drift step must not move a hull the combat AI owns");
  assert.equal(sail.y, before.y, "the drift step must not move a hull the combat AI owns");
});
