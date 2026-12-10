/**
 * S299: the next sea after a conquest, and the fleet that goes into it.
 *
 * The player asked for it (verbatim): "tus barcos se conservan". What is pinned here is what the
 * new sea takes from the old one: the level goes up by one and survives the save; the map is back to
 * its starting ownership at that level; the hulls moored at a quay that is no longer hers go home;
 * the fog she has lit stays lit; and the victory already announced does not come along.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { nextConquestSea, returnHomeFleet, homeYardId } from "../src/model/conquest-next.js";
import { conquestPlan, startingOwnership } from "../src/model/modes/conquest.js";
import { createWorld, deserializeWorld, serializeWorld, updateWorld } from "../src/model/world.js";

const ship = { id: "cap", hullId: "patache", speedKn: 6 };

test("S299: the next sea is one level harder, and the level survives a save", () => {
  const first = createWorld(7, ship, 0, null, "conquista");
  const second = nextConquestSea(first, { seed: 9 });
  assert.equal(second.level, 2);
  assert.equal(second.world.conquestLevel, 2);
  assert.equal(second.world.mode, "conquista");

  const third = nextConquestSea(second.world, { seed: 11 });
  assert.equal(third.level, 3);

  const saved = deserializeWorld(serializeWorld(third.world));
  assert.equal(saved.conquestLevel, 3, "the level must come back from the save");
});

test("S299: a tick of the sea keeps the level, or the next sea opens at level one again", () => {
  const next = nextConquestSea(createWorld(7, ship, 0, null, "conquista"), { seed: 3 }).world;
  const ticked = updateWorld(next, {}, 1);
  assert.equal(ticked.conquestLevel, 2);
});

test("S299-A: the map is back to its starting ownership at the new level", () => {
  const old = createWorld(7, ship, 0, null, "conquista");
  // A map the player has half taken: her home port and the yard of the abyss are hers.
  const taken = { ...old, yards: { owners: { ...startingOwnership(conquestPlan(1)).owners, "ensenada-abierta": "player" }, forts: {} } };
  const next = nextConquestSea(taken, { seed: 5 }).world;
  assert.deepEqual(next.yards.owners, startingOwnership(conquestPlan(2)).owners);
  assert.notEqual(next.yards.owners["ensenada-abierta"], "player", "a yard taken last sea is not hers any more");
});

test("S299-B: the discovered sea stays lit, and the previous victory does not come along", () => {
  const old = { ...createWorld(7, ship, 0, null, "conquista"), victoryAnnounced: true };
  const next = nextConquestSea(old, { seed: 5 }).world;
  assert.deepEqual(next.discovered, old.discovered);
  assert.equal(next.victoryAnnounced, undefined, "the card must not come back on the new map");
});

test("a sea that was never a conquest carries no conquest level", () => {
  const plain = createWorld(7, ship);
  assert.equal("conquestLevel" in plain, false);
});

test("S299-C: a hull moored at a quay that is no longer hers goes home", () => {
  const fleet = {
    captainId: "cap",
    ships: [
      { id: "cap", hullId: "patache", yardId: "ensenada-abierta", berth: 2, stationYardId: null },
      { id: "b2", hullId: "patache", yardId: "cala-del-abismo", berth: 1, stationYardId: null },
      { id: "b3", hullId: "patache", yardId: null, berth: null, stationYardId: null },
      { id: "b4", hullId: "patache", yardId: "puerto-casa", berth: 1, stationYardId: null },
    ],
  };
  const home = homeYardId();
  assert.equal(home, "puerto-casa");
  const back = returnHomeFleet(fleet);
  const byId = Object.fromEntries(back.ships.map((entry) => [entry.id, entry]));
  assert.equal(byId.cap.yardId, home);
  assert.equal(byId.b2.yardId, home);
  assert.equal(byId.b3.yardId, null, "a hull at sea is not moored, so it does not move");
  assert.equal(byId.b4.yardId, home);
  assert.equal(byId.b4.berth, 1, "a hull already at home keeps her berth");
});

test("S299-C: a station left at a foreign quay is cleared", () => {
  const fleet = {
    captainId: "cap",
    ships: [{ id: "cap", hullId: "patache", yardId: null, berth: null, stationYardId: "cala-del-abismo" }],
  };
  const back = returnHomeFleet(fleet);
  assert.equal(back.ships[0].stationYardId, null);
});

test("S299: a broken fleet is no fleet, and the sea still opens", () => {
  const back = returnHomeFleet(null);
  assert.deepEqual(back.ships, []);
  const next = nextConquestSea(createWorld(7, ship, 0, null, "conquista"), { fleet: null, seed: 2 });
  assert.equal(next.level, 2);
});
