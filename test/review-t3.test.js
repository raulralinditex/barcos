import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";

import { createTerrain } from "../src/model/terrain.js";
import { COAST_PAINT, drawTerrain } from "../src/ui/sea-terrain.js";

function recorder() {
  const calls = [];
  return {
    calls,
    ctx: new Proxy({}, {
      get: (_target, name) => (...args) => { calls.push([name, ...args]); },
      set: (_target, name, value) => { calls.push([`set ${name}`, value]); return true; },
    }),
  };
}

function countedTerrain(seed, islands = null) {
  const terrain = createTerrain({ seed });
  let shapeReads = 0;
  terrain.islands = (islands ?? terrain.islands).map((island) => new Proxy(island, {
    get(target, key, receiver) {
      if (key === "shape") shapeReads += 1;
      return Reflect.get(target, key, receiver);
    },
  }));
  return { terrain, reads: () => shapeReads };
}

const detailed = { pxPerM: 0.4 };
const chart = { pxPerM: 0.01 };

test("S17: every shoal fill precedes the island's opaque beach and land", () => {
  const terrain = createTerrain({ seed: 1234 });
  terrain.islands = terrain.islands.slice(0, 1);
  const { ctx, calls } = recorder();
  drawTerrain(ctx, terrain, detailed);
  let colour;
  const fills = [];
  for (const [name, value] of calls) {
    if (name === "set fillStyle") colour = value;
    if (name === "fill") fills.push(colour);
  }
  const shoals = fills.flatMap((fill, index) =>
    fill === COAST_PAINT.shelf || fill === COAST_PAINT.shoal ? [index] : []);
  assert.equal(shoals.length, 5);
  assert.ok(Math.max(...shoals) < fills.indexOf(COAST_PAINT.sand), "shoals cover the beach");
  assert.ok(fills.indexOf(COAST_PAINT.sand) < fills.indexOf(COAST_PAINT.land));
});

test("S17: overlapping islands cannot paint a later shoal over earlier land", () => {
  const terrain = createTerrain({ seed: 4 });
  terrain.islands = terrain.islands.slice(0, 2).map((island) => ({ ...island, x: 0, y: 0 }));
  const { ctx, calls } = recorder();
  drawTerrain(ctx, terrain, detailed);
  let colour;
  const fills = [];
  for (const [name, value] of calls) {
    if (name === "set fillStyle") colour = value;
    if (name === "fill") fills.push(colour);
  }
  const shoals = fills.flatMap((fill, index) =>
    fill === COAST_PAINT.shelf || fill === COAST_PAINT.shoal ? [index] : []);
  assert.equal(shoals.length, 10);
  assert.ok(Math.max(...shoals) < fills.indexOf(COAST_PAINT.sand), "a later island tints earlier land");
});

test("S18: sea and chart reuse outlines across frames without changing draw calls", () => {
  const { terrain, reads } = countedTerrain(1234);
  const first = recorder();
  drawTerrain(first.ctx, terrain, detailed);
  // Baselines were recorded from the original renderer with only the S17 fill blocks reordered.
  const digest = (calls) => createHash("sha256").update(JSON.stringify(calls)).digest("hex");
  assert.equal(digest(first.calls), "aa111d7089c572464e749680dfa819a272a84b22b53c2eeeba800b647e5b1a99");
  const afterSea = reads();
  assert.ok(afterSea > 0);
  const second = recorder();
  drawTerrain(second.ctx, terrain, detailed);
  assert.equal(reads(), afterSea, "sea rebuilt outlines or relief on the next frame");
  assert.deepEqual(second.calls, first.calls);

  const firstChart = recorder();
  drawTerrain(firstChart.ctx, terrain, chart);
  assert.equal(digest(firstChart.calls), "e7af355b85add6b67ba4efdc046f8ce33fd96ef85c62a1a126d176ea84a29101");
  assert.equal(reads(), afterSea, "chart rebuilt outlines already used by the sea");
  const nextChart = recorder();
  drawTerrain(nextChart.ctx, terrain, chart);
  assert.equal(reads(), afterSea, "chart rebuilt outlines on the next frame");
  assert.deepEqual(nextChart.calls, firstChart.calls);

  const another = countedTerrain(4321);
  const otherCalls = recorder();
  drawTerrain(otherCalls.ctx, another.terrain, detailed);
  assert.ok(another.reads() > 0, "a different terrain must build its own geometry");
  assert.notDeepEqual(otherCalls.calls, first.calls);

  const chartFirst = countedTerrain(1234);
  const chartCalls = recorder();
  drawTerrain(chartCalls.ctx, chartFirst.terrain, chart);
  assert.deepEqual(chartCalls.calls, firstChart.calls);
  const seaAfterChart = recorder();
  drawTerrain(seaAfterChart.ctx, chartFirst.terrain, detailed);
  assert.deepEqual(seaAfterChart.calls, first.calls);
  chartFirst.terrain.seed = 4321;
  const beforeSeedChange = chartFirst.reads();
  drawTerrain(recorder().ctx, chartFirst.terrain, detailed);
  assert.ok(chartFirst.reads() > beforeSeedChange, "changing the seed invalidates the cached layers");
});

test("S18: culling omits only islands wholly outside the main view, not the chart", () => {
  const source = createTerrain({ seed: 4 });
  const near = { ...source.islands[0], x: 0, y: 0 };
  const far = { ...source.islands[1], x: 100000, y: 100000 };
  const { terrain, reads } = countedTerrain(4, [near, far]);
  const bounds = { minX: -20, minY: -20, maxX: 20, maxY: 20 };
  const view = recorder();
  drawTerrain(view.ctx, terrain, { ...detailed, bounds });
  const nearOnly = recorder();
  drawTerrain(nearOnly.ctx, { seed: 4, islands: [near] }, detailed);
  assert.deepEqual(view.calls, nearOnly.calls, "main view must omit the distant island");
  const firstReads = reads();
  const again = recorder();
  drawTerrain(again.ctx, terrain, { ...detailed, bounds });
  assert.equal(reads(), firstReads);
  assert.deepEqual(again.calls, view.calls);
  const all = recorder();
  drawTerrain(all.ctx, terrain, chart);
  assert.ok(reads() > firstReads, "chart must include the previously culled island");
  assert.equal(all.calls.filter(([name, value]) => name === "set fillStyle" && value === COAST_PAINT.sand).length, 2);

  // The centre is outside, but the coastline overlaps this view.
  const edge = recorder();
  drawTerrain(edge.ctx, terrain, { ...detailed, bounds: { minX: near.x + near.radiusM * 0.8, maxX: near.x + near.radiusM, minY: -20, maxY: 20 } });
  assert.deepEqual(edge.calls, nearOnly.calls, "partly visible islands must not disappear");
});
