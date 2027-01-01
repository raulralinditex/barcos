import test from "node:test";
import assert from "node:assert/strict";
import { returnHomeFleet } from "../src/model/conquest-next.js";

/**
 * S458: a new level brings the HELMSMAN home, not the whole fleet.
 *
 * The player reported it (verbatim): "puedes ver como todavia las capitanas aparecen en el astillero
 * que clikeo, aunque este muy lejos de el", and confirmed the captains appeared after a conquest.
 *
 * Measured: five captains 7039 m from `rada-del-levante` (a 130 m ring) appeared moored there. The
 * cause is `returnHomeFleet`, which moors EVERY hull at the home port when a conquest level starts.
 * It was written for a real report — "cuando le doy a volver al astillero para seguir en el nivel 2,
 * mis barcos desaparecen" — because a fleet left at sea made the shipyard open empty.
 *
 * But fixing an empty list by moving every captain destroys what the player was doing: a squadron
 * under way reappears at a quay she never reached. The rule the player chose: only the captain under
 * the helm comes home, which is what keeps the shipyard from opening empty; everyone else keeps the
 * place she had.
 */

const hull = (id, fields = {}) => ({ id, commandId: id, speedKn: 5, ...fields });

/** A fleet of three commands: one at the helm, one afloat elsewhere, one moored at a lost yard. */
const fleetOf = () => ({
  captainId: "capA",
  ships: [
    hull("capA", { yardId: null }),
    hull("escA", { commandId: "capA", yardId: null }),
    hull("capB", { yardId: null }),
    hull("capC", { yardId: "cala-del-abismo" }),
  ],
});

test("S458: only the helmsman comes home, and her own squadron with her", () => {
  const next = returnHomeFleet(fleetOf(), { helmId: "capA" });
  const at = Object.fromEntries(next.ships.map((ship) => [ship.id, ship.yardId]));
  assert.equal(at.capA, "puerto-casa", "the helmsman comes home, so the shipyard is never empty");
  assert.equal(at.escA, "puerto-casa", "and her own escort with her");
  assert.equal(at.capB, null, "another captain under way keeps her water");
  assert.equal(at.capC, "puerto-casa", "a hull at a yard that is no longer hers comes home too");
});

test("S458: a helmsman already moored somewhere keeps her berth", () => {
  // The other half: the rule is about a hull UNDER WAY. A captain already tied up does not move.
  const fleet = { captainId: "capA", ships: [hull("capA", { yardId: "cala-del-abismo" }), hull("capB", { yardId: null })] };
  const next = returnHomeFleet(fleet, { helmId: "capA" });
  const at = Object.fromEntries(next.ships.map((ship) => [ship.id, ship.yardId]));
  assert.equal(at.capA, "puerto-casa", "a hull at a yard that is no longer hers still comes home");
  assert.equal(at.capB, null, "and nobody else moved");
});

test("S458: without a helm named the rule is the one it always was", () => {
  // Every caller that cannot name the helmsman keeps the old behaviour: guessing would be worse than
  // the defect, the same rule `enterYard` and `reconcileCaptainPosition` follow.
  const next = returnHomeFleet(fleetOf());
  const at = Object.fromEntries(next.ships.map((ship) => [ship.id, ship.yardId]));
  assert.equal(at.capA, "puerto-casa");
  assert.equal(at.capB, "puerto-casa", "the old rule brings everybody home");
});
