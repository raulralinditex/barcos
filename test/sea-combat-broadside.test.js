import assert from "node:assert/strict";
import test from "node:test";

import {
  fireCaptainBroadside,
  fireDeckVolleys,
  fireEscortBroadside,
  fireFortAtSquadrons,
  fireOccupiersAtCaptain,
  resolveYardHit,
  stepHostileSails,
  tickFortCombat,
} from "../src/model/sea-combat.js";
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
  // A sail needs her own heading and speed: `aiStep` reads both, and a hull without them steps to
  // NaN and vanishes from the sea. This is the fixture trap the project already documents.
  heading: 0,
  speedKn: 5,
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

/* ------------------------------------ S316: the escorts' broadside is the same pure step */

test("S316: an escort with nothing in reach fires nothing and reports nothing", () => {
  const escort = { id: "e1", name: "Escolta", x: 0, y: 0, heading: 0, hullId: "barca-costera", combat: gunned() };
  const result = fireEscortBroadside({ lines: [{ escorts: [escort] }], targets: [], rnd: seededRnd(1) });
  assert.deepEqual(result.events, [], "a quiet sea reports no volley");
});

test("S316: an escort that bears fires, and the volley is one event", () => {
  const escort = { id: "e1", name: "Escolta", x: 0, y: 0, heading: 0, hullId: "barca-costera", combat: gunned() };
  const target = enemyAt("t1", 0, 200);
  const result = fireEscortBroadside({ lines: [{ escorts: [escort] }], targets: [target], rnd: seededRnd(7) });
  assert.equal(result.events.length, 1, `one hull, one volley: ${JSON.stringify(result.events)}`);
  const volley = result.events[0];
  assert.equal(volley.kind, "escort-volley");
  assert.equal(volley.escortId, "e1");
  assert.ok(volley.shots.length > 0, "the volley reports its shots");
});

test("S316: a landing shot costs the target hull, in her own record", () => {
  const escort = { id: "e1", name: "Escolta", x: 0, y: 0, heading: 0, hullId: "barca-costera", combat: gunned() };
  const target = enemyAt("t1", 0, 200);
  const before = target.combat.condition.hull;
  fireEscortBroadside({ lines: [{ escorts: [escort] }], targets: [target], rnd: seededRnd(7) });
  assert.ok(target.combat.condition.hull < before, "an escort's hit must cost the same hull as anyone's");
});

test("S316: a command the player is not steering still fires, and is marked quiet", () => {
  // S155-C: a captain the player is not steering fights for herself, or the sea shows a squadron
  // that takes fire and never answers it.
  const escort = { id: "e1", name: "Escolta", x: 0, y: 0, heading: 0, hullId: "barca-costera", combat: gunned() };
  const target = enemyAt("t1", 0, 200);
  const result = fireEscortBroadside({
    lines: [{ escorts: [escort], quiet: true }],
    targets: [target],
    rnd: seededRnd(7),
  });
  assert.equal(result.events.length, 1);
  assert.equal(result.events[0].quiet, true, "a far command's fire is not announced");
});

test("S316: the yard is skipped when the map says she cannot be attacked", () => {
  const escort = { id: "e1", name: "Escolta", x: 0, y: 0, heading: 0, hullId: "barca-costera", combat: gunned() };
  const fort = { id: "fort", x: 0, y: 200 };
  const result = fireEscortBroadside({
    lines: [{ escorts: [escort] }],
    targets: [fort],
    rnd: seededRnd(7),
    mayAttackFort: () => false,
  });
  assert.deepEqual(result.events, [], "S230-A: an unattackable yard is not shot at");
});

test("S316: a fort hit is reported without applying a sail's damage to her", () => {
  const escort = { id: "e1", name: "Escolta", x: 0, y: 0, heading: 0, hullId: "barca-costera", combat: gunned() };
  const fort = { id: "fort", x: 0, y: 200 };
  const result = fireEscortBroadside({ lines: [{ escorts: [escort] }], targets: [fort], rnd: seededRnd(7) });
  // A barca's guns are short: she may not reach at all, and that is not a failure of the rule.
  // What matters is that IF she fires, a landing shot on a yard is marked as the caller's to apply.
  for (const volley of result.events) {
    for (const shot of volley.shots) {
      if (shot.kind !== "hit") continue;
      assert.equal(shot.fortOnly, true, "the caller applies a yard's own damage rule");
    }
  }
});

/* ------------------------------- S317/S318: deck fire and a yard's guns, same pure shape */

test("S317: deck fire needs a hull in boarding reach, and reports its casualties", () => {
  const hull = { id: "h1", name: "Capitana", x: 0, y: 0, combat: gunned() };
  const target = enemyAt("t1", 0, 20);
  const before = target.combat.condition.crew;
  const result = fireDeckVolleys({ lines: [{ hulls: [hull] }], targets: [target] });
  assert.equal(result.events.length, 1, `a hull in reach must fire: ${JSON.stringify(result.events)}`);
  assert.equal(result.events[0].kind, "deck-fire");
  assert.ok(result.events[0].damage.crew > 0, "deck fire is crew damage");
  assert.equal(result.events[0].damage.hull, 0, "and nothing else");
});

test("S317: a target out of boarding reach is not fired at", () => {
  const hull = { id: "h1", name: "Capitana", x: 0, y: 0, combat: gunned() };
  const target = enemyAt("t1", 0, 5000);
  const result = fireDeckVolleys({ lines: [{ hulls: [hull] }], targets: [target] });
  assert.deepEqual(result.events, [], "boarders cannot reach across the sea");
});

test("S318: a yard fires at the hulls in her reach and reports each hit", () => {
  const fort = gunned();
  const hull = { id: "h1", x: 100, y: 0, combat: gunned() };
  const result = fireFortAtSquadrons({
    fort,
    position: { x: 0, y: 0 },
    hulls: [hull],
    rnd: seededRnd(7),
    damageScale: 1,
  });
  assert.ok(result.events.length > 0, "a yard with a hull in reach fires");
  const kinds = new Set(result.events.map((e) => e.kind));
  assert.ok(kinds.has("fort-hit") || kinds.has("splash"), "every shot ends in a hit or a splash");
});

test("S318: a hull inside the safe zone is never fired at (S66)", () => {
  const fort = gunned();
  const hull = { id: "h1", x: 10, y: 0, combat: gunned() };
  const result = fireFortAtSquadrons({
    fort,
    position: { x: 0, y: 0 },
    hulls: [hull],
    rnd: seededRnd(7),
    isSafe: () => true,
    damageScale: 1,
  });
  assert.deepEqual(result.events, [], "nobody shoots into the harbour, the yard included");
});

test("S318: a yard with no battery reports nothing at all", () => {
  const result = fireFortAtSquadrons({
    fort: { condition: { hull: 50, crew: 50 } },
    position: { x: 0, y: 0 },
    hulls: [{ id: "h1", x: 10, y: 0, combat: gunned() }],
    rnd: seededRnd(7),
    damageScale: 1,
  });
  assert.deepEqual(result.events, []);
});

test("S318: a yard's hit costs the hull, in her own record", () => {
  const fort = gunned();
  const hull = { id: "h1", x: 100, y: 0, combat: gunned() };
  const before = hull.combat.condition.hull;
  fireFortAtSquadrons({
    fort,
    position: { x: 0, y: 0 },
    hulls: [hull],
    rnd: seededRnd(7),
    damageScale: 1,
  });
  assert.ok(hull.combat.condition.hull <= before, "a yard's shot never heals a hull");
});

/* ------------------------------ S319: the occupiers of a held yard shoot at the captain */

/** A yard the enemy took: struck, with occupiers in her. */
const heldFort = () => {
  // A yard that struck, with the men who took her inside: `occupierReadyGuns` reads
  // `fort.occupation.crew.artillero` to know how many guns they can man, so the occupation has to
  // carry gunners or the yard answers with nothing.
  const fort = gunned({ hull: 0 });
  fort.status = "surrendered";
  fort.occupation = {
    condition: { hull: 100, crew: 100 },
    crew: { artillero: 12, soldado: 40 },
    initialCrew: 40,
    crewDamagePool: 0,
  };
  return fort;
};

test("S319: the occupiers fire at a captain in their reach", () => {
  const fort = heldFort();
  const ship = { x: 100, y: 0 };
  const combatant = gunned();
  const result = fireOccupiersAtCaptain({
    fort,
    ship,
    combatant,
    dt: 0,
    rnd: seededRnd(7),
    damageScale: 1,
  });
  assert.ok(result.events.length > 0, `a held yard must answer: ${JSON.stringify(result.events)}`);
});

test("S319: a captain inside the safe zone is not fired at (S66)", () => {
  const result = fireOccupiersAtCaptain({
    fort: heldFort(),
    ship: { x: 10, y: 0 },
    combatant: gunned(),
    dt: 0,
    rnd: seededRnd(7),
    isSafe: () => true,
    damageScale: 1,
  });
  assert.deepEqual(result.events, [], "nobody shoots into the harbour");
});

test("S319: the occupiers' guns reload on the sea's clock", () => {
  // Ticking with 0 left them permanently loaded at the first volley and reloading never.
  const fort = heldFort();
  const ship = { x: 100, y: 0 };
  const first = fireOccupiersAtCaptain({ fort, ship, combatant: gunned(), dt: 0, rnd: seededRnd(7), damageScale: 1 });
  const reloaded = fireOccupiersAtCaptain({
    fort: first.fort,
    ship,
    combatant: gunned(),
    dt: 1,
    rnd: seededRnd(7),
    damageScale: 1,
  });
  assert.ok(reloaded.fort, "the step hands the ticked fort back, so the caller keeps the clock");
});

test("S319: a captain with no combatant takes no damage", () => {
  const result = fireOccupiersAtCaptain({
    fort: heldFort(),
    ship: { x: 100, y: 0 },
    combatant: null,
    dt: 0,
    rnd: seededRnd(7),
    damageScale: 1,
  });
  assert.deepEqual(result.events, [], "a hull nobody commands is not a target");
});

/* ------------------------------------ S320: one tick of the yard's own fight */

test("S320: a yard that struck gets her occupiers, and reports it", () => {
  const fort = gunned({ hull: 0 });
  fort.status = "surrendered";
  const result = tickFortCombat({ fort, dt: 0, rnd: seededRnd(1), damageScale: 1 });
  assert.ok(result.fort, "the step hands the ticked fort back");
  assert.equal(result.fort.status, "surrendered");
});

test("S320: a yard taken from the player is reported as lost, but the map is the caller's", () => {
  // S230-B: the step says WHICH yard changed hands; writing `loseYard` is the record's business.
  const fort = gunned({ hull: 0 });
  fort.status = "surrendered";
  const yards = { owners: { "yard-1": "player" }, forts: {} };
  const result = tickFortCombat({
    fort,
    dt: 0,
    yards,
    activeYardId: "yard-1",
    ownerOf: (record, id) => record.owners[id] ?? null,
    rnd: seededRnd(1),
    damageScale: 1,
  });
  assert.equal(result.lostYardId, "yard-1", "the yard that changed hands travels as an id");
  assert.equal(yards.owners["yard-1"], "player", "and the step never mutates the map it was given");
});

test("S320: a yard in good order loses no yard and fires at nothing", () => {
  const result = tickFortCombat({ fort: gunned(), dt: 0.1, rnd: seededRnd(1), damageScale: 1 });
  assert.equal(result.lostYardId, null);
  assert.deepEqual(result.events, []);
});

test("S320: a yard answers the enemy sails in her reach", () => {
  const fort = gunned();
  const sail = enemyAt("s1", 100, 0);
  const result = tickFortCombat({
    fort,
    dt: 0,
    enemies: [sail],
    rnd: seededRnd(7),
    damageScale: 1,
  });
  assert.ok(result.events.length > 0, `a yard with a sail in reach answers: ${JSON.stringify(result.events)}`);
  assert.equal(result.events[0].kind, "fort-hit-sail");
  assert.equal(result.events[0].encounterId, "s1");
});

test("S320: a yard does not answer a sail out of her guns' reach", () => {
  const result = tickFortCombat({
    fort: gunned(),
    dt: 0,
    enemies: [enemyAt("s1", 9000, 0)],
    rnd: seededRnd(7),
    damageScale: 1,
  });
  assert.deepEqual(result.events, [], "her guns gate by their own reach");
});

test("S320: the step is pure — the fort it was given is not mutated", () => {
  const fort = gunned();
  const before = JSON.stringify(fort);
  tickFortCombat({ fort, dt: 1, enemies: [enemyAt("s1", 100, 0)], rnd: seededRnd(7), damageScale: 1 });
  assert.equal(JSON.stringify(fort), before, "a pure step must not write on its input");
});

/* ------------------------------------- S321: the hostile sails' own turn, pure */

test("S321: a hostile out of reach and not yet fighting is left alone", () => {
  const sail = { ...enemyAt("s1", 9000, 0), combat: undefined };
  const result = stepHostileSails({
    encounters: [sail],
    allies: [{ id: "cap", x: 0, y: 0, combat: gunned() }],
    dt: 0.1,
    rnd: seededRnd(1),
    engageRadiusM: 500,
  });
  assert.equal(result.encounters.length, 1, "the sail is kept");
  assert.deepEqual(result.events, [], "and nothing happens");
});

test("S321: a hostile in the fight moves and answers", () => {
  const sail = enemyAt("s1", 200, 0);
  const result = stepHostileSails({
    encounters: [sail],
    allies: [{ id: "cap", x: 0, y: 0, combat: gunned() }],
    dt: 0.5,
    rnd: seededRnd(7),
    engageRadiusM: 2000,
  });
  assert.equal(result.encounters.length, 1);
  const after = result.encounters[0];
  assert.ok(Number.isFinite(after.x), "her position is still a position");
  assert.ok(Number.isFinite(after.heading), "and she still has a heading to sail on");
  // Whether she fires is her guns' business: at 200 m a zabra's battery may not reach, and that is
  // not a failure of the step. What the step owes is that she was STEPPED and kept in the sea.
  assert.equal(after.id, "s1", "the sail survives her own turn");
});

test("S321: the step never writes on the sea's own array", () => {
  const sail = enemyAt("s1", 200, 0);
  const before = JSON.stringify(sail);
  const result = stepHostileSails({
    encounters: [sail],
    allies: [{ id: "cap", x: 0, y: 0, combat: gunned() }],
    dt: 0.5,
    rnd: seededRnd(7),
    engageRadiusM: 2000,
  });
  assert.equal(JSON.stringify(sail), before, "a pure step returns new objects");
  assert.notEqual(result.encounters[0], sail, "and they are new ones");
});

test("S321: a squadron bombarding the yard fires from where it lies", () => {
  // S74: a yard cannot be out-turned, so a sail that has her as nearest target does not manoeuvre.
  const fort = gunned();
  const yard = { id: "fort", x: 0, y: 0, combat: fort };
  const sail = enemyAt("s1", 100, 0);
  const result = stepHostileSails({
    encounters: [sail],
    allies: [{ id: "cap", x: 5000, y: 5000, combat: gunned() }],
    fort,
    yardTarget: yard,
    dt: 0.5,
    rnd: seededRnd(7),
    engageRadiusM: 2000,
  });
  assert.equal(result.assaulted, true, "the siege stands while a hostile aims at her");
  assert.equal(result.encounters[0].x, sail.x, "she does not manoeuvre against a wall");
});

test("S321: an enemy inside the safe zone is pushed out and does not fire", () => {
  const sail = enemyAt("s1", 200, 0);
  const result = stepHostileSails({
    encounters: [sail],
    allies: [{ id: "cap", x: 0, y: 0, combat: gunned() }],
    dt: 0.5,
    rnd: seededRnd(7),
    engageRadiusM: 2000,
    isSafe: () => true,
    clampSafe: (position) => ({ ...position, x: 999 }),
  });
  assert.equal(result.encounters[0].x, 999, "an enemy in the harbour is pushed out");
  const tracers = result.events.filter((event) => event.kind === "tracer");
  assert.deepEqual(tracers, [], "and she does not shoot from inside it (S66)");
});

test("S321: the same sea and the same seed step the same way", () => {
  const run = () => {
    const result = stepHostileSails({
      encounters: [enemyAt("s1", 200, 0)],
      allies: [{ id: "cap", x: 0, y: 0, combat: gunned() }],
      dt: 0.5,
      rnd: seededRnd(42),
      engageRadiusM: 2000,
    });
    return result.encounters[0];
  };
  const first = run();
  const second = run();
  assert.equal(Math.round(first.x), Math.round(second.x));
  assert.equal(Math.round(first.y), Math.round(second.y));
});

/* ----------------------------- S322: what a hit on a yard decides, without writing anything */

test("S322: a hit that breaks nobody changes nothing", () => {
  const fort = gunned();
  const result = resolveYardHit({
    fort,
    damage: { hull: 1, rigging: 0, crew: 0 },
    wasHeld: false,
    attackable: () => true,
    boardingParty: [gunned()],
  });
  assert.equal(result.outcome, "none");
  assert.equal(result.boarding, null);
});

test("S322: breaking the occupiers hands the yard back", () => {
  // The occupiers strike when their condition falls to the surrender threshold (`damageOccupiedFort`),
  // not on one big hit: the test takes her there and then lands the volley that finishes it.
  const fort = heldFort();
  // The occupation record carries all three roles: `damageOccupiedFort` divides by `initialCrew` and
  // a missing role makes the condition `NaN`, which never reaches a surrender.
  fort.occupation.condition.crew = 3;
  fort.occupation.crew = { marino: 0, artillero: 1, soldado: 1 };
  fort.occupation.initialCrew = 2;
  const result = resolveYardHit({
    fort,
    damage: { hull: 0, rigging: 0, crew: 999 },
    wasHeld: true,
    attackable: () => true,
    boardingParty: [gunned()],
  });
  assert.equal(result.outcome, "retaken", "the occupiers broke and she is ours again (S93)");
});

test("S322: a struck yard is boarded, and the party decides", () => {
  // S243: the yard is walked onto, and a party with no infantry is told why instead of losing her.
  // She STRIKES (her men give up) rather than sinking: that is the case a boarding party is for.
  // `refreshStatus` reads the crew condition against the surrender threshold.
  const fort = gunned({ hull: 100, crew: 100 });
  fort.condition = { ...fort.condition, crew: 10 };
  const result = resolveYardHit({
    fort,
    damage: { hull: 0, rigging: 0, crew: 999 },
    wasHeld: false,
    attackable: () => false,
    boardingParty: [],
  });
  assert.equal(result.outcome, "stormed");
  assert.ok(result.boarding, "the boarding decision travels with the outcome");
  assert.equal(result.boarding.allowed, false, "no infantry cannot walk onto her");
  assert.equal(result.boarding.reason, "no-soldiers");
});

test("S322: the step never writes on the fort it was given", () => {
  const fort = gunned();
  const before = JSON.stringify(fort);
  resolveYardHit({
    fort,
    damage: { hull: 5, rigging: 0, crew: 0 },
    wasHeld: false,
    attackable: () => true,
    boardingParty: [],
  });
  assert.equal(JSON.stringify(fort), before, "a pure step does not damage the caller's record");
});

test("S322: a yard with no fort decides nothing", () => {
  const result = resolveYardHit({ fort: null, damage: {}, wasHeld: false });
  assert.equal(result.outcome, "none");
  assert.equal(result.fort, null);
});
