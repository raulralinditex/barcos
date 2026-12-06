/**
 * S275: every enemy shipyard replaces her lost sails, wherever the captain is.
 *
 * The player reported it with the voyage under way (verbatim): "estoy jugando en modo conquista, he
 * matado las naves enemigas y estas no se reponen aunque los tres astilleros siguen en pie".
 *
 * Two defects shared one symptom, and this file pins both:
 *
 *   - S275: only the water the captain stood in was ever ticked, so the two far enemy yards held
 *     their squadrons on paper and never put one back. A yard 3900 m away is still a yard.
 *   - S276: the replacement clock was not saved, and the sea autosaves every three seconds. Every
 *     reload read the zone as "never fought in", so the captain's own water replaced her whole
 *     squadron at once instead of waiting the delay the player asked for (S222-C).
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  createWorld,
  deserializeWorld,
  markDefeated,
  serializeWorld,
  updateWorld,
} from "../src/model/world.js";

const ZONES = ["costera", "abierto", "abismo"];

/** A conquest sea with her opening squadrons already on the water. */
function seeded(seed = 7) {
  let world = createWorld(seed, { id: "cap", hullId: "patache", speedKn: 6 }, 0, null, "conquista");
  for (let i = 0; i < 3; i += 1) world = updateWorld(world, {}, 0.1);
  return world;
}

/** The garrison sails of one zone: the shipyards' own, not the sea's loose corsairs. */
const garrisonOf = (world, zoneId) =>
  world.encounters.filter((e) => e.type === "enemy" && e.zoneId === zoneId && !e.corsair).length;

/**
 * Sink every enemy sail, the way the screen does it: the hull leaves `encounters` as a wreck and
 * her id is remembered as defeated, so the sea can never bring the same one back (S139).
 */
function sinkEveryEnemy(world) {
  const dead = world.encounters.filter((e) => e.type === "enemy").map((e) => e.id);
  let next = {
    ...world,
    encounters: world.encounters.flatMap((e) =>
      e.type === "enemy" ? [{ id: e.id, type: "wreck", x: e.x, y: e.y, gold: 100, zoneId: e.zoneId }] : [e],
    ),
  };
  for (const id of dead) next = markDefeated(next, id);
  return next;
}

/** Sail `seconds` of game time, one screen frame at a time.
 *
 * The step count is rounded up so two consecutive calls really add up: `t < seconds` with a
 * floating `t` stopped one frame short, and a 60 s leg followed by a 40 s leg never reached the
 * 90 s tick the rule is about.
 */
function sail(world, seconds, dt = 0.1) {
  let next = world;
  const steps = Math.ceil(seconds / dt - 1e-9);
  for (let i = 0; i < steps; i += 1) next = updateWorld(next, {}, dt);
  return next;
}

test("S275: the sea opens with a squadron in every enemy water, not only the captain's", () => {
  const world = seeded();
  for (const zoneId of ZONES) {
    assert.ok(garrisonOf(world, zoneId) > 0, `the ${zoneId} water must open with her squadron`);
  }
});

test("S275: a water the captain never sails into still replaces her losses", () => {
  // She never leaves her own port: the captain's water is `costera` for the whole test.
  const world = sinkEveryEnemy(seeded());
  for (const zoneId of ZONES) assert.equal(garrisonOf(world, zoneId), 0, `${zoneId} must be clean`);

  // One delay plus a margin. Nothing of the captain's position may matter here.
  const later = sail(world, 120);
  for (const zoneId of ZONES) {
    assert.ok(
      garrisonOf(later, zoneId) > 0,
      `the ${zoneId} water must put a sail back with her yard still standing, got ${garrisonOf(later, zoneId)}`,
    );
  }
});

test("S275: a water whose yards all fell never puts a sail back", () => {
  // The rule the replacement exists for: taking the yard stops the replacements (S222-D). If every
  // zone replaced her losses the feature would be a quota again, which is what the player removed.
  const world = sinkEveryEnemy(seeded());
  const taken = {
    ...world,
    yards: {
      ...world.yards,
      owners: Object.fromEntries(Object.entries(world.yards.owners).map(([id, owner]) => [id, owner === "enemy" ? "player" : owner])),
    },
  };
  const later = sail(taken, 200);
  for (const zoneId of ZONES) {
    assert.equal(garrisonOf(later, zoneId), 0, `the ${zoneId} water must stay empty with no enemy yard`);
  }
});

test("S276: the replacement clock survives a save, so a reload does not replace the squadron at once", () => {
  // Measured before the fix: the captain's water refilled on the first tick after a reload, because
  // a lost clock reads as "never fought here" and that path fills the whole squadron.
  const world = sinkEveryEnemy(seeded());
  const reloaded = deserializeWorld(serializeWorld(world));
  assert.deepEqual(
    reloaded.garrisonClock,
    world.garrisonClock,
    "the zone clocks must travel with the voyage",
  );

  const firstTick = sail(reloaded, 0.1);
  assert.equal(
    garrisonOf(firstTick, "costera"),
    0,
    "a reload must not put the whole squadron back on the first frame",
  );
});

test("S276: a zone that lost a sail waits her delay, and comes back one sail at a time", () => {
  // S222-C: "se reponen despues de un tiempo de delay configurable". The clock is read WITH the step
  // already in it, so a 90 s rule replaces on the tick that reaches 90 and not the one after.
  const world = sinkEveryEnemy(seeded());
  const beforeDelay = sail(world, 60);
  assert.equal(garrisonOf(beforeDelay, "costera"), 0, "nothing may come back before the delay");
  const afterDelay = sail(beforeDelay, 40);
  assert.equal(garrisonOf(afterDelay, "costera"), 1, "one sail comes back at the delay, not three");
});
