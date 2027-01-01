/**
 * S30: the boot restores a hull's saved fight in four different places.
 *
 * The same three writes — merge `condition`, merge `crew`, restore the rounds — were copied by
 * hand into the helm's escorts, the parked captains, the parked escorts and the player's own
 * combatant. Four copies of one rule is four chances to drift: S122 taught one of them that the
 * guns are rebuilt from the fleet sheet, S50 taught another that a refit drops the pieces but
 * keeps the damage, and nothing forced the other two to agree.
 *
 * `restoredCombatant` is that rule, once, next to the `restoredCombat` the player's slot already
 * uses. These tests pin what the four copies did, so the dedupe cannot quietly change a voyage.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { restoredCombatant } from "../src/ui/sea-combat-record.js";
import { restoredCombat } from "../src/model/sea-combat-record.js";

/** A hull as the sea builds her: whole, with her own guns loaded. */
const hull = () => ({
  condition: { hull: 100, crew: 100, rig: 100 },
  crew: { marino: 8, artillero: 2 },
  pieces: [
    { pieceId: "canon-60", ammoId: "bala-hierro", shotsLeft: 6, reloadTimer: 0 },
    { pieceId: "sacre", ammoId: "bala-hierro", shotsLeft: 4, reloadTimer: 1.5 },
  ],
});

test("S30: the saved condition and crew win, the fields it does not name are kept", () => {
  const saved = { condition: { hull: 40, crew: 30 }, crew: { marino: 3 } };
  const restored = restoredCombatant(hull(), saved);
  assert.equal(restored.condition.hull, 40, "the damage of the last voyage wins over the sheet");
  assert.equal(restored.condition.crew, 30);
  assert.equal(restored.condition.rig, 100, "a field the save does not name is kept");
  assert.equal(restored.crew.marino, 3);
  assert.equal(restored.crew.artillero, 2, "and the men the save does not name stay aboard");
});

test("S30: the saved rounds come back on the guns the hull carries today", () => {
  const saved = { pieces: [{ pieceId: "canon-60", ammoId: "bala-hierro", shotsLeft: 1, reloadTimer: 2 }] };
  const restored = restoredCombatant(hull(), saved);
  assert.equal(restored.pieces[0].shotsLeft, 1, "the spent rounds are remembered");
  assert.equal(restored.pieces[0].reloadTimer, 2);
  assert.equal(restored.pieces[1].shotsLeft, 4, "a piece the save does not reach keeps hers");
});

test("S30: a saved round the current gun cannot carry is not taken aboard", () => {
  // S122: the guns are rebuilt from the fleet sheet. A save written before a refit names an ammo
  // the new piece does not fire — here a pedrero, which fires stone only — and `restorePieces` is
  // what refuses it. The count of rounds still comes back.
  const saved = { pieces: [{ pieceId: "canon-60", ammoId: "bala-piedra", shotsLeft: 1 }] };
  const restored = restoredCombatant(hull(), saved);
  assert.equal(restored.pieces[0].ammoId, "bala-hierro", "the impossible ammo is not loaded");
  assert.equal(restored.pieces[0].shotsLeft, 1, "but the count of rounds still comes back");
});

test("S30: the combatant it was given is never mutated", () => {
  const original = hull();
  const restored = restoredCombatant(original, { condition: { hull: 1 }, crew: { marino: 1 } });
  assert.equal(original.condition.hull, 100, "the caller's hull is left as it was");
  assert.equal(restored.condition.hull, 1);
});

test("S30: with no usable record the hull comes back as she was", () => {
  const original = hull();
  for (const saved of [null, undefined, 42, "text"]) {
    assert.equal(restoredCombatant(original, saved), original, `saved=${JSON.stringify(saved)}`);
  }
  // An empty record is still an object, so the four copies merged it and got an equal hull back.
  // Pinned as equal and not as the same object: the dedupe must not change that answer.
  assert.deepEqual(restoredCombatant(original, []), original);
});

test("S30: a sea with no combatant stays without one", () => {
  // S207: a watched sea has no combatant on purpose. S237 taught `restoredCombat` this; the four
  // copies were only safe because every caller checked first, which is the fragility being removed.
  for (const none of [null, undefined]) {
    assert.equal(restoredCombatant(none, { condition: { hull: 10 } }), null);
  }
});

test("S30: the player's own slot keeps merging exactly as it did", () => {
  // The shared module is being edited, so the rule that already lived here is pinned again: the
  // player's combatant merges condition and crew and never touches her rounds (S237).
  const saved = { condition: { hull: 12 }, crew: { marino: 2 }, pieces: [{ shotsLeft: 0 }] };
  const merged = restoredCombat(hull(), saved);
  assert.equal(merged.condition.hull, 12);
  assert.equal(merged.crew.marino, 2);
  assert.equal(merged.pieces[0].shotsLeft, 6, "the pieces are not this function's business");
});

test("S30: the restored combatant is a NEW object, so a later step must read it, not the old one", () => {
  // The regression this pins, found by `smoke-two-captains` and by no unit test:
  // `refreshStatus` mutates the combatant it is given and returns the same object. A caller that
  // refreshed the PRE-restore object and then stored the restored one kept a hull "fighting" with
  // zero hull, which is the ghost `S205-A` exists to prune off the fleet sheet.
  const original = hull();
  original.condition.hull = 0;
  original.status = "fighting";
  const restored = restoredCombatant(original, { condition: { hull: 0 } });
  assert.notEqual(restored, original, "the restore answers a new object");
  // So the status has to be derived on the object that is kept. Deriving it on `original` is the
  // defect: the answer would be thrown away.
  assert.equal(original.status, "fighting", "the caller's object was never touched by the restore");
  assert.equal(restored.condition.hull, 0, "the damage did land on the restored copy");
});
