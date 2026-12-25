/**
 * S398: sliding does not brake — the beach is not a brake.
 *
 * S368 charges a hull's speed in proportion to the step she did NOT make: `carriedKn = speed * made /
 * wanted`. That was right while a refused step was a dead stop, because `made` was zero and so was the
 * share. Now that the gate slides (S397), a hull arriving bow-on keeps only a small share of her step,
 * and that share compounds tick after tick until she is stopped again against a shore the gate had
 * just let her graze. The player's symptom survives the slide.
 *
 * The rule (S398): a hull that SLID does not lose speed — her speed for the next tick is the one she
 * already had, exactly as in open water. A hull the gate truly stopped (it handed her back her own
 * position, so she made no way at all) still pays the S368 share.
 *
 * The fixtures are measured from the geography, not typed by hand. `SLIDE` is a point on the shore of
 * seed 4's `isla-1`, in water a 2.7 m hull floats in, where a bow-on course is refused and the slide
 * along the shore is water every tick: the exact case S398 is about. (The beach the S397 tests use,
 * `(-1520.26, 104.5)`, is bow-on too, but her slide runs onto a promontory five ticks in, so she
 * genuinely stops there — that is the S368 case, not this one.) `POCKET` is the synthetic closed cala
 * of the S397 tests, whose shore has no water along it in any direction: there the hull really stops.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { gateByDepth, runsAgroundAt } from "../src/model/depth-rule.js";
import { createTerrain, terrainIslands } from "../src/model/terrain.js";
import { KN_TO_MS, WORLD, stepHull } from "../src/model/world.js";

/** A point on the shore of seed 4's `isla-1`, 2.7 m of draft in 3.0 m of water. */
const SLIDE = { x: -4233.64, y: 104.5, draftM: 2.7 };

/** The synthetic closed cala of the S397 tests: no water along the shore, so a hull there stops. */
function restingaSea() {
  return {
    seed: 0,
    islands: [{
      id: "isla-restinga",
      x: 0,
      y: 0,
      radiusM: 80,
      shelfM: 200,
      shape: { harmonics: [{ frequency: 3, phase: -Math.PI / 2, amplitude: 0.6 }] },
    }],
  };
}

/** The pocket of the restinga: afloat here, and every step at the island is refused outright. */
const POCKET = { x: 89.53, y: 79.91, draftM: 1.6 };

/** The island whose shore a point belongs to: the coast a bow-on course runs at. */
function nearestIsland(terrain, point) {
  let best = null;
  let bestDistance = Infinity;
  for (const island of terrainIslands(terrain)) {
    const distance = Math.hypot(island.x - point.x, island.y - point.y);
    if (distance < bestDistance) { best = island; bestDistance = distance; }
  }
  return best;
}

/** The step a hull wants this tick, from the physics of `stepHull`: her way, her heading, one second. */
function wantedStep(ship, dt) {
  const distance = ship.currentSpeedKn * KN_TO_MS * WORLD.arcadeScale * dt;
  return { x: ship.x + Math.cos(ship.heading) * distance, y: ship.y + Math.sin(ship.heading) * distance };
}

test("S398: a hull pressed bow-on at a beach keeps her way instead of decaying to a stop", () => {
  const terrain = createTerrain({ seed: 4 });
  const island = nearestIsland(terrain, SLIDE);
  assert.ok(island, "the fixture needs a coast");
  // The fixture is what it claims: she floats where she starts, and a bow-on step runs aground.
  assert.equal(runsAgroundAt(terrain, SLIDE, SLIDE), false, "the fixture does not start afloat");
  const bowOn = Math.atan2(island.y - SLIDE.y, island.x - SLIDE.x);
  const probe = { x: SLIDE.x + Math.cos(bowOn) * 50, y: SLIDE.y + Math.sin(bowOn) * 50 };
  assert.equal(runsAgroundAt(terrain, SLIDE, probe), true, "the fixture's bow-on step does not reach the sand");

  const initialKn = 8;
  let ship = { ...SLIDE, speedKn: initialKn, currentSpeedKn: initialKn, turnFactor: 1, heading: bowOn };
  const start = { x: ship.x, y: ship.y };
  // How many ticks the gate actually shortened her step: the shore she grazes, not open water.
  let shortened = 0;
  const dt = 1;
  for (let tick = 0; tick < 30; tick += 1) {
    const before = { x: ship.x, y: ship.y };
    const wanted = wantedStep(ship, dt);
    ship = stepHull(ship, { throttle: 1, turn: 0, terrain }, dt);
    const made = Math.hypot(ship.x - before.x, ship.y - before.y);
    if (made < Math.hypot(wanted.x - before.x, wanted.y - before.y) - 1e-9) shortened += 1;
  }

  const moved = Math.hypot(ship.x - start.x, ship.y - start.y);
  // The defect: the loss compounded tick after tick until she was stopped again.
  assert.ok(
    ship.currentSpeedKn > initialKn * 0.8,
    `30 s bow-on left her at ${ship.currentSpeedKn.toFixed(3)} kn of ${initialKn}: the beach braked her`,
  );
  // And the player's symptom is about distance, not knots: she has to have gone somewhere.
  assert.ok(moved > 100, `30 s bow-on moved her only ${moved.toFixed(1)} m`);
  // She really did graze the shore: the gate shortened her step, so this is the slide case and not a
  // hull that simply sailed off in open water.
  assert.ok(shortened > 20, `the gate shortened her step on only ${shortened} of 30 ticks`);
});

test("S398: a hull the gate truly stopped still pays the S368 share", () => {
  // The pocket of the restinga: the wanted step runs aground and there is no water along the shore, so
  // the gate hands her back her own position. That is a stop, and a stop still costs her her way.
  const terrain = restingaSea();
  const bearing = Math.atan2(POCKET.y, POCKET.x);
  const to = { x: POCKET.x - Math.cos(bearing) * 25, y: POCKET.y - Math.sin(bearing) * 25 };
  assert.equal(runsAgroundAt(terrain, POCKET, POCKET), false, "the fixture does not start afloat");
  assert.equal(runsAgroundAt(terrain, POCKET, to), true, "the fixture's step does not reach the sand");
  const gated = gateByDepth(terrain, POCKET, to);
  assert.equal(gated.x, POCKET.x, "the pocket let her move: it is not a stop");
  assert.equal(gated.y, POCKET.y, "the pocket let her move: it is not a stop");

  const heading = Math.atan2(to.y - POCKET.y, to.x - POCKET.x);
  const ship = { ...POCKET, speedKn: 8, currentSpeedKn: 8, turnFactor: 1, heading };
  const stepped = stepHull(ship, { throttle: 1, turn: 0, terrain }, 1);
  assert.equal(stepped.x, ship.x, "a stopped hull moved, so the fixture is not a stop");
  assert.equal(stepped.y, ship.y, "a stopped hull moved, so the fixture is not a stop");
  // S368, untouched: a hull that made no way loses her way through it.
  assert.equal(stepped.currentSpeedKn, 0, `a stopped hull kept ${stepped.currentSpeedKn} kn of her way`);
});

test("S398: a hull with no way on at all still has nothing to keep", () => {
  const terrain = createTerrain({ seed: 4 });
  const ship = { ...SLIDE, speedKn: 8, currentSpeedKn: 0, turnFactor: 1, heading: 0 };
  const stepped = stepHull(ship, { throttle: 0, turn: 0, terrain }, 1);
  assert.equal(stepped.currentSpeedKn, 0, `a hull with no way on made ${stepped.currentSpeedKn} kn`);
  assert.equal(stepped.x, ship.x, "a hull with no way on moved");
  assert.equal(stepped.y, ship.y, "a hull with no way on moved");
});
