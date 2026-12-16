import assert from "node:assert/strict";
import test from "node:test";

import { createTerrain, depthAt, isLand, isBeach, shoreRadiusAt, terrainIslands } from "../src/model/terrain.js";
import { WORLD } from "../src/model/world.js";

/**
 * S337-S338: the sea has land, and the land is the model's.
 *
 * The world is a disc of water today (`WORLD.radiusM`), with no coast, no island and no grid. This
 * module is the geography: a pure function of the world's seed that answers how deep the water is at
 * a point and whether that point is land, beach or open sea.
 *
 * Two rules shape it, and both are here as tests:
 *
 * - S337: the geography is the MODEL's, so a server and a screen that share a seed cannot disagree
 *   about where the land is. Nothing here knows what a canvas is.
 * - S338: the map does NOT spend the world's draw cursor. It derives its shape from the seed through
 *   `spreadRng`, which exists for exactly this (S308). A map that spent a draw would move the
 *   sequence the guns are counting on, and with it which shot hits.
 */

/** The shallowest water a hull of the deepest draft in the catalogue needs (S341). */
const DEEPEST_DRAFT_M = 5.1;

const terrainOf = (seed = 1234) => createTerrain({ seed });

test("S337: the same seed always draws the same coast", () => {
  const a = terrainOf(1234);
  const b = terrainOf(1234);
  // A map is a lot of numbers, so the test compares a sample of them rather than the object.
  for (const [x, y] of [[0, 0], [300, -400], [-1200, 800], [2500, 2500], [-4000, 1200]]) {
    assert.equal(depthAt(a, x, y), depthAt(b, x, y), `the coast moved at ${x},${y}`);
    assert.equal(isLand(a, x, y), isLand(b, x, y), `the land moved at ${x},${y}`);
  }
});

test("S337: two different seeds draw two different seas", () => {
  const a = terrainOf(1234);
  const b = terrainOf(9876);
  let differences = 0;
  for (let x = -4000; x <= 4000; x += 500) {
    for (let y = -4000; y <= 4000; y += 500) {
      if (isLand(a, x, y) !== isLand(b, x, y)) differences += 1;
    }
  }
  assert.ok(differences > 0, "two seeds produced the same map: the seed is not reaching the terrain");
});

test("S338: building the terrain does not spend the world's draw cursor", () => {
  // `spreadRng` is deterministic from the seed and spends nothing. If the terrain ever moved to the
  // world's cursor, this would be the test that catches it: the cursor must come out untouched.
  const world = { seed: 1234, rngState: 99 };
  createTerrain(world);
  assert.equal(world.rngState, 99, "the terrain spent a draw from the world's cursor");
});

test("S337: the home port is water, and there is water to sail from it", () => {
  const terrain = terrainOf(1234);
  assert.equal(isLand(terrain, 0, 0), false, "the home port cannot be built on rock");
  // The captain starts a short way out (S: `x:210, y:70`). That water must be navigable too.
  assert.equal(isLand(terrain, 210, 70), false, "the captain must not start aground");
});

test("S337: no island reaches into the water the captain sails out of", () => {
  // Measured defect: the clear disc was applied to the island's CENTRE, so an island of 956 m
  // radius sitting 1191 m out put her own shore 236 m from the quay. The captain started inside
  // land, and the chart read as one big island. The clearance has to cover the island's whole
  // reach, shoal included, or the first thing the player sees is a beach where her hull is.
  for (const seed of [1234, 9876, 1, 42, 777]) {
    const terrain = terrainOf(seed);
    for (const island of terrainIslands(terrain)) {
      const edge = Math.hypot(island.x, island.y) - island.radiusM - island.shelfM;
      assert.ok(
        edge >= 900,
        `seed ${seed}: ${island.id} reaches to ${edge.toFixed(0)} m from the quay, inside the clear water`,
      );
    }
  }
});

test("S337: there is land somewhere, or this is not a map", () => {
  const terrain = terrainOf(1234);
  let land = 0;
  let water = 0;
  for (let x = -5000; x <= 5000; x += 200) {
    for (let y = -5000; y <= 5000; y += 200) {
      if (Math.hypot(x, y) > WORLD.radiusM) continue;
      if (isLand(terrain, x, y)) land += 1;
      else water += 1;
    }
  }
  assert.ok(land > 0, "the map has no land at all");
  assert.ok(water > land, "the map is mostly rock: the sea has to stay sailable");
});

test("S337: the map has islands, in the plural", () => {
  const islands = terrainIslands(terrainOf(1234));
  assert.ok(islands.length >= 3, `a sea of islands needs islands, found ${islands.length}`);
  for (const island of islands) {
    assert.ok(island.radiusM > 0, "an island with no size is not an island");
    assert.ok(Number.isFinite(island.x) && Number.isFinite(island.y), "an island needs a place");
    assert.ok(
      Math.hypot(island.x, island.y) + island.radiusM <= WORLD.radiusM,
      "an island that spills over the edge of the chart is not an island",
    );
  }
});

test("S339: the depth is a number everywhere, and it falls off toward the coast", () => {
  const terrain = terrainOf(1234);
  const [island] = terrainIslands(terrain);
  const centre = depthAt(terrain, island.x, island.y);
  const offshore = depthAt(terrain, island.x + island.radiusM * 3, island.y);
  assert.ok(Number.isFinite(centre) && Number.isFinite(offshore), "the depth has to be a number");
  assert.ok(centre <= 0, "the middle of an island is not under water");
  assert.ok(offshore > 0, "three radii out there is sea");
  assert.ok(offshore > centre, "the water gets deeper away from the island");
});

test("S341: there is beach with room for the deepest hull", () => {
  // A beach a hull can use is a beach whose water is deeper than the deepest draft in the
  // catalogue. If no point on any coast qualifies, no shipyard could ever stand on a beach.
  const terrain = terrainOf(1234);
  let usable = 0;
  for (let x = -5000; x <= 5000; x += 100) {
    for (let y = -5000; y <= 5000; y += 100) {
      if (Math.hypot(x, y) > WORLD.radiusM) continue;
      if (!isBeach(terrain, x, y)) continue;
      if (depthAt(terrain, x, y) >= DEEPEST_DRAFT_M) usable += 1;
    }
  }
  assert.ok(usable > 0, "no beach anywhere is deep enough for a gran-mercante");
});

test("S337: a broken or empty terrain is answered, not thrown at", () => {
  for (const input of [null, undefined, {}, { seed: NaN }]) {
    const terrain = createTerrain(input);
    assert.ok(terrain, "a terrain is always answered");
    assert.ok(Number.isFinite(depthAt(terrain, 0, 0)), "the depth is still a number");
    assert.equal(typeof isLand(terrain, 0, 0), "boolean");
  }
});

/* ------------------------------------------- the coast is not a circle (S346) */

test("S346: an island's shore is irregular, not a circle", () => {
  // The player's words: "las islas tienen que tener formas aleatorias no geometricas". A circle is
  // the one shape that reads as a placeholder, so the shore has to vary as the bearing turns. The
  // measure: walk the waterline at many bearings and see how much the radius moves.
  const terrain = terrainOf(1234);
  for (const island of terrainIslands(terrain)) {
    const radii = [];
    for (let index = 0; index < 64; index += 1) {
      const angle = (index / 64) * Math.PI * 2;
      // Walk outward from the centre until the water is deep enough to be water again.
      let shore = 0;
      for (let step = 1; step <= 400; step += 1) {
        const r = (step / 400) * island.radiusM * 1.6;
        const depth = depthAt(terrain, island.x + Math.cos(angle) * r, island.y + Math.sin(angle) * r);
        if (depth > 0) { shore = r; break; }
      }
      radii.push(shore);
    }
    const min = Math.min(...radii.filter((r) => r > 0));
    const max = Math.max(...radii);
    assert.ok(min > 0, `${island.id}: a bearing never found the shore`);
    // A circle gives min === max. An island has to move by a real fraction of its size.
    assert.ok(
      max - min > island.radiusM * 0.18,
      `${island.id} is a circle: the shore moves only ${(max - min).toFixed(0)} m over ${island.radiusM.toFixed(0)} m of radius`,
    );
  }
});

test("S346: the shape is the seed's, so the same seed gives the same coast", () => {
  const a = terrainOf(1234);
  const b = terrainOf(1234);
  const c = terrainOf(9876);
  const samples = [];
  for (const [x, y] of [[800, 800], [-1500, 900], [2200, -1600]]) {
    samples.push([depthAt(a, x, y), depthAt(b, x, y), depthAt(c, x, y)]);
  }
  for (const [first, second] of samples) {
    assert.equal(first, second, "the same seed drew two different coasts");
  }
  assert.ok(
    samples.some(([first, , third]) => first !== third),
    "two seeds drew the same coast: the shape is not coming from the seed",
  );
});

test("S346: an island still answers with a size, and its shore is inside its reach", () => {
  const terrain = terrainOf(1234);
  for (const island of terrainIslands(terrain)) {
    // `radiusM` stays the island's nominal size: the shore wobbles around it, never runs away.
    assert.ok(island.radiusM > 0, `${island.id} lost her size`);
    assert.equal(isLand(terrain, island.x, island.y), true, `${island.id}: her middle is not land`);
    // Well outside her reach it must be open sea, whatever the wobble did.
    const out = island.radiusM * 2 + island.shelfM * 2;
    const angle = 0.7;
    assert.equal(
      isLand(terrain, island.x + Math.cos(angle) * out, island.y + Math.sin(angle) * out),
      false,
      `${island.id} reaches further than her own radius plus shelf`,
    );
  }
});

test("S346: the coast has bays and headlands, not one oval lobe", () => {
  // Measured on a capture: the outline moved ±25% of the radius, which passed the irregularity test,
  // and still read as an oval. The reason is arithmetic: with the lowest harmonic at two lobes, an
  // oval IS the dominant shape. A coast is counted, not eyeballed: walk the shore and count how many
  // times it turns from running out to running in. An oval has two headlands; a coast has more.
  for (const seed of [4, 77, 1234, 2026, 31337]) {
    const terrain = terrainOf(seed);
    for (const island of terrainIslands(terrain)) {
      const radii = [];
      for (let index = 0; index < 180; index += 1) {
        radii.push(shoreRadiusAt(island, (index / 180) * Math.PI * 2));
      }
      let headlands = 0;
      for (let index = 0; index < radii.length; index += 1) {
        const before = radii[(index - 1 + radii.length) % radii.length];
        const here = radii[index];
        const after = radii[(index + 1) % radii.length];
        if (here > before && here >= after) headlands += 1;
      }
      assert.ok(
        headlands >= 3,
        `${island.id} of seed ${seed} has ${headlands} headland(s): that is an oval, not a coast`,
      );
    }
  }
});
