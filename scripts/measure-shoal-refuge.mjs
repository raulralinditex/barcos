/**
 * Does a deep hull still reach the refuge, now that hulls slide along the shore (S397/S398)?
 *
 * Not a test: a measurement, in the style of `scripts/measure-shoal.mjs` and the format the feature
 * document keeps (`odd/tasks/bajio-junto-a-las-islas.md`). It answers five questions with numbers and
 * no opinion, so the parent can decide whether the slide broke the refuge rule (R1, R2, R3).
 *
 * The two tests that disagree with the current working tree are `R1` and `R3` in
 * `test/shoal.test.js`. This script does not judge them: it re-runs the same voyage they run and
 * prints what the physics actually does.
 *
 * TWO DISTANCES, and the difference matters. "Distance from the island's middle" is what the R1 test
 * asserts on, but once a hull SLIDES along the shore her middle-distance changes for a geometric
 * reason (she has gone round the coast), not because she got into shallower water. So every row also
 * reports her distance from the SAND at her own bearing, which is the quantity the depth gate acts on.
 * A hull that has slid half way round the island has a smaller middle-distance and the same shore-gap.
 *
 * Usage: node scripts/measure-shoal-refuge.mjs
 */

import { runsAgroundAt, shoreDepthAt, terrainFor } from "../src/model/depth-rule.js";
import { depthAt, shoreRadiusAt, shoalWidthAt, terrainIslands } from "../src/model/terrain.js";
import { createWorld, stepHull, updateWorld } from "../src/model/world.js";

/** The shallowest hull in the catalogue: the one the shoal exists for. */
const SMALL_DRAFT_M = 1.6;
/** The deepest: the one that must NOT get in, or there is no refuge. */
const DEEP_DRAFT_M = 5.1;
/** The pursuer the R3 test uses. */
const PURSUER_DRAFT_M = 4.8;

/** The seeds the sweep walks. The first is the one R1 and R3 use. */
const SEEDS = [4, 77, 1234, 2026, 9876];
/** Where in a run the per-tick table is sampled. */
const SAMPLE_TICKS = [100, 300, 900];
/** How long one run lasts, in ticks of 0.1 s (the R1 test's 900). */
const TICKS = 900;
/** How long the pursuer chase lasts, in ticks (the R3 test's 600). */
const CHASE_TICKS = 600;
/** The fixed timestep the whole measurement uses. */
const DT = 0.1;

/** The shallowest water each hull may float in: her draft plus the rule's margin. */
const SMALL_NEED_M = shoreDepthAt(SMALL_DRAFT_M);
const DEEP_NEED_M = shoreDepthAt(DEEP_DRAFT_M);

const round = (value, digits = 1) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null);
const signed = (value) => (Number.isFinite(value) ? `${value >= 0 ? "+" : ""}${value.toFixed(1)}` : "-");

/** Everything about one hull at one instant, measured against the island she is sailing at. */
function stateOf(terrain, island, hull) {
  const distanceM = Math.hypot(hull.x - island.x, hull.y - island.y);
  const bearing = Math.atan2(hull.y - island.y, hull.x - island.x);
  const shore = shoreRadiusAt(island, bearing);
  return {
    x: hull.x,
    y: hull.y,
    distanceM,
    bearing,
    shore,
    /** Metres from the sand at her OWN bearing: the quantity the depth gate acts on. */
    shoreGapM: distanceM - shore,
    depthM: depthAt(terrain, hull.x, hull.y),
    currentSpeedKn: hull.currentSpeedKn,
    aground: runsAgroundAt(terrain, hull, hull),
  };
}

/**
 * The island and bearing the R1/R3 tests sail: the island with the widest shoal, on the bearing where
 * that shoal is widest. Copied from the test on purpose, so this measures the same voyage.
 */
function refugeOf(terrain) {
  const islands = terrainIslands(terrain);
  const island =
    islands.find((one) => shoalWidthAt(one, widestBearing(one)) > 200) ?? islands[0];
  const bay = widestBearing(island);
  return { island, bay, shore: shoreRadiusAt(island, bay), shoalM: shoalWidthAt(island, bay) };
}

/** The bearing of the island where the shoal is widest, sampled the way the test samples it. */
function widestBearing(island) {
  let best = null;
  let bestWidth = -Infinity;
  for (let index = 0; index < 48; index += 1) {
    const bearing = (index / 48) * Math.PI * 2;
    const width = shoalWidthAt(island, bearing);
    if (Number.isFinite(width) && width > bestWidth) {
      best = bearing;
      bestWidth = width;
    }
  }
  return best ?? 0;
}

/** A point at `m` metres from the island's middle, on the refuge bearing. */
function at(island, bay, m) {
  return { x: island.x + Math.cos(bay) * m, y: island.y + Math.sin(bay) * m };
}

/**
 * Sail one hull straight at the island's middle, with the game's own physics and depth gate.
 *
 * Records the state at the end of every tick. `minDepthM` and `agroundTicks` are the question R3
 * really asks: not "did she stop", but "is she in water she cannot float in".
 */
function sailAtIsland({ terrain, island, bay, startM, draftM, ticks = TICKS }) {
  const start = at(island, bay, startM);
  let hull = {
    ...start,
    heading: bay + Math.PI,
    currentSpeedKn: 5,
    speedKn: 5,
    draftM,
    hullId: draftM <= SMALL_DRAFT_M ? "barca-costera" : "gran-mercante",
  };
  const trace = [];
  let turnedRad = 0;
  let pathM = 0;
  let movingTicks = 0;
  let previous = { x: start.x, y: start.y };
  let previousBearing = Math.atan2(start.y - island.y, start.x - island.x);
  for (let tick = 0; tick < ticks; tick += 1) {
    hull = stepHull(hull, { throttle: 1, wind: null, terrain }, DT);
    const state = stateOf(terrain, island, hull);
    // How far she actually MOVED this tick. On HEAD a refused hull gave back her own position and this
    // was zero for the rest of the run; with the slide it is the coast she walked instead of stopped at.
    const stepM = Math.hypot(hull.x - previous.x, hull.y - previous.y);
    pathM += stepM;
    if (stepM > 0.01) movingTicks += 1;
    previous = { x: hull.x, y: hull.y };
    // The turn she took about the island this tick, unwrapped. A slide shows up here as a hull going
    // round the coast instead of stopping at it; summed, it says how much of the coast she walked.
    turnedRad += Math.atan2(
      Math.sin(state.bearing - previousBearing),
      Math.cos(state.bearing - previousBearing),
    );
    previousBearing = state.bearing;
    trace.push({ tick: tick + 1, turnedRad, pathM, ...state });
  }
  const last = trace[trace.length - 1];
  const minDepth = Math.min(...trace.map((one) => one.depthM));
  return {
    startM,
    trace,
    end: last,
    minDepthM: minDepth,
    minShoreGapM: Math.min(...trace.map((one) => one.shoreGapM)),
    agroundTicks: trace.filter((one) => one.aground).length,
    pathM,
    movingTicks,
    /** Total turn about the island, in radians: 2*pi is one full walk round the coast. */
    turnedRad,
  };
}

/** One run, flattened into the shape the table and the JSON want. */
function summarise(run) {
  return {
    endM: round(run.end.distanceM),
    endShoreGapM: round(run.end.shoreGapM),
    endBearing: round(run.end.bearing, 3),
    endDepthM: round(run.end.depthM, 2),
    endSpeedKn: round(run.end.currentSpeedKn, 2),
    minDepthM: round(run.minDepthM, 2),
    minShoreGapM: round(run.minShoreGapM),
    agroundTicks: run.agroundTicks,
    pathM: round(run.pathM),
    movingTicks: run.movingTicks,
    turnedRad: round(run.turnedRad, 3),
    circles: round(Math.abs(run.turnedRad) / (Math.PI * 2), 2),
  };
}

/* ------------------------------------------------------------------ the runs */

const report = {
  smallDraftM: SMALL_DRAFT_M,
  deepDraftM: DEEP_DRAFT_M,
  smallNeedM: round(SMALL_NEED_M, 2),
  deepNeedM: round(DEEP_NEED_M, 2),
  seeds: {},
};

for (const seed of SEEDS) {
  const terrain = terrainFor({ seed });
  const { island, bay, shore, shoalM } = refugeOf(terrain);
  // The R1 start: outside the shoal, pointing at the island's middle.
  const startM = shore + shoalM + 120;

  const small = sailAtIsland({ terrain, island, bay, startM, draftM: SMALL_DRAFT_M });
  const deep = sailAtIsland({ terrain, island, bay, startM, draftM: DEEP_DRAFT_M });

  report.seeds[seed] = {
    island: island.id,
    bearing: round(bay, 3),
    shoreM: round(shore),
    shoalM: round(shoalM),
    startM: round(startM),
    small: summarise(small),
    deep: summarise(deep),
    /** The gap in the metric R1 asserts on. */
    gapMiddleM: round(deep.end.distanceM - small.end.distanceM),
    /** The gap in the metric the depth gate acts on. */
    gapShoreM: round(deep.end.shoreGapM - small.end.shoreGapM),
    /** The depth under each hull at the end, and the difference between them. */
    endDepthDifferenceM: round(small.end.depthM - deep.end.depthM, 2),
    samples: SAMPLE_TICKS.map((tick) => {
      const s = small.trace[tick - 1];
      const d = deep.trace[tick - 1];
      return {
        tick,
        small: {
          distanceM: round(s.distanceM),
          shoreGapM: round(s.shoreGapM),
          depthM: round(s.depthM, 2),
          currentSpeedKn: round(s.currentSpeedKn, 2),
        },
        deep: {
          distanceM: round(d.distanceM),
          shoreGapM: round(d.shoreGapM),
          depthM: round(d.depthM, 2),
          currentSpeedKn: round(d.currentSpeedKn, 2),
        },
      };
    }),
  };
}

/* ------------------------------------------------------------------ the pursuer chase */

/**
 * A deep pursuer chasing a small hull that is heading into the shoal, with the REAL sea running.
 *
 * `updateWorld` steps `world.ship` and the whole world around her (wind, oars, escorts, encounters),
 * but it has no concept of a prey: nothing in the game steers one hull at another. So the prey is
 * stepped with `stepHull` on the same tick, and the pursuer's helm is the only thing this script
 * decides: `turn` toward the prey's bearing, clamped to the helm's -1..1. Both hulls obey the same
 * depth gate, because the gate lives in the physics they share.
 *
 * The limitation is stated plainly in the output: the pursuer runs in the real sea, the prey does not.
 */
function chase(seed) {
  const terrain = terrainFor({ seed });
  const { island, bay, shore, shoalM } = refugeOf(terrain);
  // The prey sits INSIDE the shoal, where only she fits (the R3 fixture).
  const preyStart = at(island, bay, shore + shoalM * 0.55);
  const pursuerStart = at(island, bay, shore + shoalM + 150);
  const preyStartState = stateOf(terrain, island, preyStart);

  const captain = {
    id: "pursuer",
    hullId: "gran-galeon",
    draftM: PURSUER_DRAFT_M,
    speedKn: 6,
    x: pursuerStart.x,
    y: pursuerStart.y,
    heading: bay + Math.PI,
  };
  let world = createWorld(seed, captain, 1000, { v: 1, captainId: "pursuer", ships: [captain] });
  world = {
    ...world,
    ship: { ...world.ship, x: pursuerStart.x, y: pursuerStart.y, heading: bay + Math.PI },
  };

  let prey = {
    ...preyStart,
    heading: bay + Math.PI,
    currentSpeedKn: 0,
    speedKn: 5,
    draftM: SMALL_DRAFT_M,
    hullId: "barca-costera",
  };

  const trace = [];
  for (let tick = 0; tick < CHASE_TICKS; tick += 1) {
    // The prey runs for the island's middle: into the shoal, which is where a refuge is used.
    prey = stepHull(prey, { throttle: 1, wind: null, terrain }, DT);
    // The pursuer's helm: the shortest turn toward the prey, as a share of her rudder rate.
    const want = Math.atan2(prey.y - world.ship.y, prey.x - world.ship.x);
    const delta = Math.atan2(Math.sin(want - world.ship.heading), Math.cos(want - world.ship.heading));
    const turn = Math.max(-1, Math.min(1, delta / (1 * 0.9 * DT)));
    world = updateWorld(world, { throttle: 1, turn }, DT);

    const pursuer = stateOf(terrain, island, world.ship);
    const preyState = stateOf(terrain, island, prey);
    trace.push({
      tick: tick + 1,
      distanceM: Math.hypot(prey.x - world.ship.x, prey.y - world.ship.y),
      pursuer,
      prey: preyState,
      /** Would the pursuer be refused this water? That is "inside the refuge", not "nearer the middle". */
      pursuerInRefusedWater: pursuer.aground,
    });
  }

  const closest = trace.reduce((best, one) => (one.distanceM < best.distanceM ? one : best), trace[0]);
  const last = trace[trace.length - 1];
  return {
    preyStart: preyStartState,
    pursuerStart: stateOf(terrain, island, pursuerStart),
    closest,
    last,
    pursuerAgroundTicks: trace.filter((one) => one.pursuer.aground).length,
    preyAgroundTicks: trace.filter((one) => one.prey.aground).length,
    pursuerMinDepthM: Math.min(...trace.map((one) => one.pursuer.depthM)),
    pursuerMinShoreGapM: Math.min(...trace.map((one) => one.pursuer.shoreGapM)),
    /** Did the pursuer ever sit in water shallower than her own need, i.e. inside the refuge? */
    pursuerEnteredRefusedWater: trace.some((one) => one.pursuerInRefusedWater),
    /** Did she ever reach the prey's own shore-gap, or deeper in? */
    pursuerReachedPreyGap: trace.some((one) => one.pursuer.shoreGapM <= preyStartState.shoreGapM),
    minDistanceM: closest.distanceM,
  };
}

const chaseSeed = SEEDS[0];
const chaseResult = chase(chaseSeed);
report.chase = {
  seed: chaseSeed,
  ticks: CHASE_TICKS,
  pursuer: `gran-galeon ${PURSUER_DRAFT_M} m, stepped by updateWorld`,
  prey: `barca-costera ${SMALL_DRAFT_M} m, stepped by stepHull`,
  limitation:
    "updateWorld has no prey: the pursuer runs in the real sea, the prey is stepped with stepHull on the same tick",
  preyStartM: round(chaseResult.preyStart.distanceM),
  preyStartShoreGapM: round(chaseResult.preyStart.shoreGapM),
  preyStartDepthM: round(chaseResult.preyStart.depthM, 2),
  pursuerStartM: round(chaseResult.pursuerStart.distanceM),
  pursuerStartShoreGapM: round(chaseResult.pursuerStart.shoreGapM),
  closest: {
    tick: chaseResult.closest.tick,
    distanceM: round(chaseResult.closest.distanceM),
    pursuerM: round(chaseResult.closest.pursuer.distanceM),
    pursuerShoreGapM: round(chaseResult.closest.pursuer.shoreGapM),
    pursuerDepthM: round(chaseResult.closest.pursuer.depthM, 2),
    pursuerSpeedKn: round(chaseResult.closest.pursuer.currentSpeedKn, 2),
    preyM: round(chaseResult.closest.prey.distanceM),
    preyShoreGapM: round(chaseResult.closest.prey.shoreGapM),
    preyDepthM: round(chaseResult.closest.prey.depthM, 2),
  },
  end: {
    distanceM: round(chaseResult.last.distanceM),
    pursuerM: round(chaseResult.last.pursuer.distanceM),
    pursuerShoreGapM: round(chaseResult.last.pursuer.shoreGapM),
    pursuerDepthM: round(chaseResult.last.pursuer.depthM, 2),
    pursuerSpeedKn: round(chaseResult.last.pursuer.currentSpeedKn, 2),
    preyM: round(chaseResult.last.prey.distanceM),
    preyShoreGapM: round(chaseResult.last.prey.shoreGapM),
    preyDepthM: round(chaseResult.last.prey.depthM, 2),
  },
  pursuerMinDepthM: round(chaseResult.pursuerMinDepthM, 2),
  pursuerMinShoreGapM: round(chaseResult.pursuerMinShoreGapM),
  pursuerAgroundTicks: chaseResult.pursuerAgroundTicks,
  preyAgroundTicks: chaseResult.preyAgroundTicks,
  pursuerEnteredRefusedWater: chaseResult.pursuerEnteredRefusedWater,
  pursuerReachedPreyGap: chaseResult.pursuerReachedPreyGap,
};

/* ------------------------------------------------------------------ the table */

const pad = (value, width) => String(value ?? "-").padStart(width);

console.log("=== the refuge, measured with the working tree (S397 + S398) ===");
console.log("");
console.log(
  `small = barca-costera ${SMALL_DRAFT_M} m (needs ${round(SMALL_NEED_M, 2)} m), ` +
    `deep = gran-mercante ${DEEP_DRAFT_M} m (needs ${round(DEEP_NEED_M, 2)} m), ` +
    `${TICKS} ticks of ${DT} s, both steering at the island's middle with stepHull`,
);
console.log("");

const first = report.seeds[SEEDS[0]];
console.log("--- Q1/Q2/Q3: the run at seed 4 (the R1 voyage) ---");
console.log(
  `island ${first.island}, bearing ${first.bearing} rad, shore ${first.shoreM} m, ` +
    `shoal ${first.shoalM} m wide, start ${first.startM} m from the middle`,
);
console.log("  (m = metres from the island's middle, gap = metres from the sand at her own bearing)");
console.log("");
console.log(
  `${pad("tick", 6)} | ${pad("small m", 8)} ${pad("gap", 7)} ${pad("depth", 7)} ${pad("kn", 6)} | ` +
    `${pad("deep m", 8)} ${pad("gap", 7)} ${pad("depth", 7)} ${pad("kn", 6)}`,
);
for (const sample of first.samples) {
  console.log(
    `${pad(sample.tick, 6)} | ${pad(sample.small.distanceM, 8)} ${pad(sample.small.shoreGapM, 7)} ` +
      `${pad(sample.small.depthM, 7)} ${pad(sample.small.currentSpeedKn, 6)} | ` +
      `${pad(sample.deep.distanceM, 8)} ${pad(sample.deep.shoreGapM, 7)} ` +
      `${pad(sample.deep.depthM, 7)} ${pad(sample.deep.currentSpeedKn, 6)}`,
  );
}
console.log(
  `${pad("end", 6)} | ${pad(first.small.endM, 8)} ${pad(first.small.endShoreGapM, 7)} ` +
    `${pad(first.small.endDepthM, 7)} ${pad(first.small.endSpeedKn, 6)} | ` +
    `${pad(first.deep.endM, 8)} ${pad(first.deep.endShoreGapM, 7)} ` +
    `${pad(first.deep.endDepthM, 7)} ${pad(first.deep.endSpeedKn, 6)}`,
);
console.log(
  `turn about the island over the run: small ${first.small.turnedRad} rad (${first.small.circles} circles), ` +
    `deep ${first.deep.turnedRad} rad (${first.deep.circles} circles) ` +
    "- a slide shows up here: the hull walks round the coast instead of stopping at it",
);
console.log(
  `distance actually sailed: small ${first.small.pathM} m over ${first.small.movingTicks} of ${TICKS} ticks, ` +
    `deep ${first.deep.pathM} m over ${first.deep.movingTicks} of ${TICKS} ticks`,
);
console.log("");

console.log("--- Q4: the same voyage over the seeds ---");
console.log(
  `${pad("seed", 6)} ${pad("island", 8)} ${pad("small end", 10)} ${pad("deep end", 10)} ${pad("gapMid", 8)} ` +
    `${pad("small gap", 10)} ${pad("deep gap", 9)} ${pad("gapShore", 9)} ` +
    `${pad("deep min", 9)} ${pad("aground", 9)} ${pad("sailed m", 9)} ${pad("circles", 12)}`,
);
for (const seed of SEEDS) {
  const row = report.seeds[seed];
  console.log(
    `${pad(seed, 6)} ${pad(row.island, 8)} ${pad(row.small.endM, 10)} ${pad(row.deep.endM, 10)} ${pad(signed(row.gapMiddleM), 8)} ` +
      `${pad(row.small.endShoreGapM, 10)} ${pad(row.deep.endShoreGapM, 9)} ${pad(signed(row.gapShoreM), 9)} ` +
      `${pad(row.deep.minDepthM, 9)} ${pad(`${row.deep.agroundTicks}/${TICKS}`, 9)} ` +
      `${pad(row.deep.pathM, 9)} ${pad(`${row.small.circles}/${row.deep.circles}`, 12)}`,
  );
}
console.log("");

console.log(`--- Q5: a deep pursuer chasing a small hull into the shoal (seed ${chaseSeed}, ${CHASE_TICKS} ticks) ---`);
console.log(
  `prey starts ${report.chase.preyStartM} m from the middle (${report.chase.preyStartShoreGapM} m off the sand, ` +
    `${report.chase.preyStartDepthM} m of water); pursuer starts ${report.chase.pursuerStartM} m ` +
    `(${report.chase.pursuerStartShoreGapM} m off the sand)`,
);
console.log(`note: ${report.chase.limitation}`);
console.log(
  `closest: tick ${report.chase.closest.tick}, ${report.chase.closest.distanceM} m between them; ` +
    `pursuer ${report.chase.closest.pursuerShoreGapM} m off the sand with ` +
    `${report.chase.closest.pursuerDepthM} m under her keel (${report.chase.closest.pursuerSpeedKn} kn); ` +
    `prey ${report.chase.closest.preyShoreGapM} m off the sand with ${report.chase.closest.preyDepthM} m`,
);
console.log(
  `end:     ${report.chase.end.distanceM} m between them; ` +
    `pursuer ${report.chase.end.pursuerShoreGapM} m off the sand with ` +
    `${report.chase.end.pursuerDepthM} m under her keel (${report.chase.end.pursuerSpeedKn} kn); ` +
    `prey ${report.chase.end.preyShoreGapM} m off the sand with ${report.chase.end.preyDepthM} m`,
);
console.log(
  `pursuer keel never below ${report.chase.pursuerMinDepthM} m; closest she came to the sand ` +
    `${report.chase.pursuerMinShoreGapM} m; aground ticks: pursuer ` +
    `${report.chase.pursuerAgroundTicks}/${CHASE_TICKS}, prey ${report.chase.preyAgroundTicks}/${CHASE_TICKS}`,
);
console.log("");

console.log("--- verdicts, as measurements ---");
const deepMinAll = Math.min(...SEEDS.map((seed) => report.seeds[seed].deep.minDepthM));
const agroundAll = SEEDS.reduce((sum, seed) => sum + report.seeds[seed].deep.agroundTicks, 0);
const gapsMiddle = SEEDS.map((seed) => report.seeds[seed].gapMiddleM);
const gapsShore = SEEDS.map((seed) => report.seeds[seed].gapShoreM);
const smallEnds = SEEDS.map((seed) => report.seeds[seed].small.endM);
const deepEnds = SEEDS.map((seed) => report.seeds[seed].deep.endM);

console.log(
  `Q1 does the deep hull still reach the refuge? At seed ${SEEDS[0]} she ended ${first.deep.endM} m from the middle ` +
    `against the small hull's ${first.small.endM} m, a gap of ${signed(first.gapMiddleM)} m ` +
    `(the R1 test asks for 60 m). Over ${SEEDS.length} seeds the middle-distance gap ran ` +
    `${signed(Math.min(...gapsMiddle))} m to ${signed(Math.max(...gapsMiddle))} m.`,
);
console.log(
  `Q2 is the deep hull inside water she cannot float in? Her keel never went below ${deepMinAll} m ` +
    `over the sweep (she needs ${round(DEEP_NEED_M, 2)} m), and she sat aground on ${agroundAll} of ` +
    `${SEEDS.length * TICKS} ticks.`,
);
console.log(
  `Q3 does the small hull keep her refuge? She ended ${Math.min(...smallEnds)}-${Math.max(...smallEnds)} m from ` +
    `the middle against the deep hull's ${Math.min(...deepEnds)}-${Math.max(...deepEnds)} m. ` +
    `At seed ${SEEDS[0]} the ${signed(first.gapMiddleM)} m middle-gap is ${signed(first.gapShoreM)} m of shore-gap ` +
    `and a ${signed(first.endDepthDifferenceM)} m difference in depth ` +
    `(${first.small.endDepthM} m under the small hull, ${first.deep.endDepthM} m under the deep one).`,
);
console.log(
  `Q4 per seed: small end ${smallEnds.map((one) => round(one)).join(", ")} m; ` +
    `deep end ${deepEnds.map((one) => round(one)).join(", ")} m; ` +
    `middle-gap ${gapsMiddle.map((one) => signed(one)).join(", ")} m; ` +
    `shore-gap ${gapsShore.map((one) => signed(one)).join(", ")} m; ` +
    `deep minimum depth ${SEEDS.map((seed) => report.seeds[seed].deep.minDepthM).join(", ")} m; ` +
    `deep aground ${SEEDS.map((seed) => `${report.seeds[seed].deep.agroundTicks}/${TICKS}`).join(", ")}.`,
);
console.log(
  `Q5 the pursuer: she closed to ${report.chase.closest.distanceM} m of the prey at tick ${report.chase.closest.tick}, ` +
    `with ${report.chase.closest.pursuerDepthM} m under her own keel against the prey's ` +
    `${report.chase.closest.preyDepthM} m; she ` +
    `${report.chase.pursuerEnteredRefusedWater ? "DID" : "did NOT"} enter water she cannot float in, ` +
    `${report.chase.pursuerReachedPreyGap ? "DID" : "did NOT"} reach the prey's shore-gap, ` +
    `and sat aground on ${report.chase.pursuerAgroundTicks} of ${CHASE_TICKS} ticks.`,
);
console.log("");
console.log("JSON:");
console.log(JSON.stringify(report, null, 2));
