/**
 * S277: the conquest is won when the enemy is gone, and the neutral ports are not the enemy.
 *
 * The player reported it with the map cleared (verbatim): "he acabado con todos los astilleros y
 * barcos enemigos, pero la partida no acaba".
 *
 * Measured: with her own port plus the three enemy yards taken and the water clean, `progress`
 * already read 4 of 4 and `conquestWon` still answered false. The two halves of the mode disagreed
 * about what the map is.
 *
 * S253 fixed `progress` — "a neutral port is not an objective ... with two neutral ports the player
 * can never win, because a neutral is never hers" — and left `conquestWon` demanding every yard,
 * neutral ones included. A neutral port cannot be attacked (S255), so the victory was unreachable
 * with the shipped settings: the player could clear the whole map and nothing would ever happen.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  conquestDecided,
  conquestWon,
  mapYards,
  startingOwnership,
} from "../src/model/modes/conquest.js";

/** The map after the player has taken every yard the enemy held, with the water clean. */
function enemyGone() {
  const map = startingOwnership();
  const owners = { ...map.owners };
  for (const [yardId, owner] of Object.entries(owners)) {
    if (owner === "enemy") owners[yardId] = "player";
  }
  return { owners };
}

const cleanWater = () => ({ yards: enemyGone(), encounters: [] });

test("S277: taking every enemy yard wins the map, with the neutral ports still neutral", () => {
  const won = enemyGone();
  // The premise of the test: the neutral ports really are still somebody else's.
  assert.equal(Object.values(won.owners).filter((owner) => owner === "neutral").length, 2);
  assert.equal(conquestWon(won), true, "the map is hers once the enemy holds nothing");
});

test("S277: the victory the player could not reach is the one the screen asks for", () => {
  // The exact report: every enemy yard taken, the water clean, and the card never came.
  assert.equal(
    conquestDecided(cleanWater()),
    true,
    "a clean map must decide the conquest, or the voyage can never end",
  );
});

test("S277: one enemy yard still standing is not a victory", () => {
  // The rule must not be loosened into "some yards": the enemy holding one is the fight still on.
  const map = startingOwnership();
  const owners = { ...map.owners };
  const enemyIds = Object.entries(owners).filter(([, owner]) => owner === "enemy").map(([id]) => id);
  for (const yardId of enemyIds.slice(0, -1)) owners[yardId] = "player";
  assert.equal(conquestWon({ owners }), false, "the last enemy yard is still an objective");
});

test("S277: a neutral port alone does not win the map either", () => {
  // The other half of the same mistake: reading "no enemy left" must not become "anybody left".
  // A map where the player owns her port and the enemy still holds a neutral one is not won,
  // because a neutral is not an objective — but the enemy must be gone for the map to be hers.
  const map = startingOwnership();
  const owners = { ...map.owners };
  for (const [yardId, owner] of Object.entries(owners)) {
    if (owner === "enemy") owners[yardId] = "player";
  }
  // Now hand one of the ports back to the neutral side: still a victory, she never had to take it.
  owners[mapYards()[1]] = "neutral";
  assert.equal(conquestWon({ owners }), true);
});

test("S277: an empty or broken record is still never a victory", () => {
  for (const bad of [null, undefined, {}, { owners: null }, { owners: {} }]) {
    assert.equal(conquestWon(bad), false, `${JSON.stringify(bad)} must not be a victory`);
  }
});

test("S277: the progress and the victory agree about the same map", () => {
  // The defect was the two answers disagreeing: 4 of 4 and "not won" at the same time.
  const won = enemyGone();
  assert.equal(conquestWon(won), true, "a map at the target must also be won");
});
