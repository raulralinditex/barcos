/**
 * S257: enemy sails of a conquest sea come from the shipyards that hold their water.
 *
 * The player reported (verbatim): "en modo conquista, los barcos enemigos no aparecen en cualquier
 * parte del mar, aparecen cerca de sus astilleros". Two causes, both measured: the zone table only
 * named the three original yards, so the three enemy yards of the six-yard map produced nothing,
 * and the sails that did appear were scattered around the captain instead of around their yard.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { producingYards, zoneOfYard } from "../src/model/garrison.js";
import { startingOwnership } from "../src/model/modes/conquest.js";
import { createWorld, updateWorld, zoneAtRadius } from "../src/model/world.js";
import { SHIPYARDS } from "../src/data/naval-data.js";
import { shipyardIn } from "../src/model/world.js";

test("S257: every yard of the map is placed in the water it actually sits in", () => {
  for (const yard of SHIPYARDS) {
    const geometric = zoneAtRadius(Math.hypot(yard.x, yard.y));
    assert.equal(zoneOfYard(yard.id)?.id, geometric.id, `${yard.id} is in ${geometric.id} but the table says ${zoneOfYard(yard.id)?.id}`);
  }
});

test("S257: the enemy yards of the six-yard map produce sails in their own water", () => {
  const map = startingOwnership();
  const enemies = Object.keys(map.owners).filter((id) => map.owners[id] === "enemy");
  assert.equal(enemies.length, 3);
  for (const id of enemies) {
    const zone = zoneOfYard(id).id;
    assert.ok(producingYards(map, zone).includes(id), `${id} must produce in ${zone}`);
  }
});

test("S257: a conquest sea spawns its water's sails around the enemy yard that holds it", () => {
  const world0 = createWorld(7, { id: "cap", hullId: "patache", speedKn: 6 }, 0, null, "conquista");
  const yard = shipyardIn(world0, "caleta-de-sal");
  const world = { ...world0, ship: { ...world0.ship, x: yard.x, y: yard.y + 60 } };
  const next = updateWorld(world, {}, 0.1);
  const sails = next.encounters.filter((e) => e.type === "enemy" && !e.corsair);
  assert.ok(sails.length > 0, "the water beside an enemy yard must hold her sails");
  // S258: the sea now seeds EVERY zone on her first frame, so the rule this test pins is per
  // zone, not global: the sails of the coastal water are born beside the yard that holds that
  // water. Asserting it of every sail on the map was only true while one zone was seeded.
  const coastal = sails.filter((sail) => sail.zoneId === "costera");
  assert.ok(coastal.length > 0, "the coastal water must hold her sails");
  for (const sail of coastal) {
    const d = Math.hypot(sail.x - yard.x, sail.y - yard.y);
    assert.ok(d < 1500, `${sail.hullId} appeared ${Math.round(d)} m from ${yard.id}, not beside her`);
  }
});
