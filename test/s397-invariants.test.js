import assert from "node:assert/strict";
import test from "node:test";
import { gateByDepth, runsAgroundAt } from "../src/model/depth-rule.js";
import { createTerrain, depthAt, terrainIslands } from "../src/model/terrain.js";

const SEEDS = [1, 2, 3, 4, 5, 7];
const HULLS = [{ draftM: 1.6 }, { draftM: 2.7 }, { draftM: 5.1 }, { hullId: "galeon-pequeno" }, {}];
const DIRS = 8, STEP_M = 20, EPS = 1e-9;

function* sweep() {
  for (const seed of SEEDS) {
    const terrain = createTerrain({ seed });
    for (const island of terrainIslands(terrain)) for (const hull of HULLS)
      for (const frac of [0.9, 1.0, 1.05, 1.1, 1.2]) for (let a = 0; a < 24; a += 1) {
        const bearing = (a / 24) * Math.PI * 2;
        const from = { ...hull, x: island.x + Math.cos(bearing) * Number(island.radiusM) * frac,
                       y: island.y + Math.sin(bearing) * Number(island.radiusM) * frac };
        for (let d = 0; d < DIRS; d += 1) {
          const th = (d / DIRS) * Math.PI * 2;
          yield { terrain, hull, from, to: { x: from.x + Math.cos(th) * STEP_M, y: from.y + Math.sin(th) * STEP_M } };
        }
      }
  }
}
const samePoint = (a, b) => a.x === b.x && a.y === b.y;

test("S397: a step that does not run aground is returned untouched, as the very same point", () => {
  let seen = 0;
  for (const { terrain, hull, from, to } of sweep()) {
    if (runsAgroundAt(terrain, hull, to)) continue;
    seen += 1;
    assert.equal(gateByDepth(terrain, from, to), to, "open water was copied instead of returned");
  }
  assert.ok(seen > 1000, `the sweep found only ${seen} open-water steps`);
});

test("S397: a slide is never a way in — never aground, never deeper inland, never longer than wanted", () => {
  let slides = 0;
  for (const { terrain, hull, from, to } of sweep()) {
    const answer = gateByDepth(terrain, from, to);
    if (samePoint(answer, to) || samePoint(answer, from)) continue;
    slides += 1;
    assert.equal(runsAgroundAt(terrain, hull, answer), false, "a slide left her on the sand");
    assert.ok(depthAt(terrain, answer.x, answer.y) >= depthAt(terrain, from.x, from.y) - 0.01, "a slide gained depth inland");
    const made = Math.hypot(answer.x - from.x, answer.y - from.y);
    const wanted = Math.hypot(to.x - from.x, to.y - from.y);
    assert.ok(made <= wanted + EPS, "a slide made more way than the step she wanted");
    assert.ok((answer.x - from.x) * (to.x - from.x) + (answer.y - from.y) * (to.y - from.y) >= 0, "a slide sent her backwards");
  }
  assert.ok(slides > 200, `the sweep found only ${slides} slides`);
});

test("S397: a hull already aground keeps the escape it had — she may move out, never deeper in", () => {
  const terrain = createTerrain({ seed: 4 }), hull = { draftM: 2.7 };
  let aground = 0;
  for (const island of terrainIslands(terrain)) for (let r = 0; r < 800; r += 7) for (let a = 0; a < 24; a += 1) {
    const bearing = (a / 24) * Math.PI * 2;
    const from = { ...hull, x: island.x + Math.cos(bearing) * r, y: island.y + Math.sin(bearing) * r };
    if (!runsAgroundAt(terrain, hull, from)) continue;
    aground += 1;
    for (let d = 0; d < DIRS; d += 1) {
      const th = (d / DIRS) * Math.PI * 2;
      const to = { x: from.x + Math.cos(th) * STEP_M, y: from.y + Math.sin(th) * STEP_M };
      const answer = gateByDepth(terrain, from, to);
      if (depthAt(terrain, to.x, to.y) < depthAt(terrain, from.x, from.y) - 0.01)
        assert.deepEqual(answer, { ...to, x: from.x, y: from.y }, "a hull aground was let deeper inland");
      else assert.deepEqual(answer, to, "a hull aground was refused the way out");
    }
  }
  assert.ok(aground > 100, `the sweep found only ${aground} aground hulls`);
});
