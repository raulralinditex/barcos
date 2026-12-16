import assert from "node:assert/strict";
import test from "node:test";

import { createTerrain } from "../src/model/terrain.js";
import { COAST_PAINT, drawTerrain, terrainCoastLines } from "../src/ui/sea-terrain.js";

/**
 * S343, S344: the land is drawn, and it is drawn from the model's geography.
 *
 * With a rule that shallow water is a wall (S339), an invisible wall reads as a bug: the player has
 * to be able to see the shoal before she hits it (S343). And the islands have to look like islands —
 * mountains, forests, beach (S344) — which is the one part of this feature that decides nothing and
 * therefore must not touch any rule.
 *
 * The drawing lives in its own module so it can be tested without a browser: it takes a context, a
 * terrain and the camera, and it draws. No `document`, no state, no canvas of its own.
 */

/** Records every call and style assignment, like the project's other canvas tests do. */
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

const camera = { viewX: 0, viewY: 0, widthPx: 800, heightPx: 600, pxPerM: 0.4 };

test("S343: the terrain draws the coast of the islands the model knows", () => {
  const terrain = createTerrain({ seed: 1234 });
  const { ctx, trace } = canvasDouble();
  drawTerrain(ctx, terrain, camera);

  assert.ok(trace.length > 0, "the terrain drew nothing at all");
  const filled = trace.filter(([name]) => name === "fill");
  assert.ok(filled.length > 0, "an island has to be filled, or there is no island");
});

test("S343: the shoal is drawn as bands, so the wall the hull cannot cross is visible", () => {
  const terrain = createTerrain({ seed: 1234 });
  const { ctx, trace } = canvasDouble();
  drawTerrain(ctx, terrain, camera);

  // What makes the rule readable is that the shoal is a GRADIENT, not a line: the water has to pale
  // as it approaches the sand, band by band, using the shoal colours. Counting distinct colours is
  // not enough (the land, the foam and a mountain already make three), so this counts the bands.
  const bands = trace.filter(([name, value]) =>
    name === "set fillStyle" && (value === COAST_PAINT.shelf || value === COAST_PAINT.shoal));
  assert.ok(bands.length >= 4, `the shoal needs its bands, found ${bands.length}`);

  // And the water has to PALE toward the sand: the shallowest band is the most opaque.
  const alphas = trace
    .filter(([name]) => name === "set globalAlpha")
    .map(([, value]) => Number(value))
    .filter((value) => Number.isFinite(value) && value > 0 && value < 1);
  assert.ok(alphas.length >= 4, `the shoal needs its fades, found ${alphas.length}`);
  assert.ok(
    Math.max(...alphas) > Math.min(...alphas),
    "the shoal bands all have the same opacity: that is a flat blob, not a slope",
  );
});

test("S344: an island has relief, not a flat blob", () => {
  const terrain = createTerrain({ seed: 1234 });
  const { ctx, trace } = canvasDouble();
  drawTerrain(ctx, terrain, camera);

  // Mountains and trees are strokes and small fills ON the island. A single flat ellipse would be
  // one fill and nothing else.
  const fills = trace.filter(([name]) => name === "fill").length;
  assert.ok(fills > 2, `an island needs mountains and woods, the drawing made ${fills} fills`);
});

test("S343: nothing is drawn for a sea with no islands", () => {
  const { ctx, trace } = canvasDouble();
  drawTerrain(ctx, { seed: 1, islands: [] }, camera);
  assert.deepEqual(trace, [], "an empty sea must not paint anything");
});

test("S343: a broken terrain or context is ignored instead of thrown at", () => {
  const { ctx } = canvasDouble();
  for (const terrain of [null, undefined, {}, { islands: null }]) {
    drawTerrain(ctx, terrain, camera);
  }
  drawTerrain(null, createTerrain({ seed: 1 }), camera);
  // Reaching here without a throw is the assertion.
  assert.ok(true);
});

test("S343: the coastline the drawing uses comes from the model's depth", () => {
  const terrain = createTerrain({ seed: 1234 });
  const coast = terrainCoastLines(terrain, camera);
  assert.ok(coast.length > 0, "the chart has to know where the coast is");
  for (const line of coast) {
    assert.ok(Array.isArray(line.points) && line.points.length >= 3, "a coast is a polyline");
    for (const point of line.points) {
      assert.ok(Number.isFinite(point.x) && Number.isFinite(point.y), "a coast point is a place");
    }
  }
});
