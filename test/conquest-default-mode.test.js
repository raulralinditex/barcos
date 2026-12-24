/**
 * S384: the conquest is the mode a game plays when nothing says otherwise.
 *
 * The player asked for it (verbatim): "pon el modo conquista por defecto". Two different questions
 * live under that word, and they must not be answered the same way:
 *
 * - A FRESH game plays the conquest. That is the default now.
 * - An OLD save that names no mode keeps playing what it was played as, which is "batalla por
 *   nivel". Changing that would rewrite a voyage the player already has in progress.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { DEFAULT_MODE_ID, MODES, modeById } from "../src/model/modes/index.js";
import { createWorld, deserializeWorld, serializeWorld } from "../src/model/world.js";
import { conquest } from "../src/model/modes/conquest.js";
import { byLevel } from "../src/model/modes/by-level.js";

const ship = () => ({
  id: "c1",
  name: "Perla",
  hullId: "galeon-pequeno",
  x: 0,
  y: 0,
  heading: 0,
  sails: true,
  speedKn: 5,
  crew: { marino: 30, artillero: 8, soldado: 20 },
  crewAlive: { marino: 30, artillero: 8, soldado: 20 },
  capacityKg: 40000,
  manifest: [],
  cargoKg: 0,
});

test("S384: a fresh game plays the conquest", () => {
  assert.equal(DEFAULT_MODE_ID, conquest.id, "the shipped mode must be the conquest");
  const world = createWorld(7, ship(), 0, { ships: [ship()], captainId: "c1" });
  assert.equal(world.mode, "conquista", "a sea born without a mode is a conquest sea");
});

test("S384: an unknown or missing mode is the conquest too, because it is the default", () => {
  assert.equal(modeById("no-existe").id, conquest.id);
  assert.equal(modeById(undefined).id, conquest.id);
  assert.equal(modeById(42).id, conquest.id);
});

test("S384: a save that names its mode keeps playing it", () => {
  // The other half of the rule: an old voyage is not rewritten. A save written as "batalla por nivel"
  // opens as a battle for levels, and one written as a conquest opens as a conquest.
  const battle = createWorld(7, ship(), 0, { ships: [ship()], captainId: "c1" }, byLevel.id);
  assert.equal(deserializeWorld(serializeWorld(battle)).mode, byLevel.id);
  const sea = createWorld(7, ship(), 0, { ships: [ship()], captainId: "c1" }, conquest.id);
  assert.equal(deserializeWorld(serializeWorld(sea)).mode, conquest.id);
});

test("S384: the registry still lists both modes, and the conquest is first", () => {
  // The restart screen reads this order, so the default has to be the one offered first.
  const listed = Object.keys(MODES);
  assert.ok(listed.includes(conquest.id) && listed.includes(byLevel.id), "both modes stay playable");
  assert.equal(listed[0], DEFAULT_MODE_ID, "and the default is the one at the top");
});
