import test from "node:test";
import assert from "node:assert/strict";
import { fortShotDamage } from "../src/model/fort-shot-damage.js";

// The two fort-fire paths used exactly this calculation before extraction.
test("fort shot damage retains the same split at zero, half and full piece range", () => {
  const piece = { shotKg: 6, rangeM: 1000 };
  const ammo = { massFactor: 2, damageSplit: { hull: 0.6, rigging: 0.1, crew: 0.3 } };
  const before = structuredClone({ piece, ammo });
  for (const [distance, expected] of [
    [0, { hull: 36, rigging: 6, crew: 18 }],
    [500, { hull: 27, rigging: 4.5, crew: 13.5 }],
    [1000, { hull: 18, rigging: 3, crew: 9 }],
  ]) {
    assert.deepEqual(fortShotDamage(piece, ammo, distance, 5), expected);
  }
  assert.deepEqual({ piece, ammo }, before, "damage calculation must not mutate the catalogue");
});

test("fort damage reads the supplied live damage scale on each call", () => {
  const piece = { shotKg: 4, rangeM: 800 };
  const ammo = { massFactor: 0.5, damageSplit: { hull: 0.5, rigging: 0.25, crew: 0.25 } };
  assert.deepEqual(fortShotDamage(piece, ammo, 400, 4), { hull: 3, rigging: 1.5, crew: 1.5 });
  assert.deepEqual(fortShotDamage(piece, ammo, 400, 8), { hull: 6, rigging: 3, crew: 3 });
});
