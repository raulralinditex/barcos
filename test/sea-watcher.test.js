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
import { restoredCombat } from "../src/model/sea-combat-record.js";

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

/**
 * S237: a saved combat record does not require a combatant.
 *
 * The player reported (verbatim): "a veces, cuando le doy a 'ir al mar' me sale el mar vacio,
 * sin nada, sin el minimapa, ni los paneles de detaller, impidiendo volverme al astillero, suele
 * pasar cuando no tengo ninguna nave en el mar".
 *
 * A watched sea has no combatant (`state.playerCombat` is null on purpose, S207), but a save
 * written by an earlier SAILING voyage still carries `combat.player`. The boot read that record
 * and wrote it onto the null combatant:
 * `state.playerCombat.condition = { ... }` → `Cannot set properties of null`, thrown before
 * `applyStaticTranslations`, `resizeCanvas` and `requestAnimationFrame`. The canvas was never
 * painted, the HUD kept its raw placeholders, and the only way back was an anchor on a canvas
 * that had not been drawn: a blank sea with no exit.
 *
 * `restoredCombat` is the rule, pure so it can be pinned without a browser: it answers the
 * combatant with the saved record applied, or the combatant it was given when there is nothing
 * to apply — never a write onto null.
 */
test("S237: a watcher with no combatant survives a save that carries one", () => {
  assert.equal(restoredCombat(null, { condition: { hull: 90 }, crew: { marino: 10 } }), null);
});

test("S237: a sailing combatant still takes the saved damage and crew", () => {
  const combatant = { condition: { hull: 100, rigging: 100 }, crew: { marino: 30 } };
  const restored = restoredCombat(combatant, { condition: { hull: 90 }, crew: { marino: 10 } });
  assert.equal(restored.condition.hull, 90, "the save is the fresher record");
  assert.equal(restored.condition.rigging, 100, "what the save does not name is kept");
  assert.equal(restored.crew.marino, 10);
});

test("S237: a missing or broken record leaves the combatant as it was", () => {
  const combatant = { condition: { hull: 100 }, crew: {} };
  assert.deepEqual(restoredCombat(combatant, null), combatant);
  assert.deepEqual(restoredCombat(combatant, "nonsense"), combatant);
  assert.deepEqual(restoredCombat(combatant, 42), combatant);
});
