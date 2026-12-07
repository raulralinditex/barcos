/**
 * S278: a sail that has not entered the fight is not a target the fight can damage.
 *
 * Measured crash, with a stack: `TypeError: Cannot read properties of null (reading 'status')`
 * at `applyDamage` (`src/model/combat.js:778`), called from `processCombat`
 * (`src/ui/sea.js:4073`), called from `frame`.
 *
 * `allies()` built the fleet's firing line with `combat: escort.combat` for every escort, and an
 * escort that has not engaged yet has no combatant at all — the sea creates it on her first
 * volley. So the enemy's nearest-target search could pick a hull whose `combat` is `null`, aim at
 * her, land the shot, and hand `null` to `applyDamage`, which reads `.status` before anything else.
 *
 * The rule this file pins: a hull the fight cannot damage must not be offered to the fight. The
 * consequence the player sees is the frame loop dying, which is the "sails painted on the water
 * that do not move" family of bugs this game has already been bitten by twice (S235, S249).
 */

import test from "node:test";
import assert from "node:assert/strict";

import { applyDamage } from "../src/model/combat.js";

/** A combatant of the shape the fight uses, already engaged. */
function combatant({ hull = 100 } = {}) {
  return {
    id: "cap",
    name: "Captain",
    status: "fighting",
    hullToughness: 1,
    condition: { hull, rigging: 100, crew: 100 },
    crewDamagePool: 0,
  };
}

test("S278: damage on a fighting hull lands, which is the case that must keep working", () => {
  const ship = combatant({ hull: 100 });
  const { combatant: after } = applyDamage(ship, { hull: 10, rigging: 0, crew: 0 });
  assert.equal(after.condition.hull, 90);
});

test("S278: a hull with no combatant takes no damage and does not throw", () => {
  // The crash: the sea handed `null` here because the escort had not engaged yet. Returning
  // "nothing happened" is the honest answer — she is not in the fight, so the fight cannot hurt
  // her — and it keeps the frame loop alive, which is what the player actually loses otherwise.
  for (const nothing of [null, undefined]) {
    const result = applyDamage(nothing, { hull: 10, rigging: 5, crew: 3 });
    assert.deepEqual(result, { combatant: nothing, casualties: 0 });
  }
});

test("S278: a hull that already struck or sank takes no more damage", () => {
  // The rule the guard has to preserve: only a fighting hull feels a shot.
  for (const status of ["sunk", "surrendered"]) {
    const done = { ...combatant(), status };
    const { casualties } = applyDamage(done, { hull: 50, rigging: 50, crew: 50 });
    assert.equal(casualties, 0, `a ${status} hull must not take damage`);
    assert.equal(done.condition.hull, 100, `a ${status} hull must keep her hull`);
  }
});
