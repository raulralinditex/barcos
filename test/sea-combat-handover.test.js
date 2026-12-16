import assert from "node:assert/strict";
import test from "node:test";

import { handOverCommand } from "../src/model/sea-combat.js";

/**
 * S336: who takes the helm when the captain is lost is a pure decision.
 *
 * `handOverCommand` in `src/ui/sea.js` was the last function of the combat tick that could not run
 * without a browser: it searched the whole water for the next hull in line, buried the lost
 * captain, rebuilt the sea's own `ship` record, pruned the squadron — and saved three times in the
 * middle of it. A headless tick needs the decision; the saves and the banner are the screen's.
 *
 * The step answers `{ handed, reason, helm, buried, events }`:
 *
 * - `handed` is whether the wheel changed hands this tick.
 * - `reason` says why nothing happened when nothing did: `captain-afloat`, `no-survivor`,
 *   `captain-not-lost`.
 * - `helm` is the hull that took over, as the sea has to write her: her id, her position, her speed
 *   and the turn factor of her hull, so the screen never looks anything up again.
 * - `buried` is the id of the captain who is gone, and whether she was sunk or struck.
 */

/** A combatant with a status, which is all this rule reads. */
const hull = (id, status = "fighting", overrides = {}) => ({
  id,
  name: id,
  x: 100,
  y: 50,
  heading: 0,
  currentSpeedKn: 3,
  speedKn: 6,
  hullId: "galeon-pequeno",
  combat: { status, condition: { hull: status === "sunk" ? 0 : 80, crew: 60 } },
  ...overrides,
});

const fleetOf = (ships, captainId) => ({ ships, captainId });

test("S336: a lost captain hands the wheel to the first hull still fighting", () => {
  const captain = hull("cap", "sunk");
  const next = hull("escort-1");
  const answer = handOverCommand({
    line: [captain, next],
    fleet: fleetOf([{ id: "cap" }, { id: "escort-1" }], "cap"),
    captainId: "cap",
  });

  assert.equal(answer.handed, true);
  assert.equal(answer.helm.id, "escort-1");
  assert.equal(answer.helm.x, 100, "the new captain keeps her own position");
  assert.equal(answer.helm.currentSpeedKn, 3, "and her own speed, not the lost one's");
  // Her hull's spec is catalogue knowledge, not this rule's: the model says WHO takes the wheel and
  // the screen reads what she is. A model handed a lookup table is not pure.
  assert.equal(answer.helm.hullId, undefined, "the step does not invent a hull spec");
});

test("S336: the lost captain is buried with the way she went", () => {
  const answer = handOverCommand({
    line: [hull("cap", "sunk"), hull("escort-1")],
    fleet: fleetOf([{ id: "cap" }, { id: "escort-1" }], "cap"),
    captainId: "cap",
  });
  assert.deepEqual(answer.buried, { id: "cap", status: "sunk" });
});

test("S336: a captain still afloat keeps the wheel", () => {
  const answer = handOverCommand({
    line: [hull("cap"), hull("escort-1")],
    fleet: fleetOf([{ id: "cap" }, { id: "escort-1" }], "cap"),
    captainId: "cap",
  });
  assert.equal(answer.handed, false);
  assert.equal(answer.reason, "captain-not-lost");
});

test("S336: a captain with no combatant yet is not a dead captain", () => {
  // S205-B: the boot builds the combatant a few lines later, and a squadron switch can leave it
  // null for a frame. Burying her here took a living hull off the fleet sheet at every boot.
  const answer = handOverCommand({
    line: [{ id: "cap", x: 10, y: 10, combat: null }],
    fleet: fleetOf([{ id: "cap" }], "cap"),
    captainId: "cap",
  });
  assert.equal(answer.handed, false);
  assert.equal(answer.reason, "captain-not-lost");
});

test("S336: with nobody left in her line, another captain afloat takes the helm", () => {
  const answer = handOverCommand({
    line: [hull("cap", "sunk")],
    fleet: fleetOf([{ id: "cap" }, { id: "other" }], "cap"),
    captainId: "cap",
    afloat: [{ id: "other" }],
  });
  assert.equal(answer.handed, true);
  assert.equal(answer.helm.id, "other", "the sea has another captain to steer");
  assert.equal(answer.buried.id, "cap");
});

test("S336: with no survivor at all, the sea is over and nothing changes hands", () => {
  const answer = handOverCommand({
    line: [hull("cap", "sunk")],
    fleet: fleetOf([{ id: "cap" }], "cap"),
    captainId: "cap",
    afloat: [],
  });
  assert.equal(answer.handed, false);
  assert.equal(answer.reason, "no-survivor");
});

test("S336: the step never writes what it was given", () => {
  const line = [hull("cap", "sunk"), hull("escort-1")];
  const fleet = fleetOf([{ id: "cap" }, { id: "escort-1" }], "cap");
  const before = JSON.stringify({ line, fleet });
  handOverCommand({ line, fleet, captainId: "cap" });
  assert.equal(JSON.stringify({ line, fleet }), before, "a pure step never mutates its input");
});

test("S336: broken input never throws", () => {
  for (const input of [null, {}, { line: null }]) {
    const answer = handOverCommand(input);
    assert.equal(answer.handed, false);
    assert.ok(answer.reason);
  }
});
