import test from "node:test";
import assert from "node:assert/strict";
import { availableHulls, availablePieces, reconcileLoadout } from "../src/model/country.js";
import { foundingOwnersOf, nationOfYard } from "../src/model/yard-nation.js";

const ids = (entries) => entries.map((entry) => entry.id);

test("S6: a conquered yard sells its founding nation's hulls and pieces", () => {
  const founding = foundingOwnersOf({ owners: { home: "player", captured: "player" } });
  const home = nationOfYard(founding, "home", "inglaterra");
  const captured = nationOfYard(founding, "captured", "inglaterra");
  assert.equal(home, "inglaterra");
  assert.equal(captured, "espana");
  assert.ok(ids(availableHulls(home)).includes("galeon-pequeno"));
  assert.ok(!ids(availableHulls(captured)).includes("galeon-pequeno"));
  assert.ok(ids(availableHulls(captured)).includes("patache"));
  assert.ok(ids(availablePieces(home)).includes("minion"));
  assert.ok(!ids(availablePieces(captured)).includes("minion"));
});

test("S6: reconciliation replaces an unavailable hull and drops unavailable pieces", () => {
  const shared = { pieceId: "falcon", qty: 2 };
  const draft = { hullId: "galeon-pequeno", batteries: [{ pieceId: "minion", qty: 2 }, shared] };
  const result = reconcileLoadout(draft, "espana");
  assert.deepEqual(result, { hullId: ids(availableHulls("espana"))[0], batteries: [shared], changed: true });
  assert.equal(draft.batteries.length, 2);
});

test("S6: reconciliation preserves an available hull and pieces", () => {
  const draft = { hullId: "patache", batteries: [{ pieceId: "falcon", qty: 2 }] };
  assert.deepEqual(reconcileLoadout(draft, "espana"), { ...draft, changed: false });
});
