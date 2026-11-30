/**
 * S202: which slot of the sea save belongs to a hull.
 *
 * The player reported the family of it (verbatim): "cuando tengo dos capitanas, y una no esta
 * activa, no responde al fuego enemigo". The sea keeps three kinds of combatant — `player`,
 * `escorts` and `squadrons` — and the shipyard only knew the first two, deciding by
 * `fleet.captainId === shipId`. A captain who was not the fleet's own was looked up as an
 * escort, found nothing, and every rearm and repair bought in the yard was lost.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  COMBAT_SLOT,
  combatRecordOf,
  combatSlotOf,
  withCombatRecord,
} from "../src/model/sea-combat-record.js";

const fleet = () => ({
  captainId: "a",
  ships: [
    { id: "a", commandId: "a" },
    { id: "a-escort", commandId: "a" },
    { id: "b", commandId: "b" },
    { id: "b-escort", commandId: "b" },
  ],
});

test("S202: the captain under the helm is `player`", () => {
  assert.equal(combatSlotOf("a", { ...fleet(), activeId: "a" }), COMBAT_SLOT.player);
});

test("S202: a captain the player parked is under `squadrons`, not under `escorts`", () => {
  // The defect: `fleet.captainId` is `a`, so the old rule called `b` an escort and looked her
  // up under `combat.escorts.b`, where the sea never writes a captain.
  assert.equal(combatSlotOf("b", { ...fleet(), activeId: "a" }), COMBAT_SLOT.squadron);
});

test("S202: an escort belongs to the command she answers to", () => {
  const ids = { ...fleet(), activeId: "a" };
  assert.equal(combatSlotOf("a-escort", ids), COMBAT_SLOT.escort);
  // An escort of a parked captain is still an escort: the sea writes them under `escorts`.
  assert.equal(combatSlotOf("b-escort", ids), COMBAT_SLOT.escort);
});

test("S202: a record that already carries the hull is the authority", () => {
  // A save written before this rule is read by what it holds, not by what the fleet says.
  const record = { player: {}, escorts: { b: { condition: { hull: 40 } } }, squadrons: {} };
  assert.equal(
    combatSlotOf("b", { ...fleet(), activeId: "a", record }),
    COMBAT_SLOT.escort,
    "she is written as an escort there, so that is where she is read from",
  );
  const parked = { player: {}, escorts: {}, squadrons: { b: { condition: { hull: 40 } } } };
  assert.equal(combatSlotOf("b", { ...fleet(), activeId: "a", record: parked }), COMBAT_SLOT.squadron);
});

test("S202: a broken id answers null and never throws", () => {
  for (const id of [null, undefined, 42, {}]) {
    assert.equal(combatSlotOf(id, { ...fleet(), activeId: "a" }), null);
  }
});

test("S202: the record is read from the slot she belongs to", () => {
  const combat = {
    player: { pieces: ["p"] },
    escorts: { "b-escort": { pieces: ["e"] } },
    squadrons: { b: { pieces: ["s"] } },
  };
  const ids = { ...fleet(), activeId: "a" };
  assert.deepEqual(combatRecordOf(combat, "a", ids), { pieces: ["p"] });
  assert.deepEqual(combatRecordOf(combat, "b-escort", ids), { pieces: ["e"] });
  // The one the old rule could not find.
  assert.deepEqual(combatRecordOf(combat, "b", ids), { pieces: ["s"] });
  assert.equal(combatRecordOf(combat, "nobody", ids), null);
});

test("S202: writing a hull creates her slot and leaves the others alone", () => {
  const combat = { player: { pieces: ["p"] }, escorts: {}, squadrons: {} };
  const ids = { ...fleet(), activeId: "a" };
  const written = withCombatRecord(combat, "b", { condition: { hull: 90 } }, ids);
  assert.deepEqual(written.squadrons.b, { condition: { hull: 90 } });
  assert.deepEqual(written.player, { pieces: ["p"] }, "the active captain is untouched");
  // A second write merges instead of replacing.
  const again = withCombatRecord(written, "b", { crew: { marino: 3 } }, ids);
  assert.deepEqual(again.squadrons.b, { condition: { hull: 90 }, crew: { marino: 3 } });
});

test("S202: writing the active captain keeps her in `player`", () => {
  const combat = { player: { condition: { hull: 10 } }, escorts: {}, squadrons: {} };
  const ids = { ...fleet(), activeId: "a" };
  const written = withCombatRecord(combat, "a", { condition: { hull: 100 } }, ids);
  assert.deepEqual(written.player.condition, { hull: 100 });
  assert.deepEqual(written.squadrons, {}, "and does not create a squadron entry for her");
});

test("S202: broken input is returned as it came, never thrown", () => {
  assert.equal(withCombatRecord(null, "b", {}, {}), null);
  assert.equal(withCombatRecord({}, null, {}, {}).constructor, Object);
  assert.equal(combatRecordOf(null, "b", {}), null);
});

/**
 * The repair that was lost on the next voyage.
 *
 * The player reported it (verbatim): "la capitana, la reparo y aparece reparada en el astillero,
 * pero cuando zarpo, aparece no reparada". The shipyard patches `combat.player` only when the
 * helm slot already holds a record. A save that names no helm (`activeId: null`) is exactly the
 * ordinary case — the yard never writes `activeId` — and the fleet's own captain was resolving
 * to `squadrons`, a slot the sea never writes for her and the boot never reads. The patch was
 * computed and then thrown away by the guard, so the yard showed her repaired and the sea did not.
 */
test("S232: with no helm named, the fleet's own captain is `player`, not `squadrons`", () => {
  const ids = { ...fleet(), activeId: null };
  assert.equal(
    combatSlotOf("a", ids),
    COMBAT_SLOT.player,
    "the fleet captain is the hull the sea boots at the helm, so her record is `player`",
  );
  // The other captain is still parked: this must not turn every captain into `player`.
  assert.equal(combatSlotOf("b", ids), COMBAT_SLOT.squadron);
});

test("S232: a repair of the fleet's own captain lands in the slot the sea reads", () => {
  const ids = { ...fleet(), activeId: null };
  const record = { player: { condition: { hull: 42 }, crew: {} } };
  const repaired = withCombatRecord(record, "a", { condition: { hull: 100 } }, ids);
  assert.equal(
    combatRecordOf(repaired, "a", ids)?.condition?.hull,
    100,
    "the repair has to be readable back from the slot the sea reads on boot",
  );
  assert.equal(repaired.player.condition.hull, 100, "`player` is the slot the sea boots from");
});

test("S232: an unknown helm never steals the fleet captain's record", () => {
  // A stale id naming a hull that is no longer in the fleet: the fleet captain still holds the
  // helm, so she must not be parked under `squadrons` and lose her repair.
  const ids = { captainId: "a", activeId: "gone", ships: [{ id: "a", commandId: "a" }] };
  assert.equal(combatSlotOf("a", ids), COMBAT_SLOT.player);
});
