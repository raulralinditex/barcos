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
import { createWorld, updateWorld } from "../src/model/world.js";
import { shipyardById } from "../src/data/naval-data.js";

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
    const yard = shipyardById(sail.originYardId);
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
