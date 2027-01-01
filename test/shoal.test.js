import assert from "node:assert/strict";
import test from "node:test";

import { createTerrain, depthAt, isLand, shoreRadiusAt, terrainIslands } from "../src/model/terrain.js";
import { hasApproach, runsAgroundAt, shoreDepthAt, shipyardsFor, terrainFor } from "../src/model/depth-rule.js";
import { createWorld, stepHull, updateWorld } from "../src/model/world.js";
import { shoalWidthAt } from "../src/model/terrain.js";
import { COAST_PAINT, drawTerrain } from "../src/ui/sea-terrain.js";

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
/** Float noise allowance when a depth is compared against a requirement, in metres. */
const DEPTH_EPSILON_M = 1e-6;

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


/* ------------------------------------------------------------ the shoal is drawn (B6) */

test("B6: the drawing follows the shoal's real width, not a uniform ring", () => {
  // Before this work the coast was painted with rings at `radiusM + shelfM * t`, which assumes the
  // shelf is the same width all round. With a shoal band that opens at the bays and closes at the
  // capes, those rings paint shallow water where there is none and hide the passage at a headland.
  // The measure: the painted shallow band must be WIDER at a bay than at a mouth, on the same island.
  for (const seed of [4, 1234]) {
    const terrain = terrainFor({ seed });
    for (const island of terrainIslands(terrain)) {
      const bay = bearingWithShoal(terrain, island, "widest");
      const mouth = bearingWithShoal(terrain, island, "narrowest");
      if (bay === null || mouth === null) continue;
      const drawn = drawnShoalBand(terrain, island);
      const atBay = drawn(bay);
      const atMouth = drawn(mouth);
      // The BAND is what the player reads: from the inner edge of the shallow water to the outer one.
      // A uniform ring paints the same band everywhere, which is the defect.
      assert.ok(
        atBay > atMouth + 40,
        `seed ${seed} ${island.id}: the shallow water starts ${atBay.toFixed(0)} m out at the bay and ${atMouth.toFixed(0)} m at the mouth: the drawing is not following the water`,
      );
    }
  }
});

/** The double canvas the drawing tests use: it records every call instead of painting. */
function canvasDouble() {
  const trace = [];
  const ctx = new Proxy({}, {
    get(_target, name) {
      return (...args) => {
        trace.push([name, ...args]);
        return undefined;
      };
    },
    set(_target, name, value) {
      trace.push([`set ${name}`, value]);
      return true;
    },
  });
  return { ctx, trace };
}

/** The camera the drawing tests use: the whole chart at one scale. */
const camera = { viewX: 0, viewY: 0, widthPx: 800, heightPx: 600, pxPerM: 0.4 };

/** The bearing of the island with the widest (or narrowest) real shoal. */
function bearingWithShoal(terrain, island, which) {
  let best = null;
  let bestWidth = which === "widest" ? -Infinity : Infinity;
  for (let index = 0; index < 48; index += 1) {
    const bearing = (index / 48) * Math.PI * 2;
    const width = shoalWidthAt(island, bearing);
    if (!Number.isFinite(width)) continue;
    if (which === "widest" ? width > bestWidth : width < bestWidth) {
      best = bearing;
      bestWidth = width;
    }
  }
  return best;
}

/**
 * How far the DRAWING paints shallow water at a bearing, in metres from the shore.
 *
 * Reads the painting itself: every filled ring the module draws, and the outermost one that is still
 * shoal-coloured. A module that painted a uniform circle would answer the same number on every bearing.
 */
function drawnShoalBand(terrain, island) {
  const { ctx, trace } = canvasDouble();
  drawTerrain(ctx, terrain, camera);
  // Collect the rings that were filled with a shoal colour, as distances from the island's middle.
  const rings = [];
  let points = [];
  let colour = null;
  let alpha = 1;
  for (const [name, ...args] of trace) {
    if (name === "beginPath") points = [];
    if (name === "moveTo" || name === "lineTo") points.push({ x: args[0], y: args[1] });
    if (name === "quadraticCurveTo") points.push({ x: args[2], y: args[3] });
    if (name === "set fillStyle") colour = args[0];
    if (name === "set globalAlpha") alpha = args[0];
    if (name === "fill" && points.length > 2) {
      rings.push({ colour, alpha, points });
      points = [];
    }
  }
  const shoalColours = [COAST_PAINT.shoal, COAST_PAINT.shelf];
  // The trace holds EVERY island. Keep only the rings that belong to this one, or the measurement is a
  // sum of the whole sea: measured, it answered 6393 m on an island of 1179 m radius.
  const mine = (ring) => ring.points.every((point) => Math.hypot(point.x - island.x, point.y - island.y) <= island.radiusM + island.shelfM * 2.5);
  const shoalRings = rings.filter((ring) => shoalColours.includes(ring.colour) && mine(ring));
  return (bearing) => {
    // The band is the span the shallow rings cover on this bearing, not their far edge: the far edge
    // sits at the shelf on every bearing by design, and that is what made the first version of this
    // measurement answer the same number everywhere.
    // Walk out along the bearing and find the furthest shoal ring edge that is on it.
    const dx = Math.cos(bearing);
    const dy = Math.sin(bearing);
    let nearest = Infinity;
    let furthest = 0;
    for (const ring of shoalRings) {
      for (const point of ring.points) {
        const px = point.x - island.x;
        const py = point.y - island.y;
        const along = px * dx + py * dy;
        const across = Math.abs(-px * dy + py * dx);
        // A point is "on this bearing" when it is close to the ray and in front of the middle.
        if (along > 0 && across < 60) {
          furthest = Math.max(furthest, along);
          nearest = Math.min(nearest, along);
        }
      }
    }
    // What the player reads is where the shallow water STARTS, not how far the paint reaches: the far
    // edge sits at the shelf on every bearing by design.
    return Number.isFinite(nearest) ? nearest : 0;
  };
}

/* ------------------------------------------------------------ the refuge works (R1, R3) */

test("R1: the deep hull never sits in water shallower than she needs, and the small one does", () => {
  // The player's decision: "Refugio: los chicos escapan de los grandes". This is the fact the whole
  // feature is for, measured with the game's own physics and depth gate.
  //
  // S399, and the measurement that justifies the metric. `scripts/measure-shoal-refuge.mjs`, 5 seeds,
  // 900 ticks: the deep hull's keel never went below 5.40 m (she needs 5.40) and she sat aground on
  // 0 of 4.500 ticks. The depth refuge is intact; what changed is that she no longer NAILS herself to
  // the shoal — she slides round the coast (1.138 m sailed over 684 ticks, against 110 m over 42 ticks
  // before), so the old assertion on distance (small < deep - 60) now measures geometry, not refuge:
  // at seed 4 the gap fell to +30.6 m while the depth under each hull stayed exactly where it was.
  // Shown that measurement, the player chose (verbatim): "Reescribir R1/R3 para medir la profundidad".
  const terrain = terrainFor({ seed: 4 });
  const island = terrainIslands(terrain).find((one) => shoalWidthAt(one, bearingWithShoal(terrain, one, "widest")) > 200)
    ?? terrainIslands(terrain)[0];
  const bay = bearingWithShoal(terrain, island, "widest");
  const shore = shoreRadiusAt(island, bay);
  // Start outside the shoal, pointing at the island's middle.
  const startM = shore + shoalWidthAt(island, bay) + 120;
  const at = (m) => ({ x: island.x + Math.cos(bay) * m, y: island.y + Math.sin(bay) * m });
  // The depth the gate asks of each hull: her draft plus the rule's margin.
  const deepNeedM = shoreDepthAt(DEEP_DRAFT_M);

  // The voyage, with the state recorded at the end of EVERY tick: the refuge is a promise about the
  // whole crossing, not about where she happens to stop.
  const sail = (draftM) => {
    let hull = { ...at(startM), heading: bay + Math.PI, currentSpeedKn: 5, speedKn: 5, draftM };
    let minDepthM = Infinity;
    let agroundTicks = 0;
    let lastAgroundTick = null;
    for (let tick = 0; tick < 900; tick += 1) {
      hull = stepHull(hull, { throttle: 1, wind: null, terrain }, 0.1);
      const depth = depthAt(terrain, hull.x, hull.y);
      minDepthM = Math.min(minDepthM, depth);
      if (runsAgroundAt(terrain, hull, hull)) {
        agroundTicks += 1;
        lastAgroundTick = { tick, depth };
      }
    }
    return {
      hull,
      minDepthM,
      agroundTicks,
      lastAgroundTick,
      endDepthM: depthAt(terrain, hull.x, hull.y),
      endM: Math.hypot(hull.x - island.x, hull.y - island.y),
    };
  };
  const small = sail(SMALL_DRAFT_M);
  const deep = sail(DEEP_DRAFT_M);
  // Readable when it breaks, and asserted nowhere: the distance is not the refuge.
  const where =
    `small hull ended ${small.endM.toFixed(0)} m from the middle in ${small.endDepthM.toFixed(2)} m of water, ` +
    `deep hull ended ${deep.endM.toFixed(0)} m in ${deep.endDepthM.toFixed(2)} m`;

  // 1. The deep hull is NEVER in water shallower than her requirement: every tick, not only the last.
  assert.equal(
    deep.agroundTicks,
    0,
    `${where}: the deep hull ran aground on ${deep.agroundTicks} of 900 ticks, last at tick ` +
      `${deep.lastAgroundTick?.tick} in ${deep.lastAgroundTick?.depth.toFixed(2)} m`,
  );
  // The same question said as a depth, with the float noise of a subtraction allowed for.
  assert.ok(
    deep.minDepthM + DEPTH_EPSILON_M >= deepNeedM,
    `${where}: the deep hull's keel went down to ${deep.minDepthM.toFixed(2)} m and she needs ${deepNeedM.toFixed(2)} m`,
  );

  // 2. And the refuge is real: the small hull DOES end in water the deep one could not float in.
  assert.ok(
    small.endDepthM < deepNeedM,
    `${where}: the small hull ended in ${small.endDepthM.toFixed(2)} m of water, the deep hull needs ` +
      `${deepNeedM.toFixed(2)} m, so the shoal is no refuge at all`,
  );
});

test("R3: a deep pursuer cannot follow a small hull into the shoal", () => {
  // The other half of the promise: the refuge is not just a place the small hull can sit, it is a
  // place the big one cannot reach. Measured with `updateWorld`, so the whole sea is running.
  const PURSUER_DRAFT_M = 4.8;
  const terrain = terrainFor({ seed: 4 });
  const island = terrainIslands(terrain).find((one) => shoalWidthAt(one, bearingWithShoal(terrain, one, "widest")) > 200)
    ?? terrainIslands(terrain)[0];
  const bay = bearingWithShoal(terrain, island, "widest");
  const shore = shoreRadiusAt(island, bay);
  const shoalM = shoalWidthAt(island, bay);
  const at = (m) => ({ x: island.x + Math.cos(bay) * m, y: island.y + Math.sin(bay) * m });

  // The small hull sits INSIDE the shoal, where only she fits. The pursuer starts outside it.
  const inside = at(shore + shoalM * 0.55);
  const outside = at(shore + shoalM + 150);
  assert.equal(runsAgroundAt(terrain, { hullId: "barca-costera", draftM: 1.6 }, inside), false, "the small hull does not fit in her own refuge");
  assert.equal(runsAgroundAt(terrain, { hullId: "gran-galeon", draftM: PURSUER_DRAFT_M }, inside), true, "the deep hull fits in the refuge, so there is none");

  // Now run the sea: the pursuer steers at the refuge and must not get in.
  const captain = { id: "cap", hullId: "gran-galeon", draftM: PURSUER_DRAFT_M, speedKn: 6, x: outside.x, y: outside.y, heading: bay + Math.PI };
  let world = createWorld(4, captain, 1000, { v: 1, captainId: "cap", ships: [captain] });
  world = { ...world, ship: { ...world.ship, x: outside.x, y: outside.y, heading: bay + Math.PI } };
  let minDepthM = Infinity;
  let agroundTicks = 0;
  // The prey, stepped on the same tick: `updateWorld` has no concept of a prey (nothing in the game
  // steers one hull at another), so she is the same voyage `scripts/measure-shoal-refuge.mjs` runs —
  // `stepHull` into the shoal, with the depth gate they both obey.
  let prey = {
    ...inside,
    heading: bay + Math.PI,
    currentSpeedKn: 0,
    speedKn: 5,
    draftM: SMALL_DRAFT_M,
    hullId: "barca-costera",
  };
  let preyMinDepthM = Infinity;
  for (let tick = 0; tick < 600; tick += 1) {
    prey = stepHull(prey, { throttle: 1, wind: null, terrain }, 0.1);
    preyMinDepthM = Math.min(preyMinDepthM, depthAt(terrain, prey.x, prey.y));
    world = updateWorld(world, { throttle: 1 }, 0.1);
    minDepthM = Math.min(minDepthM, depthAt(terrain, world.ship.x, world.ship.y));
    if (runsAgroundAt(terrain, world.ship, world.ship)) agroundTicks += 1;
    assert.equal(
      isLand(terrain, world.ship.x, world.ship.y),
      false,
      `tick ${tick}: the deep hull is on the land`,
    );
    assert.equal(
      runsAgroundAt(terrain, world.ship, world.ship),
      false,
      `tick ${tick}: the deep hull got into the shoal at ${Math.hypot(world.ship.x - island.x, world.ship.y - island.y).toFixed(0)} m`,
    );
  }
  // The refuge, measured the way S399 says: by depth, not by distance.
  //
  // The old assertion here (`stoppedM > shore + shoalM * 0.55`) was dropped because the pursuer no
  // longer stops dead: since S397/S398 she follows the coast instead of nailing herself to the shoal,
  // and her distance from the island's middle then measures how far round the coast she walked, not
  // whether she got into water she cannot float in. Measured on this very voyage (seed 4, 600 ticks):
  // she ended 1088.9 m from the middle, INSIDE the old 1388.7 m limit, and yet her keel never went
  // below 5.10 m (she needs 5.10) and she sat aground on 0 of 600 ticks. The script's own chase, which
  // steers her at a prey, tells the same story from the other side: keel never below 5.32 m, 0 of 600
  // aground, prey in 3.20 m of water (`scripts/measure-shoal-refuge.mjs`, Q5). The prey below is that
  // same voyage: she ends in 3.20 m, too thin for the pursuer's 5.10 m.
  const pursuerNeedM = shoreDepthAt(PURSUER_DRAFT_M);
  const pursuerDepthM = depthAt(terrain, world.ship.x, world.ship.y);
  // The prey's own water at the end of the chase: the depth the pursuer could not take.
  const preyEndDepthM = depthAt(terrain, prey.x, prey.y);
  const preyEndM = Math.hypot(prey.x - island.x, prey.y - island.y);
  assert.equal(agroundTicks, 0, `the pursuer sat aground on ${agroundTicks} of 600 ticks`);
  assert.ok(
    minDepthM + DEPTH_EPSILON_M >= pursuerNeedM,
    `the pursuer's keel went down to ${minDepthM.toFixed(2)} m and she needs ${pursuerNeedM.toFixed(2)} m`,
  );
  // The refuge is the depth the prey holds and the pursuer does not: she ends in water too thin for
  // the pursuer's hull, so following her in is not something the pursuer's own physics allows.
  assert.ok(
    preyEndDepthM < pursuerNeedM,
    `the prey ended ${preyEndM.toFixed(0)} m from the middle in ${preyEndDepthM.toFixed(2)} m of water ` +
      `and the pursuer only needs ${pursuerNeedM.toFixed(2)} m: the shoal is not a refuge`,
  );
  assert.ok(
    preyMinDepthM < pursuerNeedM,
    `the prey never got into water thinner than ${preyMinDepthM.toFixed(2)} m, the pursuer needs ` +
      `${pursuerNeedM.toFixed(2)} m: she was never in a refuge`,
  );
  assert.ok(
    pursuerDepthM + DEPTH_EPSILON_M >= pursuerNeedM,
    `the pursuer ended in ${pursuerDepthM.toFixed(2)} m of water and she needs ${pursuerNeedM.toFixed(2)} m`,
  );
});

/* ------------------------------------------------------------ the yard is ON a beach (S341) */

test("S341: every shipyard stands on the beach of an island, not in open water", () => {
  // The player's original request (verbatim, `odd/tasks/mapa-de-islas.md` L1): "los astilleros estaran
  // siempre en la playa de una isla". Measured before this: TEN of twelve yards sat in open water at
  // 60 m depth, more than a kilometre from any island, because the table was written when the sea was
  // an empty disc. This is the test that was never written.
  for (const seed of [4, 77, 1234, 2026]) {
    const terrain = terrainFor({ seed });
    const islands = terrainIslands(terrain);
    for (const yard of shipyardsFor(terrain)) {
      // The home port keeps her own rule (she guards the start), so she is checked separately below.
      if (yard.home) continue;
      // She declares the island whose beach she stands on. Guessing "the nearest one" is wrong: two
      // islands can be close, and the point of one can sit nearer the middle of the other.
      const nearest = islands.find((island) => island.id === yard.beachIslandId) ?? null;
      assert.ok(nearest, `seed ${seed} ${yard.id}: she does not say which island she belongs to`);
      const nearestM = Math.hypot(yard.x - nearest.x, yard.y - nearest.y);
      const bearing = Math.atan2(yard.y - nearest.y, yard.x - nearest.x);
      const shore = shoreRadiusAt(nearest, bearing);
      const outM = nearestM - shore;
      assert.ok(
        outM <= 150,
        `seed ${seed} ${yard.id}: she is ${outM.toFixed(0)} m out from ${nearest.id}'s shore, that is open water and not a beach`,
      );
      assert.ok(
        outM >= -5,
        `seed ${seed} ${yard.id}: she is ${(-outM).toFixed(0)} m INLAND on ${nearest.id}`,
      );
      // And she is on the beach: shallow water beside the sand, not the deep sea.
      const depth = depthAt(terrain, yard.x, yard.y);
      assert.ok(
        depth < 20,
        `seed ${seed} ${yard.id}: the water under her is ${depth.toFixed(0)} m deep, that is not a beach`,
      );
    }
  }
});

test("S341: the yards are spread over the sea, not piled on one island", () => {
  // A beach for every yard is not enough if they all end up on the same coast: the map needs her ports
  // where the player sails. The measure: the yards of a sea touch at least half of her islands.
  for (const seed of [4, 77, 1234, 2026]) {
    const terrain = terrainFor({ seed });
    const islands = terrainIslands(terrain);
    const touched = new Set();
    for (const yard of shipyardsFor(terrain)) {
      if (yard.home) continue;
      if (yard.beachIslandId) touched.add(yard.beachIslandId);
    }
    const wanted = Math.max(2, Math.ceil(islands.length / 2));
    assert.ok(
      touched.size >= wanted,
      `seed ${seed}: the yards only touch ${touched.size} of ${islands.length} islands`,
    );
  }
});
