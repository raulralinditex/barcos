/**
 * S375: a treasure is afloat, never on the island.
 *
 * The player asked for it (verbatim): "los tesoros solo pueden estar en el mar". `spawnOne` picked a
 * random point and only walked it to water for an ENEMY sail, so a treasure could land on the sand —
 * where the player can see it and can never reach it, because shallow water is a wall (S339/S340).
 * Measured before the fix: 47 of 280 treasures over 40 seeds were aground.
 *
 * The rule is checked through the geography itself, not through a private function: every treasure the
 * sea writes must float for the shallowest hull in the catalogue.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { runsAgroundAt, terrainFor } from "../src/model/depth-rule.js";
import { createWorld, deserializeWorld, serializeWorld, updateWorld } from "../src/model/world.js";

/** The shallowest hull there is: if she floats there, anybody can reach it. */
const SHALLOWEST = { hullId: "barca-costera" };

const treasuresOf = (world) => (world.encounters ?? []).filter((entry) => entry.type === "treasure");

test("S375: every treasure the sea opens with is in water, over many seeds", () => {
  let checked = 0;
  for (let seed = 1; seed <= 40; seed += 1) {
    const world = createWorld(seed, { speedKn: 6 }, 0);
    const terrain = terrainFor(world);
    for (const treasure of treasuresOf(world)) {
      checked += 1;
      assert.ok(
        !runsAgroundAt(terrain, SHALLOWEST, treasure),
        `seed ${seed}: treasure ${treasure.id} at ${Math.round(treasure.x)},${Math.round(treasure.y)} is aground`,
      );
    }
  }
  assert.ok(checked > 100, `the sample has to be worth something, checked ${checked}`);
});

test("S375: a treasure the sea restocks mid-voyage is in water too", () => {
  const world = createWorld(5, { speedKn: 6 }, 0);
  // Empty the water of its gold and let the sea top itself back up, which is the other door a
  // treasure is born through.
  const stripped = { ...world, encounters: world.encounters.filter((entry) => entry.type !== "treasure") };
  const restocked = updateWorld(stripped, { throttle: 0 }, 0.1);
  const terrain = terrainFor(restocked);
  const fresh = treasuresOf(restocked);
  assert.ok(fresh.length > 0, "the sea must restock its treasures");
  for (const treasure of fresh) {
    assert.ok(
      !runsAgroundAt(terrain, SHALLOWEST, treasure),
      `treasure ${treasure.id} was restocked aground at ${Math.round(treasure.x)},${Math.round(treasure.y)}`,
    );
  }
});

/**
 * S376: a treasure an old save left on the island is moved to the water when the sea opens.
 *
 * The rule of S375 is about where a treasure is BORN. A voyage saved before it can still carry
 * gold on the sand, and there is no way to reach it: the shallow water is a wall (S339/S340).
 * Deleting the player's gold is worse than moving it, so the sea walks it to the nearest water,
 * with the same rule a hull uses when she is stranded.
 */
test("S376: a treasure saved on the island comes back afloat, and keeps her gold", () => {
  const world = createWorld(1, { speedKn: 6 }, 0);
  const terrain = terrainFor(world);
  // Find a point that is really land, from the geography itself, so the fixture cannot rot.
  const island = (terrain.islands ?? []).find((entry) => Number.isFinite(entry.x));
  assert.ok(island, "the sea has to have an island to plant the treasure on");
  const onLand = { id: 900, type: "treasure", x: island.x, y: island.y, gold: 77, zoneId: "costera" };
  assert.ok(runsAgroundAt(terrain, SHALLOWEST, onLand), "the fixture must start on the sand");

  const saved = { ...world, encounters: [...world.encounters, onLand] };
  const back = deserializeWorld(serializeWorld(saved));
  const treasure = (back.encounters ?? []).find((entry) => entry.id === 900);
  assert.ok(treasure, "the treasure must not be deleted: it is the player's gold");
  assert.equal(treasure.gold, 77, "and it keeps what it was worth");
  const backTerrain = terrainFor(back);
  assert.ok(
    !runsAgroundAt(backTerrain, SHALLOWEST, treasure),
    `it came back aground at ${Math.round(treasure.x)},${Math.round(treasure.y)}`,
  );
});

test("S376: a treasure already afloat is not moved by the load", () => {
  const world = createWorld(3, { speedKn: 6 }, 0);
  const afloat = (world.encounters ?? []).find((entry) => entry.type === "treasure");
  assert.ok(afloat, "the sea opens with treasure");
  const back = deserializeWorld(serializeWorld(world));
  const same = (back.encounters ?? []).find((entry) => entry.id === afloat.id);
  assert.ok(same, "the treasure must survive the round trip");
  assert.equal(same.x, afloat.x, "a treasure in water keeps her exact position");
  assert.equal(same.y, afloat.y);
});
