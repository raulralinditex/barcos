/**
 * S365 / S366: the sea holds every captain who is afloat, and entering a port moves only her own.
 *
 * Two rules, both about the same confusion — the fleet's captain is not the port's captain.
 *
 * S365: the player reported that a command vanished from the map (verbatim): "la otra flota que
 * tenia con otra capitana me ha desaparecido", "c2 no aparece en el mapa".
 *
 * S366: and then the opposite, entering a port dragged the sailing captain in with her (verbatim):
 * "teniendo una capitana en el mar, he ido a por otra capitana de un astillero y la primera se ha
 * movido al astillero tambien".
 */

import assert from "node:assert/strict";
import test from "node:test";

import { enterYard, shipsAtYard } from "../src/model/fleet.js";
import { createWorld, withAfloatSquadrons } from "../src/model/world.js";

const afloat = (id, name) => ({ id, name, speedKn: 5, yardId: null, commandId: id, sails: true });
const moored = (id, name, yardId) => ({ id, name, speedKn: 5, yardId, commandId: id, sails: false });
const YARD = { id: "caleta-de-sal", x: 1624, y: -225, mooringM: 120 };

test("S365: a captain afloat without a station is placed, not dropped", () => {
  const fleet = { captainId: "cap2", ships: [afloat("cap1", "Alfa"), afloat("cap2", "Bravo")] };
  const world = {
    seed: 7,
    ship: { x: 100, y: 100, heading: 0, currentSpeedKn: 0, speedKn: 5, id: "cap2" },
    activeId: "cap2",
    escorts: [],
    squadrons: [],
  };
  const next = withAfloatSquadrons(world, fleet);
  assert.equal(next.squadrons.length, 1, "the second captain must be on the sea");
  assert.equal(next.squadrons[0].id, "cap1");
  assert.ok(Number.isFinite(next.squadrons[0].ship.x), "and she has a position");
});

test("S366: entering a port does not drag the sailing captain in", () => {
  // The exact report: one captain at sea, another moored at a yard, and walking into that yard
  // moved BOTH. The sea's position belongs to the captain under the helm; it is not evidence that
  // every other command is in this port's water.
  const fleet = {
    captainId: "cap1",
    ships: [afloat("cap1", "Alfa"), moored("cap2", "Bravo", "caleta-de-sal")],
  };
  // The helm happens to be inside the yard's ring — she sailed there, that is where the sea is.
  const after = enterYard(fleet, "caleta-de-sal", null, { at: { x: YARD.x, y: YARD.y }, yard: YARD });
  assert.equal(
    after.ships.find((ship) => ship.id === "cap1").yardId,
    null,
    "the captain under the helm stays where the sea has her",
  );
  assert.equal(after.ships.find((ship) => ship.id === "cap2").yardId, "caleta-de-sal", "and the port's own stays");
});

test("S366: entering a port moors the captain who is sailing from THAT port", () => {
  // The rule S359 added, still true: a captain who just sailed from this yard and walked back in
  // is moored by it. That is a hull carrying the station of THIS yard.
  const fleet = {
    captainId: "cap1",
    ships: [{ ...afloat("cap1", "Alfa"), stationYardId: "caleta-de-sal" }],
  };
  const after = enterYard(fleet, "caleta-de-sal", null, { at: { x: YARD.x, y: YARD.y }, yard: YARD });
  assert.equal(after.ships[0].yardId, "caleta-de-sal", "she sailed from here, so walking in moors her");
  assert.equal(shipsAtYard(after, "caleta-de-sal").length, 1);
});

test("S366: naming the captain still works, and only moves her", () => {
  const fleet = {
    captainId: "cap1",
    ships: [afloat("cap1", "Alfa"), { ...afloat("cap2", "Bravo"), stationYardId: "caleta-de-sal" }],
  };
  const after = enterYard(fleet, "caleta-de-sal", "cap2", { at: { x: YARD.x, y: YARD.y }, yard: YARD });
  assert.equal(after.ships.find((ship) => ship.id === "cap2").yardId, "caleta-de-sal");
  assert.equal(after.ships.find((ship) => ship.id === "cap1").yardId, null, "and nobody else moved");
});

test("S366: a captain moored at ANOTHER yard is never moved by entering this one", () => {
  const fleet = {
    captainId: "cap1",
    ships: [moored("cap1", "Alfa", "puerto-casa"), moored("cap2", "Bravo", "caleta-de-sal")],
  };
  const after = enterYard(fleet, "caleta-de-sal", null, { at: { x: YARD.x, y: YARD.y }, yard: YARD });
  assert.equal(after.ships.find((ship) => ship.id === "cap1").yardId, "puerto-casa");
});
