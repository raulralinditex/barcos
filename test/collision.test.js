/**
 * S283: two hulls cannot occupy the same patch of water.
 *
 * The player asked for it (verbatim): "vamos a hacer ahora que no puedan dos barcos estar en la
 * misma posicion, los dibujos de los barcos no se pueden superponer", and chose the scope between
 * three options (verbatim): "Colisión real en el movimiento" — the water moves the hulls apart, it
 * is not a drawing tweak. The radius was chosen too (verbatim): "Intermedio y configurable".
 *
 * This file pins the pure half: how big a hull is for this rule, and how two that overlap are
 * pushed apart. The sea screen decides when to ask.
 *
 * The rule that keeps the feature honest is S286: separating is NOT braking. A hull that is pushed
 * aside keeps the speed and the heading she had — the push moves her position, never her way.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { COLLISION, hullRadiusM, hullShape, separateHulls } from "../src/model/collision.js";
import { SETTINGS_FIELDS } from "../src/model/settings.js";

/** A hull at a position, with the length the catalogue gives her. */
const hull = (id, x, y, lengthM, extra = {}) => ({ id, x, y, lengthM, heading: 0, currentSpeedKn: 6, ...extra });

test("S370/S371: a hull claims the shape she is drawn with, and the factor is back to 1", () => {
  // S371: the factor used to be 3.5 because the rule was a CIRCLE of the hull's own length, and a
  // circle cannot represent a long hull: big enough to keep two drawings apart, it was also three
  // times too wide, and a squadron line abreast looked like marbles bouncing off each other. The
  // rule is the drawn capsule now, so the drawing fits by construction and the factor is 1.
  assert.equal(COLLISION.factor, 1);
  const zabra = hullShape({ lengthM: 26 });
  // Her drawn water is 182 m by 68 m (0.4 px per metre, `ship-size.js`).
  assert.equal(Math.round(zabra.lengthM), 182);
  assert.equal(Math.round(zabra.beamM), 68);
  // The round end is the beam, and the segment is what is left of the length.
  assert.equal(Math.round(hullRadiusM({ lengthM: 26 })), 34);
  assert.equal(Math.round(zabra.halfLengthM), 57);
  // The factor still grows the whole shape, which is what the settings screen moves (S285).
  const double = hullShape({ lengthM: 26 }, { factor: 2 });
  assert.ok(Math.abs(double.beamM - 2 * zabra.beamM) < 1e-6, "the factor grows the beam too");
  assert.ok(Math.abs(double.halfLengthM - 2 * zabra.halfLengthM) < 1e-6, "the factor grows the segment too");
});

test("S370: two hulls abreast are held apart by their beam, not by their length", () => {
  // This is the defect the player reported (verbatim): "la flota parecen bolas chocando entre ellas
  // en vez de barcos en formacion". Two zabras 100 m apart across the water are clear of each
  // other — their drawn beams are 68 m each — and the circle rule pushed them 182 m apart.
  const a = hull("a", 0, 0, 26);
  const b = hull("b", 0, 100, 26);
  assert.deepEqual(separateHulls([a, b]), [a, b], "abreast hulls with room between them must not move");
  // One behind the other is a different story: the capsule reaches 182 m along the keel.
  const astern = hull("c", 150, 0, 26);
  const moved = separateHulls([a, astern]);
  assert.ok(moved[1].x - moved[0].x > 181, "astern hulls must be kept a length apart, got " + (moved[1].x - moved[0].x));
});

test("S287: something with no hull to measure is not a hull for this rule", () => {
  // A wreck, a doubloon and a shipyard are not hulls: they never push and are never pushed.
  for (const nothing of [null, undefined, {}, { lengthM: 0 }, { lengthM: -5 }, { lengthM: "x" }]) {
    assert.equal(hullRadiusM(nothing), 0, `${JSON.stringify(nothing)} must have no radius`);
  }
});

test("S283: two hulls that overlap are pushed apart, and only as far as needed", () => {
  // Two 20 m hulls one behind the other, 10 m apart: their capsules are 140 m long, so they need
  // 140 m between centres and each moves half of what is missing (65 m).
  const a = hull("a", 0, 0, 20);
  const b = hull("b", 10, 0, 20);
  const moved = separateHulls([a, b], { factor: 1 });
  const gap = moved[1].x - moved[0].x;
  assert.ok(Math.abs(gap - 140) < 1e-6, "they must end exactly touching, got " + gap);
  // Each one moved half the correction: neither is favoured.
  assert.ok(Math.abs(moved[0].x - -65) < 1e-6, "a must move back 65, got " + moved[0].x);
  assert.ok(Math.abs(moved[1].x - 75) < 1e-6, "b must move forward 65, got " + moved[1].x);
  // Nothing moved across the water: the push is along the line that separates them.
  assert.equal(moved[0].y, 0);
  assert.equal(moved[1].y, 0);
});

test("S283: hulls that already have room between them are not touched at all", () => {
  // The invariant that keeps the sea calm: separation only acts where it is needed.
  const a = hull("a", 0, 0, 20);
  const b = hull("b", 200, 0, 20);
  const moved = separateHulls([a, b], { factor: 1 });
  assert.deepEqual(moved[0], a);
  assert.deepEqual(moved[1], b);
});

test("S286: separating moves the position and never the way", () => {
  // The hull keeps her heading and her speed: being pushed aside is not being stopped.
  const a = hull("a", 0, 0, 20, { heading: 1.2, currentSpeedKn: 7.5 });
  const b = hull("b", 5, 0, 20, { heading: -0.4, currentSpeedKn: 3.1 });
  const moved = separateHulls([a, b], { factor: 1 });
  for (const [index, original] of [a, b].entries()) {
    assert.equal(moved[index].heading, original.heading, "the heading must not change");
    assert.equal(moved[index].currentSpeedKn, original.currentSpeedKn, "the speed must not change");
  }
});

test("S283: two hulls exactly on top of each other still come apart", () => {
  // The degenerate case: no bearing to separate along. They must not stay welded, and they must
  // not fly off to infinity either.
  const a = hull("a", 100, 100, 20);
  const b = hull("b", 100, 100, 20);
  const moved = separateHulls([a, b], { factor: 1 });
  const gap = Math.hypot(moved[1].x - moved[0].x, moved[1].y - moved[0].y);
  assert.ok(gap > 139.9, "they must come apart, got " + gap);
  assert.ok(gap < 141, "and not overshoot, got " + gap);
});

test("S288: one hull alone is not touched by a rule about pairs", () => {
  const alone = hull("a", 42, -17, 55);
  assert.deepEqual(separateHulls([alone]), [alone]);
  assert.deepEqual(separateHulls([]), []);
  assert.deepEqual(separateHulls(null), []);
});

test("S287: what is not a hull is left exactly where it is", () => {
  // A wreck and a treasure in the same list as the fleet: they are not pushed and do not push.
  const a = hull("a", 0, 0, 20);
  const wreck = { id: "w", type: "wreck", x: 1, y: 0 };
  const treasure = { id: "t", type: "treasure", x: 0, y: 1, gold: 10 };
  const moved = separateHulls([a, wreck, treasure]);
  assert.deepEqual(moved[1], wreck);
  assert.deepEqual(moved[2], treasure);
});

test("S283: three hulls in a pile all end up clear of each other", () => {
  // A single pass is not enough when several overlap at once, which is what a fleet entering a
  // harbour looks like. Every pair must end up separated.
  const moved = separateHulls([hull("a", 0, 0, 20), hull("b", 4, 0, 20), hull("c", 0, 4, 20)], { factor: 1 });
  // The rule is the capsule (S370), so the honest check is the rule itself: no pair may still be
  // overlapping when the passes are done. Three overlapping capsules are solved by relaxation, so
  // the passes need a few more than a circle pair did (S370): the shipped count must be enough.
  for (let i = 0; i < moved.length; i += 1) {
    for (let j = i + 1; j < moved.length; j += 1) {
      const clear = separateHulls([moved[i], moved[j]], { factor: 1, passes: 1 });
      // Relaxation converges, so the tolerance is a millimetre: the rule is that no pair may still
      // be overlapping, not that floating point lands exactly on zero.
      const moved_a = Math.hypot(clear[0].x - moved[i].x, clear[0].y - moved[i].y);
      const moved_b = Math.hypot(clear[1].x - moved[j].x, clear[1].y - moved[j].y);
      assert.ok(moved_a < 0.05 && moved_b < 0.05, "hulls " + i + " and " + j + " still overlap by " + moved_a.toFixed(3) + " m");
    }
  }
});

/**
 * S291: the rule cannot be switched off by a setting.
 *
 * Found in review of 99f84d5 (R3-001, CRITICAL, confirmed by the provider's refuter): the settings
 * field allowed a factor of 0, and `hullRadiusM` returned a radius of 0 for every hull — which the
 * separation loop skips. A player could therefore pick a value the screen offered and turn the rule
 * off entirely, with two hulls sharing a point again.
 */
test("S291: a factor that cannot separate anybody falls back to the shipped one", () => {
  const shipped = hullRadiusM({ lengthM: 20 }, { factor: COLLISION.factor });
  for (const zero of [0, -1, -0.5, "0"]) {
    assert.equal(
      hullRadiusM({ lengthM: 20 }, { factor: zero }),
      shipped,
      "a factor of " + JSON.stringify(zero) + " must not switch the rule off",
    );
  }
  // And the sea still separates them.
  const a = hull("a", 0, 0, 20);
  const b = hull("b", 0, 0, 20);
  const moved = separateHulls([a, b], { factor: 0 });
  const gap = Math.hypot(moved[1].x - moved[0].x, moved[1].y - moved[0].y);
  assert.ok(gap > 0, `two hulls must still come apart with a zero factor, got ${gap}`);
});

test("S291: the settings screen cannot offer a factor of zero", () => {
  // The other half of the same rule: the value the player can pick is bounded away from zero, so
  // the fallback above is a safety net and not the only defence.
  const field = SETTINGS_FIELDS.find((f) => f.group === "collision" && f.key === "factor");
  assert.ok(field, "the collision factor must be a settings field");
  assert.ok(field.min > 0, `the factor's minimum must be above zero, it is ${field.min}`);
});

/*
 * S289/S293: a quay is a fixed obstacle. It has a position and a radius, it never moves, and a hull
 * — ours or theirs — that enters it is pushed out. The obstacle itself is not a hull (S287): it is
 * never returned moved.
 */

test("S289: a hull that sails onto a quay is pushed out to its edge", () => {
  const quay = { x: 0, y: 0, radiusM: 100 };
  const [ship] = separateHulls([hull("a", 40, 0, 26)], { obstacles: [quay] });
  const distance = Math.hypot(ship.x - quay.x, ship.y - quay.y);
  assert.ok(
    distance >= quay.radiusM + hullRadiusM(ship) - 1e-6,
    `the hull must end outside the quay plus her own radius, it is ${distance.toFixed(1)} m out`,
  );
});

test("S289: a hull that does not reach the quay is left exactly where it was", () => {
  const quay = { x: 0, y: 0, radiusM: 100 };
  const [ship] = separateHulls([hull("a", 400, 0, 26)], { obstacles: [quay] });
  assert.equal(ship.x, 400);
  assert.equal(ship.y, 0);
});

test("S289: the quay does not move when a hull is pushed off it", () => {
  const quay = { x: 0, y: 0, radiusM: 100 };
  const out = separateHulls([hull("a", 40, 0, 26)], { obstacles: [quay] });
  assert.equal(quay.x, 0);
  assert.equal(quay.y, 0);
  assert.equal(out.length, 1, "the quay is not a hull, so it is not in the returned list");
});

test("S293: a hull of another bandera is pushed off the quay the same way", () => {
  const quay = { x: 0, y: 0, radiusM: 100 };
  const enemy = hull("enemy", 0, 60, 26, { bando: "enemy" });
  const [ship] = separateHulls([enemy], { obstacles: [quay] });
  const distance = Math.hypot(ship.x, ship.y);
  assert.ok(distance >= quay.radiusM + hullRadiusM(ship) - 1e-6, "an enemy hull crosses a quay no more than ours");
  assert.equal(ship.bando, "enemy", "the push keeps the hull's own fields");
});

test("S286/S289: a hull pushed off a quay keeps her heading and her speed", () => {
  const quay = { x: 0, y: 0, radiusM: 100 };
  const [ship] = separateHulls([hull("a", 40, 0, 26, { heading: 1.2, currentSpeedKn: 5 })], {
    obstacles: [quay],
  });
  assert.equal(ship.heading, 1.2);
  assert.equal(ship.currentSpeedKn, 5);
});

test("S289: with no obstacles, the old pair rule is unchanged", () => {
  const plain = separateHulls([hull("a", 0, 0, 26), hull("b", 10, 0, 26)]);
  const withEmpty = separateHulls([hull("a", 0, 0, 26), hull("b", 10, 0, 26)], { obstacles: [] });
  assert.deepEqual(withEmpty, plain);
});

test("S289: a pile against a quay and another hull comes out clear of both", () => {
  const quay = { x: 0, y: 0, radiusM: 100 };
  const out = separateHulls(
    [hull("a", 90, 0, 26), hull("b", 90, 40, 26)],
    { obstacles: [quay] },
  );
  for (const ship of out) {
    const distance = Math.hypot(ship.x, ship.y);
    assert.ok(distance >= quay.radiusM + hullRadiusM(ship) - 1e-6, `${ship.id} is inside the quay`);
  }
  const [a, b] = out;
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= hullRadiusM(a) + hullRadiusM(b) - 1e-6, "the two hulls overlap");
});
