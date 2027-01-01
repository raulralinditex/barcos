import test from "node:test";
import assert from "node:assert/strict";
import { clamp, normalizeSignedAngle, normalizePositiveAngle, angleDiff } from "../src/model/math.js";
import { angleDiff as combatAngleDiff } from "../src/model/combat.js";
import { normalizeAngle as windNormalizeAngle } from "../src/model/wind.js";
import { mulberry32 as worldRng } from "../src/model/world.js";
import { mulberry32 as spreadRng } from "../src/model/spread.js";
import { enemyHoldFor } from "../src/model/commerce.js";

test("clamp retains bounds and NaN behaviour", () => {
  assert.equal(clamp(3, 0, 5), 3);
  assert.equal(clamp(-1, 0, 5), 0);
  assert.equal(clamp(6, 0, 5), 5);
  assert.equal(clamp(3, 2, 2), 2);
  assert.ok(Number.isNaN(clamp(NaN, 0, 5)));
  assert.ok(Number.isNaN(clamp(1, NaN, 5)));
  assert.ok(Number.isNaN(clamp(1, 0, NaN)));
});

test("signed normalization and difference keep both pi boundaries and signed zero", () => {
  for (const [input, expected] of [[Math.PI, Math.PI], [-Math.PI, -Math.PI], [3 * Math.PI, Math.PI], [-3 * Math.PI, -Math.PI], [2 * Math.PI, 0], [-2 * Math.PI, -0], [-Math.PI / 2, -Math.PI / 2]]) {
    assert.equal(normalizeSignedAngle(input), expected);
    assert.equal(angleDiff(input, 0), expected);
    assert.equal(combatAngleDiff(input, 0), expected);
  }
  assert.equal(angleDiff(-Math.PI / 2, Math.PI / 2), -Math.PI);
  assert.ok(Number.isNaN(normalizeSignedAngle(Infinity)));
});

test("positive normalization preserves pi, signed zero, and wraps negatives", () => {
  for (const [input, expected] of [[Math.PI, Math.PI], [-Math.PI, Math.PI], [2 * Math.PI, 0], [-2 * Math.PI, -0], [-Math.PI / 2, 3 * Math.PI / 2], [3 * Math.PI, Math.PI]]) {
    assert.equal(normalizePositiveAngle(input), expected);
    assert.equal(windNormalizeAngle(input), expected);
  }
  assert.ok(Number.isNaN(normalizePositiveAngle(Infinity)));
});

test("world and spread RNG exports advance identically; commerce keeps its holds", () => {
  for (const seed of [0, 1, -1, 42, 0xffffffff]) {
    let world = seed;
    let spread = seed;
    for (let i = 0; i < 10; i += 1) {
      const a = worldRng(world);
      const b = spreadRng(spread);
      assert.deepEqual(a, b);
      world = a.state;
      spread = b.state;
    }
  }
  const expected = [
    { manifest: [{ commodityId: "hierro", units: 13, kg: 5200 }, { commodityId: "carbon", units: 12, kg: 6240 }, { commodityId: "especias", units: 1, kg: 90 }, { commodityId: "pescado", units: 1, kg: 200 }], cargoKg: 11730 },
    { manifest: [{ commodityId: "pescado", units: 29, kg: 5800 }, { commodityId: "lana", units: 3, kg: 900 }, { commodityId: "cafe", units: 2, kg: 240 }], cargoKg: 6940 },
    { manifest: [{ commodityId: "canela", units: 2, kg: 90 }, { commodityId: "plata", units: 1, kg: 60 }, { commodityId: "cobre", units: 1, kg: 150 }], cargoKg: 300 },
  ];
  [1, 3, 42].forEach((id, index) => assert.deepEqual(enemyHoldFor({ id, hullId: "galeon-guerra", zoneId: "abierto" }), expected[index]));
});
