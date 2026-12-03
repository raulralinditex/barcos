/**
 * S214/S215: the conquest mode.
 *
 * The player asked for it (verbatim): "vamos a crear otro modo de juego, conqusta, yo parto con
 * un astillero y existen otros astilleros enemigos o neutrales, tengo que conquistarlos todos
 * para vencer la partida". Her decisions (verbatim): "B, 1-> tres en total por defecto, pero
 * configurable, 2->son atacables, se pueden recuperar".
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  CONQUEST,
  conquestWon,
  heldByEnemy,
  mapYards,
  ownedByPlayer,
  progress,
  startingOwnership,
} from "../src/model/modes/conquest.js";
import { allModes, modeById, modeOf } from "../src/model/modes/index.js";
import { createWorld } from "../src/model/world.js";
import { enemyYards } from "../src/model/yards.js";

test("S214-A: the mode is registered and named", () => {
  const mode = modeById("conquista");
  assert.equal(mode.id, "conquista");
  assert.ok(allModes().some((entry) => entry.id === "conquista"), "the restart screen lists it");
  assert.equal(typeof mode.labelKey, "string");
  assert.equal(typeof mode.descriptionKey, "string");
  // An unknown id still falls back to the shipped mode, never to nothing.
  assert.equal(modeById("no-existe").id, "batalla-por-nivel");
});

test("S214-C: six shipyards by default (S251), and the number is configurable", () => {
  // S251: the player asked for six — "uno el mio, dos neutrales ... y tres enemigos".
  assert.equal(CONQUEST.yards, 6);
  assert.equal(mapYards().length, 6);
  assert.equal(mapYards({ yards: 2 }).length, 2, "the setting decides the map");
  assert.equal(mapYards({ yards: 1 }).length, 1);
  // Asking for more than the catalogue holds gives the whole catalogue, never a hole.
  assert.ok(mapYards({ yards: 99 }).length > 0);
});

test("S214-B: the player starts owning exactly one yard; the rest are somebody else's", () => {
  const start = startingOwnership();
  assert.equal(ownedByPlayer(start).length, 1);
  // S251: five yards are not hers — two neutral ports and three the enemy's. `heldByEnemy` counts
  // everything that is not the player's, which is the honest reading of "somebody else's".
  assert.equal(heldByEnemy(start).length, 5);
  assert.equal(enemyYards(start).length, 3, "and three of them are the enemy's to take");
  assert.equal(ownedByPlayer(start)[0], mapYards()[0], "her own port is the first of the map");
});

test("S215-B: the map is won when every yard is hers, and not before", () => {
  assert.equal(conquestWon(startingOwnership()), false);
  const nearly = startingOwnership();
  nearly.owners[mapYards()[1]] = "player";
  assert.equal(conquestWon(nearly), false, "one yard still held is not a victory");
  const all = startingOwnership();
  for (const yardId of mapYards()) all.owners[yardId] = "player";
  assert.equal(conquestWon(all), true);
});

test("S215-C: a conquered yard can be lost again, and then it does not count", () => {
  const all = startingOwnership();
  for (const yardId of mapYards()) all.owners[yardId] = "player";
  assert.equal(conquestWon(all), true);
  const retaken = { owners: { ...all.owners, [mapYards()[1]]: "enemy" } };
  assert.equal(conquestWon(retaken), false, "the enemy took one back, so the map is not hers");
});

test("S214-D: an empty or broken record is never a victory", () => {
  for (const bad of [null, undefined, {}, { yards: null }]) {
    assert.equal(conquestWon(bad?.yards), false);
  }
});

test("S215-D: the progress says how many yards of the map are hers", () => {
  // S251/S253: the map is six yards, but the two neutral ports are not objectives — nobody takes
  // them — so the target is her own port plus the enemy's three.
  assert.deepEqual(progress({ yards: startingOwnership() }), { level: 1, done: 1, target: 4 });
  const two = startingOwnership();
  // The first yard the enemy holds, which is the first one past her own and the neutral ports.
  two.owners[mapYards()[3]] = "player";
  assert.deepEqual(progress({ yards: two }), { level: 2, done: 2, target: 4 });
});

test("S214-B: a fresh conquest sea opens with the map seeded", () => {
  const world = createWorld(7, { id: "cap", hullId: "patache", speedKn: 6 }, 0, null, "conquista");
  assert.equal(modeOf(world).id, "conquista");
  assert.equal(ownedByPlayer(world.yards).length, 1, "she starts with her own port");
  assert.equal(conquestWon(world.yards), false);
});
