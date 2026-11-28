/**
 * S203 and S204: what every squadron afloat contributes to the fleet sheet.
 *
 * Two rules were written for the squadron under the helm and applied as if it were the only one:
 *
 *   - S203: the voyage's damage only came home for the helmsman and her escorts, so the shipyard
 *     quoted and listed a stale condition for every captain the player was not steering;
 *   - S204: mooring only happened for the helmsman, so a parked captain who reached a port stayed
 *     `yardId: null` — listed by no shipyard, impossible to repair or to sail out again.
 *
 * Both are about the same thing: every squadron afloat is a squadron. The rules themselves are
 * the model's (`withLiveCondition`, `moorSquadron`); these tests pin that they are fed with all
 * of them, using the same shape the screen builds.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { moorSquadron, withLiveCondition } from "../src/model/fleet.js";
import { SHIPYARDS } from "../src/data/naval-data.js";

const HOME = (SHIPYARDS.find((yard) => yard.home) ?? SHIPYARDS[0]).id;
const OTHER = SHIPYARDS.find((yard) => yard.id !== HOME).id;

/** Two squadrons afloat, each with one escort, all four hulls at sea. */
const afloat = () => ({
  captainId: "a",
  ships: [
    { id: "a", commandId: "a", yardId: null, condition: { hull: 100, rigging: 100, crew: 100, morale: 100 } },
    { id: "a-escort", commandId: "a", yardId: null, condition: { hull: 100, rigging: 100, crew: 100, morale: 100 } },
    { id: "b", commandId: "b", yardId: null, condition: { hull: 100, rigging: 100, crew: 100, morale: 100 } },
    { id: "b-escort", commandId: "b", yardId: null, condition: { hull: 100, rigging: 100, crew: 100, morale: 100 } },
  ],
});

/** The list the sea builds for `withLiveCondition`: every hull afloat, with her combatant. */
const everyLiveHull = () => [
  { id: "a", combat: { condition: { hull: 80 }, crew: { marino: 20 } } },
  { id: "a-escort", combat: { condition: { hull: 70 }, crew: { marino: 10 } } },
  { id: "b", combat: { condition: { hull: 40 }, crew: { marino: 5 } } },
  { id: "b-escort", combat: { condition: { hull: 30 }, crew: { marino: 2 } } },
];

test("S203-A: the damage of a captain who is not under the helm comes home", () => {
  const fleet = withLiveCondition(afloat(), everyLiveHull());
  const parked = fleet.ships.find((ship) => ship.id === "b");
  assert.equal(parked.condition.hull, 40, "the shipyard must read the condition the sea saw");
  assert.equal(parked.crewAlive.marino, 5);
  // And her escort's, which is the same rule one level down.
  assert.equal(fleet.ships.find((ship) => ship.id === "b-escort").condition.hull, 30);
});

test("S203-A: the helmsman's own damage is still written", () => {
  const fleet = withLiveCondition(afloat(), everyLiveHull());
  assert.equal(fleet.ships.find((ship) => ship.id === "a").condition.hull, 80);
  assert.equal(fleet.ships.find((ship) => ship.id === "a-escort").condition.hull, 70);
});

test("S203-A: a hull the sea never saw is left exactly as the sheet has her", () => {
  // Only the active squadron fought; the parked one must not be invented into damage.
  const fleet = withLiveCondition(afloat(), [
    { id: "a", combat: { condition: { hull: 80 } } },
    { id: "nobody", combat: { condition: { hull: 1 } } },
  ]);
  assert.equal(fleet.ships.find((ship) => ship.id === "b").condition.hull, 100);
});

test("S204-A: a parked captain who reaches a quay is moored there with her own escorts", () => {
  // The rule is a fact about each squadron: her hull is inside the ring, so she ties up.
  const moored = moorSquadron(afloat(), OTHER, "b", ["b-escort"]);
  assert.equal(moored.ships.find((ship) => ship.id === "b").yardId, OTHER);
  assert.equal(moored.ships.find((ship) => ship.id === "b-escort").yardId, OTHER);
  // And the other command is not dragged in: she is somewhere else entirely.
  assert.equal(moored.ships.find((ship) => ship.id === "a").yardId, null);
  assert.equal(moored.ships.find((ship) => ship.id === "a-escort").yardId, null);
});

test("S204-A: mooring the second squadron does not steal the first one's hulls", () => {
  const moored = moorSquadron(afloat(), OTHER, "b", ["a-escort", "b-escort"]);
  assert.equal(
    moored.ships.find((ship) => ship.id === "a-escort").yardId,
    null,
    "a hull of another command is not hers to bring in",
  );
});

test("S204-A: an already moored hull keeps her yard", () => {
  const fleet = afloat();
  fleet.ships = fleet.ships.map((ship) => (ship.id === "b-escort" ? { ...ship, yardId: HOME } : ship));
  const moored = moorSquadron(fleet, OTHER, "b", ["b-escort"]);
  assert.equal(moored.ships.find((ship) => ship.id === "b-escort").yardId, HOME);
});
