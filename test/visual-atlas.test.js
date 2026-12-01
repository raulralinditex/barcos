import test from "node:test";
import assert from "node:assert/strict";

import { effectFrame, hullFrame, iconFrame } from "../src/model/visual-atlas.js";

const HULLS = [
  "barca-costera", "pinaza", "patache", "carabela-latina", "bark-armado",
  "jacht", "galeon-pequeno", "zabra", "fluyt", "nao-armada",
  "galeon-guerra", "gran-mercante", "galeaza", "gran-galeon", "gran-buque-real",
];

test("approved visual atlas: every hull ID maps to the row-major 128x96 cell", () => {
  for (const [index, hullId] of HULLS.entries()) {
    assert.deepEqual(hullFrame(hullId, "ally"), {
      key: "fleetAlly", x: (index % 5) * 128, y: Math.floor(index / 5) * 96, width: 128, height: 96,
    });
    assert.deepEqual(hullFrame(hullId, "enemy"), {
      key: "fleetHostile", x: (index % 5) * 128, y: Math.floor(index / 5) * 96, width: 128, height: 96,
    });
  }
});

test("approved visual atlas: an unknown hull falls back instead of drawing the wrong ship", () => {
  assert.equal(hullFrame("not-a-hull", "ally"), null);
  assert.equal(hullFrame(null, "enemy"), null);
});

test("approved visual atlas: UI icon cells use the 6x2 32px grid", () => {
  assert.deepEqual(iconFrame("compass"), { x: 0, y: 0, width: 32, height: 32 });
  assert.deepEqual(iconFrame("crew"), { x: 160, y: 0, width: 32, height: 32 });
  assert.deepEqual(iconFrame("alert"), { x: 128, y: 32, width: 32, height: 32 });
  assert.deepEqual(iconFrame("return"), { x: 160, y: 32, width: 32, height: 32 });
  assert.equal(iconFrame("unknown"), null);
});

test("approved visual atlas: effect frames stay inside their 6x4 64px grid", () => {
  assert.deepEqual(effectFrame("wake", 0), { x: 0, y: 0, width: 64, height: 64 });
  assert.deepEqual(effectFrame("muzzle", 5), { x: 320, y: 64, width: 64, height: 64 });
  assert.deepEqual(effectFrame("impact", 3), { x: 192, y: 128, width: 64, height: 64 });
  assert.deepEqual(effectFrame("splash", 5), { x: 320, y: 192, width: 64, height: 64 });
  assert.equal(effectFrame("unknown", 0), null);
  assert.equal(effectFrame("wake", 6), null);
});
