/**
 * How wide the shallow water is around an island, measured.
 *
 * Not a test: a measurement, in the format the feature document compares before and after
 * (`odd/tasks/bajio-junto-a-las-islas.md`). For several bearings it prints how far from the shore each
 * depth is reached, and that distance IS the width of the shoal a hull of that draft can enter.
 *
 * Usage: node scripts/measure-shoal.mjs > odd/measurements/shoal-antes.json
 */

import { terrainFor } from "../src/model/depth-rule.js";
import { depthAt, shoreRadiusAt } from "../src/model/terrain.js";

/** The drafts that matter: the shallowest hull, the deepest, and the open sea between them. */
const DRAFTS = [1.6, 2.3, 3.4, 5.1, 20, 59];
const SEEDS = [4, 77, 1234, 2026];
/** How many bearings each island is measured on. */
const BEARINGS = 24;

const report = { drafts: DRAFTS, seeds: {} };

for (const seed of SEEDS) {
  const terrain = terrainFor({ seed });
  report.seeds[seed] = terrain.islands.map((island) => {
    const bearings = [];
    for (let index = 0; index < BEARINGS; index += 1) {
      const bearing = (index / BEARINGS) * Math.PI * 2;
      const shore = shoreRadiusAt(island, bearing);
      // Walk outward from the sand and record where each depth is first reached.
      const widths = DRAFTS.map((need) => {
        for (let r = shore; r < shore + island.shelfM * 3; r += 2) {
          const x = island.x + Math.cos(bearing) * r;
          const y = island.y + Math.sin(bearing) * r;
          if (depthAt(terrain, x, y) >= need) return Number((r - shore).toFixed(1));
        }
        return null;
      });
      bearings.push({ bearing: Number(bearing.toFixed(3)), shoreM: Number(shore.toFixed(1)), widths });
    }
    return {
      id: island.id,
      radiusM: Number(island.radiusM.toFixed(1)),
      shelfM: Number(island.shelfM.toFixed(1)),
      bearings,
    };
  });
}

console.log(JSON.stringify(report, null, 2));
