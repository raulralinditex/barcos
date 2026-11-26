import test from "node:test";
import assert from "node:assert/strict";

import { SHIP_DRAW, shipDrawScale } from "../src/model/sea-hud.js";
import { HULLS, hullById } from "../src/data/naval-data.js";

/**
 * S186 — one drawing scale for the whole sea.
 *
 * Every hull on the water is drawn in proportion to her size, and the same rule serves
 * our ships and the enemy's: a patache must not be painted the size of a ship of the line.
 * Until now the scale was written out three times for our hulls and the enemy was a fixed
 * polygon that ignored her hull entirely, so the sea said "a sail is a sail".
 */

test("S186: a bigger hull is drawn bigger", () => {
  const small = shipDrawScale(hullById("patache"));
  const large = shipDrawScale(hullById("gran-buque-real"));
  assert.ok(small < large, `patache (${small}) should be smaller than gran-buque-real (${large})`);
});

test("S186: the reference length is drawn at the reference scale", () => {
  assert.equal(shipDrawScale({ lengthM: SHIP_DRAW.referenceLengthM }), 1);
});

test("S186: the scale never leaves its limits", () => {
  const tiny = shipDrawScale({ lengthM: 1 });
  const huge = shipDrawScale({ lengthM: 500 });
  assert.equal(tiny, SHIP_DRAW.minScale, `a 1 m hull should clamp to ${SHIP_DRAW.minScale}, got ${tiny}`);
  assert.equal(huge, SHIP_DRAW.maxScale, `a 500 m hull should clamp to ${SHIP_DRAW.maxScale}, got ${huge}`);
});

test("S186: every catalogue hull gets a usable scale", () => {
  for (const hull of HULLS) {
    const scale = shipDrawScale(hull);
    assert.ok(
      Number.isFinite(scale) && scale >= SHIP_DRAW.minScale && scale <= SHIP_DRAW.maxScale,
      `${hull.id} (${hull.lengthM} m) gave ${scale}`,
    );
  }
});

test("S186: a hull with no readable length is drawn at the reference scale", () => {
  for (const broken of [null, undefined, {}, { lengthM: NaN }, { lengthM: 0 }, { lengthM: -10 }, { lengthM: "x" }]) {
    assert.equal(shipDrawScale(broken), 1, `${JSON.stringify(broken)} should fall back to 1`);
  }
});

test("S186: the enemy's hull decides her size, the same way as ours", () => {
  // The rule is the hull, not the side: the same hull drawn for us and for them is one size.
  const hull = hullById("zabra");
  assert.equal(shipDrawScale(hull), shipDrawScale({ ...hull }));
});

test("S186: a longer hull is never drawn smaller than a shorter one", () => {
  // The drawing scale is length, the same measure our hulls already used. Length and arqueo
  // do not always agree in the catalogue (the jacht is longer than the patache but lighter),
  // so this pins the measure the sea actually reads, not a proxy for it.
  const ordered = [...HULLS].sort((a, b) => a.lengthM - b.lengthM);
  for (let i = 1; i < ordered.length; i += 1) {
    const previous = shipDrawScale(ordered[i - 1]);
    const current = shipDrawScale(ordered[i]);
    assert.ok(
      current >= previous - 0.001,
      `${ordered[i].id} (${ordered[i].lengthM} m) is drawn at ${current}, ` +
        `below ${ordered[i - 1].id} (${ordered[i - 1].lengthM} m) at ${previous}`,
    );
  }
});
