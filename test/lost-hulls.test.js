/**
 * S193: a hull that went down does not sail again.
 *
 * The player reported it (verbatim): "si se unde la flota en el mar, me sale ir al astillero,
 * entro en el astillero y no veo ningun barco, correcto, se han undido, pero tengo el boton
 * zarpar activado, si le doy, me aparece el barco undido en el mar al lado del astillero".
 *
 * The combat record is the authority: the fleet sheet only holds what the last autosave
 * wrote, and the sea stops saving the moment the voyage is over. These tests pin the three
 * answers the screens need — is this hull lost, which hulls of a record are lost, and what
 * the fleet becomes without them.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { isLostCombat, lostHullIds, withoutLostHulls } from "../src/model/loss.js";

const ship = (id, fields = {}) => ({ id, name: id, ...fields });

test("S193: a hull whose combat says sunk or surrendered is lost, and nothing else is", () => {
  assert.equal(isLostCombat({ status: "sunk" }), true);
  assert.equal(isLostCombat({ status: "surrendered" }), true);
  assert.equal(isLostCombat({ status: "fighting" }), false);
  assert.equal(isLostCombat({ status: "ready" }), false);
  // A save with no combat at all is a hull the sea has not fought with yet, not a loss.
  assert.equal(isLostCombat(null), false);
  assert.equal(isLostCombat(undefined), false);
});

test("S193: the lost hulls of a sea record are the captain and the escorts that went down", () => {
  const record = {
    player: { id: "captain", status: "sunk" },
    escorts: {
      "escort-a": { status: "sunk" },
      "escort-b": { status: "fighting" },
      "escort-c": { status: "surrendered" },
    },
  };
  assert.deepEqual(lostHullIds(record), ["captain", "escort-a", "escort-c"]);
  assert.deepEqual(lostHullIds(null), []);
  assert.deepEqual(lostHullIds({}), []);
  assert.deepEqual(lostHullIds({ escorts: [] }), []);
});

test("S193: the fleet without her lost hulls hands the command to a survivor", () => {
  const fleet = {
    captainId: "captain",
    ships: [ship("captain"), ship("escort-a"), ship("escort-b")],
  };
  const next = withoutLostHulls(fleet, ["captain"]);
  assert.deepEqual(next.ships.map((entry) => entry.id), ["escort-a", "escort-b"]);
  assert.equal(next.captainId, "escort-a", "the next hull in line takes the helm");
});

test("S193: a fleet where every hull is lost comes back empty, with no captain to sail", () => {
  const fleet = { captainId: "captain", ships: [ship("captain"), ship("escort")] };
  const next = withoutLostHulls(fleet, ["captain", "escort"]);
  assert.deepEqual(next.ships, []);
  assert.equal(next.captainId, null);
});

test("S193: a hull the record said nothing about is never removed", () => {
  const fleet = { captainId: "captain", ships: [ship("captain"), ship("moored")] };
  assert.equal(withoutLostHulls(fleet, []).ships.length, 2);
  assert.equal(withoutLostHulls(fleet, ["nobody"]).ships.length, 2);
});
