import assert from "node:assert/strict";
import test from "node:test";

import { AMMO, PIECES, ammoById, pieceById } from "../src/data/naval-data.js";
import { COMBAT } from "../src/model/combat.js";
import { garrisonSurrenderPct } from "../src/model/boarding.js";

/**
 * F1-F5: the guns, against the artillery treatises of the period.
 *
 * The player asked for real research before deciding, so every number here has a source, and the
 * source is written next to the number in `naval-data.js`. These tests are the part that can be
 * checked by a machine: the cadence of the treatises, the effective reach of the pieces, and the one
 * thing that must NOT move — who strikes.
 *
 * Sources (see `odd/tasks/municion-importa.md`, L5):
 *
 * - Hayhurst, "The Use of Cannon in the Civil War" (Derbyshire Archaeological Society), transcribing
 *   seventeenth-century practice: "about 10-12 times per hour for the larger pieces and 15 per hour
 *   for the smaller guns".
 * - Robert Norton, *The Gunner* (1628): culverin 400 yards point blank, 2100 maximum.
 * - Ortega Pereyra (2022), on the 16th-century wrecks of Las Caleticas: the stone-firing falconete
 *   "lanzaban proyectiles de piedra con un alcance eficaz de alrededor de 400 metros".
 * - Walton, "Perceptions of the performance of cannon shot before 1700", and Guilmartin, "Appendix 2":
 *   the treatises' ranges are idealized, and past point blank a smooth-bore shot is not aimable, so
 *   the game's "effective range" is the point blank one and never the maximum.
 */

/** The ceiling the treatises give the smallest guns, in rounds per hour. */
const HISTORICAL_MAX_SHOTS_PER_HOUR = 15;
/** The floor the treatises give the heaviest pieces, in rounds per hour. */
const HISTORICAL_MIN_SHOTS_PER_HOUR = 10;

test("F1: no gun fires faster than the treatises say a gun could", () => {
  // Hayhurst, on seventeenth-century practice: 10-12 rounds an hour for the big pieces, 15 for the
  // small ones. Measured before this: the 32-pounder fired 20 an hour and the falconet 51, which is
  // three times a gun crew's best day.
  for (const piece of PIECES) {
    const reloadS = Number(piece.reloadS);
    assert.ok(Number.isFinite(reloadS) && reloadS > 0, `${piece.id}: no reload at all`);
    const perHour = 3600 / reloadS;
    assert.ok(
      perHour <= HISTORICAL_MAX_SHOTS_PER_HOUR + 0.01,
      `${piece.id} fires ${perHour.toFixed(1)} rounds an hour, the treatises say ${HISTORICAL_MAX_SHOTS_PER_HOUR} at most`,
    );
  }
});

test("F1: the heavy pieces are the slow ones, as the treatises say", () => {
  // "10-12 times per hour for the larger pieces": a cannon must be slower than a falconet, and the
  // heaviest of them all must be inside the heavy band. This is the shape of the curve, not just its
  // ceiling: a table where every gun took 240 s would pass the test above and still be wrong.
  const heaviest = pieceById("canon-60");
  const lightest = pieceById("falconete");
  assert.ok(heaviest.reloadS > lightest.reloadS, "the 60-pounder reloads faster than a 1-pounder");

  for (const id of ["canon-60", "canon-40", "medio-canon-32"]) {
    const perHour = 3600 / pieceById(id).reloadS;
    assert.ok(
      perHour >= HISTORICAL_MIN_SHOTS_PER_HOUR - 0.01 && perHour <= 12.01,
      `${id} fires ${perHour.toFixed(1)} an hour; the treatises put the heavy pieces at 10-12`,
    );
  }
});

test("F1: the reload clock still compresses time, or a duel becomes a stare-off", () => {
  // The correction changes the DATA, not the clock: `COMBAT.timeScale` is what turns a historical
  // reload into a playable one. A piece whose reload crossed the wrong side of that scale would make
  // a broadside duel take minutes of real time.
  assert.ok(COMBAT.timeScale > 1, "the arcade time compression was lost");
  for (const piece of PIECES) {
    const realS = piece.reloadS / COMBAT.timeScale;
    assert.ok(realS >= 3 && realS <= 40, `${piece.id} takes ${realS.toFixed(1)} s of play between rounds`);
  }
});

test("F2: the stone-firing piece reaches like the archaeology says it did", () => {
  // Ortega Pereyra, on the 16th-century wrecks: the stone-firing falconete reached about 400 m. The
  // pedrero is the game's stone piece, and it used to reach 260 m — LESS than a 1-pounder iron gun,
  // which is the wrong way round for a piece whose whole point is throwing a big light ball.
  const pedrero = pieceById("pedrero");
  assert.ok(pedrero.ammo.includes("bala-piedra"), "the pedrero lost her stone shot");
  assert.ok(
    pedrero.rangeM >= 380 && pedrero.rangeM <= 420,
    `the pedrero reaches ${pedrero.rangeM} m; the archaeology says about 400`,
  );
  // And she is not slower in the air than a falconet: stone is light, that is the whole trade-off.
  assert.ok(pedrero.rangeM > pieceById("falconete").rangeM, "a stone piece reaches less far than a 1-pounder");
});

test("F3: a culverin's effective reach is her point blank, not her maximum", () => {
  // Norton (1628): culverin 400 yards point blank, 2100 maximum. The game's "effective range" is the
  // aimable one, so it is the point blank figure: 400 yards is about 366 m. Guilmartin and Walton
  // both say past that a smooth-bore ball is not aimable, so the maximum is not a game range.
  const culverin = pieceById("culebrina-18");
  assert.ok(
    culverin.rangeM >= 340 && culverin.rangeM <= 390,
    `the culverin reaches ${culverin.rangeM} m; Norton's point blank is about 366`,
  );
  // Norton's table, read as it is: the cannon reaches 500 yards point blank and the culverin 400, so
  // the culverin does NOT outrange the cannon. What she buys is a lighter ball and a longer barrel for
  // her weight. I assumed the tidier story twice before reading the numbers; the test pins the source.
  assert.equal(pieceById("canon-60").rangeM, 457, "the cannon is not at Norton's 500 yards");
  assert.ok(culverin.shotKg < pieceById("canon-60").shotKg, "the culverin is not the lighter gun");
});

test("F4: every corrected figure carries where it came from", () => {
  // The rule the data module already declares: a transcribed value and an invented one are never
  // mixed silently. A range that nobody can trace is a range that will drift back.
  for (const piece of PIECES) {
    assert.ok(typeof piece.provenance === "string" && piece.provenance.length > 0, `${piece.id} has no provenance`);
    assert.ok(Number.isFinite(piece.rangeM) && piece.rangeM > 0, `${piece.id} has no reach`);
  }
  // The pieces this work touched name their source explicitly.
  for (const id of ["pedrero", "culebrina-18"]) {
    const piece = pieceById(id);
    // The citation lives in `source`, never in `note`: `note` is player-facing copy and has to be
    // translated (S11), and a bibliography is not copy.
    assert.match(
      piece.source ?? "",
      /Norton|Ortega|Caleticas|1628|400/,
      `${id} was corrected and does not say by whom`,
    );
  }
});

test("F5: correcting the guns does not change who strikes", () => {
  // The surrender rule reads the CREW, never the hull and never the gun (S339's sibling): a piece
  // that fires slower must not make an enemy strike sooner or later. This is the guard that keeps
  // the fidelity work from quietly rewriting the fight.
  const enemy = { crew: { soldado: 30, marino: 150 }, initialCrew: 180 };
  const threshold = garrisonSurrenderPct(enemy);
  assert.equal(threshold, 34, "the surrender threshold moved: it must read the crew only");
  // And it is a question about people, not about guns: nothing in the signature takes a piece.
  assert.equal(garrisonSurrenderPct({ crew: { soldado: 0, marino: 180 }, initialCrew: 180 }), 40);
});
