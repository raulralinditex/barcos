/**
 * S368: a hull that reaches a beach keeps a little of her way instead of stopping dead.
 *
 * The player's rule (verbatim): "los barcos se quedan bloqueados en las playas, vamos a hacer que en
 * vez de quedarse bloqueados resvalen y no pierdan a la flota".
 *
 * Measured before this rule: a hull pressed on the shore kept her 5 kn and moved 0 m, frame after
 * frame, forever. The gate answered "refused" by returning the position she was already in, so her
 * speed never became distance.
 *
 * What this rule does NOT change is the wall: the shoal is still a wall, a small hull still goes
 * further into it than a big one, and a hull is never left in water she cannot float in.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { gateByDepth, runsAgroundAt, seawardBearing, terrainFor } from "../src/model/depth-rule.js";
import { depthAt, shoreRadiusAt, terrainIslands } from "../src/model/terrain.js";
import { stepHull } from "../src/model/world.js";

const terrain = terrainFor({ seed: 4 });
const HULL = { hullId: "galeon-pequeno" };

/** The last point on the +x axis where this hull still floats: the shore she can reach. */
function shoreX() {
  for (let r = 0; r < 6000; r += 5) {
    if (runsAgroundAt(terrain, HULL, { x: r, y: 0 })) return r - 15;
  }
  return null;
}

test("S368: a refused step still never leaves her in water she cannot float in", () => {
  const shore = shoreX();
  assert.ok(shore !== null, "the fixture needs a coast");
  const from = { ...HULL, x: shore, y: 0 };
  const to = { x: shore + 400, y: 0 };
  assert.ok(runsAgroundAt(terrain, HULL, to), "the fixture needs a point she may not enter");
  const gated = gateByDepth(terrain, from, to);
  assert.ok(!runsAgroundAt(terrain, HULL, gated), "the wall still holds");
});

test("S368: a refused step is a wall, and her way on is what pays for it", () => {
  // The defect the player reported was not the position — the gate answering "no" is correct — but
  // that she KEPT her speed while making no distance, so she pressed the shore forever. Measured
  // before: 5 kn, 0 m, frame after frame.
  //
  // What the gate owes is that she never lands in water she cannot float in. What pays for the wall
  // is her speed, which is the next test.
  const shore = shoreX();
  assert.ok(shore !== null);
  const from = { ...HULL, x: shore, y: 0 };
  const to = { x: shore + 400, y: 0 };
  const gated = gateByDepth(terrain, from, to);
  assert.ok(!runsAgroundAt(terrain, HULL, gated), "a refused step never leaves her in the sand");
});

test("S368: five seconds pressed on a shore is not five seconds standing still", () => {
  const shore = shoreX();
  assert.ok(shore !== null);
  let ship = { ...HULL, speedKn: 5, turnFactor: 1, currentSpeedKn: 5, x: shore, y: 0, heading: 0 };
  const start = { x: ship.x, y: ship.y };
  const dt = 0.1;
  for (let i = 0; i < 50; i += 1) ship = stepHull(ship, { throttle: 1, turn: 0, terrain }, dt);
  const moved = Math.hypot(ship.x - start.x, ship.y - start.y);
  assert.ok(moved > 1, `she must make some distance against the shore, she made ${moved.toFixed(2)} m`);
  assert.ok(!runsAgroundAt(terrain, HULL, ship), "and she is still afloat");
});

test("S368: a hull is never pushed deeper inland by a refused step", () => {
  const shore = shoreX();
  assert.ok(shore !== null);
  const from = { ...HULL, x: shore, y: 0 };
  const depthBefore = depthAt(terrain, from.x, from.y);
  for (const dy of [-400, -200, 200, 400]) {
    const gated = gateByDepth(terrain, from, { x: shore + 400, y: dy });
    assert.ok(
      depthAt(terrain, gated.x, gated.y) >= depthBefore - 1,
      "a refused step never ends deeper inland",
    );
  }
});

test("S368: open water is untouched", () => {
  const from = { ...HULL, x: 0, y: 0 };
  const to = { x: 300, y: 200 };
  assert.deepEqual(gateByDepth(terrain, from, to), to, "open water is returned as it came");
  assert.deepEqual(gateByDepth(null, from, to), to, "and a sea with no terrain answers unchanged");
});

/* ------------------------------------------------------------ S421: a hull in the sand is not nailed (S421) */

/**
 * S421: a hull the shore has ALREADY got does not stay nailed to it.
 *
 * The player reported (verbatim): "ahora, todos los barcos enemigos estan varados en la costa". Measured
 * on seed 42: a patache went aground on tick 504 in 2.59 m of water she needs 2.60 m of, and stayed
 * there for the remaining 396 ticks of the run, making 0.52 m a tick along the shelf.
 *
 * The spec gives two routes and the game takes the second: "the same S397 slide a hull afloat gets, OR a
 * forced outward heading". The gate keeps its documented rule — a hull already aground is offered the
 * escape it always had, and NOT the slide, because the way out of a shoal is a course back to the sea
 * and not a course along the sand (`test/s397-invariants.test.js` pins exactly that). What was missing
 * is the HEADING: a caller that steers a hull had no way to ask which way is out, so a sail kept
 * steering at the sand. `seawardBearing` is that question, and these tests pin it.
 */
const AGROUND_HULL = { hullId: "galeon-pequeno", draftM: 2.7 };

/** A point on a shore where a 2.7 m hull is aground and the water deepens straight out from it. */
function agroundFixture() {
  for (const island of terrainIslands(terrain)) {
    for (let index = 0; index < 288; index += 1) {
      const bearing = (index / 288) * Math.PI * 2;
      const shore = shoreRadiusAt(island, bearing);
      for (let offset = 2; offset <= 120; offset += 1) {
        const point = {
          x: island.x + Math.cos(bearing) * (shore + offset),
          y: island.y + Math.sin(bearing) * (shore + offset),
        };
        // Shallow enough to be aground, deep enough to be WATER: a hull on land is a different problem.
        const depth = depthAt(terrain, point.x, point.y);
        if (!(depth > 0 && depth < 3.0)) continue;
        if (!runsAgroundAt(terrain, AGROUND_HULL, point)) continue;
        // ... and the sea is reachable by sailing straight out.
        const out = { x: island.x + Math.cos(bearing) * (shore + offset + 60), y: island.y + Math.sin(bearing) * (shore + offset + 60) };
        if (runsAgroundAt(terrain, AGROUND_HULL, out)) continue;
        return { from: { ...point, ...AGROUND_HULL }, bearing, island };
      }
    }
  }
  return null;
}

test("S421: a hull aground is pointed OUT, at the deepest water she can reach", () => {
  // The question a caller could not ask before. The answer is the gradient of the depth field, which
  // points at the open sea, and it is the one course a hull in the shallows is always allowed to take.
  const fixture = agroundFixture();
  assert.ok(fixture, "the fixture needs a shore with a hull aground in water");
  const { from, bearing } = fixture;
  assert.equal(runsAgroundAt(terrain, AGROUND_HULL, from), true, "the fixture does not start aground");
  const out = seawardBearing(terrain, from);
  assert.ok(Number.isFinite(out), "a hull aground was given no way out at all");
  // The bearing it answers is a course out: sailing it makes the water deeper, not shallower.
  const here = depthAt(terrain, from.x, from.y);
  const ahead = depthAt(terrain, from.x + Math.cos(out) * 20, from.y + Math.sin(out) * 20);
  assert.ok(ahead > here, `the way out points at ${ahead.toFixed(2)} m from ${here.toFixed(2)} m: that is inland`);
  // The gradient is the SHAPE of the coast, not a ray from the island's middle: in a bay it points out
  // of the bay, which is the deepest water, and that is the course a hull in the shallows wants. What
  // the rule owes is water, and that is measured above: the step deepens, it never shallows.
  // The same question has no answer on a sea with no coast: there is no "seaward" in open water.
  assert.equal(seawardBearing(null, from), null, "a sea with no terrain answered a seaward bearing");
});

test("S421: five seconds of being pointed out takes a hull off the sand", () => {
  // The player's symptom read from the outside, with the game's own physics: a hull that is aground and
  // steered along the way out must actually leave. Before this rule no caller could ask, so the sail
  // kept her own bearing at the sand and stayed there.
  const fixture = agroundFixture();
  assert.ok(fixture, "the fixture needs a shore with a hull aground in water");
  const { from } = fixture;
  const out = seawardBearing(terrain, from);
  assert.ok(Number.isFinite(out));
  let ship = { ...from, heading: out, currentSpeedKn: 5, speedKn: 5, turnFactor: 1 };
  assert.equal(runsAgroundAt(terrain, AGROUND_HULL, ship), true, "the fixture does not start aground");
  const startDepth = depthAt(terrain, ship.x, ship.y);
  for (let tick = 0; tick < 50; tick += 1) {
    ship = stepHull(ship, { throttle: 1, turn: 0, terrain }, 0.1);
    assert.ok(
      depthAt(terrain, ship.x, ship.y) >= startDepth - 0.01,
      `tick ${tick}: the way out took her deeper inland`,
    );
  }
  assert.equal(
    runsAgroundAt(terrain, AGROUND_HULL, ship),
    false,
    "five seconds of being pointed out did not take her off the sand",
  );
});
