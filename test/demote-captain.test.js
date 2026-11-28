/**
 * S210: a captain can stop commanding and join another captain's fleet.
 *
 * The player reported it (verbatim): "si tengo dos capitanas y quiero que una deje de ser
 * capitana y vuelva a la flota de la otra capitana, ahora no lo puedo hacer". Handing a hull
 * over existed for escorts only: three rules refused a captain outright.
 *
 * Her decision (verbatim, of the option): "Se degrada ella y su escuadra pasa entera".
 */

import test from "node:test";
import assert from "node:assert/strict";

import { captains, demoteCaptain, squadronOf } from "../src/model/fleet.js";

const HOME = "puerto-casa";
const AWAY = "ensenada-abierta";

/** Two captains in the same yard, each with one escort. */
const fleet = (over = {}) => ({
  captainId: "a",
  ships: [
    { id: "a", commandId: "a", yardId: HOME },
    { id: "a-escort", commandId: "a", yardId: HOME },
    { id: "b", commandId: "b", yardId: HOME },
    { id: "b-escort", commandId: "b", yardId: HOME },
  ],
  ...over,
});

test("S210: the demoted captain answers to the other one", () => {
  const after = demoteCaptain(fleet(), "b", "a");
  const demoted = after.ships.find((ship) => ship.id === "b");
  assert.equal(demoted.commandId, "a", "she stops commanding and becomes a hull of the other");
  assert.equal(captains(after).map((captain) => captain.id).join(","), "a", "she is not a captain any more");
});

test("S210: her whole squadron goes with her", () => {
  // The player chose this reading: "Se degrada ella y su escuadra pasa entera".
  const after = demoteCaptain(fleet(), "b", "a");
  const escort = after.ships.find((ship) => ship.id === "b-escort");
  assert.equal(escort.commandId, "a", "a hull that answered to her answers to the new captain");
  assert.equal(squadronOf(after, "a").ships.length, 4, "the target command now holds all four hulls");
});

test("S210: no other command is touched", () => {
  const after = demoteCaptain(fleet(), "b", "a");
  assert.equal(after.ships.find((ship) => ship.id === "a-escort").commandId, "a");
  assert.equal(after.captainId, "a", "the fleet's own captain is left where she was");
});

test("S210: demoting the fleet's own captain hands the helm to the target", () => {
  const after = demoteCaptain(fleet(), "a", "b");
  assert.equal(after.captainId, "b", "the fleet must always have a captain that is one of its own");
  assert.equal(after.ships.find((ship) => ship.id === "a").commandId, "b");
});

test("S210: a hull that is not a captain is refused", () => {
  const before = fleet();
  const after = demoteCaptain(before, "b-escort", "a");
  assert.equal(after.ships, before.ships, "an escort is already handed over by `withShipCommand`");
});

test("S210: a target that is not a captain, or herself, is refused", () => {
  const before = fleet();
  assert.equal(demoteCaptain(before, "b", "b-escort").ships, before.ships);
  assert.equal(demoteCaptain(before, "b", "b").ships, before.ships);
  assert.equal(demoteCaptain(before, "nobody", "a").ships, before.ships);
});

test("S210: a move across yards is refused", () => {
  // A hull cannot answer to a captain she is not moored with (S155-B).
  const far = fleet();
  far.ships = far.ships.map((ship) => (ship.id === "b" ? { ...ship, yardId: AWAY } : ship));
  const after = demoteCaptain(far, "b", "a");
  assert.equal(after.ships.find((ship) => ship.id === "b").commandId, "b");
});

test("S210: broken input never throws", () => {
  for (const bad of [null, undefined, {}, { ships: null }]) {
    const after = demoteCaptain(bad, "b", "a");
    assert.deepEqual(after.ships, [], "a broken fleet answers an empty ship list");
  }
});
