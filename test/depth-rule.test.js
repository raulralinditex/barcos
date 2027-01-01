import assert from "node:assert/strict";
import test from "node:test";

import { hullById } from "../src/data/naval-data.js";
import {
  DRAFT,
  draftForHull,
  draftOf,
  gateByDepth,
  runsAgroundAt,
  shoreDepthAt,
  shipyardsFor,
  strandedHull,
  terrainFor,
  wouldRunAground,
} from "../src/model/depth-rule.js";
import { SHIPYARDS } from "../src/data/naval-data.js";
import { createTerrain, depthAt, isBeach, isLand, shoreRadiusAt, terrainIslands } from "../src/model/terrain.js";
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

/**
 * A bearing where water deep enough for this draft sits close to the sand (S347).
 *
 * The shoal is a band now, so most bearings are a bay: shallow for hundreds of metres. A test that needs
 * a hull to sail OUT needs one of the mouths, where the deep water reaches the beach. Measured, never
 * guessed, because the shape comes from the seed.
 */
function bearingWithWaterNear(terrain, island, draftM, withinM = 80) {
  for (let index = 0; index < 72; index += 1) {
    const bearing = (index / 72) * Math.PI * 2;
    const shore = shoreRadiusAt(island, bearing);
    for (let d = 0; d <= withinM; d += 4) {
      const x = island.x + Math.cos(bearing) * (shore + d);
      const y = island.y + Math.sin(bearing) * (shore + d);
      if (depthAt(terrain, x, y) > draftM + 0.3) return bearing;
    }
  }
  assert.fail("this island has no mouth at all: the shoal is a closed ring");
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

  // Pointing INLAND she is refused, and that is the point: the escape has a direction. The player
  // reported the first version of this rule (verbatim): "los barcos no pueden entrar en la tierra".
  const inland = { ...aground, heading: bearing + Math.PI };
  const deeper = stepHull(inland, { throttle: 1, wind: null, terrain }, 0.1);
  assert.ok(
    Math.hypot(deeper.x - island.x, deeper.y - island.y) >= Math.hypot(inland.x - island.x, inland.y - island.y),
    "a hull aground sailed deeper inland: the gate is an open door",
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

test("S339: a hull aground may sail out, but never deeper inland", () => {
  // Reported by the player (verbatim): "los barcos no pueden entrar en la tierra". The first version of
  // this rule let a hull that was ALREADY aground move anywhere — which was the escape a trapped hull
  // needs, and also an open door: measured, a hull 20 m inland sailed 309 m further in, to the middle
  // of the island. The escape has to be a direction, not a permission.
  const terrain = seaOf(4);
  const island = islandOf(terrain);
  const shore = 0;
  // Aground in WATER, not on land: she sits in the shallows just off the sand, which is the case this
  // rule is about. A hull on land is a different problem (S342): she is lifted out, not sailed out.
  // A bearing with shallow water beside the sand AND deep water further out: a hull in the shallows
  // that can reach the sea by sailing away from the island. Both halves are measured.
  let bearing = null;
  let aground = null;
  for (let index = 0; index < 72 && !aground; index += 1) {
    const candidate = (index / 72) * Math.PI * 2;
    const shoreAt = shoreRadiusAt(island, candidate);
    const pointAt = (d) => ({
      x: island.x + Math.cos(candidate) * d,
      y: island.y + Math.sin(candidate) * d,
    });
    let shallow = null;
    for (let offset = 5; offset <= 120; offset += 5) {
      const point = pointAt(shoreAt + offset);
      const depth = depthAt(terrain, point.x, point.y);
      if (depth > 0 && wouldRunAground(terrain, { ...point, draftM: 2.3 })) { shallow = point; break; }
    }
    if (!shallow) continue;
    // ... and the sea is reachable from there.
    let deep = false;
    for (let offset = 120; offset <= 600 && !deep; offset += 10) {
      const point = pointAt(shoreAt + offset);
      if (!wouldRunAground(terrain, { ...point, draftM: 2.3 })) deep = true;
    }
    if (!deep) continue;
    bearing = candidate;
    aground = { ...shallow, heading: candidate + Math.PI, currentSpeedKn: 5, speedKn: 5, draftM: 2.3 };
  }
  assert.ok(aground, "this island has no shallows with the sea beyond them");
  assert.equal(wouldRunAground(terrain, aground), true, "the fixture is not aground at all");
  const depthBefore = depthAt(terrain, aground.x, aground.y);

  // Pointing at the island's middle, she is refused: she does not get deeper inland.
  let inland = aground;
  for (let tick = 0; tick < 100; tick += 1) {
    inland = stepHull(inland, { throttle: 1, wind: null, terrain }, 0.1);
    assert.ok(
      depthAt(terrain, inland.x, inland.y) >= depthBefore - 0.01,
      `tick ${tick}: the hull went deeper inland (${depthBefore.toFixed(1)} m to ${depthAt(terrain, inland.x, inland.y).toFixed(1)} m)`,
    );
  }

  // And pointing out to sea, she leaves: the escape still works, it just has one direction.
  let out = { ...aground, heading: bearing };
  const startDistance = Math.hypot(out.x - island.x, out.y - island.y);
  for (let tick = 0; tick < 100; tick += 1) out = stepHull(out, { throttle: 1, wind: null, terrain }, 0.1);
  assert.ok(
    Math.hypot(out.x - island.x, out.y - island.y) > startDistance + 20,
    "a hull aground could not sail back out",
  );
  assert.equal(wouldRunAground(terrain, out), false, "she sailed out and is still refused");
});

test("S339: no hull of a sea ever ends a tick on the land", () => {
  // The rule read from the outside, which is how the player reads it: whatever the sea does — drift,
  // patrol, a garrison, a squadron — no hull is on the sand at the end of a tick. Measured over three
  // seeds and two modes, because the conquest sea seeds its sails at the shipyards.
  for (const seed of [4, 77, 1234]) {
    const terrain = terrainFor({ seed });
    for (const modeId of ["batalla", "conquista"]) {
      const captain = { id: "cap", hullId: "galeon-pequeno", draftM: 2.3, speedKn: 6 };
      let world = createWorld(seed, captain, 20000, { v: 1, captainId: "cap", ships: [captain] }, modeId);
      for (let tick = 0; tick < 300; tick += 1) {
        world = updateWorld(world, { throttle: 1 }, 0.1);
        for (const encounter of world.encounters) {
          if (encounter.type !== "enemy") continue;
          assert.equal(
            isLand(terrain, encounter.x, encounter.y),
            false,
            `seed ${seed} (${modeId}) tick ${tick}: enemy ${encounter.id} is on the land at ${encounter.x.toFixed(0)},${encounter.y.toFixed(0)}`,
          );
        }
        assert.equal(
          isLand(terrain, world.ship.x, world.ship.y),
          false,
          `seed ${seed} (${modeId}) tick ${tick}: the captain is on the land`,
        );
      }
    }
  }
});

/* ------------------------------------------------------------ the shipyards stand on the beach (S341) */

test("S341: every shipyard stands on a beach with water for the deepest hull", () => {
  // The player's words: "los astilleros siempre estaran en una playa con profundidad para que cualquier
  // barco pueda entrar". A yard on the sand is a yard no hull can reach, and it is also the ROOT CAUSE
  // of the bug reported as "los barcos no pueden entrar en la tierra": her garrison was born there.
  //
  // The check is for EVERY yard, not one: a beach that works for a barca-costera and refuses a
  // gran-mercante is a yard only half the catalogue can use.
  const deepest = { hullId: "gran-mercante" };
  for (const seed of [4, 77, 1234, 2026, 31337]) {
    const terrain = terrainFor({ seed });
    const yards = shipyardsFor(terrain);
    assert.equal(yards.length, SHIPYARDS.length, `seed ${seed}: a shipyard went missing`);
    for (const yard of yards) {
      // The home port stands at the origin by design (S337: her water stays clear of islands), so the
      // beach condition is about every OTHER yard. Moving the home port is a separate decision.
      if (yard.home) continue;
      const depth = depthAt(terrain, yard.x, yard.y);
      assert.ok(
        depth > 0,
        `seed ${seed}: ${yard.id} stands on the land (${depth.toFixed(1)} m), no hull can reach her`,
      );
      // A beach is shallow water beside the sand. Two yards are deliberately NOT on one: the home port
      // stands at the origin (S337) and "cala-del-abismo" is the deep-water yard by design. What every
      // yard must guarantee is that a hull can reach her, which is the rule that matters.
      assert.ok(
        depth >= DRAFT.deepestM + DRAFT.marginM,
        `seed ${seed}: ${yard.id} has only ${depth.toFixed(1)} m, a gran-mercante draws ${DRAFT.deepestM} m`,
      );
      // And the water she offers is water: a hull of the deepest draft may float at her quay.
      assert.equal(wouldRunAground(terrain, { x: yard.x, y: yard.y, ...deepest }), false, `seed ${seed}: ${yard.id} refuses the deepest hull`);
    }
  }
});

test("S341: the yards are placed deterministically, and every one of them lands on a beach", () => {
  // Same seed, same coast, same yards: two clients must place the same quay on the same sand (S337).
  const a = shipyardsFor(terrainFor({ seed: 4 }));
  const b = shipyardsFor(terrainFor({ seed: 4 }));
  assert.deepEqual(a, b, "the same seed placed the yards in two different places");

  // The mechanism changed when the player reported the yards were still in open water: they are no
  // longer "moved only if broken", they are PLACED on a beach. What this test still guards is the part
  // that must not change — the placement is a function of the seed, and it always lands on a coast.
  const terrain = terrainFor({ seed: 4 });
  const islands = terrain.islands;
  for (const yard of a) {
    if (yard.home) continue;
    assert.ok(yard.beachIslandId, `${yard.id} was placed without saying which island she is on`);
    const island = islands.find((one) => one.id === yard.beachIslandId);
    assert.ok(island, `${yard.id} names an island this sea does not have`);
    const distance = Math.hypot(yard.x - island.x, yard.y - island.y);
    const shore = shoreRadiusAt(island, Math.atan2(yard.y - island.y, yard.x - island.x));
    assert.ok(
      distance - shore <= 150,
      `${yard.id} is ${(distance - shore).toFixed(0)} m off ${island.id}: she is not on a beach`,
    );
    // And she is on the water, not on the sand.
    assert.equal(isLand(terrain, yard.x, yard.y), false, `${yard.id} stands on dry land`);
  }

  // A different seed places them somewhere else: the beaches come from the geography, not from a table.
  const other = shipyardsFor(terrainFor({ seed: 77 }));
  assert.notDeepEqual(
    a.map((yard) => `${yard.id}:${yard.x.toFixed(0)},${yard.y.toFixed(0)}`),
    other.map((yard) => `${yard.id}:${yard.x.toFixed(0)},${yard.y.toFixed(0)}`),
    "two seeds placed the yards in the same places: they are not following the coast",
  );
});

test("S342: a save opened inside an island does not sail across the land", () => {
  // S342 promises an old save opens and its things relocate themselves. The dangerous case is a hull
  // saved where the new map has LAND: measured, a captain opened at the middle of an island spent
  // 196 ticks — 19.6 seconds of play — sailing over the island before reaching the sea, because the
  // escape for a hull aground only refuses water that is DEEPER inland, and from the top of an island
  // every direction qualifies.
  //
  // The rule that has to hold: a hull that starts on land may move, but only toward the water — never
  // over more land than she is already on.
  const terrain = seaOf(4);
  const island = islandOf(terrain);
  const captain = { id: "cap", hullId: "galeon-pequeno", draftM: 2.3, speedKn: 6 };
  const stranded = { ...captain, x: island.x, y: island.y, heading: 0 };
  assert.equal(isLand(terrain, stranded.x, stranded.y), true, "the fixture does not start on land");

  // The sea takes her in: she is lifted to the water in one step, not walked out.
  const rescued = strandedHull(terrain, stranded);
  assert.equal(
    isLand(terrain, rescued.x, rescued.y),
    false,
    "a hull found on land was left on the land",
  );
  assert.equal(wouldRunAground(terrain, rescued), false, "the water she was put in does not take her draft");
  // And she keeps her heading and her way: this is a relocation, not a new ship.
  assert.equal(rescued.heading, stranded.heading, "the relocation turned her");
  assert.equal(rescued.id, stranded.id, "the relocation gave her a new identity");

  // The whole tick agrees: a world that opens with her on the sand does not spend a single tick with
  // her over the island.
  let world = createWorld(4, captain, 20000, { v: 1, captainId: "cap", ships: [captain] });
  world = { ...world, ship: { ...world.ship, ...rescued } };
  let onLand = 0;
  for (let tick = 0; tick < 400; tick += 1) {
    world = updateWorld(world, { throttle: 1 }, 0.1);
    if (isLand(terrain, world.ship.x, world.ship.y)) onLand += 1;
  }
  assert.equal(onLand, 0, `the hull spent ${(onLand * 0.1).toFixed(1)} s sailing across the land`);
});

/* ------------------------------------------------------------ the hull slides along the beach (S397) */

/**
 * S397: a hull that reaches a beach SLIDES along it instead of stopping dead.
 *
 * The player reported (verbatim): "los barcos se encallan en la playa y se quedan parados hasta que
 * manualmente los saco, areglalo para que resvalen por la playa y no se queden parados".
 *
 * The gate used to answer a refused step with the hull's own position, so a hull pressed on the sand
 * made no distance at all. The rule now keeps the part of her course that runs ALONG the shore: the
 * component of the step perpendicular to the depth gradient. The shore itself says which way she may
 * slide — no fixed angles and no per-island tables — and the slide is never a permission to go inland.
 *
 * The fixtures below are measured from the geography, not typed by hand: seed 4 puts a beach at
 * `(-1520.26, 104.50)`, where a 2.7 m hull floats in 3.2 m of water and the step straight at the
 * island is refused. The pocket is a synthetic restinga whose shore has no water along it in either
 * tangential direction, which is the case where the hull must still stay put.
 */

/** The hull of the S397 fixtures: her draft is the number the gate compares, nothing else. */
const SLIDER = { draftM: 2.7 };

/** The measured beach of seed 4: afloat here, aground 20 m straight at the island. */
const BEACH = { from: { x: -1520.26, y: 104.5, draftM: 2.7 }, to: { x: -1540.26, y: 104.5 } };

/**
 * A synthetic sea with one restinga, so a pocket can be stated exactly.
 *
 * The real seas of this game have no pocket: measured over five seeds, every point afloat on a shore
 * has water along the shore in at least one direction. The rule still owes an answer for the closed
 * case (a cala, a corner, a sandbar), so the fixture builds the coast that has one.
 */
function restingaSea() {
  return {
    seed: 0,
    islands: [{
      id: "isla-restinga",
      x: 0,
      y: 0,
      radiusM: 80,
      shelfM: 200,
      shape: { harmonics: [{ frequency: 3, phase: -Math.PI / 2, amplitude: 0.6 }] },
    }],
  };
}

test("S397: a hull driven at a beach slides along the shore instead of stopping dead", () => {
  const terrain = createTerrain({ seed: 4 });
  const { from, to } = BEACH;
  // The fixture is what it claims: she floats where she is, and the step she wanted runs aground.
  assert.equal(runsAgroundAt(terrain, SLIDER, from), false, "the fixture does not start afloat");
  assert.equal(runsAgroundAt(terrain, SLIDER, to), true, "the fixture's step does not reach the sand");

  const gated = gateByDepth(terrain, from, to);
  const moved = Math.hypot(gated.x - from.x, gated.y - from.y);
  const wanted = Math.hypot(to.x - from.x, to.y - from.y);

  // She is NOT nailed down: the old answer was her own position, and that is the defect reported.
  assert.ok(moved > 1, `the hull stayed put on the beach (moved ${moved.toFixed(2)} m)`);
  // And what she kept is most of her way, because the slide is the step minus the part into the sand.
  assert.ok(
    moved > wanted * 0.5,
    `the slide kept only ${moved.toFixed(2)} m of a ${wanted.toFixed(0)} m step: that is a stop, not a slide`,
  );
  // She slid ALONG the shore, so she is still in water she can float in: the slide is not a way in.
  assert.equal(runsAgroundAt(terrain, SLIDER, gated), false, "the slide left her in water she cannot float in");
  // Her x or her y changed, which is the player's own way of saying "she moved".
  assert.ok(gated.x !== from.x || gated.y !== from.y, "the slide gave her back her own position");
});

test("S397: the slide never takes her deeper inland than where she was", () => {
  const terrain = createTerrain({ seed: 4 });
  const { from, to } = BEACH;
  const depthBefore = depthAt(terrain, from.x, from.y);
  const gated = gateByDepth(terrain, from, to);
  const depthAfter = depthAt(terrain, gated.x, gated.y);
  // The rule that already guarded the escape (S339) now guards the slide: sliding is not a way in.
  assert.ok(
    depthAfter >= depthBefore - 0.01,
    `the slide took her from ${depthBefore.toFixed(2)} m to ${depthAfter.toFixed(2)} m: she gained depth inland`,
  );

  // The same promise from every direction at the same beach: whatever the wanted step, the answer is
  // never deeper inland than where she floats.
  for (const [dx, dy] of [[-20, 0], [-20, 14], [-20, -14], [-14, 20], [-14, -20], [-40, 0]]) {
    const wanted = { x: from.x + dx, y: from.y + dy };
    const answer = gateByDepth(terrain, from, wanted);
    assert.ok(
      depthAt(terrain, answer.x, answer.y) >= depthBefore - 0.01,
      `a step of (${dx}, ${dy}) ended at ${depthAt(terrain, answer.x, answer.y).toFixed(2)} m, deeper than ${depthBefore.toFixed(2)} m`,
    );
  }
});

test("S397: a pocket with no water along the shore still leaves her where she is", () => {
  // A closed cala: the wanted step runs aground AND the slide along the shore runs aground too, in
  // every direction. Sliding is not a permission to enter the land, so the hull keeps her position.
  const terrain = restingaSea();
  const hull = { draftM: 1.6 };
  const from = { x: 89.53, y: 79.91, draftM: 1.6 };
  const bearing = Math.atan2(from.y, from.x);
  const to = { x: from.x - Math.cos(bearing) * 25, y: from.y - Math.sin(bearing) * 25 };

  assert.equal(runsAgroundAt(terrain, hull, from), false, "the fixture does not start afloat");
  assert.equal(runsAgroundAt(terrain, hull, to), true, "the fixture's step does not reach the sand");

  const gated = gateByDepth(terrain, from, to);
  assert.equal(gated.x, from.x, "a pocket let her slide east");
  assert.equal(gated.y, from.y, "a pocket let her slide north");
  assert.equal(runsAgroundAt(terrain, hull, gated), false, "the pocket left her on the sand");
});

test("S397: a step that does not run aground is returned unchanged", () => {
  // Open water costs the rule nothing: the slide is only asked for when the step is refused, so the
  // open sea is answered with the very same object a caller handed in.
  const terrain = createTerrain({ seed: 4 });
  const from = { draftM: 2.7, x: 0, y: 0 };
  const to = { x: 300, y: 200 };
  assert.equal(runsAgroundAt(terrain, SLIDER, to), false, "the fixture's step runs aground after all");
  const gated = gateByDepth(terrain, from, to);
  assert.equal(gated, to, "an open-water step was copied instead of returned");
  assert.deepEqual(gated, { x: 300, y: 200 });
});


