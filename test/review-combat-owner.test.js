import test from "node:test";
import assert from "node:assert/strict";
import * as records from "../src/model/sea-combat-record.js";

// Before the helper exists, exercise the actual old boot expression as the RED oracle.
const oldBoot = ({ savedWorld, savedGame, shipId }) =>
  savedWorld?.combat?.[shipId] ?? savedGame?.combat?.player ?? null;
const savedCombatFor = (args) => records.savedCombatFor ? records.savedCombatFor(args) : oldBoot(args ?? {});
const a = { condition: { hull: 45, rigging: 58 }, crew: { marino: 34 }, pieces: [{ shotsLeft: 7 }] };
const b = { condition: { hull: 83, rigging: 91 }, crew: { marino: 38 }, pieces: [{ shotsLeft: 25 }] };
const fleet = { captainId: "hull-b", ships: [
  { id: "hull-a", commandId: "hull-a" },
  { id: "hull-b", commandId: "hull-b" },
] };
// Promotion swaps player/escorts in the game record; sailing A names A in the world.
const promoted = () => ({
  savedWorld: { activeId: "hull-a" },
  savedGame: { combat: { player: structuredClone(b), escorts: { "hull-a": structuredClone(a) } } },
  fleet: structuredClone(fleet),
});

test("A sailing after B's promotion restores A, not the player record now owned by B", () => {
  const args = { ...promoted(), shipId: "hull-a" };
  assert.deepEqual(oldBoot(args), b, "the former inline fallback demonstrates the wrong owner");
  assert.deepEqual(savedCombatFor(args), a);
});

test("B sailing after promotion restores B's player record", () => {
  const args = { ...promoted(), shipId: "hull-b" };
  args.savedWorld.activeId = "hull-b";
  assert.deepEqual(savedCombatFor(args), b);
});

test("the promoted captain owns player when the named helm is explicitly under escorts", () => {
  assert.deepEqual(savedCombatFor({ ...promoted(), shipId: "hull-b" }), b);
});

test("an ambiguous player is not assigned if both helm and fleet captain have keyed records", () => {
  const args = { ...promoted(), shipId: "third" };
  args.savedGame.combat.escorts["hull-b"] = structuredClone(b);
  assert.equal(savedCombatFor(args), null);
});

test("a hull-keyed world combat record takes precedence over the old combat block", () => {
  const args = { ...promoted(), shipId: "hull-a" };
  args.savedWorld.combat = { "hull-a": { condition: { hull: 21 }, crew: { marino: 12 } } };
  assert.deepEqual(savedCombatFor(args), args.savedWorld.combat["hull-a"]);
});

test("legacy save with no activeId applies player only to the fleet captain", () => {
  const args = { savedWorld: {}, savedGame: { combat: { player: b } }, fleet };
  assert.deepEqual(savedCombatFor({ ...args, shipId: "hull-b" }), b);
  // Without a saved helm, do not guess that another captain owns the anonymous player.
  assert.equal(savedCombatFor({ ...args, shipId: "hull-a" }), null);
});

test("named legacy helm keeps player even when it differs from fleet captain", () => {
  const args = { savedWorld: { activeId: "hull-a" }, savedGame: { combat: { player: a } }, fleet };
  assert.deepEqual(savedCombatFor({ ...args, shipId: "hull-a" }), a);
  assert.equal(savedCombatFor({ ...args, shipId: "hull-b" }), null);
});

test("saved keyed squadron and escort records retain their owners", () => {
  const args = { savedWorld: { activeId: "hull-b" }, savedGame: { combat: {
    player: b, squadrons: { "hull-a": a }, escorts: { "other": { crew: { marino: 2 } } },
  } }, fleet };
  assert.deepEqual(savedCombatFor({ ...args, shipId: "hull-a" }), a);
  assert.deepEqual(savedCombatFor({ ...args, shipId: "other" }), { crew: { marino: 2 } });
});

test("missing inputs return null and resolving records does not mutate inputs", () => {
  for (const args of [null, undefined, {}, { shipId: null }, { savedGame: null, savedWorld: null, shipId: "hull-a", fleet: null }]) {
    assert.equal(savedCombatFor(args), null);
  }
  const args = { ...promoted(), shipId: "hull-a" };
  const before = structuredClone(args);
  savedCombatFor(args);
  assert.deepEqual(args, before);
});
