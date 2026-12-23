/**
 * S369: the swell shows how hard the wind blows, and which way it goes.
 *
 * The player's rule (verbatim): "la ola se hace mas marcada con el viento, ademas para saber hacia
 * donde va, el dibujo de la ola es con una cresta mas clara sobre fondo azul, pues en el sentido del
 * viento el cambio entre cresta y mar es mas abrupto que en el lado en contra de viento".
 *
 * The two halves are deliberately split. The DIRECTION lives in the tile: its crest is asymmetric,
 * with the abrupt change from crest to sea on the downwind side, and the tile turns so that side
 * faces the wind. The STRENGTH lives here, as one opacity multiplier, so a fresh wind reads at a
 * glance and a calm sea barely shows.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { waveSwell, waveTileAngle } from "../src/model/waves.js";
import { WIND } from "../src/model/wind.js";

test("S369: the swell is more marked the harder it blows", () => {
  const calm = waveSwell(WIND.minStrengthKn);
  const fresh = waveSwell((WIND.minStrengthKn + WIND.maxStrengthKn) / 2);
  const gale = waveSwell(WIND.maxStrengthKn);

  assert.ok(calm > 0, "a dead calm still shows the swell, faintly: an invisible sea reads as a bug");
  assert.ok(fresh > calm, "a fresh wind is more marked than a calm");
  assert.ok(gale > fresh, "and a gale more than a fresh wind");
  assert.ok(gale <= 1, "the weight is an opacity, so it cannot exceed one");
});

test("S369: a calm sea still draws, and a gale draws at full strength", () => {
  // The two ends of the range are what the player sees most, so both are pinned: the calm must not
  // vanish (an invisible sea reads as a missing texture) and the gale must not be clipped.
  assert.ok(waveSwell(WIND.minStrengthKn) < 0.25, "a dead calm is barely there");
  assert.equal(waveSwell(WIND.maxStrengthKn), 1, "the strongest wind paints the tile at full strength");
});

test("S369: a strength the game cannot read answers a calm sea", () => {
  // A broken save must cost the player nothing: the tile is still drawn, faintly and upright.
  for (const broken of [null, undefined, NaN, "mucho", {}]) {
    assert.equal(waveSwell(broken), waveSwell(WIND.minStrengthKn), `${String(broken)} must read as calm`);
  }
});

test("S369: the swell never disagrees with the tile's turn", () => {
  // Both are read from the same wind. Whatever the direction, the tile turns and the sea paints by
  // amounts the drawing can use: a finite angle and an opacity in (0, 1].
  for (let kn = WIND.minStrengthKn; kn <= WIND.maxStrengthKn; kn += 1) {
    for (const direction of [0, Math.PI / 4, Math.PI, -1.2]) {
      const weight = waveSwell(kn);
      assert.ok(Number.isFinite(waveTileAngle(direction)), "the turn is a real angle");
      assert.ok(weight > 0 && weight <= 1, `weight out of range at ${kn} kn`);
    }
  }
});
