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
