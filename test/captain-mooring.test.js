import test from "node:test";
import assert from "node:assert/strict";
import * as fleetModel from "../src/model/fleet.js";

const home = "puerto-casa";
const away = "cala-del-abismo";
const ship = (id, fields = {}) => ({ id, speedKn: 5, ...fields });

test("S130: the sea position reconciles only the captain, at another yard or in open water", () => {
  // The captain is at sea on her sheet, which is the case this rule is about: the sea's
  // position is what settles where she arrived. A captain the sheet has moored at a real yard
  // is left alone (S196), and that is a test of its own below.
  const fleet = { captainId: "captain", ships: [
    ship("captain", { yardId: null, sails: true }),
    ship("stays", { yardId: home, sails: false }),
    ship("remote", { yardId: away, sails: false }),
    ship("wreck", { yardId: home, wreck: true, sails: false }),
  ] };
  const arrived = fleetModel.reconcileCaptainPosition(fleet, { x: 4600, y: 0 });
  assert.deepEqual(arrived.ships.map((s) => s.yardId), [away, home, away, home]);
  assert.deepEqual(fleet.ships.map((s) => s.yardId), [null, home, away, home]);
  assert.deepEqual(fleetModel.shipsAtYard(arrived, away).map((s) => s.id), ["captain", "remote"]);
  const sailing = fleetModel.reconcileCaptainPosition(arrived, { x: 1000, y: 1000 });
  assert.deepEqual(sailing.ships.map((s) => s.yardId), [null, home, away, home]);
  assert.deepEqual(fleetModel.shipsAtYard(sailing, away).map((s) => s.id), ["remote"]);
});

test("S196: the position the sea has to hold is the anchor of the yard the sheet names", () => {
  // The player reported it (verbatim): "estando en el astillero 'ensenada abierta' despues de
  // reparar el barco, este aparecio en otro astillero 'Puerto de casa'". The sea owns where she
  // floats, so the fix is not to make the sheet win: it is that the shipyard moves the sea's
  // position with the sheet, and this is the position it writes.
  const moored = { captainId: "captain", ships: [ship("captain", { yardId: away })] };
  const at = fleetModel.seaPositionFor(moored);
  assert.ok(at, "a moored captain has a position to keep");
  // With the two records in agreement, the reconcile leaves her exactly where she is.
  assert.equal(
    fleetModel.reconcileCaptainPosition(moored, at).ships[0].yardId,
    away,
    "the reconcile cannot move a captain whose position agrees with her sheet",
  );
  // A captain the sheet leaves at sea has no position to impose, and the sea's own wins.
  assert.equal(fleetModel.seaPositionFor({ captainId: "captain", ships: [ship("captain", { yardId: null })] }), null);
  assert.equal(
    fleetModel.reconcileCaptainPosition({ captainId: "captain", ships: [ship("captain", { yardId: null })] }, { x: 0, y: 0 })
      .ships[0].yardId,
    home,
    "a captain at sea is moored where the sea says she is",
  );
});

test("S130 preserve: absent or invalid sea positions do not move a fleet", () => {
  const fleet = { captainId: "captain", ships: [ship("captain", { yardId: home }), ship("stays", { yardId: away, sails: false })] };
  for (const position of [null, {}, { x: NaN, y: 0 }, { x: 0, y: Infinity }]) {
    assert.deepEqual(fleetModel.reconcileCaptainPosition(fleet, position), fleet);
  }
});
