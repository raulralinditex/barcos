import test from "node:test";
import assert from "node:assert/strict";
import { addCaptain, captains, shipsAtYard } from "../src/model/fleet.js";

/** The commanders of a yard: the captains whose hull is moored there. */
const commandersAt = (fleet, yardId) => {
  const here = new Set(shipsAtYard(fleet, yardId).map((ship) => ship.id));
  return captains(fleet).filter((captain) => here.has(captain.id));
};

/**
 * S467: a hull launched at a yard leaves a CAPTAIN selected, so the player can sail.
 *
 * The player's rule (verbatim): "cuando se crea un barco y hay una capitana, se asigna a esa y si no
 * la hay se hace ella capitana, en los dos casos queda una capitana seleccionada para poder zarpar".
 *
 * The first two halves already hold: `addCaptain` gives the new hull to the captain of that yard
 * when there is one, and takes the yard's command when there is none. What this pins is the third:
 * whichever of the two happened, the yard ends up with a commander to sail — which is what makes
 * the sail button usable right after a purchase (S461: it is dead without a pick).
 */

const hull = (id, fields = {}) => ({ id, commandId: id, speedKn: 5, ...fields });
const YARD = "ensenada-abierta";

test("S467: with a captain already at the yard, the new hull answers to her", () => {
  const captain = hull("capA", { yardId: YARD });
  const fleet = { captainId: "capA", ships: [captain] };
  const next = addCaptain(fleet, hull("newHull", { yardId: YARD }));
  const added = next.ships.find((ship) => ship.id === "newHull");
  assert.equal(added.commandId, "capA", "the new hull is hers, not a second captain of the yard");
  const commandersHere = commandersAt(next, YARD);
  assert.deepEqual(commandersHere.map((entry) => entry.id), ["capA"], "and the yard still has ONE commander");
});

test("S467: with nobody commanding the yard, the new hull takes the command", () => {
  // A fleet whose captain is somewhere else: this yard has no commander, so the hull bought here
  // becomes one. Otherwise nobody could sail her.
  const away = hull("capA", { yardId: null });
  const fleet = { captainId: "capA", ships: [away] };
  const next = addCaptain(fleet, hull("newHull", { yardId: YARD }));
  const added = next.ships.find((ship) => ship.id === "newHull");
  assert.equal(added.commandId, "newHull", "she commands herself");
  const commandersHere = commandersAt(next, YARD);
  assert.deepEqual(commandersHere.map((entry) => entry.id), ["newHull"], "and she is the yard's commander");
});

test("S467: in both cases there is a commander at the yard to sail", () => {
  // The half that matters for the sail button: whatever the two cases did, a captain is moored at
  // the yard the player is looking at, so `canSailOutOf` can answer yes once she is picked.
  const withCaptain = addCaptain(
    { captainId: "capA", ships: [hull("capA", { yardId: YARD })] },
    hull("newHull", { yardId: YARD }),
  );
  const without = addCaptain(
    { captainId: "capA", ships: [hull("capA", { yardId: null })] },
    hull("newHull", { yardId: YARD }),
  );
  for (const [label, fleet] of [["with a captain", withCaptain], ["without one", without]]) {
    const here = commandersAt(fleet, YARD);
    assert.equal(here.length, 1, `${label}: the yard must end with exactly one commander to sail`);
  }
});
