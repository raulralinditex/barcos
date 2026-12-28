/**
 * S259: the enemies of a conquest sea do not wander off and vanish.
 *
 * The player reported (verbatim): "en modo conquista, los enemigos desaparecen despues de un
 * tiempo". Two measured causes, and neither was a timer:
 *
 *   - every sail drifts on her own random heading, so a shipyard's garrison abandoned her yard
 *     (measured: 6131 m away after 24 minutes) and the loose corsairs crossed the 3400 m despawn
 *     radius one by one, silently, until the sea was empty;
 *   - the despawn rule is the LEVEL mode's: the sea there follows the captain, so a sail left
 *     behind is forgotten. A conquest map is the fight, and her enemies belong to the map.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { CONQUEST } from "../src/model/modes/conquest.js";
import { zoneOfYard } from "../src/model/garrison.js";
import { nearestWater, runsAgroundAt, terrainFor } from "../src/model/depth-rule.js";
import { createWorld, updateWorld } from "../src/model/world.js";
import { shipyardIn } from "../src/model/world.js";

const captain = () => ({ id: "cap", hullId: "patache", speedKn: 6 });
const seeded = () => updateWorld(createWorld(7, captain(), 0, null, "conquista"), {}, 0.1);
const enemiesOf = (world) => world.encounters.filter((e) => e.type === "enemy");

/** How far a garrison sail may stray from her own shipyard, in metres. */
const PATROL_M = 1800;

test("S259: a shipyard's sails stay in her water and do not wander off", () => {
  let world = seeded();
  const before = enemiesOf(world).filter((e) => e.garrison).length;
  assert.equal(before, 9, "the fixture needs the three squadrons");
  // A quarter of an hour of the sea doing nothing: no fight, no order, no captain nearby.
  for (let i = 0; i < 30; i += 1) world = updateWorld(world, {}, 30);
  const sails = enemiesOf(world).filter((e) => e.garrison);
  assert.equal(sails.length, before, `every garrison sail must still be afloat, ${sails.length} of ${before} left`);
  for (const sail of sails) {
    // She patrols HER yard's water: the yard of the zone she was born in.
    const zone = zoneOfYard(sail.originYardId)?.id;
    assert.equal(zone, sail.zoneId, "a garrison sail remembers the yard that sent her");
    const yard = shipyardIn(world, sail.originYardId);
    const d = Math.hypot(sail.x - yard.x, sail.y - yard.y);
    assert.ok(d <= PATROL_M, `${sail.hullId} of ${sail.originYardId} strayed ${Math.round(d)} m from her yard`);
  }
});

test("S259: the loose sails of a conquest sea are not forgotten for distance either", () => {
  let world = seeded();
  const before = enemiesOf(world).filter((e) => e.corsair).length;
  assert.equal(before, CONQUEST.corsairs, "the fixture needs the loose wave");
  for (let i = 0; i < 30; i += 1) world = updateWorld(world, {}, 30);
  assert.equal(
    enemiesOf(world).filter((e) => e.corsair).length,
    before,
    "a corsair nobody fought is still on the map a quarter of an hour later",
  );
});

test("S259: the level mode keeps her sails too, because distance is not a defeat", () => {
  // This test used to pin the OPPOSITE for the level mode (a sail left far behind was recycled).
  // The player made the rule general (verbatim): "una vez que aparece una nave, esta se mantiene
  // hasta que sea eliminada". So the level sea keeps her sails where they are, and what fills her
  // quota is the fight, not the captain's position.
  const world = updateWorld(createWorld(7, captain(), 0, null, "batalla-por-nivel"), {}, 0.1);
  const sails = enemiesOf(world);
  assert.ok(sails.length > 0, "the level sea opens with her quota");
  const ids = new Set(sails.map((sail) => sail.id));
  const far = { ...world, ship: { ...world.ship, x: 3000, y: 3000 } };
  const next = updateWorld(far, {}, 0.1);
  const survivors = enemiesOf(next).filter((sail) => ids.has(sail.id));
  assert.equal(survivors.length, ids.size, `every sail must survive the captain sailing away (${survivors.length} of ${ids.size})`);
});

/* ------------------------------------------------------------ S421: the leash aims at water (S421) */

test("S421: the leash aims at water her own hull floats in, not at the yard's coordinate", () => {
  // The defect: `placeYardsOnBeaches` plants the yards ON the beaches by design, so the yard's own
  // coordinate is frequently sand no hull can float in. Aiming the leash at it made "return home" mean
  // "sail into the sand" — the player's report, verbatim: "ahora, todos los barcos enemigos estan
  // varados en la costa".
  //
  // The anchor the leash pulls toward is therefore the nearest water HER OWN DRAFT floats in, which is
  // S421's own words ("using the hull's own draft"). This one is an INVARIANT rather than a defect
  // reproduction: `placeYardsOnBeaches` already guarantees a gran-mercante floats at every quay, so no
  // yard of the shipped seas is sand for a garrison hull. It is pinned anyway, because the rule the
  // leash now depends on is "water I can float in", and a catalogue with a deeper hull than
  // gran-mercante would break it silently.
  for (const seed of [4, 7, 42]) {
    const terrain = terrainFor({ seed });
    const world = updateWorld(createWorld(seed, captain(), 0, null, "conquista"), {}, 0.1);
    const sails = enemiesOf(world).filter((sail) => sail.garrison);
    assert.ok(sails.length > 0, `seed ${seed}: the fixture needs a garrison`);
    for (const sail of sails) {
      const yard = shipyardIn(world, sail.originYardId);
      const water = nearestWater(terrain, { x: yard.x, y: yard.y }, sail);
      assert.equal(
        runsAgroundAt(terrain, sail, water),
        false,
        `seed ${seed}: ${sail.hullId} of ${sail.originYardId} is pulled toward water she runs aground in`,
      );
    }
  }
});

test("S421: a sail pushed past her leash comes home, and never beaches herself on the way", () => {
  // The other half, read from the outside: a sail driven well beyond the leash is brought back toward
  // her yard's water, afloat. Measured on the base commit, the leash walked her along a bearing to the
  // YARD — a point on the sand — so her way home was a way into the beach.
  //
  // What is asserted is the direction of the voyage and the water under her, not a final position: a
  // sail 2.6 km out needs most of a quarter of an hour to get home, and S423 forbids her ever being
  // aground while she does it.
  for (const seed of [42, 4]) {
    const terrain = terrainFor({ seed });
    let world = updateWorld(createWorld(seed, captain(), 0, null, "conquista"), {}, 0.1);
    world = { ...world, ship: { ...world.ship, x: 4900, y: 0 } };
    const sail = enemiesOf(world).filter((entry) => entry.garrison)[0];
    const yard = shipyardIn(world, sail.originYardId);
    const water = nearestWater(terrain, { x: yard.x, y: yard.y }, sail);
    const pushed = {
      ...world,
      encounters: world.encounters.map((entry) => (entry.id === sail.id
        ? { ...entry, x: yard.x + 2600, y: yard.y, drift: { ...entry.drift, heading: 0 } }
        : entry)),
    };
    const startM = 2600;
    let stepped = pushed;
    let agroundTicks = 0;
    for (let tick = 0; tick < 900; tick += 1) {
      stepped = updateWorld(stepped, {}, 0.1);
      const now = enemiesOf(stepped).find((entry) => entry.id === sail.id);
      if (!now) continue;
      if (runsAgroundAt(terrain, now, now)) agroundTicks += 1;
    }
    const back = enemiesOf(stepped).find((entry) => entry.id === sail.id);
    assert.ok(back, `seed ${seed}: the sail must still be afloat`);
    assert.equal(agroundTicks, 0, `seed ${seed}: the leash beached her for ${agroundTicks} ticks on the way home`);
    // She came home: she is materially closer to her yard's water than she was pushed out.
    const toWaterM = Math.hypot(back.x - water.x, back.y - water.y);
    assert.ok(
      toWaterM < startM - 400,
      `seed ${seed}: a sail pushed ${startM} m out is still ${Math.round(toWaterM)} m from her yard's water`,
    );
  }
});
