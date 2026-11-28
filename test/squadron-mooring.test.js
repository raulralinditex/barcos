/**
 * S192: a captain who moors brings her squadron in with her.
 *
 * The new rule of the shipyard is that a yard shows the hulls moored at HER (S192-A), and
 * every action works on those hulls. That exposed a gap the old widening had been hiding: a
 * captain and her squadron kept `yardId: null` — "at sea" — while they were tied up, so under
 * the new rule they vanished from every yard forever: no repair, no refit, no sailing out.
 *
 * The player settled it (verbatim): "Sí: al atracar se amarran allí". Mooring is a pure
 * model rule so it can be measured without a browser: the sea calls it when the captain
 * arrives, and the shipyard calls it when it reconciles her position.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { moorSquadron, shipsAtYard } from "../src/model/fleet.js";

const home = "puerto-casa";
const away = "cala-del-abismo";
const ship = (id, fields = {}) => ({ id, name: id, speedKn: 5, ...fields });

const fleetAtSea = () => ({
  captainId: "captain",
  ships: [
    ship("captain", { yardId: null, commandId: "captain" }),
    ship("escort", { yardId: null, commandId: "captain", sails: true }),
  ],
});

test("S192: a captain who moors is written to the fleet sheet as moored at that yard", () => {
  const moored = moorSquadron(fleetAtSea(), home, "captain", ["escort"]);
  assert.equal(moored.ships[0].yardId, home, "the captain must be moored where she arrived");
  assert.deepEqual(
    shipsAtYard(moored, home).map((entry) => entry.id),
    ["captain", "escort"],
    "the yard must list the captain and the hull that sailed with her",
  );
});

test("S192: the squadron that sailed with her moors with her, and the one that stayed does not", () => {
  const fleet = {
    captainId: "captain",
    ships: [
      ship("captain", { yardId: null, commandId: "captain" }),
      ship("sailed", { yardId: null, commandId: "captain", sails: true }),
      ship("stayed", { yardId: null, commandId: "captain", sails: false }),
    ],
  };
  // The sea names the hulls it actually held afloat: those are the ones that sailed with her.
  const named = moorSquadron(fleet, home, "captain", ["sailed"]);
  assert.equal(named.ships[1].yardId, home, "the escort the sea named moors with the captain");
  assert.equal(named.ships[2].yardId, null, "a hull still at sea must not move");
  // Without a list the fleet sheet answers: her own command, marked to sail, is her squadron.
  const derived = moorSquadron(fleet, home, "captain");
  assert.equal(derived.ships[1].yardId, home, "her marked hull is her squadron");
  assert.equal(derived.ships[2].yardId, null, "her unmarked hull stayed behind and stays at sea");
});

test("S192: a hull already moored at another yard is never moved by the mooring", () => {
  const fleet = {
    captainId: "captain",
    ships: [
      ship("captain", { yardId: null, commandId: "captain" }),
      ship("remote", { yardId: away, commandId: "captain", sails: true }),
      ship("other", { yardId: home, commandId: "other" }),
    ],
  };
  const moored = moorSquadron(fleet, home, "captain", ["remote", "other"]);
  assert.equal(moored.ships[1].yardId, away, "a hull moored at another yard keeps her yard");
  assert.equal(moored.ships[2].yardId, home, "a hull moored here is already here");
  assert.deepEqual(shipsAtYard(moored, away).map((entry) => entry.id), ["remote"]);
});

test("S192: an unknown yard, a missing captain or a broken fleet moor nothing and do not throw", () => {
  const fleet = fleetAtSea();
  assert.deepEqual(moorSquadron(fleet, "unknown", "captain", ["escort"]), fleet);
  assert.deepEqual(moorSquadron(fleet, home, "nobody", ["escort"]), fleet);
  assert.deepEqual(moorSquadron(null, home, "captain"), { ships: [] });
  assert.equal(fleet.ships[0].yardId, null, "the input fleet is not mutated");
  const noCaptain = { captainId: "nobody", ships: [ship("escort", { yardId: null })] };
  assert.equal(moorSquadron(noCaptain, home).ships[0].yardId, null, "no captain, no mooring");
});
