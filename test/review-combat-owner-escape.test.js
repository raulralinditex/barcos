import test from "node:test";
import assert from "node:assert/strict";

import { GAME_KEY, FLEET_KEY, INTENT, applyIntent, readGame } from "../src/model/records.js";
import { combatRecordOf, savedCombatFor } from "../src/model/sea-combat-record.js";
import { createWorld, deserializeWorld, serializeWorld } from "../src/model/world.js";

const ship = (id, commandId = id) => ({
  id, name: id, commandId, speedKn: 5, yardId: null,
  condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
  crewAlive: { marino: 30 },
});
const a = { condition: { hull: 81 }, crew: { marino: 21 }, pieces: [{ rounds: 3 }] };
const b = { condition: { hull: 62 }, crew: { marino: 12 }, pieces: [{ rounds: 1 }] };
const x = { condition: { hull: 43 }, crew: { marino: 8 } };
const other = { condition: { hull: 29 }, crew: { marino: 4 } };

function storageFor(game, sheet) {
  const data = new Map([[GAME_KEY, JSON.stringify(game)], [FLEET_KEY, JSON.stringify(sheet)]]);
  const writes = [];
  return {
    data, writes,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => { writes.push(key); data.set(key, String(value)); },
  };
}

function fixture(activeId, combat, ids = ["A", "B"], commanded = false) {
  const ships = ids.map((id) => ship(id, commanded && id === "B" ? "A" : id));
  const fleet = { ships, captainId: "A" };
  const sea = createWorld(7, ships[0], 10, fleet);
  sea.activeId = activeId;
  const game = { gold: 10, world: serializeWorld(sea), combat };
  return { storage: storageFor(game, fleet), fleet, game };
}

function applyUnmutated(storage, intent) {
  const before = structuredClone(intent);
  const result = applyIntent(storage, intent);
  assert.deepEqual(intent, before);
  return result;
}

function records(combat) {
  return [combat.player, ...Object.values(combat.escorts ?? {}),
    ...Object.entries(combat.squadrons ?? {}).flatMap(([id, value]) =>
      id === "escorts" ? Object.values(value) : [value])]
    .filter((record) => record != null)
    .map((record) => JSON.stringify(record)).sort();
}

test("an absent new helm leaves its parked record and all combat unchanged", () => {
  const combat = { player: a, squadrons: { X: x, B: b } };
  const before = structuredClone(combat);
  const { storage, game } = fixture("A", combat);
  assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "X" }).applied, true);
  assert.deepEqual(readGame(storage).combat.squadrons.X, x);
  assert.deepEqual(readGame(storage).combat, before);
  assert.deepEqual(game.combat, before);
});

test("reserved helm ids in either direction leave all combat unchanged", async (t) => {
  for (const id of ["player", "escorts", "squadrons"]) {
    for (const [from, to] of [["A", id], [id, "A"]]) {
      await t.test(`${from} -> ${to}`, () => {
        const combat = { player: a, escorts: from === "A" ? { [id]: b } : {},
          squadrons: { ...(from === "A" ? {} : { A: b }), escorts: { C: other } } };
        const before = structuredClone(combat);
        const { storage, game } = fixture(from, combat, ["A", id]);
        assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: to }).applied, true);
        assert.deepEqual(readGame(storage).combat, before);
        assert.deepEqual(game.combat, before);
      });
    }
  }
});

test("reserved promotion ids in either direction leave all combat unchanged", async (t) => {
  for (const id of ["player", "escorts", "squadrons"]) {
    for (const [from, to] of [["A", id], [id, "A"]]) {
      await t.test(`${from} -> ${to}`, () => {
        const combat = { player: a, escorts: from === "A" ? { [id]: b } : {},
          squadrons: { ...(from === "A" ? {} : { A: b }), escorts: { C: other } } };
        const before = structuredClone(combat);
        const { storage, fleet, game } = fixture(from, combat, ["A", id]);
        const intent = { kind: INTENT.purse, gold: 10, promoteFrom: from, promoteTo: to,
          context: { ...fleet, activeId: from } };
        assert.equal(applyUnmutated(storage, intent).applied, true);
        assert.deepEqual(readGame(storage).combat, before);
        assert.deepEqual(game.combat, before);
      });
    }
  }
});

test("occupied old-helm key makes the transaction leave both records intact", async (t) => {
  for (const slot of ["escorts", "squadrons"]) {
    await t.test(slot, () => {
      const combat = { player: a, [slot]: { A: x, B: b } };
      const { storage } = fixture("A", combat);
      assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: "B" }).applied, true);
      assert.deepEqual(readGame(storage).combat, combat);
    });
  }
});

test("occupied old-promotion key makes the transaction leave both records intact", () => {
  const combat = { player: a, escorts: { A: x, B: b } };
  const { storage, fleet } = fixture("A", combat);
  const intent = { kind: INTENT.purse, gold: 10, promoteFrom: "A", promoteTo: "B",
    context: { ...fleet, activeId: "A" } };
  assert.equal(applyUnmutated(storage, intent).applied, true);
  assert.deepEqual(readGame(storage).combat, combat);
});

test("promotion with duplicate new-helm keys preserves combat", () => {
  const combat = { player: a, escorts: { B: x }, squadrons: { B: b } };
  const { storage, fleet } = fixture("A", combat);
  const intent = { kind: INTENT.purse, gold: 10, promoteFrom: "A", promoteTo: "B", helm: "B",
    context: { ...fleet, activeId: "A" }, fleet };
  assert.equal(applyUnmutated(storage, intent).applied, true);
  assert.deepEqual(readGame(storage).combat, combat);
});

test("duplicate new-helm keys preserve both readers across a round trip", () => {
  const combat = { player: a, escorts: { B: x }, squadrons: { B: b } };
  const { storage, fleet } = fixture("A", combat);
  for (const [helm, otherId] of [["B", "A"], ["A", "B"]]) {
    assert.equal(applyUnmutated(storage, { kind: INTENT.helm, captainId: helm }).applied, true);
    const game = readGame(storage);
    assert.deepEqual(game.combat, combat);
    for (const [id, value] of [[helm, helm === "A" ? a : b], [otherId, otherId === "A" ? a : b]]) {
      // The unchanged fallback keeps player owned by A; keyed B remains readable independently.
      assert.deepEqual(combatRecordOf(game.combat, id, { ...fleet, activeId: "A" }), value);
      assert.deepEqual(savedCombatFor({ savedWorld: deserializeWorld(game.world), savedGame: game, shipId: id, fleet }), value);
    }
  }
});

test("helm transactions conserve record values and their readable owners", async (t) => {
  for (const oldHelm of ["A", "B"]) {
    for (const newHelm of ["A", "B", "X", "escorts"]) {
      for (const placement of ["player", "escorts", "squadrons"]) {
        for (const commanded of [false, true]) {
          for (const occupied of [false, true]) {
            for (const duplicate of [false, true]) {
              await t.test(`${oldHelm} -> ${newHelm}, ${placement}, commanded=${commanded}, occupied=${occupied}, duplicate=${duplicate}`, () => {
                const otherId = oldHelm === "A" ? "B" : "A";
                const target = newHelm === "X" ? "X" : otherId;
                const combat = { player: a, squadrons: { escorts: { C: other } } };
                if (placement !== "player") combat[placement] = { ...combat[placement], [target]: b };
                if (duplicate && placement !== "player") {
                  const second = placement === "escorts" ? "squadrons" : "escorts";
                  combat[second] = { ...combat[second], [target]: other };
                }
                if (occupied) combat.escorts = { ...combat.escorts, [oldHelm]: x };
                const before = structuredClone(combat);
                const { storage, fleet } = fixture(oldHelm, combat, ["A", "B", "escorts"], commanded);
                const prior = Object.fromEntries([oldHelm, target].map((id) => [id,
                  combatRecordOf(combat, id, { ...fleet, activeId: oldHelm })]));
                const result = applyUnmutated(storage, { kind: INTENT.helm, captainId: newHelm });
                if (oldHelm === newHelm) {
                  assert.equal(result.applied, false);
                  assert.deepEqual(readGame(storage).combat, before);
                  assert.deepEqual(storage.writes, []);
                  return;
                }
                assert.equal(result.applied, true);
                const after = readGame(storage).combat;
                assert.deepEqual(records(after), records(before));
                // A refused combat move retains the old owner, even if the world helm changes.
                const owner = JSON.stringify(after) === JSON.stringify(before) ? oldHelm : newHelm;
                for (const [id, value] of Object.entries(prior)) {
                  if (value !== null) assert.deepEqual(combatRecordOf(after, id, { ...fleet, activeId: owner }), value);
                }
              });
            }
          }
        }
      }
    }
  }
});
