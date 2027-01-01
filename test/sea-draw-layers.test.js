/**
 * S30: `drawSea()` was 156 lines that painted the whole sea in one body.
 *
 * The sea is painted in layers and the ORDER is the rule: the land before the yards (or a
 * shipyard is buried under her beach), the fog over the water but under the HUD, the bars in
 * screen space so they do not shrink with the hull. A split that moves one layer is a visual
 * defect nothing else would catch, so the order is pinned here.
 *
 * Pinned by reading the source: `drawSea` needs a canvas, a camera and the whole `state`, which
 * is the browser. What a structural test can still catch is exactly what a hand-made split gets
 * wrong — a layer painted in the wrong order, or one that stops being called.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const lines = readFileSync(new URL("../src/ui/sea.js", import.meta.url), "utf8").split("\n");

/** The body of a top-level `function name(...)`, by the closing brace at column 0. */
function bodyOf(name) {
  const start = lines.findIndex((line) => line.startsWith(`function ${name}(`));
  assert.notEqual(start, -1, `function ${name}() is not defined at the top level`);
  const end = lines.findIndex((line, index) => index > start && line === "}");
  assert.notEqual(end, -1, `function ${name}() is never closed`);
  return { start, end, body: lines.slice(start + 1, end) };
}

/** The index of the first body line matching, or -1. */
const at = (body, pattern) => body.findIndex((line) => pattern.test(line));

test("S30: drawSea is a sequence of named layers, not the whole sea in one body", () => {
  const { body } = bodyOf("drawSea");
  assert.ok(body.length < 60, `drawSea() is still ${body.length} lines long`);
  const layers = body.filter((line) => /^ {2}drawSea[A-Z][A-Za-z]*\(/.test(line));
  assert.ok(layers.length >= 4, `drawSea() only names ${layers.length} layers: ${layers.join(", ")}`);
});

test("S30: every layer of the sea is defined once", () => {
  for (const name of ["drawSeaBands", "drawSeaLand", "drawSeaZones", "drawSeaYards", "drawSeaWorld"]) {
    const defined = lines.filter((line) => line.startsWith(`function ${name}(`));
    assert.equal(defined.length, 1, `${name} is defined ${defined.length} times`);
  }
});

test("S30: the layers are painted in the order the sea has always painted them", () => {
  // The land before the yards (S343/S344: a shipyard sits on her beach, not under it), the
  // warning rings before the quays they warn about, the world objects last inside the camera.
  const order = ["drawSeaBackground(", "drawSeaBands(", "drawSeaLand(", "drawSeaZones(", "drawSeaYards(", "drawSeaWorld("];
  const { body } = bodyOf("drawSea");
  const positions = order.map((call) => at(body, new RegExp(call.replace("(", "\\("))));
  for (let index = 0; index < order.length; index += 1) {
    assert.notEqual(positions[index], -1, `${order[index]} is not called by drawSea()`);
    if (index > 0) assert.ok(positions[index] > positions[index - 1], `${order[index]} runs before ${order[index - 1]}`);
  }
});

test("S30: the fog is painted after the world and before the bars", () => {
  // S167-B: a veil on the water, not a panel. S21: the bars are screen space. Both depend on
  // being painted on the right side of `ctx.restore()`.
  const { body } = bodyOf("drawSea");
  const restore = at(body, /^ {2}ctx\.restore\(\);$/);
  const fog = at(body, /^ {2}drawFog\(ctx\);/);
  const bars = at(body, /^ {2}drawShipBars\(ctx\);/);
  assert.notEqual(restore, -1, "the camera transform is never restored");
  assert.ok(fog > restore, "the fog is painted inside the camera transform");
  assert.ok(bars > fog, "the bars are painted under the fog");
});

test("S30: the land layer is painted before any quay is drawn", () => {
  // The defect this guards: a split that leaves the terrain call inside `drawSeaYards` would
  // paint every shipyard under her own beach.
  const land = bodyOf("drawSeaLand").body.join("\n");
  const yards = bodyOf("drawSeaYards").body.join("\n");
  assert.match(land, /drawTerrain\(/, "the land layer does not paint the terrain");
  assert.doesNotMatch(yards, /drawTerrain\(/, "the yards layer paints the terrain as well");
  assert.match(land, /drawFishingGrounds\(/, "the caladero belongs to the land it is fished from (S440)");
});
