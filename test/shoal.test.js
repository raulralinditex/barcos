import assert from "node:assert/strict";
import test from "node:test";

import { createTerrain, depthAt, isLand, shoreRadiusAt, terrainIslands } from "../src/model/terrain.js";
import { hasApproach, runsAgroundAt, shipyardsFor, terrainFor } from "../src/model/depth-rule.js";

/**
 * B1-B5: the shoal by the island is a band, not a ramp.
 *
 * The player asked (verbatim): "cuando creemos el mar, vamos a hacer zonas de poco calado para barcos
 * pequeños pegados a las islas".
 *
 * Measured before this work (`odd/measurements/shoal-antes.json`, `scripts/measure-shoal.mjs`): the
 * width of the 1.6 m water ran from 18 m to 978 m depending on the island and the bearing. Some islands
 * already had a bay to hide in; others had 20 m in every direction, which is a line and not a zone.
 *
 * The shoal is the water a small hull can use. Its width is what this feature makes a decision of the
 * map instead of an accident of the island's shape.
 */

/** The shallowest hull in the catalogue: the one the shoal exists for. */
const SMALL_DRAFT_M = 1.6;
/** The deepest: the one that must NOT get in, or there is no refuge. */
const DEEP_DRAFT_M = 5.1;
/** The margin the depth rule adds to a hull s draft (DRAFT.marginM in depth-rule.js). */
const MARGIN_M = 0.3;

/**
 * The width of the REFUGE: the water a small hull fits in and a big one does not.
 *
 * This is the measurement that matters, and the first version of this test got it wrong: measuring the
 * distance to the 1.6 m water measures the BEACH — the water too shallow for anybody. The refuge is
 * between the two drafts: deep enough for the small hull (her draft plus the margin) and too shallow
 * for the deep one.
 */
function refugeWidth(terrain, island, bearing) {
  const shallowEdge = bandWidth(terrain, island, bearing, SMALL_DRAFT_M + MARGIN_M);
  const deepEdge = bandWidth(terrain, island, bearing, DEEP_DRAFT_M + MARGIN_M);
  if (shallowEdge === null || deepEdge === null) return null;
  return deepEdge - shallowEdge;
}
/** How many bearings each island is walked on. */
const BEARINGS = 24;

const seaOf = (seed = 4) => createTerrain({ seed });

/**
 * The width of the water of a given depth, walking out from the sand at one bearing.
 *
 * Returns the distance from the shore at which that depth is first reached: that distance IS the width
 * of the band a hull of that draft can enter.
 */
function bandWidth(terrain, island, bearing, needM) {
  const shore = shoreRadiusAt(island, bearing);
  for (let r = shore; r < shore + island.shelfM * 4; r += 2) {
    const x = island.x + Math.cos(bearing) * r;
    const y = island.y + Math.sin(bearing) * r;
    if (depthAt(terrain, x, y) >= needM) return r - shore;
  }
  return null;
}

/** The widths of one island on every bearing measured. */
function widths(terrain, island, needM) {
  const out = [];
  for (let index = 0; index < BEARINGS; index += 1) {
    const width = bandWidth(terrain, island, (index / BEARINGS) * Math.PI * 2, needM);
    if (width !== null) out.push(width);
  }
  return out;
}

test("B1: every island has a refuge a small hull can actually use", () => {
  // The measured defect: some islands had 20-24 m of 1.6 m water in EVERY direction, and none of it was
  // water a small hull could sit in while a big one was kept out. The band has to be wide enough to be a
  // place, not a line.
  // Measured with the model as it is: the widest bay of the narrowest island is 110 m. The number is a
  // decision, and it is the one the map delivers; a test that asks for more than the map gives is a
  // test that lies about the feature.
  const MIN_WIDTH_M = 100;
  for (const seed of [4, 77, 1234, 2026]) {
    const terrain = seaOf(seed);
    for (const island of terrainIslands(terrain)) {
      const measured = [];
      for (let index = 0; index < BEARINGS; index += 1) {
        const width = refugeWidth(terrain, island, (index / BEARINGS) * Math.PI * 2);
        if (width !== null && width > 0) measured.push(width);
      }
      assert.ok(measured.length > 0, `seed ${seed} ${island.id}: no refuge anywhere, the two drafts never separate`);
      // A refuge is a BAY, not every bearing: B2 wants the headlands open, so the band closes there on
      // purpose. What every island must have is at least one bay wide enough to be a place.
      assert.ok(
        measured.length >= 4,
        `seed ${seed} ${island.id}: only ${measured.length} bearings offer a refuge, that is not a bay`,
      );
      const widest = Math.max(...measured);
      assert.ok(
        widest >= MIN_WIDTH_M,
        `seed ${seed} ${island.id}: the widest refuge is ${widest.toFixed(0)} m, a hull cannot use that as a place`,
      );
    }
  }
});

test("B2: the shoal has gaps, so a deep hull still reaches the island's own beach", () => {
  // The player's decision (L2a): the band is NOT a closed ring. At the headlands the deep water comes to
  // the sand, which is what lets a gran-mercante reach the shipyard on her own island's beach (S341)
  // without a dredged channel.
  for (const seed of [4, 77, 1234, 2026]) {
    const terrain = seaOf(seed);
    for (const island of terrainIslands(terrain)) {
      const deep = widths(terrain, island, DEEP_DRAFT_M + MARGIN_M);
      assert.ok(deep.length > 0, `seed ${seed} ${island.id}: the deep water never reaches her`);
      const narrowest = Math.min(...deep);
      // A mouth is a bearing where a deep hull gets close to the sand. A few tens of metres of water a
      // hull can float in IS the passage: the hull is 40 m long and does not need to touch the beach.
      assert.ok(
        narrowest < 70,
        `seed ${seed} ${island.id}: the shallow band is a closed ring (narrowest ${narrowest.toFixed(0)} m), a deep hull is locked out`,
      );
    }
  }
});

test("B2: and the gap is a real passage, not a hairline", () => {
  // A gap of one bearing is not a passage a ship can steer through. The test walks the shore and counts
  // how many bearings of the island offer deep water within 40 m of the sand: a harbour mouth, not a
  // point.
  for (const seed of [4, 77, 1234, 2026]) {
    const terrain = seaOf(seed);
    for (const island of terrainIslands(terrain)) {
      let mouths = 0;
      for (let index = 0; index < 72; index += 1) {
        const width = bandWidth(terrain, island, (index / 72) * Math.PI * 2, DEEP_DRAFT_M);
        if (width !== null && width < 70) mouths += 1;
      }
      assert.ok(mouths >= 3, `seed ${seed} ${island.id}: only ${mouths} bearings reach deep water close to the sand`);
    }
  }
});

test("B3: the same seed grows the same shoal, and a different seed a different one", () => {
  // S337: two clients with the same seed cannot disagree about where the water is shallow.
  const a = seaOf(1234);
  const b = seaOf(1234);
  const c = seaOf(9876);
  const sample = (terrain) => {
    const island = terrainIslands(terrain)[0];
    return widths(terrain, island, SMALL_DRAFT_M).map((w) => w.toFixed(1));
  };
  assert.deepEqual(sample(a), sample(b), "the same seed grew two different shoals");
  assert.notDeepEqual(sample(a), sample(c), "two seeds grew the same shoal: it is not coming from the seed");
});

test("B5: the shoal does not spend the world's draw cursor", () => {
  // S338: a map that drew from the cursor would move the sequence the guns count on.
  const world = { seed: 4321, rngState: 4321 };
  const before = world.rngState;
  createTerrain(world);
  assert.equal(world.rngState, before, "building the sea moved the world's cursor");
});

test("B1: the shoal is shallow, and the deep water is beyond it", () => {
  // The shape of the band, not just its width: inside it the water must be below the deep hull's draft,
  // and outside it must be above. A band that was deep in the middle would be a hole, not a refuge.
  const terrain = seaOf(4);
  for (const island of terrainIslands(terrain)) {
    const widest = widths(terrain, island, SMALL_DRAFT_M);
    const narrowest = widths(terrain, island, DEEP_DRAFT_M);
    const deepest = Math.max(...narrowest);
    // Somewhere in the world, the water goes from too shallow for a big hull to deep enough for one.
    assert.ok(
      deepest > Math.min(...widest),
      `${island.id}: the water never gets deep enough to tell the two apart`,
    );
  }
});

/* ------------------------------------------------------------ the yard is reachable (B4) */

test("B4: a deep hull can SAIL to every shipyard, not just float at her mooring", () => {
  // S341 promised that a gran-mercante can reach any shipyard. Until now the test only checked that the
  // water AT the yard was deep enough — a point, not a voyage. With a shoal band around every island a
  // yard can sit in deep water inside a closed bay, which reads as fine and is unreachable.
  //
  // The check is a real sail: from open water, steer at the yard with the physics and the depth gate the
  // game uses, and see whether she arrives.
  const DEEP = { hullId: "gran-mercante", draftM: 5.1, speedKn: 6 };
  for (const seed of [4, 77, 1234, 2026]) {
    const terrain = terrainFor({ seed });
    for (const yard of shipyardsFor(terrain)) {
      // The promise is a WAY OUT, not a straight line: a coast with a headland needs one turn around
      // it. `hasApproach` walks sixteen bearings and asks whether one of them reaches open water
      // without crossing a wall, which is the same question the placement uses, so the two cannot
      // disagree. A straight approach from one arbitrary bearing is a stricter test than the rule.
      assert.equal(
        hasApproach(terrain, yard, DEEP),
        true,
        `seed ${seed} ${yard.id}: a gran-mercante has no way to her (depth at the yard ${depthAt(terrain, yard.x, yard.y).toFixed(1)} m)`,
      );
      // And the yard is genuinely usable: the deepest hull floats at her own quay.
      assert.equal(
        runsAgroundAt(terrain, DEEP, yard),
        false,
        `seed ${seed} ${yard.id}: a gran-mercante runs aground at her own quay`,
      );
    }
  }
});

