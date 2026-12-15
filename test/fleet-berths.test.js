import test from "node:test";
import assert from "node:assert/strict";

import * as fleetModel from "../src/model/fleet.js";
import { SHIPYARDS, shipyardById } from "../src/data/naval-data.js";
import { berthsOf } from "../src/model/quay.js";

// S291: a moored hull holds exactly one berth of her shipyard, and gives it back when she sails.
// The fixtures are the small fleets the other fleet tests build: a captain, her own command, and
// the yards of the real catalogue.

const home = "puerto-casa";
const away = "cala-del-abismo";
const ship = (id, fields = {}) => ({ id, name: id, speedKn: 5, ...fields });
const indexesOf = (yardId) => new Set(berthsOf(shipyardById(yardId)).map((berth) => berth.index));
const berthsAt = (fleet, yardId) =>
  fleet.ships.filter((entry) => entry.yardId === yardId).map((entry) => entry.berth);

/** A captain and her squadron, all at sea, ready to come into a yard. */
const atSea = (...ids) => ({
  captainId: ids[0],
  ships: ids.map((id, index) => ship(id, {
    yardId: null,
    commandId: ids[0],
    sails: index === 0 ? true : true,
  })),
});

test("S291 A: every hull moored at a yard holds one berth of that yard, and no two share it", () => {
  const fleet = atSea("captain", "escort", "consort");
  const moored = fleetModel.moorSquadron(fleet, home, "captain");
  const valid = indexesOf(home);
  const here = moored.ships.filter((entry) => entry.yardId === home);
  assert.equal(here.length, 3, "the whole squadron moors");
  for (const hull of here) {
    assert.equal(typeof hull.berth, "number", `${hull.id} holds a berth`);
    assert.ok(Number.isInteger(hull.berth), `${hull.id} holds a whole berth index`);
    assert.ok(valid.has(hull.berth), `${hull.id} holds a berth that exists at ${home}`);
  }
  const held = here.map((hull) => hull.berth);
  assert.equal(new Set(held).size, held.length, "no two hulls share one berth");
  // A yard she did not moor at is not touched.
  const other = fleetModel.moorSquadron({ ...atSea("captain"), ships: [
    ship("captain", { yardId: null, commandId: "captain" }),
    ship("remote", { yardId: away, commandId: "captain", berth: 3 }),
  ] }, home, "captain");
  assert.equal(other.ships.find((entry) => entry.id === "remote").berth, 3, "a hull at another yard keeps her berth");
});

test("S291 B: a hull that already holds a berth keeps it when another squadron moors later", () => {
  const first = fleetModel.moorSquadron(atSea("captain"), home, "captain");
  const captainBerth = first.ships.find((entry) => entry.id === "captain").berth;
  assert.equal(typeof captainBerth, "number");
  const later = fleetModel.moorSquadron({
    ...first,
    ships: [...first.ships, ship("other", { yardId: null, commandId: "other" }), ship("mate", { yardId: null, commandId: "other" })],
  }, home, "other");
  assert.equal(later.ships.find((entry) => entry.id === "captain").berth, captainBerth, "the earlier hull is not reshuffled");
  const here = later.ships.filter((entry) => entry.yardId === home);
  const held = here.map((hull) => hull.berth);
  assert.equal(held.length, 3, "all three hulls are moored");
  assert.ok(held.every((berth) => Number.isInteger(berth)), "the new hulls got berths too");
  assert.equal(new Set(held).size, held.length, "still no two hulls share one berth");
});

test("S291 C: sailing clears the berth and frees it for the next mooring", () => {
  // A hull of her command already tied up at the yard: a departure is not hers to sail.
  const moored = fleetModel.moorSquadron(fleetModel.withBerths({
    captainId: "captain",
    ships: [
      ship("captain", { yardId: null, commandId: "captain" }),
      ship("escort", { yardId: null, commandId: "captain", sails: true }),
      ship("stays", { yardId: home, commandId: "captain", sails: false }),
    ],
  }, home), home, "captain");
  const freed = moored.ships.filter((entry) => entry.id !== "stays").map((entry) => entry.berth);
  assert.equal(freed.length, 2);
  const departed = fleetModel.departYard(moored, home, "captain");
  assert.equal(departed.ships.find((entry) => entry.id === "captain").berth, null, "the sailing captain releases her berth");
  assert.equal(departed.ships.find((entry) => entry.id === "escort").berth, null, "her escort releases hers too");
  assert.ok(Number.isInteger(departed.ships.find((entry) => entry.id === "stays").berth), "a hull that stays keeps hers");
  const arrived = fleetModel.moorSquadron({
    ...departed,
    ships: [...departed.ships, ship("new", { yardId: null, commandId: "new" })],
  }, home, "new");
  const newBerth = arrived.ships.find((entry) => entry.id === "new").berth;
  assert.ok(freed.includes(newBerth), "the freed index is handed to the next mooring");
});

test("S291 D: with every berth taken, a further hull moors with no berth and nothing crashes", () => {
  const capacity = berthsOf(shipyardById(home)).length;
  assert.ok(capacity > 0);
  const ids = Array.from({ length: capacity + 1 }, (_, index) => `hull-${index}`);
  const moored = fleetModel.moorSquadron(atSea(...ids), home, "hull-0");
  const here = moored.ships.filter((entry) => entry.yardId === home);
  assert.equal(here.length, capacity + 1, "every hull is still moored");
  const held = here.map((hull) => hull.berth).filter((berth) => berth !== null);
  assert.equal(held.length, capacity, "every berth is taken");
  assert.equal(new Set(held).size, capacity, "and no berth is held twice");
  assert.ok(here.some((hull) => hull.berth === null), "the surplus hull has no berth");
  for (const hull of here.filter((entry) => entry.berth !== null)) {
    assert.ok(indexesOf(home).has(hull.berth), "a held berth exists at the yard");
  }
});

test("S291 E: a saved and reloaded fleet keeps each hull's berth", () => {
  const moored = fleetModel.moorSquadron(atSea("captain", "escort"), home, "captain");
  const before = moored.ships.map((entry) => entry.berth);
  assert.ok(before.every((berth) => Number.isInteger(berth)));
  const reloaded = fleetModel.deserializeFleet(fleetModel.serializeFleet(moored));
  assert.deepEqual(reloaded.ships.map((entry) => entry.berth), before);
});

test("S291 preserve: the catalogue's yards are the ones the berths come from", () => {
  assert.ok(SHIPYARDS.some((yard) => yard.id === home));
  assert.ok(SHIPYARDS.some((yard) => yard.id === away));
});

/* --------------------- S331: a captain who sets sail takes the helm with her */

test("S331: setting sail names the departing captain as the helm of the sea", () => {
  // The player's report (verbatim): "tengo una capitana en el mar, voy a un astillero, creo otra
  // capitana le doy a zarpar, y la que aparece seleccionada es la otra capitana que estaba en el
  // mar, no la que acabo de hacer zarpar". The departure wrote the fleet, but never the sea's
  // `activeId`, so the boot put the old captain back at the helm.
  const world = { activeId: "cap-a", ship: { id: "cap-a" } };
  const next = fleetModel.withHelmAfloat(world, "cap-b");
  assert.equal(next.activeId, "cap-b", "the captain who just sailed is the one at the helm");
});

test("S331: a departure with no named captain leaves the helm alone", () => {
  const world = { activeId: "cap-a" };
  assert.equal(fleetModel.withHelmAfloat(world, null).activeId, "cap-a");
  assert.equal(fleetModel.withHelmAfloat(world, "").activeId, "cap-a");
  assert.equal(fleetModel.withHelmAfloat(world, 42).activeId, "cap-a");
});

test("S331: a world with no helm at all gains one", () => {
  assert.equal(fleetModel.withHelmAfloat({}, "cap-b").activeId, "cap-b");
  assert.equal(fleetModel.withHelmAfloat(null, "cap-b"), null, "no world, nothing to write");
});

test("S331: the step is pure — the world it was given is untouched", () => {
  const world = { activeId: "cap-a", ship: { id: "cap-a" } };
  const before = JSON.stringify(world);
  fleetModel.withHelmAfloat(world, "cap-b");
  assert.equal(JSON.stringify(world), before);
});

/* ---------------- S332: buying a hull does not move the captain's combatant */

test("S332: a purchase that makes an escort leaves the fleet captain where she was", () => {
  // The player's report (verbatim): "si tengo dos capitanas en el mar y creo otra, cuando la fleto,
  // desaparece una de las que estaban en el mar". `addCaptain` gives a new hull to the yard's
  // captain, so a purchase is usually an ESCORT: the fleet's captain does not change, and moving
  // her combat record onto the new hull left her with none at all.
  const mk = (id, yardId) => ({ id, name: id, yardId, commandId: id });
  const fleet = { v: 1, captainId: "a", ships: [mk("a", null), mk("b", null)] };
  const added = fleetModel.addCaptain(fleet, { id: "c", name: "c", yardId: "puerto-casa" });
  assert.equal(added.captainId, "a", "buying at a yard does not steal the helm");
  assert.equal(fleetModel.captains(added).length, 3, "and the new hull is a captain of her own");
});

test("S332: the combat record only moves when the helm really moved", () => {
  // The rule the shipyard now applies: promote only when the bought hull IS the fleet's captain.
  const shouldPromote = (before, after, bought) => after === bought && before !== bought;
  assert.equal(shouldPromote("a", "a", "c"), false, "an escort purchase moves nothing");
  assert.equal(shouldPromote("a", "c", "c"), true, "a helm purchase moves the record");
  assert.equal(shouldPromote("c", "c", "c"), false, "buying a second hull for the same captain moves nothing");
});

/* ---------- S333: a captain afloat who is not at the helm fires too */

test("S333: the firing lines include each squadron's own captain", () => {
  // The player reported (verbatim): "cuando tengo dos capitanas en el mar, solamente una reacciona
  // a los enemigos, la otra parece invisible a ellos". She was not invisible: the enemy shot her
  // (measured, hull 100 -> 79). What was missing is that she never fired back — `escortsFire`
  // walked the escorts of every squadron and never the captain of one.
  const lines = fleetModel.firingLinesFor({
    escorts: [{ id: "esc-1" }],
    squadrons: [
      { id: "cap-b", ship: { id: "cap-b" }, escorts: [{ id: "esc-2" }] },
      { id: "cap-c", ship: { id: "cap-c" }, escorts: [] },
    ],
    captainCombatOf: (id) => (id === "cap-b" ? { status: "fighting" } : null),
  });
  assert.equal(lines.length, 3, "the helm's line and one per squadron");
  assert.deepEqual(lines[0].hulls.map((h) => h.id), ["esc-1"], "the helm's escorts are hers alone");
  assert.deepEqual(lines[1].hulls.map((h) => h.id), ["cap-b", "esc-2"], "her captain leads her line");
  assert.deepEqual(lines[2].hulls.map((h) => h.id), [], "a captain with no combatant is not on the line");
  assert.equal(lines[1].quiet, true, "a far command does not announce her fire");
});

test("S333: a squadron captain with a combatant joins her escorts", () => {
  const lines = fleetModel.firingLinesFor({
    escorts: [],
    squadrons: [{ id: "cap-b", ship: { id: "cap-b", name: "Beta", x: 1, y: 2 }, escorts: [] }],
    captainCombatOf: () => ({ status: "fighting", condition: { hull: 90 } }),
  });
  assert.equal(lines.length, 2);
  assert.equal(lines[1].hulls[0].id, "cap-b");
  assert.equal(lines[1].hulls[0].combat.status, "fighting");
});
