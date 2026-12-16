import assert from "node:assert/strict";
import test from "node:test";

import { hullById } from "../src/data/naval-data.js";
import {
  DRAFT,
  draftForHull,
  draftOf,
  shoreDepthAt,
  terrainFor,
  wouldRunAground,
} from "../src/model/depth-rule.js";
import { createTerrain, depthAt, shoreRadiusAt, terrainIslands } from "../src/model/terrain.js";
import { WORLD, createWorld, stepHull, terrainOf, updateWorld } from "../src/model/world.js";

/**
 * S339-S340: the water has a draft, and the draft decides who comes in.
 *
 * The player's decision (L2b): a hull whose draft is deeper than the water does NOT enter. The
 * shallow water is a WALL, not a graze — the hull stays where it was and keeps her heading, so
 * pushing the helm into the shore does nothing at all.
 *
 * S340 is the constraint that makes this cheap: the draft already exists. `draftM` is computed by
 * `computeBudget` and travels in every fleet hull, and `draftRefM` is on every catalogue hull. The
 * rule reads those numbers; it never invents a second draft.
 */

const seaOf = (seed = 1234) => createTerrain({ seed });

/**
 * A point on an island's shore, and a bearing that runs further inland.
 *
 * The terrain is derived from the seed, so a test cannot pick a coordinate by hand and hope there is
 * land there. It asks the geography for a real shore instead: walk out from the island's middle until
 * the water is deep enough, then keep walking toward the sand.
 */
function shoreOf(terrain, island, bearing = 0.6) {
  const shore = shoreRadiusAt(island, bearing);
  return {
    shore,
    x: island.x + Math.cos(bearing) * shore,
    y: island.y + Math.sin(bearing) * shore,
  };
}

/** The first island of a sea, which every seed has (S337: "the map has islands, in the plural"). */
function islandOf(terrain) {
  const [island] = terrainIslands(terrain);
  assert.ok(island, "this sea has no islands at all");
  return island;
}

/** An island's shelf, which is per-island (a seed can give a long or a short one). */
function shelfMOf(island) {
  return Number.isFinite(Number(island.shelfM)) ? Number(island.shelfM) : 260;
}

/* ------------------------------------------------------------ the draft itself (S340) */

test("S340: the draft is read from what already exists, not computed again", () => {
  // A fleet hull carries `draftM`, and that is what the rule reads.
  assert.equal(draftOf({ draftM: 3.4 }), 3.4);
  // A hull that only declares her catalogue id falls back to her reference draft, which is the
  // number the builder starts from: a fresh hull at her reference load.
  const hull = hullById("gran-galeon");
  assert.ok(hull && hull.draftRefM > 0, "the catalogue lost the galeon's draft");
  assert.equal(draftForHull({ hullId: "gran-galeon" }), hull.draftRefM);
  // The fleet's own number always wins over the catalogue's.
  assert.equal(draftForHull({ hullId: "gran-galeon", draftM: 4.1 }), 4.1);
  // A hull the rule cannot identify draws nothing, so it sails exactly as she did before (S340).
  assert.equal(draftForHull({}), 0);
  assert.equal(draftForHull(null), 0);
  assert.equal(draftForHull({ hullId: "no-such-hull" }), 0);
  // The shallowest water a hull can float in: her own draft, plus the margin the rule allows.
  assert.equal(shoreDepthAt(3), 3 + DRAFT.marginM);
});

/* ------------------------------------------------------------ who may enter (S339) */

test("S339: a hull that draws more than the water has does not enter", () => {
  const terrain = seaOf(1234);
  const island = islandOf(terrain);
  const { x, y } = shoreOf(terrain, island);
  const depth = depthAt(terrain, x, y);

  // The beach itself is too shallow for the deepest hull in the catalogue (S341 is the promise that
  // her quay is elsewhere, not that the sand is navigable).
  assert.ok(depth <= DRAFT.deepestM, `the sand is ${depth} m deep, which any hull could enter`);
  assert.equal(wouldRunAground(terrain, { x, y, draftM: 5.1 }), true, "a gran-buque-real sails onto the sand");
  // A small hull in the same water is fine: the rule is about HER draft, not about the map.
  assert.equal(wouldRunAground(terrain, { x, y, draftM: 1.6 }), depth < 1.6 + DRAFT.marginM);
});

test("S339: the open sea takes every hull in the catalogue", () => {
  const terrain = seaOf(1234);
  // The home port's water is guaranteed clear by S337, and the open sea is deeper than any draft.
  for (const draftM of [1.6, 2.3, 3.4, 4.8, 5.1]) {
    assert.equal(wouldRunAground(terrain, { x: 0, y: 0, draftM }), false, `${draftM} m of draft runs aground at the quay`);
  }
  // And a hull that declares no draft is never refused, so an unknown hull behaves as it always did.
  const island = islandOf(terrain);
  const { x, y } = shoreOf(terrain, island);
  assert.equal(wouldRunAground(terrain, { x, y, draftM: 0 }), false, "a hull with no draft was refused");
});

test("S339: a sea with no terrain refuses nobody", () => {
  // The rule is additive (S340): with no geography to ask, every hull sails as she always did. This is
  // what keeps the solo mode and every old test on the water.
  for (const terrain of [null, undefined, {}, { islands: [] }, { islands: "nonsense" }]) {
    assert.equal(wouldRunAground(terrain, { x: 5000, y: 5000, draftM: 5.1 }), false);
  }
  assert.equal(terrainFor(null), null);
  assert.equal(terrainFor({ seed: 7 })?.seed, 7, "a bare world cannot build its own terrain");
});

/* ------------------------------------------------------------ the gate in the physics (S339) */

test("S339: the shallow water is a wall — the hull stays put and keeps her heading", () => {
  const terrain = seaOf(1234);
  const island = islandOf(terrain);
  const bearing = 0.6;
  const shore = shoreRadiusAt(island, bearing);

  // Stand a deep hull out in her shelf, pointing straight AT the island, making way. The heading is
  // the bearing plus a half turn: the bearing runs outward from the island's middle. She starts far
  // enough out that she has real water to cross before the wall, or "she did not move" would prove
  // nothing.
  const deep = 5.1;
  let at = null;
  for (let step = 1; step <= 400; step += 1) {
    const distance = shore + (step / 400) * (shelfMOf(island) * 0.8);
    const x = island.x + Math.cos(bearing) * distance;
    const y = island.y + Math.sin(bearing) * distance;
    // Twenty metres of water under her keel: room to sail, and a wall still ahead.
    if (depthAt(terrain, x, y) > 20) { at = { x, y }; break; }
  }
  assert.ok(at, "no water outside the sand is deep enough to start from");

  const towardIsland = bearing + Math.PI;
  const hull = { x: at.x, y: at.y, heading: towardIsland, currentSpeedKn: 6, speedKn: 6, draftM: deep };
  const input = { throttle: 1, wind: null, terrain };
  const reached = (hullAt) => Math.hypot(hullAt.x - island.x, hullAt.y - island.y);

  // Sail at the shore for a long while, remembering how close she ever got. The hull must never end
  // up on the sand, and the wall has to actually stop her: reaching the island's middle would mean
  // the gate did nothing.
  let current = hull;
  let closest = reached(hull);
  for (let tick = 0; tick < 600; tick += 1) {
    current = stepHull(current, input, 0.1);
    assert.equal(
      wouldRunAground(terrain, current),
      false,
      `tick ${tick}: the hull ran aground at ${current.x.toFixed(0)},${current.y.toFixed(0)}`,
    );
    closest = Math.min(closest, reached(current));
  }
  assert.ok(
    closest > shore,
    `the hull sailed ${(shore - closest).toFixed(1)} m past the waterline: the wall did not stop her`,
  );
  assert.ok(closest < reached(hull) - 20, "the hull never made any way toward the shore at all");

  // And the wall is the DEPTH, not the coast: in the same water, from the same place, a small hull is
  // allowed further in than a deep one, and a hull with no draft at all is allowed furthest. Measured
  // by how close each one gets to the island's middle.
  const sail = (draftM) => {
    let stepping = { ...hull, draftM };
    let near = reached(stepping);
    for (let tick = 0; tick < 600; tick += 1) {
      stepping = stepHull(stepping, input, 0.1);
      near = Math.min(near, reached(stepping));
    }
    return near;
  };
  const deepNear = sail(5.1);
  const smallNear = sail(1.6);
  const freeNear = sail(0);
  assert.ok(
    smallNear < deepNear,
    `a 1.6 m hull was refused as much water as a 5.1 m one (${smallNear.toFixed(1)} vs ${deepNear.toFixed(1)})`,
  );
  assert.ok(
    freeNear < smallNear,
    `a hull with no draft was refused water (${freeNear.toFixed(1)} vs ${smallNear.toFixed(1)})`,
  );
});

test("S339: a hull already aground may still move away", () => {
  // A save from before the rule, or a hull that spawned in a shoal, must not be trapped: the wall
  // only refuses the water ahead of a hull that is afloat, never a hull the shore has already got.
  const terrain = seaOf(1234);
  const island = islandOf(terrain);
  const bearing = 0.6;
  const shore = shoreRadiusAt(island, bearing);
  const at = (distance) => ({
    x: island.x + Math.cos(bearing) * distance,
    y: island.y + Math.sin(bearing) * distance,
  });

  const aground = { ...at(shore + 2), heading: bearing + Math.PI, currentSpeedKn: 5, speedKn: 5, draftM: 5.1 };
  assert.equal(wouldRunAground(terrain, aground), true, "the fixture is not aground at all");

  // Pointing out to sea, she sails out: that is the escape a trapped hull needs.
  const outward = { ...aground, heading: bearing };
  const away = stepHull(outward, { throttle: 1, wind: null, terrain }, 0.1);
  assert.ok(
    Math.hypot(away.x - island.x, away.y - island.y) > Math.hypot(outward.x - island.x, outward.y - island.y),
    "a hull aground could not sail back out",
  );

  // And even pointing inland she is not frozen: the gate only stops a hull that would be the FIRST to
  // go aground, never one that already is. Without this, a hull inside a shoal could never move again.
  const inland = { ...aground, heading: bearing + Math.PI };
  const deeper = stepHull(inland, { throttle: 1, wind: null, terrain }, 0.1);
  assert.ok(
    Math.hypot(deeper.x - island.x, deeper.y - island.y) < Math.hypot(inland.x - island.x, inland.y - island.y),
    "a hull aground was frozen by the gate: it cannot even be moved",
  );
});

test("S339: the gate does not touch a hull with no terrain in front of it", () => {
  // The rule is additive: no terrain means the same numbers the game produced before (S340/S345).
  const hull = { x: 0, y: 0, heading: 0, currentSpeedKn: 6, speedKn: 6, draftM: 5.1 };
  const withTerrain = stepHull(hull, { throttle: 1, wind: null }, 10);
  const withEmpty = stepHull(hull, { throttle: 1, wind: null, terrain: null }, 10);
  assert.deepEqual(withEmpty, withTerrain);
  // And the world's own border still clamps: the two rules live side by side.
  const atEdge = { x: WORLD.radiusM - 10, y: 0, heading: 0, currentSpeedKn: 20, speedKn: 20, draftM: 1.6 };
  const clamped = stepHull(atEdge, { throttle: 1, wind: null, terrain: seaOf(1234) }, 10);
  assert.ok(Math.hypot(clamped.x, clamped.y) <= WORLD.radiusM, "the border clamp was lost");
});

/* ------------------------------------------------------------ the rule reaches the world (S339) */

test("S340: the world's own hulls carry a draft, or the rule has nothing to read", () => {
  // The gate is only as good as the number it compares. `createWorld` builds the captain from an
  // explicit field list and `hullSpec` whitelists identity and load — never the draft — so this is
  // exactly the seam where the rule could be silently dead.
  const captain = { id: "cap", hullId: "gran-galeon", draftM: 4.8, speedKn: 6 };
  const world = createWorld(1234, captain, 1000, { v: 1, captainId: "cap", ships: [captain] });
  assert.equal(world.ship.draftM, 4.8, "the captain lost her draft on the way into the sea");
  // A hull restored from an old save carries no fleet draft: her catalogue's reference answers.
  assert.equal(draftForHull(world.ship), 4.8);
  assert.equal(draftForHull({ hullId: "gran-galeon" }), hullById("gran-galeon").draftRefM);
  // And the sea she sails is a real coast, built from her own seed (S337).
  assert.equal(terrainOf(world)?.seed, 1234, "the world has no terrain to ask");
  assert.equal(terrainOf(world), terrainOf(world), "the terrain is rebuilt on every tick");
});

test("S339: a captain sailing at an island is stopped by the shore, in the world's own tick", () => {
  // The whole point of the rule, measured end to end: seed a world, put the captain in the water off
  // an island's shore with her bow toward it, and run the world's tick. She must never end a tick on
  // the sand, and she must actually be stopped by it rather than by anything else.
  const seed = 1234;
  const terrain = terrainOf({ seed });
  const island = islandOf(terrain);
  const bearing = 0.6;
  const shore = shoreRadiusAt(island, bearing);
  const shelfM = shelfMOf(island);

  // Far enough out to have real water to cross, pointing straight at the island.
  let start = null;
  for (let step = 1; step <= 400; step += 1) {
    const distance = shore + (step / 400) * shelfM;
    const x = island.x + Math.cos(bearing) * distance;
    const y = island.y + Math.sin(bearing) * distance;
    if (depthAt(terrain, x, y) > 20) { start = { x, y }; break; }
  }
  assert.ok(start, "no water deep enough to start from");

  const captain = {
    id: "cap",
    hullId: "gran-buque-real",
    draftM: 5.0,
    speedKn: 8,
    x: start.x,
    y: start.y,
    heading: bearing + Math.PI,
    currentSpeedKn: 0,
  };
  let world = createWorld(seed, captain, 1000, { v: 1, captainId: "cap", ships: [captain] });
  world = { ...world, ship: { ...world.ship, x: start.x, y: start.y, heading: bearing + Math.PI } };

  let closest = Math.hypot(world.ship.x - island.x, world.ship.y - island.y);
  for (let tick = 0; tick < 400; tick += 1) {
    world = updateWorld(world, { throttle: 1 }, 0.1);
    assert.equal(
      wouldRunAground(terrain, world.ship),
      false,
      `tick ${tick}: the captain ran aground at ${world.ship.x.toFixed(0)},${world.ship.y.toFixed(0)}`,
    );
    closest = Math.min(closest, Math.hypot(world.ship.x - island.x, world.ship.y - island.y));
  }
  assert.ok(closest > shore, `the captain sailed ${(shore - closest).toFixed(1)} m past the waterline`);
  assert.ok(closest < Math.hypot(start.x - island.x, start.y - island.y) - 20, "the captain never made way at all");
});
