/**
 * S248: a conquered yard is only lost to a real siege, never to a die roll.
 *
 * The player reported (verbatim): "he atacado un astillero, conseguirlo, entrar en el todo bien, he
 * salido con los barcos, y sin haber entrado ningun barco enemigo, se ha vuelto enemigo otra vez".
 * The cause was S218's pressure rule: a die rolled every 240 s of world time with an 18 % chance,
 * with no enemy anywhere near the yard. He chose the rule (verbatim): "Sólo se pierde por asedio
 * real" — a yard changes hands only when an enemy squadron actually breaks her garrison, which is
 * the same fight the player fights to take one.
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

test("S248: time alone never takes a yard back", () => {
  // The whole point of the report: the player stood still with no enemy in sight and lost the yard.
  // Rolling every window for two thousand windows must change nothing.
  const map = taken();
  for (let t = PRESSURE.everyS; t <= PRESSURE.everyS * 2000; t += PRESSURE.everyS) {
    const result = enemyPressure({ yards: map, seed: 7, timeS: t });
    assert.equal(result.taken, null, `a yard fell to the clock alone at t=${t}`);
    assert.equal(ownerOf(result.yards, AWAY), OWNER.player, `the bay was lost to the clock at t=${t}`);
  }
});

test("S248: no seed and no time makes the die take a yard", () => {
  // The old rule was a die with a chance: any chance above zero lands eventually. There is no
  // chance left to raise, so a caller that asks for one is asking for a rule that no longer exists.
  for (let seed = 1; seed <= 40; seed += 1) {
    for (const chance of [0, 0.18, 1]) {
      const result = enemyPressure({ yards: taken(), seed, timeS: PRESSURE.everyS }, { chance });
      assert.equal(result.taken, null, `seed ${seed} took a yard at chance ${chance}`);
    }
  }
});

test("S248: a map with no record, a broken one, or one yard still answers", () => {
  assert.equal(enemyPressure({}).taken, null);
  assert.equal(enemyPressure({ yards: null }).taken, null);
  assert.equal(enemyPressure({ yards: {}, seed: 1, timeS: 240 }).taken, null);
  const map = createYards(3);
  assert.equal(enemyPressure({ yards: map, seed: 1, timeS: 240 }).taken, null, "nothing of hers to take");
});

test("S248: the map is still contested while a conquered yard is hers", () => {
  // The rule that survives is the one the mode reads: a map with a yard of the player's outside her
  // home port is contested, and winning it means holding every yard.
  assert.equal(hasContestedYards(taken()), true);
  assert.equal(hasContestedYards(createYards(3)), false, "a fresh map has only her home port");
  assert.equal(mapWon(taken()), true, "holding every yard is the win");
});

test("S248: taking a yard back to the enemy still works when a siege does it", () => {
  // The siege path is the model's own (`loseYard`), and it must keep working: what was removed is
  // the die, not the ability to lose a yard.
  const map = conquerYard(createYards(3), AWAY);
  assert.equal(ownerOf(map, AWAY), OWNER.player);
  const lost = loseYard(map, AWAY);
  assert.equal(ownerOf(lost, AWAY), OWNER.enemy, "a real siege still hands her back");
});

import { loseYard } from "../src/model/yards.js";

/* --------------------- S249: an enemy with no drift record does not kill the frame loop */

import { deserializeWorld } from "../src/model/world.js";
import { updateWorld } from "../src/model/world.js";

test("S249: a saved enemy that gave up the chase comes back with a drift to sail on", () => {
  // The player reported (verbatim): "a veces se quedan dibujos de barcos sobre el mar, que no se
  // mueven ni hacen nada". The cause was a save whose enemy carried `wasEngaged` and no `drift`:
  // the drift step reads `encounter.drift.speedKn` with no guard, threw on the first tick, and the
  // frame loop died — the sea kept the last frame, with the sails painted on it, frozen.
  const saved = JSON.stringify({
    v: 1, seed: 1, rngState: 1, nextId: 9, gold: 0, timeS: 30,
    ship: { x: 210, y: 70, heading: 0, currentSpeedKn: 0, speedKn: 5 },
    escorts: [],
    encounters: [{ id: 7, type: "enemy", zoneId: "abismo", hullId: "galeon-pequeno", x: 300, y: 80, heading: 0, engaged: false, wasEngaged: true }],
  });
  const world = deserializeWorld(saved);
  assert.ok(world, "the save must open");
  const enemy = world.encounters.find((encounter) => encounter.type === "enemy");
  assert.ok(enemy, "the enemy must survive the load");
  assert.ok(enemy.drift && typeof enemy.drift === "object", "she must come back with a drift record");
  assert.ok(Number.isFinite(enemy.drift.speedKn), "and a speed to sail on, or the step throws");
  assert.ok(Number.isFinite(enemy.drift.heading), "and a heading");
});

test("S249: stepping a world with such an enemy does not throw", () => {
  const world = deserializeWorld(JSON.stringify({
    v: 1, seed: 1, rngState: 1, nextId: 9, gold: 0, timeS: 30,
    ship: { x: 210, y: 70, heading: 0, currentSpeedKn: 0, speedKn: 5 },
    escorts: [],
    encounters: [{ id: 7, type: "enemy", zoneId: "abismo", hullId: "galeon-pequeno", x: 300, y: 80, heading: 0, engaged: false, wasEngaged: true }],
  }));
  assert.doesNotThrow(() => updateWorld(world, { turn: 0, throttle: 0 }, 1 / 60), "the sea must keep sailing");
});
