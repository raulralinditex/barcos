import test from "node:test";
import assert from "node:assert/strict";
import { createSeaState } from "../src/ui/sea-state.js";

// Characterization, not new defaults: boot and fort resolution own these late fields.
test("sea boot-owned yard fields remain absent until initialization", () => {
  const state = createSeaState();
  for (const key of ["yards", "activeYardId"]) {
    assert.equal(state[key], undefined);
    assert.equal(Object.hasOwn(state, key), false);
    assert.equal(Object.keys(state).includes(key), false);
  }
  state.yards = null; // A mode without map yards is distinct from a not-yet-loaded map.
  assert.equal(Object.hasOwn(state, "yards"), true);
  assert.equal(state.yards, null);
  state.activeYardId = "puerto-casa";
  assert.equal(state.activeYardId, "puerto-casa");
});

test("late initialization and fleet-save ownership do not leak between seas", () => {
  const first = createSeaState();
  const second = createSeaState();
  first.yards = { forts: { "puerto-casa": { status: "fighting" } } };
  first.activeYardId = "puerto-casa";
  assert.equal(Object.hasOwn(second, "yards"), false);
  assert.equal(Object.hasOwn(second, "activeYardId"), false);
  for (const state of [first, second]) {
    assert.equal(Object.hasOwn(state, "lostHullIds"), false);
    assert.equal(Object.hasOwn(state, "seaHoldsChanged"), false);
  }
});
