/**
 * S413/S415/S416: the two lists of the Comercio tab.
 *
 * The player asked for them (verbatim): "una para asignar acciones de comercio de las capitanas que
 * estan en el astillero, y otra una con todas las capitanas que tienen acciones de comercio,
 * independientemente que este en el astillero o no, en esta parte, podemos acabar con la accion de
 * comercio de cualquier capitana recuperando el dinero".
 *
 * And chose the scope of the first half (verbatim of the option): "Asignar solo amarradas".
 */

import test from "node:test";
import assert from "node:assert/strict";

import { captainsToAssign, captainsTrading } from "../src/model/trade-lists.js";
import { TRADE_MISSION, startMission } from "../src/model/trade-mission.js";

const HOME = "puerto-casa";
const OTHER = "cala-del-abismo";

const ship = (id, fields = {}) => ({ id, name: id, commandId: id, hullId: "galeon-pequeno", speedKn: 6, ...fields });

/** Two captains at HOME (one of them trading), one at OTHER, one under way with a mission. */
function fleet() {
  return {
    v: 1,
    captainId: "capA",
    ships: [
      ship("capA", { yardId: HOME }),
      ship("capB", { yardId: HOME }),
      ship("capC", { yardId: OTHER }),
      ship("capD", { yardId: null }),
      // An escort, never a captain.
      { id: "escA", name: "Aviso", commandId: "capA", yardId: HOME, hullId: "galeon-pequeno" },
    ],
  };
}

const mission = (budget = 5000) => {
  const started = startMission({ gold: 50000, budget, mode: TRADE_MISSION.mode.free });
  assert.ok(started);
  return started.mission;
};

const ids = (list) => list.map((entry) => entry.id ?? entry.captain.id);

test("S413: assigning lists only the captains tied up at the yard on screen", () => {
  assert.deepEqual(ids(captainsToAssign(fleet(), HOME, {})), ["capA", "capB"]);
  assert.deepEqual(ids(captainsToAssign(fleet(), OTHER, {})), ["capC"]);
  // A captain under way is not at any quay, and an escort is not a captain.
  assert.ok(!ids(captainsToAssign(fleet(), HOME, {})).includes("capD"));
  assert.ok(!ids(captainsToAssign(fleet(), HOME, {})).includes("escA"));
});

test("S413: a captain already trading is not offered a second mission", () => {
  const missions = { capA: mission() };
  assert.deepEqual(ids(captainsToAssign(fleet(), HOME, missions)), ["capB"]);
});

test("S415: the missions in force list every captain with one, wherever she is", () => {
  const missions = { capA: mission(), capD: mission() };
  const listed = captainsTrading(fleet(), missions);
  assert.deepEqual(ids(listed), ["capA", "capD"], "a captain under way belongs in this list too");
  assert.equal(listed.find((entry) => entry.captain.id === "capD").mission.budget, 5000);
});

test("S416: a mission of a captain the fleet no longer holds is not listed", () => {
  const missions = { capA: mission(), ghost: mission() };
  assert.deepEqual(ids(captainsTrading(fleet(), missions)), ["capA"], "an orphan mission is not a row");
  // And a broken record is not a mission either.
  assert.deepEqual(captainsTrading(fleet(), { capB: { phase: "nonsense" } }), []);
});

test("S413: an empty or unknown yard offers nobody, and never throws", () => {
  assert.deepEqual(captainsToAssign(fleet(), null, {}), []);
  assert.deepEqual(captainsToAssign(fleet(), "", {}), []);
  assert.deepEqual(captainsToAssign(fleet(), "no-such-yard", {}), []);
  assert.deepEqual(captainsTrading(fleet(), null), []);
  assert.deepEqual(captainsTrading(null, {}), []);
});
