import test from "node:test";
import assert from "node:assert/strict";

import { createSeaState } from "../src/ui/sea-state.js";

/**
 * S191 — the sea's live state lives in one object, not in 26 loose module bindings.
 *
 * This is the step that makes splitting `sea.js` possible at all: today every one of its
 * twelve sections reads between 11 and 33 module bindings, so moving any section out
 * without a single place to read them from would break the screen.
 *
 * The object is not a rewrite of the rules: it is the same defaults the module already
 * had, in one place, so a section can be handed the state it needs.
 */

test("S191: a fresh sea has nothing sailing and nothing won", () => {
  const state = createSeaState();
  assert.equal(state.world, null);
  assert.equal(state.gold, 0);
  assert.equal(state.goldEarned, 0);
  assert.equal(state.playerCombat, null);
  assert.equal(state.fortCombat, null);
  assert.equal(state.victories, 0);
  assert.deepEqual(state.escorts, []);
  assert.deepEqual(state.squadrons, []);
  assert.deepEqual(state.fx, []);
  assert.deepEqual(state.markets, {});
  assert.deepEqual(state.supplyByHull, {});
});

test("S191: the voyage is not over and no level is pending", () => {
  const state = createSeaState();
  assert.equal(state.gameOver, false);
  assert.equal(state.gameOverAt, 0);
  assert.equal(state.gameOverShown, false);
  assert.equal(state.activeOrder, null);
  assert.equal(state.wasInPort, false);
  assert.equal(state.pendingLevel, null);
});

test("S191: the helm starts with no order, no throttle and real time", () => {
  const state = createSeaState();
  assert.equal(state.ui.throttle, 0);
  assert.equal(state.ui.rudder, 0);
  assert.equal(state.ui.timeScale, 1);
  assert.equal(state.ui.wasEngaged, false);
  assert.equal(state.ui.bannerUntil, 0);
  assert.deepEqual(state.ui.trail, []);
  assert.ok(state.ui.keys instanceof Set, "the pressed keys must be a Set");
});

test("S191: every mutable the module used to hold is on the object", () => {
  const state = createSeaState();
  // The 26 bindings that were module-level `let`s in ui/sea.js, plus the camera.
  for (const key of [
    "camera",
    "fleet",
    "runtimeShip",
    "world",
    "gold",
    "goldEarned",
    "markets",
    "marketElapsedS",
    "goldSynced",
    "playerCombat",
    "supplyByHull",
    "dryWarned",
    "fortCombat",
    "victories",
    "escorts",
    "gameOver",
    "gameOverAt",
    "gameOverShown",
    "fx",
    "squadrons",
    "captainCombat",
    "activeOrder",
    "wasInPort",
    "announcedLevel",
    "pendingLevel",
  ]) {
    assert.ok(key in state, `createSeaState() is missing "${key}"`);
  }
});

test("S191: two seas never share their collections", () => {
  const one = createSeaState();
  const two = createSeaState();
  one.escorts.push({ id: "a" });
  one.fx.push({ kind: "boom" });
  one.supplyByHull.a = 10;
  assert.deepEqual(two.escorts, [], "the escorts list must not be shared between voyages");
  assert.deepEqual(two.fx, [], "the effects list must not be shared between voyages");
  assert.deepEqual(two.supplyByHull, {}, "the supplies must not be shared between voyages");
  assert.notEqual(one.captainCombat, two.captainCombat, "the captains' combat must not be shared");
  assert.notEqual(one.ui.keys, two.ui.keys, "the pressed keys must not be shared");
  assert.notEqual(one.ui.trail, two.ui.trail, "the wake must not be shared");
});

test("S191: the state can be seeded with a fleet, as the boot does", () => {
  const fleet = { v: 1, captainId: "cap", ships: [{ id: "cap" }] };
  const state = createSeaState({ fleet, runtimeShip: { id: "cap" } });
  assert.equal(state.fleet, fleet);
  assert.deepEqual(state.runtimeShip, { id: "cap" });
});
