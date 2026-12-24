/**
 * S383: the sea does not change because the captain went down.
 *
 * The player reported it (verbatim): "cuando me hunden la capitana y me sale el dialogo de volver al
 * hastillero, cuand le clickeo, aparezco en el astillero, pero al ir al mar este es nuevo, el antiguo
 * desaparece, el mar no debe de cambiar".
 *
 * She is right, and the cause is measurable: `purseAfterLoss` reduced the whole world to the level and
 * the empire, so the wrecks, the treasures, the sails she was fighting, the fog she had lit and the
 * water itself were gone, and the next boot drew a brand new sea. What a lost voyage costs is the
 * fleet and the fight, not the map.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { purseAfterLoss } from "../src/model/loss.js";
import { createWorld, deserializeWorld, serializeWorld } from "../src/model/world.js";

const ship = () => ({
  id: "c1",
  name: "Perla",
  hullId: "galeon-pequeno",
  x: 120,
  y: -80,
  heading: 0,
  sails: true,
  speedKn: 5,
  crew: { marino: 30, artillero: 8, soldado: 20 },
  crewAlive: { marino: 30, artillero: 8, soldado: 20 },
  capacityKg: 40000,
  manifest: [],
  cargoKg: 0,
});

const sea = () => {
  const world = createWorld(4321, ship(), 3, { ships: [ship()], captainId: "c1" }, "batalla-nivel");
  return {
    ...world,
    encounters: [
      { id: 900, type: "wreck", x: 400, y: 200, heading: 0, gold: 120, zoneId: "abierto",
        manifest: [{ commodityId: "vino", units: 4 }], cargoKg: 1120 },
      { id: 901, type: "treasure", x: -300, y: 700, heading: 0, gold: 500, zoneId: "costera" },
      { id: 902, type: "enemy", x: 1500, y: 0, heading: 1, hullId: "galeon-pequeno", zoneId: "abierto",
        drift: { heading: 1, speedKn: 2 } },
    ],
  };
};

const afterLoss = (world) => {
  const kept = purseAfterLoss({ gold: 5000, world: serializeWorld(world) });
  return kept.world ? deserializeWorld(kept.world) : null;
};

test("S383: the wrecks, the treasures and the sails are still there after losing the fleet", () => {
  const lost = afterLoss(sea());
  assert.ok(lost, "the sea must survive the voyage that lost it");
  const byType = (type) => (lost.encounters ?? []).filter((entry) => entry.type === type);
  assert.equal(byType("wreck").length, 1, "her wreck is still in the water, with what it carried");
  assert.equal(byType("wreck")[0].cargoKg, 1120, "and the hold travels with it");
  assert.equal(byType("treasure").length, 1, "the gold she had not collected is still there");
  assert.equal(byType("enemy").length, 1, "and so are the sails she was fighting");
});

test("S383: the water is the same water, not a redrawn one", () => {
  // The seed is the identity of the world: islands, beaches and shipyards come from it. A sea that
  // came back with another seed is a new map, which is exactly what the player reported.
  const before = sea();
  const lost = afterLoss(before);
  assert.equal(lost.seed, before.seed, "the same seed draws the same coast");
  assert.deepEqual(lost.yards, before.yards, "and the same shipyards, in the same hands");
});

test("S383: the voyage's own bookkeeping is gone, because there is no voyage", () => {
  // What a lost voyage still erases: the fight, the reserved stores and the helm. Nobody is sailing.
  const lost = afterLoss(sea());
  assert.equal(lost.combat ?? null, null, "the fight ended with the fleet");
  assert.equal(lost.order?.destination ?? null, null, "and no captain is under an order");
});

test("S383: a broken world still leaves no sea, and the purse is never a debt", () => {
  assert.equal(purseAfterLoss({ gold: -50, world: "{not json" }).world ?? null, null);
  assert.equal(purseAfterLoss({ gold: -50 }).gold, 0);
});
