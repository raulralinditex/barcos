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

test("the crests are perpendicular to the wind, for every direction", () => {
  for (let degrees = 0; degrees < 360; degrees += 7) {
    const direction = (degrees * Math.PI) / 180;
    const wind = windVector({ direction, strengthKn: 10 });
    const crest = crestOf(waveTileAngle(direction));
    assert.ok(
      // The angle is quantised to whole degrees, so the error is at most half a degree: sin(0.5 deg) ~ 0.0087.
      Math.abs(dot(crest, wind)) < 0.01,
      `at ${degrees} degrees the crest is not perpendicular to the wind (dot ${dot(crest, wind)})`,
    );
  }
});

test("a wind blowing along the x axis draws its crests along the y axis", () => {
  const angle = waveTileAngle(0);
  assert.ok(Math.abs(Math.cos(angle)) < 1e-9, "the crest has no x component");
  assert.ok(Math.abs(Math.abs(Math.sin(angle)) - 1) < 1e-9, "the crest runs straight along y");
});

test("the angle is quantised, so a slowly turning wind does not rebuild the pattern each frame", () => {
  const a = waveTileAngle(0.5000);
  const b = waveTileAngle(0.5004);
  assert.equal(a, b, "a change far below a degree keeps the same tile");
});

test("a broken direction falls back to the untouched tile", () => {
  assert.equal(waveTileAngle(Number.NaN), 0);
  assert.equal(waveTileAngle(undefined), 0);
});
