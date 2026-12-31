import test from "node:test";
import assert from "node:assert/strict";

import { GAME_KEY, FLEET_KEY, INTENT, applyIntent, readGame } from "../src/model/records.js";
import { createWorld, deserializeWorld, serializeWorld } from "../src/model/world.js";
import { combatRecordOf, savedCombatFor } from "../src/model/sea-combat-record.js";

const ship = (id) => ({
  id, name: id, commandId: id, speedKn: 5, yardId: null,
  condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
  crewAlive: { marino: 30 },
});
const ships = [ship("A"), ship("B"), ship("C")];
const fleet = (captainId = "A") => ({ ships, captainId });
const escortFleet = (captainId = "A") => ({
  ships: ships.map((entry) => entry.id === "B" ? { ...entry, commandId: "A" } : entry),
  captainId,
});
const a = { condition: { hull: 81 }, crew: { marino: 21 }, pieces: [{ rounds: 3 }] };
const b = { condition: { hull: 12 }, crew: { marino: 12 }, pieces: [{ rounds: 1 }] };
const c = { condition: { hull: 50 } };

function world(activeId) {
  const sea = createWorld(7, ships[0], 10, fleet());
  sea.activeId = activeId;
  return serializeWorld(sea);
}

function storageFor(game, sheet = fleet()) {
  const data = new Map([[GAME_KEY, JSON.stringify(game)], [FLEET_KEY, JSON.stringify(sheet)]]);
  const writes = [];
  return {
    data, writes,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { writes.push(key); data.set(key, String(value)); },
  };
}

function applyUnmutated(storage, intent) {
  const before = structuredClone(intent);
  const result = applyIntent(storage, intent);
  assert.deepEqual(intent, before, "the caller's intent and nested values are not mutated");
  return result;
}

function savedFor(storage, id, sheet = fleet()) {
  const savedGame = readGame(storage);
  return savedCombatFor({ savedWorld: deserializeWorld(savedGame.world), savedGame, shipId: id, fleet: sheet });
}

test("legacy B helm to newly launched A must not give A B's player", () => {
  const game = { gold: 10, world: world("B"), combat: { player: b } };
  const before = structuredClone(game);
  const storage = storageFor(game, escortFleet());
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "A" }).written, true);
  assert.equal(savedFor(storage, "A"), null);
  assert.deepEqual(savedFor(storage, "B"), b);
  assert.deepEqual(readGame(storage).combat, { escorts: { B: b } });
  assert.deepEqual(game, before);
});

test("promotion B to C leaves third helm A's player and keyed records alone", () => {
  const combat = { player: a, escorts: { B: b, C: c }, squadrons: { other: { crew: { marino: 2 } } } };
  const game = { gold: 10, world: world("A"), combat };
  const before = structuredClone(game);
  const storage = storageFor(game, fleet("B"));
  const intent = { kind: INTENT.purse, gold: 10, promoteFrom: "B", promoteTo: "C", context: { ...fleet("C"), activeId: "A" } };
  assert.equal(applyUnmutated(storage, intent).applied, true);
  assert.deepEqual(readGame(storage).combat, combat);
  assert.deepEqual(savedFor(storage, "A", fleet("C")), a);
  assert.deepEqual(game, before);
});

test("helm A to B to A swaps and restores both hulls' combat", () => {
  const combat = { player: a, escorts: { B: b }, squadrons: { other: c } };
  const storage = storageFor({ gold: 10, world: world("A"), combat }, escortFleet());
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "B" }).written, true);
  assert.deepEqual(readGame(storage).combat, { player: b, escorts: {}, squadrons: { other: c, A: a } });
  assert.deepEqual(savedFor(storage, "B"), b);
  assert.deepEqual(savedFor(storage, "A"), a);
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "A" }).written, true);
  assert.deepEqual(readGame(storage).combat, combat);
  assert.deepEqual(savedFor(storage, "A"), a);
  assert.deepEqual(savedFor(storage, "B"), b);
});

test("a helm change leaves combat unchanged when the old helm already has a keyed record", () => {
  const existingA = { condition: { hull: 44 } };
  const combat = { player: a, escorts: { A: existingA, B: b } };
  const storage = storageFor({ gold: 10, world: world("A"), combat }, escortFleet());
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "B" }).written, true);
  assert.deepEqual(readGame(storage).combat, combat);
});

test("a helm intent for the current helm is refused without writing", () => {
  const storage = storageFor({ gold: 10, world: world("A"), combat: { player: a, escorts: { B: b } } }, escortFleet());
  const bytes = storage.getItem(GAME_KEY);
  assert.deepEqual(applyUnmutated(storage, { kind: INTENT.helm, captainId: "A" }), {
    applied: false, written: false, reason: "already-at-helm",
  });
  assert.equal(storage.getItem(GAME_KEY), bytes);
  assert.deepEqual(storage.writes, []);
});

test("promotion when old captain B holds helm keeps the existing promotion values", () => {
  const storage = storageFor({ gold: 10, combat: { player: { condition: { hull: 100 }, crew: { marino: 30 } }, escorts: { C: c } } }, fleet("B"));
  const intent = { kind: INTENT.purse, gold: 10, promoteFrom: "B", promoteTo: "C", context: { ...fleet("C"), activeId: "B" } };
  assert.equal(applyUnmutated(storage, intent).written, true);
  const combat = readGame(storage).combat;
  assert.deepEqual(combat.player.condition, { hull: 50 });
  assert.deepEqual(combat.escorts.B.condition, { hull: 100 });
  assert.equal(combat.escorts.C, undefined);
});

test("promotion plus a helm change in the same intent swaps only once", () => {
  const storage = storageFor({ gold: 10, world: world("B"), combat: { player: b, escorts: { C: c } } }, fleet("B"));
  const intent = { kind: INTENT.purse, gold: 10, promoteFrom: "B", promoteTo: "C", helm: "C", context: { ...fleet("C"), activeId: "B" }, fleet: fleet("C") };
  assert.equal(applyUnmutated(storage, intent).written, true);
  assert.deepEqual(readGame(storage).combat, { player: c, escorts: { B: b } });
  assert.equal(deserializeWorld(readGame(storage).world).activeId, "C");
  assert.deepEqual(storage.writes, [GAME_KEY]);
});

test("fleet intent carrying a new helm also swaps combat", () => {
  const storage = storageFor({ gold: 10, world: world("A"), combat: { player: a, escorts: { B: b } } }, escortFleet());
  const intent = { kind: INTENT.fleet, fleet: escortFleet(), helm: "B" };
  assert.equal(applyUnmutated(storage, intent).applied, true);
  assert.deepEqual(readGame(storage).combat, { player: b, escorts: {}, squadrons: { A: a } });
  assert.equal(deserializeWorld(readGame(storage).world).activeId, "B");
});

test("when neither a helm nor a fleet captain is known, existing combat is not discarded", () => {
  const combat = { player: a, escorts: { B: b } };
  const storage = storageFor({ gold: 10, world: world(null), combat });
  storage.data.delete(FLEET_KEY);
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "B" }).written, true);
  assert.deepEqual(readGame(storage).combat, combat);
});

test("missing or stale activeId falls back to the old fleet captain", () => {
  for (const activeId of [null, "missing"]) {
    const storage = storageFor({ gold: 10, world: world(activeId), combat: { player: a, escorts: { B: b } } }, escortFleet());
    assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "B" }).written, true);
    assert.deepEqual(readGame(storage).combat, { player: b, escorts: {}, squadrons: { A: a } });
  }
});

test("helm promotes a keyed squadron captain into player", () => {
  const combat = { player: a, escorts: {}, squadrons: { B: b } };
  const storage = storageFor({ gold: 10, world: world("A"), combat });
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "B" }).written, true);
  assert.deepEqual(readGame(storage).combat, { player: b, escorts: {}, squadrons: { A: a } });
  assert.deepEqual(combat, { player: a, escorts: {}, squadrons: { B: b } });
});

test("helm does not add an empty combat table when no slot moves", () => {
  const combat = { squadrons: { C: c } };
  const storage = storageFor({ gold: 10, world: world("A"), combat });
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "B" }).written, true);
  assert.deepEqual(readGame(storage).combat, combat);
});

test("promotion of a squadron captain leaves a third helm's combat shape alone", () => {
  const combat = { player: a, squadrons: { B: b } };
  const storage = storageFor({ gold: 10, world: world("A"), combat }, fleet("C"));
  const intent = { kind: INTENT.purse, gold: 10, promoteFrom: "C", promoteTo: "B", context: { ...fleet("B"), activeId: "A" } };
  assert.equal(applyUnmutated(storage, intent).applied, true);
  assert.deepEqual(readGame(storage).combat, combat);
});

test("helm A to squadron B to A restores the original combat exactly", () => {
  const combat = { player: a, escorts: {}, squadrons: { B: b, other: c } };
  const storage = storageFor({ gold: 10, world: world("A"), combat });
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "B" }).written, true);
  assert.deepEqual(readGame(storage).combat, { player: b, escorts: {}, squadrons: { other: c, A: a } });
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "A" }).written, true);
  assert.deepEqual(readGame(storage).combat, combat);
});

test("helm accepts a legacy escort record for an independent captain", () => {
  const combat = { player: a, escorts: { B: b } };
  const storage = storageFor({ gold: 10, world: world("A"), combat });
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "B" }).written, true);
  assert.deepEqual(readGame(storage).combat, { player: b, escorts: {}, squadrons: { A: a } });
});

test("duplicate keyed captain records stay readable across both helm changes", () => {
  const combat = { player: a, escorts: { B: c }, squadrons: { B: b } };
  const storage = storageFor({ gold: 10, world: world("A"), combat });
  for (const helm of ["B", "A"]) {
    assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: helm }).written, true);
    const saved = readGame(storage).combat;
    assert.deepEqual(saved, combat);
    for (const [id, value] of [["A", a], ["B", b]]) {
      assert.deepEqual(combatRecordOf(saved, id, { ...fleet(), activeId: "A" }), value);
      assert.deepEqual(savedFor(storage, id), value);
    }
  }
});

test("promotion moves a keyed squadron captain when the old captain holds the helm", () => {
  const combat = { player: a, escorts: {}, squadrons: { B: b } };
  const storage = storageFor({ gold: 10, world: world("A"), combat });
  const intent = { kind: INTENT.purse, gold: 10, promoteFrom: "A", promoteTo: "B", context: { ...fleet("B"), activeId: "A" } };
  assert.equal(applyUnmutated(storage, intent).written, true);
  assert.deepEqual(readGame(storage).combat, { player: b, escorts: { A: a }, squadrons: {} });
});
