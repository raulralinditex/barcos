/**
 * S422: the garrison sails AROUND their shipyards instead of drifting on one heading drawn at birth.
 *
 * The player's request (verbatim, L1): "ahora, todos los barcos enemigos estan varados en la costa, y
 * solo se mueven si ven a un barco mio, que habria que hacer para que estos barcos tuvieran un poco de
 * movimiento alrededor de su astillero?". Her decision (L2): "Varado + loiter con radio (recomendado)"
 * and "Radio medio y configurable".
 *
 * The measured defect: the drift heading of a sail is drawn once, in `spawnOne` (`world.js:785-788`),
 * and only the leash, the safe zone and the disengage ever rewrite it. A sail that saw nobody kept
 * that one bearing forever, which is why the sea read as a row of hulls nailed to the coast.
 *
 * S423 is the other half of the same promise, and it is an invariant rather than a feature: NO sail of
 * a shipyard ends a tick aground. It is asserted here over a quarter of an hour of a sea doing
 * nothing, with the captain parked out of sight.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { COMBAT } from "../src/model/combat.js";
import { SETTINGS_DEFAULTS, SETTINGS_FIELDS, fieldId } from "../src/model/settings.js";
import { runsAgroundAt, terrainFor } from "../src/model/depth-rule.js";
import * as worldModule from "../src/model/world.js";
import { createWorld, shipyardIn, updateWorld } from "../src/model/world.js";

/**
 * The patrol radius the sea is sailing with right now.
 *
 * Read through the settings field, because that is where the player moves it: a test that pinned a
 * literal here would pass while the sea read something else.
 */
const loiterM = () => {
  const field = SETTINGS_FIELDS.find((entry) => fieldId(entry) === "world.garrisonLoiterM");
  return field ? SETTINGS_DEFAULTS[fieldId(field)] : NaN;
};

const captain = () => ({ id: "cap", hullId: "patache", speedKn: 6 });

/** The garrison sails of a sea: the ones a shipyard sent, not the loose corsairs. */
const garrisonOf = (world) => world.encounters.filter((e) => e.type === "enemy" && e.garrison);

/**
 * A chart point as far as possible from every sail on it, so the captain is nowhere near the patrols.
 *
 * `updateWorld` seeds a conquest sea around the YARDS, not around the captain, so a fixed corner of the
 * chart can still sit beside a garrison — and the loose corsairs belong to no yard at all, so being far
 * from the yards is not the same as being far from everybody. The point is walked and measured, and the
 * caller asserts the fixture: a test that says "nobody is near" has to have checked it.
 */
function farFromEverybody(world) {
  const terrain = terrainFor(world);
  const sails = world.encounters.filter((e) => e.type === "enemy");
  let best = { x: 0, y: 0, distanceM: -1 };
  for (let r = 200; r <= 4900; r += 100) {
    for (let index = 0; index < 96; index += 1) {
      const angle = (index / 96) * Math.PI * 2;
      const point = { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
      if (runsAgroundAt(terrain, { hullId: "patache" }, point)) continue;
      const nearest = Math.min(...sails.map((sail) => Math.hypot(point.x - sail.x, point.y - sail.y)));
      if (nearest > best.distanceM) best = { ...point, distanceM: nearest };
    }
  }
  return best;
}

/** A conquest sea whose captain stands out of everybody's sight. */
function seaWithNobodyNear(seed) {
  let world = updateWorld(createWorld(seed, captain(), 0, null, "conquista"), {}, 0.1);
  const far = farFromEverybody(world);
  world = { ...world, ship: { ...world.ship, x: far.x, y: far.y } };
  const nearestSail = Math.min(
    ...world.encounters
      .filter((e) => e.type === "enemy")
      .map((e) => Math.hypot(e.x - world.ship.x, e.y - world.ship.y)),
  );
  // S423's own words: "900 ticks sin nadie cerca". Three kilometres is the fixture's promise and the
  // test asserts it, so a seed that cannot deliver one is not a seed this rule can be measured on.
  assert.ok(
    nearestSail >= 3000,
    `seed ${seed}: the fixture needs nobody within 3 km, the nearest sail is ${Math.round(nearestSail)} m off`,
  );
  return world;
}

test("S422: the patrol radius is a setting, and it is shorter than the leash", () => {
  // The player chose "radio medio y configurable", so the number is a field of the settings screen and
  // not a literal in the drift step. S79 makes this a rule, not a preference: a design number the
  // player cannot touch is the thing that spec removes.
  const field = SETTINGS_FIELDS.find((entry) => fieldId(entry) === "world.garrisonLoiterM");
  assert.ok(field, "the patrol radius is not a field of the settings screen");
  assert.equal(field.group, "world", "the patrol radius belongs to the world block");
  assert.equal(field.scale, "metres", "the patrol radius is a distance in metres");
  assert.equal(field.min, 100, "the patrol radius may not shrink to nothing");
  assert.equal(field.max, 1800, "the patrol radius may not outgrow the leash");
  assert.equal(field.step, 50, "the patrol radius moves in steps of 50 m");
  assert.equal(SETTINGS_DEFAULTS[fieldId(field)], 600, "the patrol radius ships at 600 m");
  // The sea reads the same number the screen writes, and the leash still contains it.
  assert.equal(typeof worldModule.garrisonLoiterM, "function", "the sea has no door to the patrol radius");
  assert.equal(worldModule.garrisonLoiterM(), 600, "the sea does not read the shipped patrol radius");
  assert.ok(
    worldModule.garrisonLoiterM() < worldModule.GARRISON_PATROL_M,
    `the patrol radius (${worldModule.garrisonLoiterM()} m) must stay inside the leash (${worldModule.GARRISON_PATROL_M} m)`,
  );
  assert.ok(
    field.max <= worldModule.GARRISON_PATROL_M,
    "the patrol radius may be set larger than the leash, which makes the leash the patrol",
  );
});

test("S422: a garrison sail with no fight sails around her yard", () => {
  // The defect: the heading was drawn once at birth, so a sail nobody fought kept one bearing until
  // the leash caught her. What the player asked for is movement AROUND the yard.
  //
  // Two things are measured, and they are the two halves of the player's request. A sail that opens
  // INSIDE her patrol radius loops it: she never leaves the ring by more than the tick it takes to turn
  // back, which is what makes the leash a backstop instead of the thing that does the sailing. And
  // every sail, wherever she opened, is still on the water and still moving.
  const world = seaWithNobodyNear(42);
  const loiter = loiterM();
  const boundM = loiter * 1.6;
  const inside = new Set(
    garrisonOf(world)
      .filter((sail) => {
        const yard = shipyardIn(world, sail.originYardId);
        return Math.hypot(sail.x - yard.x, sail.y - yard.y) <= loiter;
      })
      .map((sail) => sail.id),
  );
  assert.ok(inside.size > 0, "the fixture needs at least one sail that opens inside her patrol radius");
  const before = new Map(garrisonOf(world).map((sail) => [sail.id, { x: sail.x, y: sail.y }]));
  let stepped = world;
  let worstM = 0;
  for (let tick = 0; tick < 900; tick += 1) {
    stepped = updateWorld(stepped, {}, 0.1);
    for (const sail of garrisonOf(stepped)) {
      if (!inside.has(sail.id)) continue;
      const yard = shipyardIn(stepped, sail.originYardId);
      worstM = Math.max(worstM, Math.hypot(sail.x - yard.x, sail.y - yard.y));
    }
  }

  const sails = garrisonOf(stepped);
  assert.equal(sails.length, before.size, "every garrison sail must still be afloat");
  for (const sail of sails) {
    const from = before.get(sail.id);
    const sailedM = Math.hypot(sail.x - from.x, sail.y - from.y);
    // She moved: a hull painted on the water is the defect S404 fixed and this rule must not bring back.
    assert.ok(sailedM > 1, `${sail.hullId} of ${sail.originYardId} moved ${sailedM.toFixed(1)} m in 90 s`);
  }
  // A sail that opened on her ring LOOPED it: the patrol contained her, so the leash never had to.
  assert.ok(
    worstM <= boundM,
    `a sail that opened inside her ${loiter} m patrol reached ${Math.round(worstM)} m from her yard, outside the ${Math.round(boundM)} m the ring allows for one tick of turning back`,
  );
  assert.ok(boundM < 1800, "the patrol bound must still be inside the leash");
});

test("S422: patrolling is not pursuit, so a sail outside the engage radius keeps her patrol", () => {
  // "Patrullar no es buscar pelea" (S422). `COMBAT.engageRadiusM` is where a fight begins, and the
  // drift step is the one that moves a sail that has none: a captain standing outside it must not
  // turn a garrison into a hunter.
  const world = seaWithNobodyNear(7);
  const sail = garrisonOf(world)[0];
  const yard = shipyardIn(world, sail.originYardId);
  // Park the captain just outside the engage radius of that sail's yard, and well inside the leash.
  const away = COMBAT.engageRadiusM + 400;
  const placed = {
    ...world,
    ship: { ...world.ship, x: yard.x + away, y: yard.y, heading: Math.PI },
  };
  const distanceToSail = Math.hypot(sail.x - placed.ship.x, sail.y - placed.ship.y);
  assert.ok(
    distanceToSail > COMBAT.engageRadiusM,
    `the fixture needs the captain outside the engage radius, she is ${Math.round(distanceToSail)} m off`,
  );

  let stepped = placed;
  const start = { x: sail.x, y: sail.y };
  for (let tick = 0; tick < 300; tick += 1) stepped = updateWorld(stepped, {}, 0.1);
  const after = garrisonOf(stepped).find((entry) => entry.id === sail.id);
  assert.ok(after, "the sail must still be afloat");
  assert.notEqual(after.engaged, true, "a sail outside the engage radius was dragged into a fight");
  // She kept her patrol: still near her yard, and still sailing.
  const toYardM = Math.hypot(after.x - yard.x, after.y - yard.y);
  assert.ok(
    toYardM <= loiterM() * 1.6,
    `she left her patrol for the captain ${Math.round(distanceToSail)} m away: ${Math.round(toYardM)} m from her yard`,
  );
  assert.ok(
    Math.hypot(after.x - start.x, after.y - start.y) > 1,
    "she stopped sailing when the captain appeared outside the engage radius",
  );
});

test("S423: no garrison sail ends a tick aground, and none of them sits still", () => {
  // The invariant the player's report is about, read from the outside and over a quarter of an hour
  // of a sea doing nothing. Measured before this work on seed 42: one patache went aground on tick 504
  // and stayed there for the remaining 396 ticks of the run, in 2.59 m of water she needs 2.60 m of.
  for (const seed of [42, 7, 4, 1234]) {
    const terrain = terrainFor({ seed });
    let world = seaWithNobodyNear(seed);
    const start = new Map(garrisonOf(world).map((sail) => [sail.id, { x: sail.x, y: sail.y }]));
    const agroundTicks = new Map();
    for (let tick = 0; tick < 900; tick += 1) {
      world = updateWorld(world, {}, 0.1);
      for (const sail of garrisonOf(world)) {
        if (!runsAgroundAt(terrain, sail, sail)) continue;
        agroundTicks.set(sail.id, (agroundTicks.get(sail.id) ?? 0) + 1);
      }
    }
    const stranded = [...agroundTicks.entries()];
    assert.deepEqual(
      stranded,
      [],
      `seed ${seed}: these sails ended a tick aground (id: ticks) ${JSON.stringify(stranded)}`,
    );
    // And the sails are not merely afloat: they sailed. A hull that keeps her place is the other
    // symptom the player reported ("se quedan dibujos de barcos sobre el mar").
    for (const sail of garrisonOf(world)) {
      const from = start.get(sail.id);
      const sailedM = Math.hypot(sail.x - from.x, sail.y - from.y);
      assert.ok(sailedM > 1, `seed ${seed}: ${sail.hullId} moved ${sailedM.toFixed(1)} m in 90 s`);
    }
  }
});
