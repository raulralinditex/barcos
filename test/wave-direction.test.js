/**
 * Wave lines in the illustrated chart are perpendicular to the wind.
 *
 * The player asked for it (verbatim): "en el grafico ilustrado, hay lineas que simulan las olas,
 * esas lineas tienen que ser coherentes con el viento, siendo perpendiculares a el". The ocean tile
 * draws its crests horizontally, so the tile is turned by the wind's direction plus a quarter turn.
 *
 * Pure: the same wind direction in, the same turn out. The tile itself is not read here.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { waveTileAngle } from "../src/model/waves.js";
import { windVector } from "../src/model/wind.js";

/** A crest line drawn at `angle` has the direction (cos, sin). */
const crestOf = (angle) => ({ x: Math.cos(angle), y: Math.sin(angle) });
const dot = (a, b) => a.x * b.x + a.y * b.y;
/**
 * The sine of the angle between two directions, which is what "perpendicular" is measured in.
 *
 * The wind vector carries its STRENGTH, so a raw dot product scales with the knots: at 10 kn a
 * two-degree error reads 0.349, which looks enormous and is a 2-degree error. Normalising is what
 * makes the tolerance mean "degrees off", which is the rule.
 */
const cosBetween = (a, b) => Math.abs(dot(a, b)) / (Math.hypot(a.x, a.y) * Math.hypot(b.x, b.y));

test("the crests are perpendicular to the wind, for every direction", () => {
  for (let degrees = 0; degrees < 360; degrees += 7) {
    const direction = (degrees * Math.PI) / 180;
    const wind = windVector({ direction, strengthKn: 10 });
    const crest = crestOf(waveTileAngle(direction));
    assert.ok(
      // S328: the angle is quantised to 5 degrees, so the error is at most 2.5: sin(2.5 deg) ~ 0.044.
      // The crest is still perpendicular to the eye, and the sea no longer rebuilds its pattern
      // every few frames as the wind creeps round.
      cosBetween(crest, wind) < 0.045,
      `at ${degrees} degrees the crest is not perpendicular to the wind (cos ${cosBetween(crest, wind)})`,
    );
  }
});

test("a wind blowing along the x axis draws its crests along the y axis", () => {
  // S328: 5 degrees divides a quarter turn exactly (90 / 5 = 18), so the cardinal winds are still
  // drawn straight. That is why the step is 5 and not 4: with 4 the quarter turn landed on 92.
  const angle = waveTileAngle(0);
  assert.ok(Math.abs(Math.cos(angle)) < 1e-9, "the crest has no x component");
  assert.ok(Math.abs(Math.abs(Math.sin(angle)) - 1) < 1e-9, "the crest runs straight along y");
});

test("the angle is quantised, so a slowly turning wind does not rebuild the pattern each frame", () => {
  // S328: the step is 5 degrees, so a wind that turns less than that keeps the same tile.
  const a = waveTileAngle(0.5);
  const b = waveTileAngle(0.54);
  assert.equal(a, b, "a change far below the step keeps the same tile");
  const c = waveTileAngle(0.5 + (6 * Math.PI) / 180);
  assert.notEqual(a, c, "and a change past it does move the tile");
});

test("a broken direction falls back to the untouched tile", () => {
  assert.equal(waveTileAngle(Number.NaN), 0);
  assert.equal(waveTileAngle(undefined), 0);
});
