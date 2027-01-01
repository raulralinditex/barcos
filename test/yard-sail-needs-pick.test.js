import test from "node:test";
import assert from "node:assert/strict";
import { canSailOutOf } from "../src/model/fleet.js";

/**
 * S461: the sail button is dead until the player picks a captain.
 *
 * The player's decision (verbatim): "lo dejamos como esta, pero si no hay ninguna capitana
 * seleccionada el boton zarpar esta desactivado".
 *
 * Why it is a rule and not a screen detail: the button and the Escape key must agree, and the
 * ambiguity behind it is real. With captains moored at the yard and the fleet's own captain at sea,
 * "Zarpar" with nothing picked used to sail nobody and take the player to the water with the captain
 * who was already sailing — a hull with nothing to do with the yard she had opened. A control that
 * looks pressable and then does something unrelated is the screen lying.
 *
 * The rule is the pick, and only the pick: no captain chosen, no departure. Escape keeps its own
 * job (leaving a visit moves nobody), which is why this is a separate question from `canSailOut`.
 */
const hull = (id, fields = {}) => ({ id, commandId: id, speedKn: 5, ...fields });
const YARD = "ensenada-abierta";

test("S461: with no captain picked, the sail button is disabled", () => {
  const fleet = {
    captainId: "capA",
    ships: [hull("capA", { yardId: null }), hull("capB", { yardId: YARD }), hull("capC", { yardId: YARD })],
  };
  assert.equal(
    canSailOutOf(fleet, YARD, { pickedId: null }),
    false,
    "a yard full of captains still sails nobody until the player picks one",
  );
});

test("S461: with a captain of this yard picked, it is enabled", () => {
  const fleet = {
    captainId: "capA",
    ships: [hull("capA", { yardId: null }), hull("capB", { yardId: YARD }), hull("capC", { yardId: YARD })],
  };
  assert.equal(canSailOutOf(fleet, YARD, { pickedId: "capC" }), true, "the picked commander is hers to sail");
});

test("S461: a pick that is not a commander of this yard enables nothing", () => {
  // The other half: the pick has to mean something. A hull moored elsewhere, or one that does not
  // command, is not a captain this yard can send.
  const fleet = {
    captainId: "capA",
    ships: [hull("capA", { yardId: null }), hull("capB", { yardId: "puerto-casa" })],
  };
  assert.equal(canSailOutOf(fleet, YARD, { pickedId: "capB" }), false, "she is not at this yard");
  assert.equal(canSailOutOf(fleet, YARD, { pickedId: "ghost" }), false, "and an unknown id is no pick");
});
