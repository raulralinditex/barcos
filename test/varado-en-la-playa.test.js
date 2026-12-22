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

import { gateByDepth, runsAgroundAt, terrainFor } from "../src/model/depth-rule.js";
import { depthAt } from "../src/model/terrain.js";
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
