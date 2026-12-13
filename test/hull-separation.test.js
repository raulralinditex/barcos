import assert from "node:assert/strict";
import test from "node:test";

import { hullById } from "../src/data/naval-data.js";
import { separateHulls, separateHullsInWorld } from "../src/model/collision.js";

/**
 * S311: separating hulls is the model's job, not the screen's.
 *
 * `src/ui/sea.js:3530` gathered the hulls out of four different state fields, called the pure
 * `separateHulls`, wrote the result back into the live objects and re-assembled `state.world` by
 * hand. That wrapper is what a headless tick cannot use: it reads the browser's `state`.
 *
 * The model already had the algorithm (`collision.js:87`). What it lacked was the one thing the
 * screen kept re-implementing: knowing WHICH hulls share the water and writing the corrected
 * positions back. These pin that, so the same separation can run on a server.
 */

/** A hull entry as the sea carries it: a position and the hull she was built from. */
const hullAt = (id, x, y, hullId = "zabra") => ({ id, x, y, heading: 0, hullId });

/** A world with the four groups the sea separates, so one call can be checked against all. */
const worldWith = ({ ship, escorts = [], squadrons = [], encounters = [] }) => ({
  ship,
  escorts,
  squadrons,
  encounters,
});

/** The model's separation with the catalogue's own reader, which is what the screen passes. */
const separateHullsInWorldWithCatalogue = (world, options = {}) =>
  separateHullsInWorld(world, { resolveLength: (entry) => hullById(entry.hullId)?.lengthM, ...options });

test("S311: two hulls on the same water point are pushed apart, in the world", () => {
  const world = worldWith({
    ship: hullAt("cap", 0, 0),
    encounters: [{ ...hullAt("e1", 0, 0), type: "enemy" }],
  });
  const apart = separateHullsInWorldWithCatalogue(world);
  const distance = Math.hypot(apart.ship.x - apart.encounters[0].x, apart.ship.y - apart.encounters[0].y);
  assert.ok(distance > 0, `two hulls on one point must be split: ${distance}`);
});

test("S311: the separation is pure — the world passed in is not touched", () => {
  const world = worldWith({
    ship: hullAt("cap", 0, 0),
    encounters: [{ ...hullAt("e1", 0, 0), type: "enemy" }],
  });
  const before = JSON.stringify(world);
  separateHullsInWorldWithCatalogue(world);
  assert.equal(JSON.stringify(world), before, "a pure step must not mutate its input");
});

test("S311: hulls already clear of each other do not move", () => {
  const far = 5000;
  const world = worldWith({
    ship: hullAt("cap", 0, 0),
    encounters: [{ ...hullAt("e1", far, 0), type: "enemy" }],
  });
  const apart = separateHullsInWorldWithCatalogue(world);
  assert.equal(apart.ship.x, 0, "a hull in clear water keeps her station");
  assert.equal(apart.encounters[0].x, far);
});

test("S311: every group the sea separates is covered — escorts and squadrons too", () => {
  // The screen gathered world.ship, state.escorts, squadrons[].ship, squadrons[].escorts and the
  // enemy encounters. A headless tick that forgot one of those groups would let those hulls overlap
  // on the server while the screen showed them apart.
  const world = worldWith({
    ship: hullAt("cap", 0, 0),
    escorts: [hullAt("esc1", 0, 0)],
    squadrons: [{ ship: hullAt("sq1", 0, 0), escorts: [hullAt("sq1e", 0, 0)] }],
    encounters: [{ ...hullAt("e1", 0, 0), type: "enemy" }],
  });
  const apart = separateHullsInWorldWithCatalogue(world);
  const points = [
    apart.ship,
    apart.escorts[0],
    apart.squadrons[0].ship,
    apart.squadrons[0].escorts[0],
    apart.encounters[0],
  ].map((hull) => `${Math.round(hull.x)},${Math.round(hull.y)}`);
  assert.equal(new Set(points).size, points.length, `all five hulls must end apart: ${points.join(" | ")}`);
});

test("S311: a treasure or a wreck is not a hull and keeps her place", () => {
  const world = worldWith({
    ship: hullAt("cap", 0, 0),
    encounters: [{ id: "t1", type: "treasure", x: 0, y: 0, hullId: "zabra" }],
  });
  const apart = separateHullsInWorldWithCatalogue(world);
  assert.equal(apart.encounters[0].x, 0, "a buoy is not pushed off her own water");
  assert.equal(apart.encounters[0].y, 0);
});

test("S311: an entry with no hull to measure is skipped, not crashed on", () => {
  const world = worldWith({
    ship: hullAt("cap", 0, 0, "no-existe"),
    encounters: [{ ...hullAt("e1", 0, 0), type: "enemy" }],
  });
  const apart = separateHullsInWorldWithCatalogue(world);
  assert.equal(apart.ship.x, 0, "a hull with no catalogue entry is left where she is");
});

test("S311: a world with one hull is returned untouched", () => {
  const world = worldWith({ ship: hullAt("cap", 0, 0) });
  const apart = separateHullsInWorldWithCatalogue(world);
  assert.equal(apart.ship.x, 0);
  assert.equal(apart.ship.y, 0);
});

test("S311: the screen's own wrapper and the model agree on the same sea", () => {
  // The screen used to gather and call `separateHulls` itself. Both roads must end in the same
  // positions, or the server and the player would see different seas.
  const world = worldWith({
    ship: hullAt("cap", 0, 0),
    escorts: [hullAt("esc1", 10, 0)],
    encounters: [{ ...hullAt("e1", 0, 0), type: "enemy" }],
  });
  const mine = separateHullsInWorldWithCatalogue(world);

  const gathered = [world.ship, world.escorts[0], world.encounters[0]].map((entry) => ({
    entry,
    x: entry.x,
    y: entry.y,
    lengthM: hullById(entry.hullId)?.lengthM,
  }));
  const theirs = separateHulls(gathered);
  assert.deepEqual(
    [mine.ship, mine.escorts[0], mine.encounters[0]].map((h) => [Math.round(h.x), Math.round(h.y)]),
    theirs.map((h) => [Math.round(h.x), Math.round(h.y)]),
    "the model's own wrapper must agree with a hand-written gather",
  );
});
