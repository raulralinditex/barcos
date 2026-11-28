/**
 * S196/S197: reparar o reformar una nave no la cambia de astillero, ni le quita el mando.
 *
 * Los tres reportes del jugador (verbatim): "estando en el astillero 'ensenada abierta'
 * despues de reparar el barco, este aparecio en otro astillero 'Puerto de casa'", "el mismo
 * barco, cuando le hago capitana, vuelvee al astillero origen".
 *
 * Las dos reglas que los causaban están en el modelo, no en las pantallas: el amarre de la
 * capitana se resolvía contra la posición guardada del mar (que es de antes del último
 * arreglo), y la reforma reconstruía el casco sin `yardId` ni `commandId`.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  captainShip,
  captains,
  deserializeFleet,
  reconcileCaptainPosition,
  seaPositionFor,
  serializeFleet,
  setCaptain,
  withShipCondition,
} from "../src/model/fleet.js";
import { repairFleetShip } from "../src/model/repair.js";
import { applyRefit, configFromShip } from "../src/model/refit.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { SHIPYARDS, shipyardById } from "../src/data/naval-data.js";

const HOME = (SHIPYARDS.find((yard) => yard.home) ?? SHIPYARDS[0]).id;
const OTHER = SHIPYARDS.find((yard) => yard.id !== HOME).id;
const home = shipyardById(HOME);
const other = shipyardById(OTHER);

/** A hull of a known class, hurt enough that a repair has something to do. */
const hull = () => ({
  ...toRuntimeShip(
    buildShip(
      {
        hullId: "zabra",
        batteries: [
          { pieceId: "falconete", qty: 2, side: "babor", shotsPerPiece: 20, ammoId: "bala-hierro" },
          { pieceId: "falconete", qty: 2, side: "estribor", shotsPerPiece: 20, ammoId: "bala-hierro" },
        ],
        // The hull's own minimum crew, so a refit of her is a feasible one.
        crew: { marino: 20, artillero: 4, soldado: 10 },
        days: 30,
        cargoKg: 0,
        ballastKg: 0,
        equipmentKg: 0,
        reserveKg: 0,
      },
      12000,
    ),
    { name: "Perla" },
  ),
  condition: { hull: 40, rigging: 40, crew: 40, morale: 40 },
});

/** The captain of the fleet, moored at the visited yard, and her escort beside her. */
const visiting = () => {
  const captain = { ...hull(), id: "cap", yardId: OTHER };
  const escort = { ...hull(), id: "esc", yardId: OTHER };
  return { captainId: "cap", ships: [captain, escort] };
};

/* ------------------------------------------------ S196: repairing does not move her */

test("S196-A: repairing a hull moored at a visited yard leaves her at that yard", () => {
  const fleet = visiting();
  const repaired = repairFleetShip(fleet, "cap", 100000, { allowCaptain: true });
  assert.equal(repaired.repaired, true, "the repair must happen, or this proves nothing");
  const captain = repaired.fleet.ships.find((ship) => ship.id === "cap");
  assert.equal(captain.yardId, OTHER, "the repaired hull stays at the yard she was repaired in");
  assert.equal(captain.condition.hull, 100, "and she is actually repaired");
});

test("S196-A: the position the sea has to hold agrees with the yard the sheet names", () => {
  // The sea owns where she floats, so the two records have to agree: the shipyard writes the
  // sheet and this is the position that goes with it. Before, the sheet was written alone and
  // the stale position won on the next screen change.
  const fleet = repairFleetShip(visiting(), "cap", 100000, { allowCaptain: true }).fleet;
  const at = seaPositionFor(fleet);
  assert.ok(at, "a captain moored at a yard has a position to keep");
  assert.deepEqual([at.x, at.y], [other.x, other.y], "it is the anchor of the yard she is in");
  // And with those two records in agreement, the reconcile leaves her exactly there.
  assert.equal(captainYard(reconcileCaptainPosition(fleet, at)), OTHER);
  // A captain the sheet leaves at sea has no position to impose: the sea's own position wins.
  assert.equal(seaPositionFor({ captainId: "cap", ships: [{ id: "cap", yardId: null }] }), null);
});

/** The yard the captain's sheet resolves to, spelled out so the test does not import it twice. */
function captainYard(fleet) {
  return shipyardById(captainShip(fleet)?.yardId)?.id ?? null;
}

test("S196-C: a captain under way is still moored where the sea says she arrived", () => {
  // The rule this reconciliation exists for: she sails home and ties up there.
  const afloat = { captainId: "cap", ships: [{ id: "cap", name: "Perla", yardId: null }] };
  const arrived = reconcileCaptainPosition(afloat, { x: home.x, y: home.y });
  assert.equal(arrived.ships[0].yardId, HOME, "a captain who sails home is moored at home");
  // And she is unmoored the moment the sea says she is in open water, not inside a ring.
  const sailed = reconcileCaptainPosition(arrived, { x: other.x + 5000, y: other.y + 5000 });
  assert.equal(sailed.ships[0].yardId, null, "open water is not a yard");
});

/* ------------------------------------------------ S197: promoting does not move her */

test("S197-A: promoting a hull to captain changes the command and nothing else", () => {
  const fleet = visiting();
  const promoted = setCaptain(fleet, "esc");
  const escort = promoted.ships.find((ship) => ship.id === "esc");
  assert.equal(promoted.captainId, "esc");
  assert.equal(escort.commandId, "esc", "the promoted hull commands herself");
  assert.equal(escort.yardId, OTHER, "and she stays moored where she was");
  // Promoting writes the sheet, and the position that goes with it is her yard's anchor: with
  // the two records in agreement the reconcile cannot send her back to the home port.
  const at = seaPositionFor(promoted);
  assert.deepEqual([at.x, at.y], [other.x, other.y], "the position follows the promoted hull");
  assert.equal(
    reconcileCaptainPosition(promoted, at).ships.find((s) => s.id === "esc").yardId,
    OTHER,
    "the reconcile after the promotion does not send her back to the home port",
  );
});

test("S197-B: a refit keeps where the hull is and whose command she answers to", () => {
  // She is a captain of her own command at a visited yard, and the player reforms her.
  const ship = { ...hull(), id: "esc", yardId: OTHER, commandId: "esc", sails: true };
  const result = applyRefit(ship, { ...configFromShip(ship), days: 40 }, 1_000_000);
  assert.equal(result.applied, true, "the refit must land, or this proves nothing");
  assert.equal(result.ship.yardId, OTHER, "a refit does not move her to the home port");
  assert.equal(result.ship.commandId, "esc", "nor does it turn her into somebody's escort");
});

test("S197-B: a refit hull survives the save round trip with her mooring and her command", () => {
  const ship = { ...hull(), id: "esc", yardId: OTHER, commandId: "esc", sails: true };
  const refitted = applyRefit(ship, { ...configFromShip(ship), days: 40 }, 1_000_000).ship;
  const fleet = { captainId: "cap", ships: [{ ...hull(), id: "cap", yardId: OTHER }, refitted] };
  const reloaded = deserializeFleet(serializeFleet(fleet));
  const back = reloaded.ships.find((entry) => entry.id === "esc");
  assert.equal(back.yardId, OTHER, "the mooring survives the reload");
  assert.equal(back.commandId, "esc", "and so does her command");
  assert.deepEqual(captains(reloaded).map((entry) => entry.id).sort(), ["cap", "esc"]);
});

/* ------------------------------------------------ the two together */

test("S196/S197: repair, then promote, and the hull has not left the visited yard", () => {
  // The player's own sequence, which is what she reported twice. Every write moves the sheet
  // and the sea's position together, so no step can leave the two records disagreeing.
  const repaired = repairFleetShip(visiting(), "esc", 100000, { allowCaptain: true }).fleet;
  const promoted = setCaptain(repaired, "esc");
  const reconciled = reconcileCaptainPosition(promoted, seaPositionFor(promoted));
  const hullNow = reconciled.ships.find((ship) => ship.id === "esc");
  assert.equal(hullNow.yardId, OTHER, "still at the yard she was repaired and promoted in");
  assert.equal(hullNow.commandId, "esc");
  assert.equal(hullNow.condition.hull, 100, "and still repaired");
});

test("S196: a damaged hull's condition write never touches her yard", () => {
  const fleet = visiting();
  const patched = withShipCondition(fleet, "cap", { condition: { hull: 90 }, crewAlive: { marino: 3 } });
  const captain = patched.ships.find((ship) => ship.id === "cap");
  assert.equal(captain.yardId, OTHER);
  assert.equal(captain.crewAlive.marino, 3);
});
