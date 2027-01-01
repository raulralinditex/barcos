import test from "node:test";
import assert from "node:assert/strict";
import {
  missionOf,
  normaliseMissions,
  serializeMissions,
  withMission,
} from "../src/model/mission-store.js";

/**
 * S395: the missions a sea carries, one per captain.
 *
 * The player's approval was for a mission that survives a reload: "visto bueno dado". The store
 * is a plain map keyed by captain id, so the sea save only has to carry one field and a record
 * written before this rule opens with no missions at all.
 */

const mission = {
  mode: "free",
  budget: 2000,
  phase: "toBuy",
  buyYardId: null,
  sellYardId: null,
  commodityId: null,
  manifest: [],
  cargoKg: 0,
  cost: 0,
  earned: 0,
  waitingReason: null,
};

test("S395: la misión se guarda por capitana y se lee por capitana", () => {
  const store = withMission({}, "capitana-1", mission);
  assert.deepEqual(missionOf(store, "capitana-1"), mission);
  assert.equal(missionOf(store, "capitana-2"), null);
});

test("S395: una misión que se cancela sale del registro", () => {
  const store = withMission(withMission({}, "capitana-1", mission), "capitana-1", null);
  assert.deepEqual(store, {});
  assert.equal(missionOf(store, "capitana-1"), null);
});

test("S395: el registro viaja como objeto plano", () => {
  const store = withMission({}, "capitana-1", mission);
  assert.deepEqual(serializeMissions(store), { "capitana-1": mission });
  assert.deepEqual(serializeMissions({}), {});
});

test("S395: un guardado anterior no tiene misiones y abre limpio", () => {
  assert.deepEqual(normaliseMissions(undefined), {});
  assert.deepEqual(normaliseMissions(null), {});
  assert.deepEqual(normaliseMissions("basura"), {});
  assert.deepEqual(normaliseMissions([]), {});
});

test("S395: una misión rota se descarta y las buenas se conservan", () => {
  const restored = normaliseMissions({
    "capitana-1": mission,
    "capitana-2": { ...mission, budget: "mucho" },
    "capitana-3": { ...mission, phase: "volando" },
    "capitana-4": { ...mission, budget: -5 },
  });
  assert.deepEqual(Object.keys(restored), ["capitana-1"]);
  assert.equal(restored["capitana-1"].budget, 2000);
});
