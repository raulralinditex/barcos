import assert from "node:assert/strict";
import test from "node:test";

import {
  createWorld,
  deserializeWorld,
  isCombatRecord,
  normaliseCombatCombat,
  serialiseCombat,
  serializeWorld,
} from "../src/model/world.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createFortCombatant } from "../src/model/fort.js";

/**
 * S314: a hull's fight belongs to the world's record, not to the screen's.
 *
 * The sea kept it in a `combat` block beside the world, keyed by hull id, and stripped the
 * combatant off every hull before serialising. That record is browser-shaped: a headless tick has
 * no `state` to read it from, which is the whole reason a server could not run the same fight.
 *
 * The move has to be invisible to a player, so the second half of this file is about the voyage
 * that was saved before the rule existed: it must open exactly as it did.
 */

const ship = toRuntimeShip(
  buildShip(
    {
      hullId: "galeon-pequeno",
      batteries: [],
      crew: { marino: 34, artillero: 10, soldado: 26 },
      days: 45,
      cargoKg: 0,
      ballastKg: 0,
      equipmentKg: 0,
      reserveKg: 0,
    },
    12000,
  ),
  { name: "Capitana" },
);

const fleet = { v: 1, ships: [ship], captainId: ship.id };

/** A combatant as the sea holds one: condition, crew and her racks. */
const combatant = (hull = 80, crew = 60) => {
  const combat = createFortCombatant();
  combat.condition = { ...combat.condition, hull, crew };
  return combat;
};

/* ------------------------------------------------ S314: the record lives in the world */

test("S314: a fight written beside the world is now written inside it", () => {
  const world = createWorld(777, ship, 5000, fleet);
  const withFight = {
    ...world,
    combat: { captainId: "cap", captain: combatant(80, 60), escorts: {}, captains: {}, squadronEscorts: {} },
  };
  const saved = JSON.parse(serializeWorld(withFight));
  assert.ok(saved.combat, "the fight must travel inside the world's record");
  assert.ok(saved.combat.cap, "and be keyed by the hull it belongs to");
  assert.equal(saved.combat.cap.condition.hull, 80);
});

test("S314: a sea with no fight writes no combat block at all", () => {
  // A save that carries an empty block would be a save that claims something happened.
  const world = createWorld(777, ship, 5000, fleet);
  const saved = JSON.parse(serializeWorld(world));
  assert.equal(saved.combat, undefined, "an untouched sea must not grow a combat block");
});

test("S314: the fight survives a save and a load", () => {
  const world = createWorld(777, ship, 5000, fleet);
  const withFight = {
    ...world,
    combat: {
      captainId: "cap",
      captain: combatant(42, 33),
      escorts: { "esc-1": combatant(11, 22) },
      captains: { "cap-2": combatant(70, 50) },
      squadronEscorts: { "sq-esc": combatant(5, 6) },
    },
  };
  const loaded = deserializeWorld(serializeWorld(withFight));
  assert.ok(loaded.combat, "the loaded world must carry the fight");
  assert.equal(loaded.combat.cap.condition.hull, 42);
  assert.equal(loaded.combat["esc-1"].condition.hull, 11);
  assert.equal(loaded.combat["cap-2"].crew.soldado !== undefined, true, "a captain keeps her men");
  assert.equal(loaded.combat["sq-esc"].condition.hull, 5);
});

test("S314: the guns' clocks ride with the hull, so a reload does not refill her racks", () => {
  // S122 in the old record: an escort came out of a reload dry, the yard sold her the rounds back,
  // and the rearm was paid for and forgotten.
  const combat = combatant();
  combat.pieces = combat.pieces.slice(0, 2).map((piece, index) => ({
    ...piece,
    shotsLeft: 3 + index,
    reloadTimer: 7.5,
    ammoId: "bala-hierro",
  }));
  const saved = serialiseCombat({ captainId: "cap", captain: combat });
  assert.equal(saved.cap.pieces.length, 2);
  assert.equal(saved.cap.pieces[0].shotsLeft, 3);
  assert.equal(saved.cap.pieces[0].reloadTimer, 7.5, "the reload clock is not reset by saving");
  assert.equal(saved.cap.pieces[0].ammoId, "bala-hierro", "the chosen round survives");
});

/* ------------------------------------ S314: a save written before the rule still opens */

test("S314: a save with no combat block loads without one, and does not throw", () => {
  const world = createWorld(777, ship, 5000, fleet);
  const saved = JSON.parse(serializeWorld(world));
  delete saved.combat;
  const loaded = deserializeWorld(JSON.stringify(saved));
  assert.ok(loaded, "the old save must still open");
  assert.equal(loaded.combat, undefined, "and carry no fight, exactly as it did");
});

test("S314: a broken entry is dropped, not carried into the fight", () => {
  // A save is a file the player can lose a byte of (S235). A combatant with no hit points would
  // hand the tick a hull that can never be sunk.
  assert.equal(isCombatRecord(null), false);
  assert.equal(isCombatRecord({}), false);
  assert.equal(isCombatRecord({ condition: { hull: 50 } }), false, "no crew is not a fight");
  assert.equal(isCombatRecord({ condition: {}, crew: {} }), false, "no numbers is not a fight");
  assert.equal(isCombatRecord({ condition: { hull: 50, crew: 60 }, crew: { soldado: 3 } }), true);

  const normalised = normaliseCombatCombat({
    good: { condition: { hull: 50, crew: 60 }, crew: { soldado: 3 } },
    broken: { condition: { hull: "no" }, crew: {} },
  });
  assert.deepEqual(Object.keys(normalised), ["good"], "only the readable fight survives");
});

test("S314: a combat block that is entirely broken loads as no fight", () => {
  const world = createWorld(777, ship, 5000, fleet);
  const saved = JSON.parse(serializeWorld(world));
  saved.combat = { wrecked: { condition: null, crew: null } };
  const loaded = deserializeWorld(JSON.stringify(saved));
  assert.equal(loaded.combat, undefined, "a block with nothing usable is not a fight");
});

test("S314: the fight the world carries is the same one the sea had, hull for hull", () => {
  // The point of the move: the record does not lose or rename anything, so the screen can read it
  // from the world instead of from its own parallel structure without changing what a player sees.
  const combat = {
    captainId: "cap",
    captain: combatant(1, 2),
    escorts: { a: combatant(3, 4), b: combatant(5, 6) },
    captains: { c: combatant(7, 8) },
    squadronEscorts: { d: combatant(9, 10) },
  };
  const saved = serialiseCombat(combat);
  assert.deepEqual(Object.keys(saved).sort(), ["a", "b", "c", "cap", "d"]);
  for (const id of ["cap", "a", "b", "c", "d"]) {
    assert.ok(Number.isFinite(saved[id].condition.hull), `${id} keeps a readable hull`);
    assert.ok(Number.isFinite(saved[id].condition.crew), `${id} keeps a readable crew`);
  }
});
