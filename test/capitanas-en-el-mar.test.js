/**
 * S365: every captain who is afloat appears on the sea, even one the sea has never held.
 *
 * The player reported it (verbatim): "acabo de perder una flota ... he ido a un astillero,
 * seleccionado una capitana y salido al mar, la otra flota que tenia con otra capitana me ha
 * desaparecido", and then "c2 no aparece en el mapa".
 *
 * Two captains afloat, neither of them holding a `stationYardId` — the sea's autosave drops that
 * field, so a captain who has been sailing for a while has lost it. `harbourAnchor` demands it to
 * place a command the sea does not hold yet, so she was skipped and never drawn. The fleet was not
 * lost: the sea did not know where to put her and dropped her instead.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { createWorld, withAfloatSquadrons } from "../src/model/world.js";

const afloat = (id, name) => ({ id, name, speedKn: 5, yardId: null, commandId: id, sails: true });

test("S365: a captain afloat without a station is placed, not dropped", () => {
  // Two commands in the water and no station on either: the shape the autosave leaves behind.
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
  assert.equal(next.squadrons[0].id, "cap1", "and it is the one the sea did not hold");
  // She is on the water, near the helm, not at some invented port.
  assert.ok(Number.isFinite(next.squadrons[0].ship.x), "she has a position");
  assert.ok(
    Math.hypot(next.squadrons[0].ship.x - world.ship.x, next.squadrons[0].ship.y - world.ship.y) < 2000,
    "and she is placed in the water the squadron is sailing, not across the map",
  );
});

test("S365: a captain already on the sea keeps the position she had", () => {
  // The sea's own record wins for a command it already draws: this rule only adds the missing ones.
  const fleet = { captainId: "cap2", ships: [afloat("cap1", "Alfa"), afloat("cap2", "Bravo")] };
  const world = {
    seed: 7,
    ship: { x: 100, y: 100, heading: 0, currentSpeedKn: 0, speedKn: 5, id: "cap2" },
    activeId: "cap2",
    escorts: [],
    squadrons: [{ id: "cap1", ship: { x: 3000, y: -2000, heading: 1, currentSpeedKn: 2, speedKn: 5 }, escorts: [], order: { throttle: 0, turn: 0 } }],
  };
  const next = withAfloatSquadrons(world, fleet);
  assert.equal(next.squadrons.length, 1);
  assert.equal(next.squadrons[0].ship.x, 3000, "her saved position is kept");
  assert.equal(next.squadrons[0].ship.y, -2000);
});

test("S365: a moored captain is not put on the sea", () => {
  // Only hulls that are actually afloat belong there, which is the rule this fix must not break.
  const fleet = {
    captainId: "cap2",
    ships: [afloat("cap2", "Bravo"), { id: "cap1", name: "Alfa", speedKn: 5, yardId: "caleta-de-sal", commandId: "cap1" }],
  };
  const world = { seed: 7, ship: { x: 100, y: 100, id: "cap2" }, activeId: "cap2", escorts: [], squadrons: [] };
  const next = withAfloatSquadrons(world, fleet);
  assert.equal(next.squadrons.length, 0, "a hull tied up at a quay is not sailing");
});

test("S365: two commands with stations are unchanged", () => {
  // The old road still works: a captain who just sailed carries the yard she left.
  const fleet = {
    captainId: "cap2",
    ships: [
      { ...afloat("cap1", "Alfa"), stationYardId: "puerto-casa" },
      { ...afloat("cap2", "Bravo"), stationYardId: "puerto-casa" },
    ],
  };
  const world = { seed: 7, ship: { x: 100, y: 100, id: "cap2" }, activeId: "cap2", escorts: [], squadrons: [] };
  const next = withAfloatSquadrons(world, fleet);
  assert.equal(next.squadrons.length, 1, "both commands are on the sea");
  const placed = next.squadrons[0];
  assert.ok(Number.isFinite(placed.ship.x));
});
