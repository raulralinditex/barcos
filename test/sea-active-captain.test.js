/**
 * S201-A/B: the sea opens on the captain who was holding the helm.
 *
 * The player reported it (verbatim, via the audit of S199): "cuando tengo dos capitanas, y una
 * no esta activa... al volver, la capitana de la flota aparecía en la posición de la otra y la
 * otra ya no existía". Two rules were wrong at boot, and both are pure questions about the
 * fleet sheet, so they live in the model and are measured here without a browser:
 *
 *   - S201-A: who holds the helm is the hull the sea save names in `activeId`, and only the
 *     fleet's own captain when that name is nobody afloat (an old save, or a stale name).
 *   - S201-B: her formation is her own command, afloat, never another captain's hulls.
 *
 * The `boot()` wiring itself is a screen module with no test harness: these tests measure the
 * rule it calls, which is where the defect was.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { captainAtHelm, captainShip, commandSailingWith, squadronOf } from "../src/model/fleet.js";

const home = "puerto-casa";
const away = "cala-del-abismo";
const ship = (id, fields = {}) => ({ id, name: id, speedKn: 5, ...fields });

/** Two captains afloat, one escort each, plus one hull of A's tied up at a yard. */
const twoCommands = () => ({
  captainId: "a",
  ships: [
    ship("a", { commandId: "a", yardId: null }),
    ship("a-escort", { commandId: "a", yardId: null, sails: true }),
    ship("a-moored", { commandId: "a", yardId: home, sails: true }),
    ship("b", { commandId: "b", yardId: null }),
    ship("b-escort", { commandId: "b", yardId: null, sails: true }),
  ],
});
const ids = (ships) => ships.map((entry) => entry.id);

test("S201-A: the sea save's activeId names the captain under the helm", () => {
  const fleet = twoCommands();
  assert.equal(captainAtHelm(fleet, "b")?.id, "b");
  assert.equal(captainAtHelm(fleet, "a")?.id, "a");
  // A fleet whose own captain is not the one steering is the whole point of the rule.
  assert.notEqual(captainShip(fleet)?.id, "b");
});

test("S201-A: an activeId that names no afloat captain falls back to the fleet's captain", () => {
  const fleet = twoCommands();
  // A hull the fleet does not have, an escort (not a captain), and a captain tied up at a yard.
  assert.equal(captainAtHelm(fleet, "ghost")?.id, "a");
  assert.equal(captainAtHelm(fleet, "b-escort")?.id, "a");
  assert.equal(captainAtHelm(fleet, "a-moored")?.id, "a");
  const mooredB = { ...fleet, ships: fleet.ships.map((entry) => entry.id === "b" ? { ...entry, yardId: away } : entry) };
  assert.equal(captainAtHelm(mooredB, "b")?.id, "a");
  // A fleet with no captain at all answers nobody, as `captainShip` does.
  assert.equal(captainAtHelm({ captainId: null, ships: [] }, "b"), null);
});

test("S201-A: a save written before several commands carries no activeId and keeps its captain", () => {
  const fleet = twoCommands();
  assert.equal(captainAtHelm(fleet)?.id, "a");
  assert.equal(captainAtHelm(fleet, null)?.id, "a");
  assert.equal(captainAtHelm(fleet, 42)?.id, "a");
});

test("S201-B: the formation under the helm is her own command, afloat, without her", () => {
  const fleet = twoCommands();
  // Her own escort only: her moored hull is not at sea and another captain's escort is not hers.
  assert.deepEqual(ids(commandSailingWith(fleet, "b")), ["b-escort"]);
  assert.deepEqual(ids(commandSailingWith(fleet, "a")), ["a-escort"]);
  // The same rule the world writes when it builds the squadron under the helm.
  const own = new Set((squadronOf(fleet, "b")?.ships ?? []).map((entry) => entry.id));
  for (const id of ids(commandSailingWith(fleet, "b"))) assert.ok(own.has(id), `${id} is not hers`);
  // A hull whose `sails` is false stays behind, as it always did (S35).
  const stays = { ...fleet, ships: fleet.ships.map((entry) => entry.id === "b-escort" ? { ...entry, sails: false } : entry) };
  assert.deepEqual(ids(commandSailingWith(stays, "b")), []);
  // Nobody to form up around: no formation, and no hull borrowed from another command.
  assert.deepEqual(ids(commandSailingWith(fleet, "ghost")), []);
});
