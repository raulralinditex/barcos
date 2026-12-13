import assert from "node:assert/strict";
import test from "node:test";

import { fireCaptainBroadside } from "../src/model/sea-combat.js";
import { createFortCombatant } from "../src/model/fort.js";
import { mulberry32 } from "../src/model/world.js";

/**
 * S315: the captain's broadside is a pure step that reports what happened.
 *
 * `firePlayerBroadside` in `src/ui/sea.js` did four jobs at once: pick a target out of what the fog
 * lets the player see, fire the guns, apply the damage, and paint the tracers and splashes. Only the
 * last one belongs to the screen. A headless tick needs the other three, and it needs them without a
 * canvas — this is that step.
 *
 * The step returns the events instead of drawing them: the same broadside has to be paintable by the
 * sea and readable by a server that has no pixels.
 */

const seededRnd = (seed) => {
  let state = seed >>> 0;
  return () => {
    const r = mulberry32(state);
    state = r.state;
    return r.value;
  };
};

/** A combatant with a working broadside, built from the fort's own factory (S314 tests use it too). */
const gunned = ({ hull = 100, crew = 100 } = {}) => {
  const combat = createFortCombatant();
  combat.condition = { ...combat.condition, hull, crew };
  return combat;
};

/** One enemy to aim at, in the shape the sea carries her. */
const enemyAt = (id, x, y) => ({
  id,
  type: "enemy",
  x,
  y,
  hullId: "zabra",
  zoneId: "costera",
  combat: gunned({ hull: 100, crew: 100 }),
});

const captainAt = (x, y, heading = 0) => ({ id: "cap", x, y, heading, hullId: "galeon-pequeno" });

test("S315: a broadside with nothing in reach reports no target and spends nothing", () => {
  const captain = captainAt(0, 0);
  const result = fireCaptainBroadside({
    ship: captain,
    combatant: gunned(),
    encounters: [],
    side: "babor",
    rangeM: 500,
    rnd: seededRnd(1),
  });
  assert.equal(result.fired, false);
  assert.equal(result.reason, "no-target");
  assert.deepEqual(result.volley, []);
});

test("S315: the side that does not bear cannot fire", () => {
  // An enemy dead ahead has no broadside bearing on her: the guns are on the beams.
  const captain = captainAt(0, 0, 0);
  const target = enemyAt("e1", 0, 300);
  const result = fireCaptainBroadside({
    ship: captain,
    combatant: gunned(),
    encounters: [target],
    side: "babor",
    rangeM: 500,
    rnd: seededRnd(1),
  });
  assert.equal(result.fired, false, "a gun with no bearing must not fire");
});

test("S315: a broadside that bears fires and reports every shot", () => {
  const captain = captainAt(0, 0, 0);
  // At heading 0 the starboard beam faces +y (`sideForBearing`: estribor is bearing = heading + π/2).
  const target = enemyAt("e1", 0, 300);
  const result = fireCaptainBroadside({
    ship: captain,
    combatant: gunned(),
    encounters: [target],
    side: "estribor",
    rangeM: 500,
    rnd: seededRnd(7),
  });
  assert.equal(result.fired, true, `the starboard beam bears on a hull at +x: ${result.reason}`);
  assert.ok(result.volley.length > 0, "a firing broadside reports its shots");
  for (const shot of result.volley) {
    assert.equal(typeof shot.hit, "boolean", "each shot says whether it landed");
  }
});

test("S315: a shot that lands takes hit points off the target, in the record", () => {
  const captain = captainAt(0, 0, 0);
  const target = enemyAt("e1", 0, 300);
  const before = target.combat.condition.hull;
  const result = fireCaptainBroadside({
    ship: captain,
    combatant: gunned(),
    encounters: [target],
    side: "estribor",
    rangeM: 500,
    rnd: seededRnd(7),
  });
  const landed = result.volley.filter((shot) => shot.hit).length;
  assert.ok(landed > 0, "this volley must land at least one shot for the test to mean anything");
  assert.ok(result.target.combat.condition.hull < before, "a landing shot must cost hull");
});

test("S315: the step reports the events, and draws nothing", () => {
  const captain = captainAt(0, 0, 0);
  const target = enemyAt("e1", 0, 300);
  const result = fireCaptainBroadside({
    ship: captain,
    combatant: gunned(),
    encounters: [target],
    side: "estribor",
    rangeM: 500,
    rnd: seededRnd(7),
  });
  assert.ok(Array.isArray(result.events), "the step reports what happened as events");
  const kinds = new Set(result.events.map((event) => event.kind));
  assert.ok(kinds.has("tracer"), "every shot draws a tracer");
  assert.ok(
    kinds.has("hit") || kinds.has("splash"),
    "and each shot ends in a hit or a splash, never in nothing",
  );
  // Nothing in the event list is a canvas or a banner: those are the screen's.
  for (const event of result.events) {
    assert.equal(typeof event.kind, "string");
    assert.ok(!("ctx" in event) && !("element" in event), "an event is data, not a drawing");
  }
});

test("S315: the same seed fires the same broadside twice", () => {
  const run = () => {
    const target = enemyAt("e1", 0, 300);
    return fireCaptainBroadside({
      ship: captainAt(0, 0, 0),
      combatant: gunned(),
      encounters: [target],
      side: "estribor",
      rangeM: 500,
      rnd: seededRnd(99),
    });
  };
  const first = run();
  const second = run();
  assert.deepEqual(
    first.volley.map((shot) => shot.hit),
    second.volley.map((shot) => shot.hit),
    "the same sea and the same seed must fire the same volley",
  );
});

test("S315: a reloading beam says so instead of firing nothing silently", () => {
  const captain = captainAt(0, 0, 0);
  const target = enemyAt("e1", 0, 300);
  const combatant = gunned();
  // Fire once so every gun is on its clock, then try again immediately.
  fireCaptainBroadside({
    ship: captain,
    combatant,
    encounters: [target],
    side: "estribor",
    rangeM: 500,
    rnd: seededRnd(7),
  });
  const again = fireCaptainBroadside({
    ship: captain,
    combatant,
    encounters: [target],
    side: "estribor",
    rangeM: 500,
    rnd: seededRnd(7),
  });
  assert.equal(again.fired, false);
  assert.equal(again.reason, "reloading", "a beam on its clock reports the reload, not silence");
});

test("S315: a captain with no combatant fires nothing at all", () => {
  const result = fireCaptainBroadside({
    ship: captainAt(0, 0, 0),
    combatant: null,
    encounters: [enemyAt("e1", 300, 0)],
    side: "estribor",
    rangeM: 500,
    rnd: seededRnd(1),
  });
  assert.equal(result.fired, false);
  assert.equal(result.reason, "no-combatant");
});
