/**
 * S251-S255: the conquest map is six shipyards — one of the player's, two neutral, three enemy.
 *
 * The player asked for it (verbatim): "en modo conquista, vamos a poner 6 astilleros, uno el mio,
 * dos neutrales para poder comerciar y reparar, pero nada mas, y tres enemigos", and for the colours
 * (verbatim): "pongamos los enemigos en rojo, los neutrales azules y los mios verdes".
 *
 * What has to be true, and none of it is cosmetic:
 *   - the catalogue holds six yards, each in a zone she can stand in;
 *   - a fresh conquest map is exactly 1 player, 2 neutral, 3 enemy;
 *   - a neutral yard is a port the player can trade and repair in, but is not hers;
 *   - a neutral is not an objective of the conquest and not a target of her guns;
 *   - a save written with three yards still opens.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { SHIPYARDS, shipyardById } from "../src/data/naval-data.js";
import {
  OWNER,
  createYards,
  enemyYards,
  ownerOf,
  playerYards,
  yardEnterable,
  yardIsNeutral,
  yardIsUsable,
  yardsOfMap,
} from "../src/model/yards.js";
import { startingOwnership } from "../src/model/modes/conquest.js";
import { yardFlagFor } from "../src/model/flag.js";
import { yardOwnerColour, yardWaterRingColour } from "../src/model/yard-colour.js";
import { WORLD, zoneAtRadius } from "../src/model/world.js";

/* ------------------------------------------------------- S251: six yards on the map */

test("S251: the catalogue holds six shipyards, each inside the world and in her own zone", () => {
  assert.ok(SHIPYARDS.length >= 6, `the map needs six shipyards, the catalogue has ${SHIPYARDS.length}`);
  const ids = SHIPYARDS.map((yard) => yard.id);
  assert.equal(new Set(ids).size, ids.length, "no yard may repeat an id");
  for (const yard of SHIPYARDS.slice(0, 6)) {
    assert.ok(Number.isFinite(yard.x) && Number.isFinite(yard.y), `${yard.id} needs a position`);
    const radius = Math.hypot(yard.x, yard.y);
    assert.ok(radius < WORLD.radiusM * 0.9, `${yard.id} sits outside the world (${Math.round(radius)} m)`);
    assert.ok(yard.nameKey, `${yard.id} needs a name key`);
    assert.ok(yard.mooringM > 0, `${yard.id} needs a mooring ring`);
    assert.ok(yard.market && Object.keys(yard.market).length > 0, `${yard.id} needs a market to trade in`);
    // A yard's zone is derived from where she stands, so she must stand somewhere real.
    assert.ok(zoneAtRadius(radius), `${yard.id} stands in no zone`);
  }
});

test("S251: a fresh conquest map is one of the player's, two neutral and three enemy", () => {
  const map = startingOwnership();
  const owners = Object.values(map.owners);
  assert.equal(owners.length, 6, `the map must seed six yards, it seeded ${owners.length}`);
  assert.equal(owners.filter((owner) => owner === OWNER.player).length, 1, "one yard is the player's");
  assert.equal(owners.filter((owner) => owner === OWNER.neutral).length, 2, "two are neutral");
  assert.equal(owners.filter((owner) => owner === OWNER.enemy).length, 3, "three are the enemy's");
  // And the home port is the player's: she has to start somewhere.
  const home = SHIPYARDS.find((yard) => yard.home);
  assert.equal(map.owners[home.id], OWNER.player, "the home port must be the player's");
});

test("S251: the map record the model builds agrees with the mode's seed", () => {
  // `createYards` and `startingOwnership` are two roads to the same map, and they used to disagree.
  const map = createYards(6, { neutralYards: 2 });
  assert.equal(playerYards(map).length, 1);
  assert.equal(Object.values(map.owners).filter((owner) => owner === OWNER.neutral).length, 2);
  assert.equal(enemyYards(map).length, 3);
  assert.deepEqual(yardsOfMap(6), Object.keys(map.owners));
});

/* ------------------------------- S252: a neutral is a port, but it is not the player's */

test("S252: a neutral yard opens as a port — trade and repair — but is not the player's", () => {
  const map = startingOwnership();
  const neutral = Object.keys(map.owners).find((yardId) => map.owners[yardId] === OWNER.neutral);
  assert.ok(neutral, "the fixture needs a neutral yard");
  assert.equal(yardEnterable(map, neutral), true, "a neutral yard must open: it is a port");
  assert.equal(yardIsUsable(map, neutral), true, "and it is usable, which is what trading and repairing read");
  // But she is not the player's: she does not count for the conquest and she flies no player's flag.
  assert.equal(ownerOf(map, neutral), OWNER.neutral);
  assert.equal(playerYards(map).includes(neutral), false, "a neutral is not one of hers");
});

test("S252: an enemy yard still does not open, and her own yard still does", () => {
  const map = startingOwnership();
  const enemy = Object.keys(map.owners).find((yardId) => map.owners[yardId] === OWNER.enemy);
  const home = SHIPYARDS.find((yard) => yard.home).id;
  assert.equal(yardEnterable(map, enemy), false, "an enemy yard is shut until she is taken");
  assert.equal(yardIsUsable(map, enemy), false);
  assert.equal(yardEnterable(map, home), true);
  assert.equal(yardIsUsable(map, home), true);
});

/* -------------------------------- S253: a neutral is nobody's objective and nobody's target */

test("S253: the neutral yards are not what the conquest is won on", () => {
  // Winning the map means taking the enemy's yards. A neutral port is a place to trade, not a
  // siege: counting her would make the map unwinnable without attacking a friend.
  const map = startingOwnership();
  const neutrals = Object.keys(map.owners).filter((yardId) => map.owners[yardId] === OWNER.neutral);
  assert.equal(neutrals.length, 2);
  assert.equal(yardIsNeutral(map, neutrals[0]), true);
  assert.equal(yardIsNeutral(map, neutrals[1]), true);
  // And the map still has exactly three yards to take.
  assert.equal(enemyYards(map).length, 3, "the enemy's three yards are the objective");
});

/* -------------------------------------- S254: the colours say whose each yard is */

test("S254: enemy red, neutral blue, the player's green", () => {
  assert.equal(yardOwnerColour(OWNER.enemy), "#c0392b", "an enemy yard reads red");
  assert.equal(yardOwnerColour(OWNER.neutral), "#2e6fb5", "a neutral yard reads blue");
  assert.equal(yardOwnerColour(OWNER.player), "#2e8b57", "her own yard reads green");
  // An unknown owner is not silently painted as hers.
  assert.notEqual(yardOwnerColour(null), yardOwnerColour(OWNER.player));
  assert.notEqual(yardOwnerColour(undefined), yardOwnerColour(OWNER.player));
});

test("S254: a neutral yard flies her own colours, not the player's", () => {
  // The flag rule knew two answers — hers or somebody else's. A neutral is a third.
  const mine = yardFlagFor(OWNER.player, "inglaterra");
  const neutral = yardFlagFor(OWNER.neutral, "inglaterra");
  const enemy = yardFlagFor(OWNER.enemy, "inglaterra");
  assert.equal(mine, "inglaterra");
  assert.notEqual(neutral, mine, "a neutral yard must not fly the player's flag");
  assert.notEqual(enemy, mine, "nor does an enemy one");
  assert.notEqual(neutral, enemy, "and a neutral is not the same as an enemy");
});

/* ------------------------------------------ S255: an older save still opens */

test("S255: a save written with three yards does not invent owners for the new ones", () => {
  // A save from before this rule knows three yards. Reading a yard it does not mention must not
  // answer "the player's": that would hand her two neutral ports and a fort she never took.
  const old = { owners: { "puerto-casa": "player", "ensenada-abierta": "enemy", "cala-del-abismo": "enemy" }, forts: {} };
  for (const yard of SHIPYARDS) {
    if (yard.id in old.owners) continue;
    assert.notEqual(ownerOf(old, yard.id), OWNER.player, `${yard.id} must not read as the player's`);
    assert.equal(yardEnterable(old, yard.id), false, `${yard.id} must not open on an old save`);
  }
  assert.equal(ownerOf(old, "puerto-casa"), OWNER.player, "and the yards it does know still answer");
  assert.ok(shipyardById("puerto-casa"));
});

/* ------------------- S256: the yard on the WATER wears the same three colours as the chart */

test("S256: the sea's own yard ring takes the owner's colour, not one fixed brown", () => {
  // The player reported (verbatim): "el dibujo en el mar del astillero, no muestra los colores rojo,
  // azul y verde, circulo de diferente color segun sea enemigo, neutral o amigo". S254 painted the
  // minimap and stopped there: the water kept its two fixed browns, so from the helm every harbour
  // looked the same until the player read her flag.
  const map = startingOwnership();
  const seen = new Set();
  for (const yardId of Object.keys(map.owners)) {
    const owner = map.owners[yardId];
    const ring = yardWaterRingColour(map, yardId);
    assert.ok(ring && typeof ring === "string", `${yardId} needs a ring colour`);
    assert.notEqual(ring, "#8a7a55", `${yardId} still uses the old fixed brown`);
    seen.add(ring);
  }
  assert.equal(seen.size, 3, `the water must show three colours, it shows ${[...seen].join(", ")}`);
  // And the ring agrees with the chart, because a legend that disagrees with the sea is worse
  // than no legend.
  for (const yardId of Object.keys(map.owners)) {
    assert.equal(yardWaterRingColour(map, yardId), yardOwnerColour(map.owners[yardId]));
  }
});

test("S256: a yard the sea does not know is not painted as the player's", () => {
  const map = startingOwnership();
  assert.equal(yardWaterRingColour(map, "no-existe"), yardOwnerColour(null));
  assert.equal(yardWaterRingColour(null, "puerto-casa"), yardOwnerColour(null));
});
