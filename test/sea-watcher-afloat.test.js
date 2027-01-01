/**
 * S407: with one captain tied up and another one afloat, the sea is sailed, not watched.
 *
 * The player reported it (verbatim): "tengo varias capitanas en el mar, con la capitana
 * seleccionada entro en un astillero, dejo la capitana en el astillero, y clico en ir al mar, veo
 * el mar con las capitanas que tenia en el mar, pero no puedo selleccionarlas, ni con la tecla C
 * ni con el raton, vuelvo a entrar al astillero, doy a zarpar a la flota que tenia, y en el mar ya
 * puedo seleccionar cualquier capitana".
 *
 * S207-D says a watcher has no helm to take. That is right when NOBODY of the player's is afloat.
 * The sea decided it from one hull only — the captain the save names, falling back to the fleet's
 * own captain — so a fleet whose fleet-captain is at a quay and whose OTHER captain is under way
 * opened as a watch: the squadrons were drawn on the water and `chooseSquadron` swallowed every
 * click and every C. The question the sea asks is "is there a command to steer", and the fleet
 * already knows how to answer it (`seaSquadrons`).
 *
 * The captain tied up is the fleet's own here, which is the exact shape of the report: the
 * player's selected captain is the fleet captain (the shipyard's own selection is `refitId`, the
 * fleet captain is who the yard writes when she moors her).
 */

import test from "node:test";
import assert from "node:assert/strict";

import { captainAtHelm, seaSquadrons, watcherStand } from "../src/model/fleet.js";

const HOME = "puerto-casa";

/** The fleet captain tied up at home, a second captain under way with her escort. */
const fleetCaptainMoored = () => ({
  captainId: "a",
  ships: [
    { id: "a", name: "Santa Ana", commandId: "a", yardId: HOME },
    { id: "a-escort", name: "Aviso", commandId: "a", yardId: HOME },
    { id: "b", name: "Numancia", commandId: "b", yardId: null },
    { id: "b-escort", name: "Guarda", commandId: "b", yardId: null },
  ],
});

test("S407: a fleet captain at a quay and another captain afloat is being sailed", () => {
  const fleet = fleetCaptainMoored();
  // The fleet already knows there is a command on the water.
  assert.deepEqual(seaSquadrons(fleet).map((squadron) => squadron.captain.id), ["b"]);
  const stand = watcherStand(fleet, { activeId: "a" });
  assert.equal(stand.watcher, false, "there is a squadron to steer, so this is not a watch");
  assert.equal(stand.ship, null, "a sailed sea needs no stand-in hull");
  // The save names nobody usable (a stale name of a captain now tied up): same answer.
  assert.equal(watcherStand(fleet, { activeId: "ghost" }).watcher, false);
  assert.equal(watcherStand(fleet, { activeId: null }).watcher, false);
});

test("S407: a sea with nobody afloat is still watched, and still answers a hull", () => {
  // The rule of S207 is untouched: every captain tied up is a watch, and the hull on screen is one
  // the player actually owns.
  const allMoored = {
    captainId: "a",
    ships: [
      { id: "a", commandId: "a", yardId: HOME },
      { id: "b", commandId: "b", yardId: HOME },
    ],
  };
  assert.deepEqual(seaSquadrons(allMoored), []);
  const stand = watcherStand(allMoored, { activeId: "a" });
  assert.equal(stand.watcher, true);
  assert.equal(stand.ship.id, "a");
  // An empty fleet is still a watch over the fallback hull, never null.
  const fallback = { id: "nobody" };
  const empty = watcherStand({ ships: [], captainId: null }, { hullFallback: fallback });
  assert.equal(empty.watcher, true);
  assert.equal(empty.ship, fallback);
});

test("S407: the helm of a sailed sea is a captain who is really afloat", () => {
  const fleet = fleetCaptainMoored();
  // The rule of S201-A is the one that has to keep holding: a name that is tied up names nobody,
  // and the fallback must not answer a moored hull either, or the sea sails a quay.
  const helm = captainAtHelm(fleet, "a");
  assert.equal(helm.id, "b", "the only captain afloat is the helm");
});
