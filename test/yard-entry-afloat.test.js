import test from "node:test";
import assert from "node:assert/strict";
import { enterYard } from "../src/model/fleet.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { withPlacedYards } from "../src/model/world.js";

/**
 * S448: a captain the sea is sailing does not come in just because her sheet remembers the yard.
 *
 * The player reported it (verbatim): "puedes comprobar como le doy a zarpar a capitanas y vuelven a
 * aparecer en el astillero". Reproduced in a traced browser: sail a captain from `caleta-de-sal`,
 * watch her move 300 m on the water, walk back into the yard — and the yard lists her again, tied
 * up at the quay.
 *
 * The cause: `stationYardId` is the anchor she sailed FROM, and it is only spent when she comes
 * back. Nothing spends it while she is at sea except the sea's own autosave, so opening the yard in
 * between found the stale station and `enterYard` read it as an arrival. The hull had not moved; the
 * record was simply older than the water.
 *
 * The rule: the sea is the authority on who is afloat. If the hull the sea is steering is the one
 * whose station names this yard, walking in is a VISIT and she stays where the sea has her.
 */

const design = buildShip(
  {
    hullId: "galeon-pequeno",
    batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
    crew: { marino: 34, artillero: 10, soldado: 26 },
    days: 45,
    cargoKg: 0,
    ballastKg: 3_000,
    equipmentKg: 2_500,
    reserveKg: 1_500,
  },
  12_000,
);
const hull = (name, id, fields = {}) => ({ ...toRuntimeShip(design, { name }), id, ...fields });

const YARD = "caleta-de-sal";
const yard = withPlacedYards({ seed: 4242 }).shipyards.find((entry) => entry.id === YARD);

/** The captain who has just sailed from YARD: at sea, and her sheet still remembers the station. */
const sailed = () => ({
  v: 1,
  captainId: "capA",
  ships: [
    hull("Navegante", "capA", { commandId: "capA", yardId: null, stationYardId: YARD }),
    hull("Otra", "capB", { commandId: "capB", yardId: null }),
  ],
});

test("S448: the hull the sea is sailing stays on the water when the yard is opened", () => {
  const fleet = sailed();
  const next = enterYard(fleet, YARD, null, { at: { x: 0, y: 0 }, yard, afloatId: "capA" });
  assert.equal(
    next.ships.find((ship) => ship.id === "capA").yardId,
    null,
    "the captain who is afloat must not be tied up by walking into the yard",
  );
  assert.deepEqual(next.ships, fleet.ships, "and no hull moved: the sheet is the one it was");
});

test("S448: a captain who really comes back to port IS moored", () => {
  // The contrast that proves the rule is about being afloat and not about the station: the sea is
  // steering somebody else, so this captain's station is a real arrival and she ties up.
  const fleet = sailed();
  const next = enterYard(fleet, YARD, null, { at: { x: 0, y: 0 }, yard, afloatId: "capB" });
  assert.equal(
    next.ships.find((ship) => ship.id === "capA").yardId,
    YARD,
    "a captain whose station names this yard, and whom the sea is not steering, comes in",
  );
  assert.equal(
    next.ships.find((ship) => ship.id === "capA").stationYardId,
    undefined,
    "and the station is spent, as an arrival always does",
  );
});

test("S448: without a name from the sea the rule is the one it always was", () => {
  // Every caller that does not know who is afloat keeps the old behaviour: guessing would be worse
  // than the defect, which is the same rule `reconcileCaptainPosition` follows for its helm.
  const fleet = sailed();
  const next = enterYard(fleet, YARD, null, { at: { x: 0, y: 0 }, yard });
  assert.equal(next.ships.find((ship) => ship.id === "capA").yardId, YARD);
});
