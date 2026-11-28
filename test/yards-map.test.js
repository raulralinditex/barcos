/**
 * S216: the map's shipyards, each with an owner and a garrison.
 *
 * The conquest mode needs a fort per shipyard, and the game only had one (`state.fortCombat`).
 * These tests pin the record that replaces it: who owns each yard, which fort defends it, what
 * conquering one does, and what taking it back does.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  OWNER,
  conquerYard,
  createYards,
  enemyYards,
  fallenYard,
  fortOf,
  loseYard,
  mapProgress,
  mapWon,
  ownerOf,
  playerYards,
  withFort,
  yardIsUsable,
  yardsOfMap,
} from "../src/model/yards.js";
import { createFortCombatant, occupyFort } from "../src/model/fort.js";

const HOME = "puerto-casa";
const AWAY = "ensenada-abierta";

test("S214-B: a fresh map is one yard of the player's and the rest the enemy's", () => {
  const map = createYards(3);
  assert.deepEqual(playerYards(map), [HOME]);
  assert.equal(enemyYards(map).length, 2);
  assert.equal(ownerOf(map, HOME), OWNER.player);
  assert.equal(ownerOf(map, AWAY), OWNER.enemy);
});

test("S214-C: the map holds the number of yards it is asked for", () => {
  assert.equal(yardsOfMap(3).length, 3);
  assert.equal(yardsOfMap(2).length, 2);
  assert.ok(yardsOfMap(99).length > 0, "asking for more than the catalogue gives the catalogue");
});

test("S216: a yard the enemy holds has a fort, and the player's own does not", () => {
  const map = createYards(3);
  assert.ok(fortOf(map, AWAY), "there is a garrison to break there");
  assert.equal(fortOf(map, HOME), null, "her own port has nobody to fight");
  assert.equal(fortOf(map, "no-existe"), null, "a yard that is not on the map has no fort");
});

test("S216: asking for a fort twice never heals the one that is hurt", () => {
  const map = createYards(3);
  const fort = fortOf(map, AWAY);
  fort.condition.hull = 20;
  const withIt = withFort(map, AWAY, fort);
  const again = fortOf(withIt, AWAY);
  assert.equal(again.condition.hull, 20, "a damaged garrison stays damaged");
});

test("S215-A: conquering a yard makes it the player's, and there is nothing left to break", () => {
  const map = createYards(3);
  const withFort_ = withFort(map, AWAY, fortOf(map, AWAY));
  const taken = conquerYard(withFort_, AWAY);
  assert.equal(ownerOf(taken, AWAY), OWNER.player);
  assert.equal(fortOf(taken, AWAY), null, "the garrison is gone: the port is hers");
  assert.equal(yardIsUsable(taken, AWAY), true);
  assert.equal(yardIsUsable(map, AWAY), false, "before taking it, it is not a port she can use");
});

test("S215-C: the enemy can take a yard back, and then it is defended again", () => {
  const map = conquerYard(withFort(createYards(3), AWAY, fortOf(createYards(3), AWAY)), AWAY);
  assert.equal(ownerOf(map, AWAY), OWNER.player);
  const retaken = loseYard(map, AWAY);
  assert.equal(ownerOf(retaken, AWAY), OWNER.enemy);
  const fort = fortOf(retaken, AWAY);
  assert.ok(fort, "a retaken port is defended again");
  assert.equal(fort.condition.hull, 100, "and from a whole garrison, not the ruin it was left in");
});

test("S215-B: the map is won only when every yard is the player's", () => {
  let map = createYards(3);
  assert.equal(mapWon(map), false);
  for (const yardId of enemyYards(map)) map = conquerYard(map, yardId);
  assert.equal(mapWon(map), true);
  assert.deepEqual(mapProgress(map), { done: 3, target: 3 });
  // And losing one takes the victory away again.
  assert.equal(mapWon(loseYard(map, AWAY)), false);
});

test("S216: a fort that falls names the yard it defended", () => {
  let map = createYards(3);
  const fort = fortOf(map, AWAY);
  assert.equal(fallenYard(map), null, "a garrison still fighting names nobody");
  fort.status = "surrendered";
  occupyFort(fort);
  map = withFort(map, AWAY, fort);
  assert.equal(fallenYard(map), AWAY, "the yard whose garrison struck is the one that changes hands");
});

test("S216: broken input never throws and answers a safe default", () => {
  for (const bad of [null, undefined, {}, { owners: null }]) {
    assert.equal(ownerOf(bad, HOME), null);
    assert.deepEqual(playerYards(bad), []);
    assert.equal(mapWon(bad), false);
    assert.equal(fallenYard(bad), null);
  }
});

test("S216: a fort built for a yard is a real combatant", () => {
  const fort = createFortCombatant({ victories: 0 });
  assert.equal(fort.static, true);
  assert.ok(fort.condition.hull > 0);
});
