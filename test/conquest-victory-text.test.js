/**
 * S301: the victory card and the shipyard chip say which level the player goes back to.
 *
 * What is pinned here is the model behind the words: the plan of the next level (which the card
 * reads, with the same numbers the next sea is seeded from), the level a saved world is played at,
 * and the catalogue keys the card and the chip fill in, in both languages.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { conquestLevelOf, conquestPlan, nextLevelPlan } from "../src/model/modes/conquest.js";
import { en, es } from "../src/i18n/index.js";

test("S301-A: the card names the next level, and its plan is the one the next sea is seeded from", () => {
  const next = nextLevelPlan({ conquestLevel: 1 });
  assert.equal(next.level, 2);
  assert.deepEqual(
    { yards: next.yards, neutralYards: next.neutralYards, enemyYards: next.enemyYards, shipsPerYard: next.shipsPerYard, corsairs: next.corsairs },
    conquestPlan(2),
  );
  assert.equal(nextLevelPlan({ conquestLevel: 2 }).level, 3);
});

test("S301-A: a fresh conquest world (no level field) goes back to level 2", () => {
  assert.equal(nextLevelPlan({}).level, 2);
  assert.equal(nextLevelPlan(null).level, 2);
});

test("S301-B: the level a saved world is played at is read on its own, junk reads as one", () => {
  assert.equal(conquestLevelOf({ conquestLevel: 3 }), 3);
  assert.equal(conquestLevelOf({}), 1);
  assert.equal(conquestLevelOf({ conquestLevel: "junk" }), 1);
  assert.equal(conquestLevelOf(null), 1);
});

test("S301: the victory body and the chip carry the placeholders the card fills in, in both languages", () => {
  for (const catalogue of [es, en]) {
    const body = catalogue["sea.victory.body"];
    for (const placeholder of ["{level}", "{enemyYards}", "{ships}"]) {
      assert.ok(body.includes(placeholder), `sea.victory.body lacks ${placeholder}`);
    }
    assert.ok(catalogue["shipyard.conquest.chip"].includes("{level}"), "the chip names the level");
    assert.ok(catalogue["shipyard.conquest.title"].includes("{level}"), "the title names the level");
  }
});
