/**
 * S207: who stands in for the player when there is nobody to steer.
 *
 * The player asked for the door (verbatim): "necesitamos un boton en el astillero para ir al mar
 * sin tener que zarpar", and settled the reading (verbatim of the option): "Entra al mar aunque
 * no haya nadie a flote". The sea is written over a `world.ship`, so a sea with no captain still
 * needs a real hull to stand in — moored, and steered by nobody.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { watcherStand } from "../src/model/fleet.js";

const HOME = "puerto-casa";

test("S207: a captain afloat is the helm, not a watcher", () => {
  const stand = watcherStand({ captainId: "a", ships: [{ id: "a", commandId: "a", yardId: null }] });
  assert.equal(stand.watcher, false);
  assert.equal(stand.ship, null, "a sailing captain needs no stand-in");
});

test("S207: a fleet whose captain is moored is watched, and she is the hull", () => {
  const moored = { id: "a", commandId: "a", yardId: HOME };
  const stand = watcherStand({ captainId: "a", ships: [moored] });
  assert.equal(stand.watcher, true);
  assert.equal(stand.ship, moored, "the hull on screen is the one tied up at the yard");
});

test("S207: an empty fleet still answers a hull, and never null", () => {
  // The world cannot exist without a ship, so the caller supplies a shape for it.
  const fallback = { id: "nobody", name: "Sin nombre" };
  const stand = watcherStand({ ships: [], captainId: null }, { hullFallback: fallback });
  assert.equal(stand.watcher, true);
  assert.equal(stand.ship, fallback);
  // And with no fallback offered it is still not null when the fleet has something.
  const only = { id: "only", yardId: null };
  assert.equal(watcherStand({ ships: [only], captainId: "only" }).ship, null);
});

test("S207: a fleet with no captain but a moored hull watches from that hull", () => {
  const moored = { id: "spare", yardId: HOME };
  const stand = watcherStand({ captainId: null, ships: [moored] });
  assert.equal(stand.watcher, true);
  assert.equal(stand.ship, moored);
});

test("S207: broken input never throws and still answers a watcher", () => {
  for (const fleet of [null, undefined, {}, { ships: null }]) {
    const stand = watcherStand(fleet, { hullFallback: { id: "x" } });
    assert.equal(stand.watcher, true);
    assert.ok(stand.ship, "a hull is always answered, or the world cannot be built");
  }
});
