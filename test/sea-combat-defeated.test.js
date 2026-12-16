import assert from "node:assert/strict";
import test from "node:test";

import { resolveDefeatedEnemies } from "../src/model/sea-combat.js";
import { createEnemyCombatant } from "../src/model/combat.js";
import { createWorld, defeatedEnemyIds } from "../src/model/world.js";

/**
 * S335: what a defeated enemy leaves behind is a pure decision.
 *
 * `resolveDefeatedEnemies` in `src/ui/sea.js` was the last thing the combat tick did that mixed a
 * rule with the browser: it counted the victory, fished the hold out of the water, decided whether
 * the prize could be boarded, built the wreck — and then wrote the fleet, saved it, and announced
 * three banners, all from inside a `.map()`. A headless tick needs the first half and cannot have
 * the second.
 *
 * The step answers `{ world, events }`, exactly like the eight that came before it:
 *
 * - `world` carries the encounters this pass resolved, the ids it finished and the victories it
 *   counted. The caller writes it.
 * - `events` is what a screen would say: a capture, a sinking, a surrendered hull, the reason a
 *   boarding was refused, the cargo that did or did not fit. The screen translates; the model does
 *   not know how to speak.
 *
 * What the model does NOT decide, on purpose: whether the prize joins the live squadron, whether
 * the hold is written to the fleet sheet, and when the save happens. Those are the screen's, and
 * moving them would change when a voyage is persisted.
 */

const seaWith = (encounters) => ({
  ...createWorld(31, { speedKn: 6, x: 210, y: 70, heading: 0, currentSpeedKn: 0 }, 0),
  encounters,
});

/** An enemy that struck her colours, with her own guns and crew. */
const struck = (id = 7, overrides = {}) => ({
  id,
  type: "enemy",
  x: 260,
  y: 90,
  heading: 0,
  speedKn: 4,
  hullId: "patache",
  zoneId: "costera",
  drift: { heading: 0, speedKn: 1 },
  combat: {
    ...createEnemyCombatant({ id, hullId: "patache", zoneId: "costera" }, { id: "costera" }, 12345),
    status: "surrendered",
    ...overrides,
  },
});

/** The same enemy, at the bottom. */
const sunk = (id = 8) => {
  const enemy = struck(id);
  enemy.combat.status = "sunk";
  enemy.combat.condition = { ...enemy.combat.condition, hull: 0 };
  return enemy;
};

/** A captain with soldiers aboard, so a boarding is allowed. */
const boardingParty = () => {
  const combat = createEnemyCombatant({ id: 1, hullId: "galeon-guerra", zoneId: "costera" }, { id: "costera" }, 99);
  return { ...combat, status: "fighting", crew: { marino: 20, artillero: 10, soldado: 60 } };
};

const options = (extra = {}) => ({
  zone: { id: "costera", lootFactor: 1 },
  boardingParty: boardingParty(),
  nextId: 40,
  ...extra,
});

test("S335: a sunk enemy becomes a wreck where she went down", () => {
  const world = seaWith([sunk(8)]);
  const { world: next, events } = resolveDefeatedEnemies(world, options());

  const wreck = next.encounters.find((entry) => entry.type === "wreck");
  assert.ok(wreck, "a sunk hull must leave a wreck");
  assert.equal(wreck.x, 260, "the wreck stays where she went down");
  assert.equal(wreck.y, 90);
  assert.ok(wreck.gold > 0, "a wreck is worth fishing out");
  assert.ok(
    events.some((event) => event.kind === "enemy-sunk"),
    "the screen has to be told she went down",
  );
});

test("S335: a sunk enemy is finished, so the zone never brings her back", () => {
  const world = seaWith([sunk(8)]);
  const { world: next } = resolveDefeatedEnemies(world, options());
  assert.ok(
    [...defeatedEnemyIds(next)].includes(8),
    "her id must be remembered as finished (S139)",
  );
  // The wreck keeps her id on purpose — a wreck is not an enemy, and every reader of `defeated`
  // filters on `type === "enemy"` — so what has to be gone is the SAIL, not the number.
  assert.equal(next.encounters.filter((entry) => entry.type === "enemy").length, 0);
  assert.equal(next.encounters.filter((entry) => entry.type === "wreck").length, 1);
});

test("S335: a struck enemy with soldiers aboard is taken as a prize", () => {
  const world = seaWith([struck(7)]);
  const { world: next, events } = resolveDefeatedEnemies(world, options());

  const captured = events.find((event) => event.kind === "captured");
  assert.ok(captured, "a prize that can be boarded must be reported");
  assert.equal(captured.prize.hullId, "patache");
  assert.equal(captured.prize.id, "prize-7-40", "S334: her name comes from the sea's counter");
  assert.equal(next.encounters.filter((entry) => entry.type === "enemy").length, 0, "she leaves the sea");
});

test("S335: a struck enemy nobody can board is looted and left as a wreck", () => {
  const world = seaWith([struck(7)]);
  const { world: next, events } = resolveDefeatedEnemies(
    world,
    options({ boardingParty: { ...boardingParty(), crew: { marino: 1, artillero: 0, soldado: 0 } } }),
  );

  const refused = events.find((event) => event.kind === "boarding-refused");
  assert.ok(refused, "the player has to learn why the prize was not taken");
  assert.equal(refused.reason, "no-soldiers");
  assert.equal(events.filter((event) => event.kind === "captured").length, 0);
  assert.ok(
    next.encounters.some((entry) => entry.type === "wreck"),
    "a hull nobody boards is still a wreck",
  );
});

test("S335: the victory is counted in the world, and reported once", () => {
  const world = seaWith([sunk(8)]);
  const before = Number(world.levelVictories) || 0;
  const { world: next, events } = resolveDefeatedEnemies(world, options());
  assert.equal(Number(next.levelVictories), before + 1, "S150: the level counts victories");
  assert.equal(events.filter((event) => event.kind === "victory").length, 1);
});

test("S335: the prize takes the next id out of the sea, and the counter moves on", () => {
  const world = seaWith([struck(7), struck(9)]);
  const { world: next, events } = resolveDefeatedEnemies(world, options({ nextId: 40 }));

  const ids = events.filter((event) => event.kind === "captured").map((event) => event.prize.id);
  assert.deepEqual(ids, ["prize-7-40", "prize-9-41"], "two prizes never share a name");
  assert.equal(next.nextId, 42, "the counter is spent, not reused");
});

test("S335: an enemy still fighting is left exactly where she is", () => {
  const fighting = struck(7);
  fighting.combat.status = "fighting";
  const world = seaWith([fighting]);
  const { world: next, events } = resolveDefeatedEnemies(world, options());

  assert.equal(next.encounters.length, 1);
  assert.equal(next.encounters[0], fighting, "a live sail is not copied and not touched");
  assert.deepEqual(events, []);
});

test("S335: the step never writes the world it was given", () => {
  const world = seaWith([sunk(8), struck(7)]);
  const before = JSON.stringify(world);
  resolveDefeatedEnemies(world, options());
  assert.equal(JSON.stringify(world), before, "a pure step never mutates its input");
});

test("S335: a sea with nothing defeated is answered with nothing", () => {
  const world = seaWith([]);
  const { world: next, events } = resolveDefeatedEnemies(world, options());
  assert.deepEqual(events, []);
  assert.deepEqual(next.encounters, []);
});

test("S335: broken input never throws", () => {
  for (const input of [null, {}, { encounters: null }]) {
    const answer = resolveDefeatedEnemies(input, options());
    assert.deepEqual(answer.events, []);
    assert.ok(answer.world);
  }
});
