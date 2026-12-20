/**
 * Where the shipyards of a sea stand, measured (S348).
 *
 * Not a test: a measurement. The player's complaint was about difficulty, and the measurement found
 * a defect underneath it: the yards the GAME used were the authored table's, written when the sea
 * was an empty disc, so a third of the enemy yards of the default map stood on dry land.
 *
 * Two counts, per seed and for the enemy yards of the default map:
 *   - on land: no hull can sail to her, so she cannot be taken at all;
 *   - no legal water within the player's longest gun: she can be shot at and cannot be answered.
 *
 * Usage: node scripts/measure-yards.mjs [label]
 */

import { SHIPYARDS, pieceById } from "../src/data/naval-data.js";
import { runsAgroundAt, shipyardsFor, terrainFor } from "../src/model/depth-rule.js";
import { depthAt } from "../src/model/terrain.js";
import { createWorld, shipyardsOf } from "../src/model/world.js";

const label = process.argv[2] ?? "baseline";
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 42, 77, 99, 123, 777, 1234, 2026, 9999, 31337];
/** The enemy yards of the default six-yard conquest map. */
const ENEMY_YARDS = ["caleta-de-sal", "rada-del-mediodia", "fondeadero-del-fin"];
const DEEPEST = { hullId: "gran-mercante" };
const REACH_M = pieceById("canon-60").rangeM;

/** The nearest water a hull may float in, walking out from the yard. */
function nearestLegalWater(terrain, yard, hull = DEEPEST, limitM = 2000, stepM = 5) {
  for (let r = 0; r <= limitM; r += stepM) {
    for (let i = 0; i < 72; i += 1) {
      const angle = (i / 72) * Math.PI * 2;
      const point = { x: yard.x + Math.cos(angle) * r, y: yard.y + Math.sin(angle) * r };
      if (!runsAgroundAt(terrain, hull, point)) return r;
    }
  }
  return null;
}

/** The two counts, for one table of yards and one seed. */
function measure(terrain, yards, ids) {
  let onLand = 0;
  let noReach = 0;
  let total = 0;
  const rows = [];
  for (const id of ids) {
    const yard = yards.find((entry) => entry.id === id);
    if (!yard) continue;
    total += 1;
    const depth = depthAt(terrain, yard.x, yard.y);
    const water = nearestLegalWater(terrain, yard);
    const land = depth <= 0;
    const outOfReach = water === null || water > REACH_M;
    if (land) onLand += 1;
    if (outOfReach) noReach += 1;
    rows.push({ yard: id, depthM: Number(depth.toFixed(1)), onLand: land, nearestWaterM: water, outOfReach });
  }
  return { total, onLand, noReach, rows };
}

const report = { label, reachM: REACH_M, seeds: {} };

for (const seed of SEEDS) {
  const world = createWorld(seed, { id: "cap", speedKn: 5 }, 0, null);
  const terrain = terrainFor(world);
  report.seeds[seed] = {
    /** What the game used to play: the authored table, with no placement at all. */
    authored: measure(terrain, SHIPYARDS, ENEMY_YARDS),
    /** What the game plays now: the yards of the world. */
    placed: measure(terrain, shipyardsOf(world), ENEMY_YARDS),
    /** The whole catalogue, for context. */
    authoredAll: measure(terrain, SHIPYARDS, SHIPYARDS.map((yard) => yard.id)),
    placedAll: measure(terrain, shipyardsOf(world), SHIPYARDS.map((yard) => yard.id)),
    /** The placement itself, so the report can be compared against `shipyardsFor`. */
    sameAsShipyardsFor: JSON.stringify(shipyardsOf(world)) === JSON.stringify(shipyardsFor(terrain)),
  };
}

const totals = SEEDS.reduce(
  (sum, seed) => {
    const day = report.seeds[seed];
    sum.authored += day.authored.onLand;
    sum.placed += day.placed.onLand;
    sum.authoredNoReach += day.authored.noReach;
    sum.placedNoReach += day.placed.noReach;
    sum.total += day.authored.total;
    sum.allAuthored += day.authoredAll.onLand;
    sum.allPlaced += day.placedAll.onLand;
    return sum;
  },
  { authored: 0, placed: 0, authoredNoReach: 0, placedNoReach: 0, total: 0, allAuthored: 0, allPlaced: 0 },
);
report.totals = totals;

console.log(JSON.stringify(report, null, 2));
