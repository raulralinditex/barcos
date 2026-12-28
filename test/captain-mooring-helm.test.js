import test from "node:test";
import assert from "node:assert/strict";
import * as fleetModel from "../src/model/fleet.js";

/**
 * S419: the sea's position is about the captain under the helm, not about the fleet's own captain.
 *
 * The player reported it (verbatim): "selecciono capitana en el astillero, le doy a zarpar, aparecen
 * los barcos como amarrados y despues de un segundo desaparecen del mar, si vuelvo a entrar al
 * astillero ahí estan".
 *
 * What the shipyard boot did: it read the position of the sea's helm and settled `fleet.captainId`
 * against it. With one captain tied up at the yard and another one sailing, those are different
 * hulls, so the position of the one at sea took the OTHER one off her quay. She was then a captain
 * with no yard and no place on the water: gone from the port list, and gone from the sea.
 *
 * This is the same defect S407 fixed inside the sea. The shipyard half was never fixed.
 */

const home = "puerto-casa";
const away = "cala-del-abismo";
const ship = (id, fields = {}) => ({ id, commandId: id, speedKn: 5, ...fields });

/** Two commands: A is the fleet's own captain, moored at home; B holds the helm, out of the port. */
const twoCaptains = () => ({
  captainId: "capA",
  ships: [
    ship("capA", { yardId: home, stationYardId: undefined }),
    ship("escA", { commandId: "capA", yardId: home }),
    ship("capB", { yardId: null, stationYardId: home }),
    ship("escB", { commandId: "capB", yardId: null }),
  ],
});

/** Far from every yard: the helm is on open water, so no yard can be read from her position. */
const OPEN_WATER = { x: 12_000, y: 12_000 };

test("S419: the position of the helm does not unmoor the captain left in the yard", () => {
  const fleet = twoCaptains();
  const next = fleetModel.reconcileCaptainPosition(fleet, OPEN_WATER, { helmId: "capB" });
  assert.equal(
    next.ships.find((entry) => entry.id === "capA").yardId,
    home,
    "the captain who stayed in the yard keeps her quay",
  );
  assert.equal(next.ships.find((entry) => entry.id === "capB").yardId, null, "the helm stays at sea");
  assert.equal(next, fleet, "nothing changed, so the same fleet comes back");
});

test("S419: the helm is the hull the position settles, and she still comes in", () => {
  // The helm really sailed home: the position is what moors her (S163-E). Naming her is what keeps
  // the rule, because her arrival is a fact about HER position, not about the fleet's own captain.
  // She sailed from `away` and her position is `home`, so S255 does not apply: she left one yard
  // and arrived at another.
  const fleet = {
    captainId: "capA",
    ships: [ship("capA", { yardId: home }), ship("capB", { yardId: null, stationYardId: away })],
  };
  const next = fleetModel.reconcileCaptainPosition(fleet, { x: 0, y: 0 }, { helmId: "capB" });
  assert.equal(next.ships.find((entry) => entry.id === "capB").yardId, home, "the helm moored where the sea says");
  assert.equal(next.ships.find((entry) => entry.id === "capA").yardId, home, "the fleet's captain was not moved");
});

test("S419: without a helm named the rule is the one it always was", () => {
  // Every caller that does not know which hull holds the helm keeps the old behaviour: the position
  // settles the fleet's own captain. Guessing would be worse than the defect.
  const fleet = { captainId: "capA", ships: [ship("capA", { yardId: null }), ship("capB", { yardId: home })] };
  const next = fleetModel.reconcileCaptainPosition(fleet, OPEN_WATER);
  assert.equal(next.ships.find((entry) => entry.id === "capA").yardId, null);
  assert.equal(next.ships.find((entry) => entry.id === "capB").yardId, home);
});
