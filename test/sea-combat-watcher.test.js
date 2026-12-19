/**
 * S347: a hull nobody commands is not in the fight, so nobody shoots at her.
 *
 * The player reported it playing (verbatim): "cuando me hunden todos los barcos, queda uno al
 * lado del astillero, que no se mueve, y los enemigos le disparan pero no se hunde".
 *
 * The sea writes itself over a `world.ship`, so a sea with nobody to steer still needs a hull
 * standing in (S207). With an empty fleet that hull is the fallback one, placed beside the home
 * yard, and `state.playerCombat` is `null` on purpose: watching is not fighting.
 *
 * The hostile turn did not know that. `stepHostileSails` searched the firing line, found it empty,
 * and then fell back to aiming at whatever hull the sea had: the tracers and the `hit` events were
 * reported for a hull with no combatant, so the screen painted hits that cost nothing, and
 * `applyDamage` was never even called. An immortal hull.
 *
 * These tests are the rule the fallback was missing: an enemy aims at a hull that can be hurt, or
 * at nothing at all.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { stepHostileSails } from "../src/model/sea-combat.js";
import { watcherStand } from "../src/model/fleet.js";
import { createWorld, mulberry32 } from "../src/model/world.js";
import { createFortCombatant } from "../src/model/fort.js";

const seededRnd = (seed) => {
  let state = seed >>> 0;
  return () => {
    const r = mulberry32(state);
    state = r.state;
    return r.value;
  };
};

/** A combatant with a working broadside: the fort's own factory, as the broadside tests use. */
const gunned = ({ hull = 100, crew = 100 } = {}) => {
  const combat = createFortCombatant();
  combat.condition = { ...combat.condition, hull, crew };
  return combat;
};

/** One enemy in the shape the sea carries her, so `aiStep` can read her heading and speed. */
const enemyAt = (id, x, y) => ({
  id,
  type: "enemy",
  x,
  y,
  heading: 0,
  speedKn: 5,
  hullId: "zabra",
  zoneId: "costera",
  combat: gunned(),
});

/** The hull that stands in for a fleet with nobody afloat (S207). */
const standIn = () => {
  const fallback = { id: "watcher-hull", name: "Sin nombre", hullId: "zabra", speedKn: 0, yardId: "puerto-casa" };
  const stand = watcherStand({ ships: [], captainId: null }, { hullFallback: fallback });
  return createWorld(7, stand.ship, 0, { ships: [], captainId: null }).ship;
};

/**
 * A whole fight, tick by tick.
 *
 * One step is not enough: a sail comes in on her bow and has to swing her broadside before a gun
 * bears, so a single tick with no side reported would prove nothing. This runs the hostile turn the
 * way the frame loop does, and answers every event it reported along the way.
 */
const fight = ({ allies = [], ship, combatant = null, seconds = 40, stepS = 0.5 }) => {
  let encounters = [enemyAt("e1", 400, 133)];
  const rnd = seededRnd(7);
  const events = [];
  for (let t = 0; t < seconds; t += stepS) {
    const result = stepHostileSails({
      encounters,
      allies,
      ship,
      combatant,
      dt: stepS,
      rnd,
      engageRadiusM: 620,
      isSafe: () => false,
      clampSafe: (position) => position,
    });
    encounters = result.encounters;
    events.push(...result.events);
  }
  return events;
};

const hits = (events) => events.filter((event) => event.kind === "hit");
const tracers = (events) => events.filter((event) => event.kind === "tracer");

test("S347: an enemy never lands a hit on a hull nobody commands", () => {
  const hull = standIn();
  const before = JSON.stringify(hull);

  const events = fight({ ship: hull, combatant: null });

  assert.deepEqual(hits(events), [], "a hull with no combatant is not in the fight, so nothing lands on her");
  assert.deepEqual(tracers(events), [], "and nobody fires at her either: there is nothing to fire at");
  assert.equal(JSON.stringify(hull), before, "the step writes nothing on her: she is not a target, not a casualty");
});

test("S347: a captain whose combatant is no longer fighting is not a target either", () => {
  // The same hole seen from the other side: a hull whose combatant is already sunk or struck is off
  // the firing line (`alliedTargets`), and the fallback must not put her back on it.
  const hull = { id: "cap", name: "Captain", x: 210, y: 70, heading: 0, hullId: "galeon-pequeno" };
  const sunk = { ...gunned(), status: "sunk" };

  const events = fight({ ship: hull, combatant: sunk });

  assert.deepEqual(hits(events), [], "a beaten hull takes no more hits: she is out of the fight");
});

test("S347: the enemy still sails her own water with nobody to fight", () => {
  // The rule is about the target, not about the AI: a sail with nobody to fight keeps her course,
  // because the sea is still a sea and the player may be watching from the yard.
  const hull = standIn();

  const result = stepHostileSails({
    encounters: [enemyAt("e1", 400, 133)],
    allies: [],
    ship: hull,
    combatant: null,
    dt: 0.5,
    rnd: seededRnd(7),
    engageRadiusM: 620,
    isSafe: () => false,
    clampSafe: (position) => position,
  });

  assert.equal(result.encounters.length, 1, "the sail is still on the water");
});

test("S347: a captain in the fight is a target, as she always was", () => {
  // The fallback exists for a reason: the enemies must be able to fight the captain even when the
  // firing line the sea hands over is empty for a moment. A fighting combatant keeps that.
  const hull = { id: "cap", name: "Captain", x: 210, y: 70, heading: 0, hullId: "galeon-pequeno" };
  const combatant = gunned();

  const events = fight({ ship: hull, combatant });

  assert.ok(hits(events).length > 0, "a captain in the fight is a target, as she always was");
  assert.ok(
    hits(events).every((hit) => hit.targetId === "cap"),
    "and the hits name her",
  );
});
