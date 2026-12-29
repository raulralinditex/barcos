/**
 * S441-S443: el pescado. The catch gets an identity of its own, and a market of its own.
 *
 * The player asked for it (verbatim): "vamos a crear una mercancia nueva que sea pesca". Until now
 * the fishing yielded `sal`, a good sold in any harbour, so nothing on the screen said the cargo had
 * come out of the water and fishing was indistinguishable from buying cheap salt.
 *
 * The three rules of the spec, one at a time:
 *
 *   S441  what the water gives is a good of her own: `COMMODITIES` gains it, `FISHING.commodityId`
 *         points at it, and it is perecedero in the story and not in the mechanics (no new rule).
 *   S442  the yards that eat it list it, and the others reject it with the message that already
 *         exists (`market.refused`): cheap where it is fished, dear away from the coast.
 *   S443  no old rule changes. It weighs in the hold and in the draught, it sells through the
 *         market-with-memory rule, and an old save with salt keeps her salt.
 *
 * The fixtures are the real model, the same way `fishing.test.js` builds them: a real terrain from a
 * seed, a real hull from the shipyard's own builder, and a real ground found by MEASURING the sea.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { COMMODITIES, SHIPYARDS, commodityById, hullById, shipyardById } from "../src/data/naval-data.js";
import {
  buyCargo,
  buyPrice,
  holdOf,
  marketBoard,
  sellCargo,
  sellPrice,
  tradedHere,
} from "../src/model/commerce.js";
import { FISHING, fishStep, freeRoomKg, normaliseFishing } from "../src/model/fishing.js";
import { computeBudget } from "../src/model/ship-model.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { TERRAIN, createTerrain, depthAt, shoreRadiusAt, shoalWidthAt, terrainIslands } from "../src/model/terrain.js";
import { createWorld, shipyardZone } from "../src/model/world.js";
import { en } from "../src/i18n/en.js";
import { es } from "../src/i18n/es.js";

/** The good this feature adds, and the numbers the design fixes for it. */
const PESCADO = "pescado";
const KG_PER_UNIT = 200;
const BASE_GOLD = 14;

/** The four coastal yards that eat it, with the prices the design gives each of them. */
const COASTAL_MARKETS = {
  "puerto-casa": { buy: 0.5, sell: 0.72 },
  "bahia-de-los-faros": { buy: 0.55, sell: 0.8 },
  "caleta-de-sal": { buy: 0.6, sell: 0.87 },
  "caleta-del-sur": { buy: 0.8, sell: 1.16 },
};

const SMALL = "barca-costera";

/* ---------------------------------------------------------------- fixtures */

/** A real hull from the shipyard's builder, with her own draft and her own capacity. */
function hullOf(hullId, { cargoKg = 0, name = hullId } = {}) {
  const design = buildShip(
    {
      hullId,
      batteries: [],
      crew: { marino: 20, artillero: 2, soldado: 6 },
      days: 20,
      cargoKg,
      ballastKg: 0,
      equipmentKg: 0,
      reserveKg: 0,
    },
    1_000_000,
  );
  assert.ok(design, `the catalogue no longer builds ${hullId}`);
  return { ...toRuntimeShip(design, { name }), design };
}

/** Every point of the sea a small hull could fish, found by measuring the water. */
function fishablePoints(terrain, { draftM = 1.6, marginM = 0.3 } = {}) {
  const points = [];
  for (const island of terrainIslands(terrain)) {
    for (let index = 0; index < 720; index += 1) {
      const angle = (index / 720) * Math.PI * 2;
      const width = shoalWidthAt(island, angle);
      const shore = shoreRadiusAt(island, angle);
      for (let step = 0; step <= width; step += 5) {
        const x = island.x + Math.cos(angle) * (shore + step);
        const y = island.y + Math.sin(angle) * (shore + step);
        const depth = depthAt(terrain, x, y);
        if (depth < draftM + marginM) continue;
        if (depth > TERRAIN.shoalDepthM) break;
        points.push({ terrain, island, angle, width, x, y, depth });
        break;
      }
    }
  }
  return points;
}

/** The widest caladero of a seed: a bay, where the shallow band reaches hundreds of metres out. */
function groundFor(seed = 4) {
  const terrain = createTerrain({ seed });
  const points = fishablePoints(terrain);
  assert.ok(points.length > 0, `seed ${seed} has no shoal a small hull can float in`);
  return points.reduce((best, point) => (point.width > best.width ? point : best), points[0]);
}

/** A world over a seed, so `terrainFor` answers the same coast the fixture measured. */
function worldFor(seed, hull) {
  const fleet = { v: 1, captainId: hull.id, ships: [hull] };
  return createWorld(seed, hull, 0, fleet, "batalla-nivel");
}

/** A hull record placed at a point, which is what the rule reads. */
const placed = (hull, point) => ({ ...hull, x: point.x, y: point.y });

/** A fishing step on the widest ground of seed 4, from an empty hold. */
function fishOnTheGround(seconds) {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  return { ground, hull, world, step: fishStep({ world, hull, hold: { manifest: [], cargoKg: 0 }, fishing: normaliseFishing({ active: true }), dt: seconds }) };
}

/* ------------------------------------ S441: a good of her own, and the catch is that good */

test("S441: the catalogue gains a good of her own, with her mass and her price", () => {
  const commodity = commodityById(PESCADO);
  assert.ok(commodity, "the catalogue must hold the good the fishing yields");
  assert.equal(commodity.id, PESCADO);
  assert.equal(commodity.nameKey, "commodity.pescado", "the good names itself through the catalogue's own key");
  assert.equal(commodity.kgPerUnit, KG_PER_UNIT, `one unit of the catch must weigh ${KG_PER_UNIT} kg`);
  assert.equal(commodity.baseGold, BASE_GOLD, `one unit of the catch must be worth ${BASE_GOLD} doblones`);
  // The catalogue's own invariant: a new good is a new id, never a second name for an old one.
  const ids = COMMODITIES.map((entry) => entry.id);
  assert.equal(new Set(ids).size, ids.length, `two goods share an id: ${ids.join(",")}`);
  // S153-B: no two goods are the same thing by kg and gold, and the catch is not.
  const densities = COMMODITIES.map((entry) => (entry.baseGold / entry.kgPerUnit).toFixed(4));
  assert.equal(new Set(densities).size, densities.length, "the catch has the same value density as another good");
});

test("S441: the fishing yields pescado, and it shows as pescado in the hold", () => {
  assert.equal(FISHING.commodityId, PESCADO, "what comes out of the water must be the new good");
  const { step } = fishOnTheGround(30);
  assert.ok(step.caught && step.caught.units > 0, "thirty seconds on a bay must land at least one unit");
  assert.equal(step.caught.commodityId, PESCADO, "the catch is the good the model declares");
  assert.deepEqual(
    step.hold.manifest.map((entry) => [entry.commodityId, entry.units]),
    [[PESCADO, step.caught.units]],
    "the hold carries one line, and it is the catch",
  );
  assert.equal(step.caught.kg, step.caught.units * KG_PER_UNIT, "and it weighs what the good weighs");
  assert.equal(step.caught.valueGold, step.caught.units * BASE_GOLD, "and it is worth what the good is worth");
});

test("S441: both languages name the catch", () => {
  for (const [language, catalogue] of [["es", es], ["en", en]]) {
    const name = catalogue["commodity.pescado"];
    assert.equal(typeof name, "string", `${language} must name the catch`);
    assert.ok(name.trim().length > 0, `${language} names the catch with an empty string`);
  }
  // The old good keeps her own name: the catch is a new one, not a renaming.
  assert.equal(es["commodity.sal"], "Sal");
  assert.equal(en["commodity.sal"], "Salt");
});

/* ----------------------------------- S442: the ports that eat it, and only those, buy it */

test("S442: the coastal yards trade the catch, at their own prices", () => {
  for (const [yardId, shares] of Object.entries(COASTAL_MARKETS)) {
    const yard = shipyardById(yardId);
    assert.ok(yard, `the catalogue must still hold ${yardId}`);
    assert.equal(shipyardZone(yard)?.id, "costera", `${yardId} must be a coastal yard`);
    assert.equal(tradedHere(yardId, PESCADO), true, `${yardId} must trade the catch`);
    assert.deepEqual(yard.market[PESCADO], shares, `${yardId} must price the catch as the design fixes it`);
    // And her board is where the player sees it, at her own prices.
    const row = marketBoard(yardId).find((entry) => entry.id === PESCADO);
    assert.ok(row, `${yardId} must list the catch on her board`);
    assert.equal(row.buy, Math.round(BASE_GOLD * shares.buy), `${yardId} must ask her own price`);
    assert.equal(row.sell, Math.round(BASE_GOLD * shares.sell), `${yardId} must pay her own price`);
    assert.ok(row.sell > row.buy, `${yardId} must pay less than she asks`);
  }
});

test("S442: the open-water and abyssal yards do not want it", () => {
  const others = SHIPYARDS.filter((yard) => shipyardZone(yard)?.id !== "costera");
  assert.ok(others.length > 0, "the sea must have yards away from the coast, or this proves nothing");
  for (const yard of others) {
    assert.equal(tradedHere(yard.id, PESCADO), false, `${yard.id} is ${shipyardZone(yard)?.id} and must not trade the catch`);
    assert.equal(yard.market?.[PESCADO], undefined, `${yard.id} must not list the catch`);
  }
});

test("S442: a yard that does not list it refuses it, with the message that already exists", () => {
  const yardId = "ensenada-abierta";
  assert.equal(tradedHere(yardId, PESCADO), false);
  assert.equal(buyPrice(PESCADO, yardId), 0, "a good she does not trade has no price to ask");
  assert.equal(sellPrice(PESCADO, yardId), 0, "nor one to pay");
  assert.equal(
    marketBoard(yardId).some((entry) => entry.id === PESCADO),
    false,
    "and she does not list it at all",
  );
  // The refusal is the model's own, so the screen answers with the message it already has.
  const hold = { manifest: [{ commodityId: PESCADO, units: 3 }], capacityKg: 1e6, cargoKg: 0, gold: 1e6 };
  assert.equal(buyCargo(hold, PESCADO, 1, yardId), null, "she does not sell what she does not trade");
  assert.equal(sellCargo(hold, PESCADO, 1, yardId), null, "nor buy what she does not trade");
  for (const [language, catalogue] of [["es", es], ["en", en]]) {
    const refusal = catalogue["market.refused"];
    assert.equal(typeof refusal, "string", `${language} must still say why a trade was refused`);
    assert.ok(refusal.trim().length > 0, `${language}'s refusal is empty`);
  }
});

test("S442: it is cheap where it is fished and dear away from the coast", () => {
  const coastal = Object.keys(COASTAL_MARKETS);
  const cheapest = Math.min(...coastal.map((yardId) => buyPrice(PESCADO, yardId)));
  const dearest = Math.max(...coastal.map((yardId) => sellPrice(PESCADO, yardId)));
  assert.ok(dearest > cheapest, `the catch must be cheaper at home (${cheapest}) than away (${dearest})`);
  // And the voyage pays, by the catalogue's own rule (S153-D): a coastal buy, an abyssal sale.
  const bought = buyPrice(PESCADO, "costera");
  const sold = sellPrice(PESCADO, "abismo");
  assert.ok(bought > 0 && sold > 0, `the catch must have a price in both waters (${bought} / ${sold})`);
  assert.ok(sold >= bought * 3, `the voyage must pay at least 3x, it pays ${(sold / bought).toFixed(2)}x`);
});

/* ------------------------------------- S443: no old rule changes, and the salt still lives */

test("S443: the catch weighs in the hold and in the draught, as computeBudget counts it", () => {
  const { ground, hull, step } = fishOnTheGround(30);
  assert.ok(step.caught?.units > 0, "the fixture must have fished");
  const kg = step.caught.units * KG_PER_UNIT;
  assert.equal(step.hold.cargoKg, kg, "the hold weighs exactly the catch");
  // The room left is the shipyard's own budget, minus what came aboard: nothing here is a second rule.
  assert.equal(
    freeRoomKg(hull, step.hold),
    freeRoomKg(hull, { manifest: [], cargoKg: 0 }) - kg,
    "the catch must take exactly her own mass out of the room left",
  );
  const record = hullById(SMALL);
  const budgetOf = (cargoKg) =>
    computeBudget({ hull: record, batteries: hull.batteries, crew: hull.crew, days: hull.days, cargoKg });
  const empty = budgetOf(0);
  const laden = budgetOf(kg);
  assert.equal(laden.realMassKg - empty.realMassKg, kg, "computeBudget must weigh the catch");
  assert.ok(laden.draftM > empty.draftM, `the catch must deepen her (${empty.draftM} -> ${laden.draftM} m)`);
  // The room the yard allows is her own budget's answer, and the catch comes out of it.
  assert.equal(empty.cargoMaxKg, laden.cargoMaxKg, "the cargo maximum is the hull's, not the load's");
  assert.equal(freeRoomKg(hull, step.hold), Math.round(laden.cargoMaxKg) - kg, "the room left is the budget minus the catch");
  assert.ok(ground.width > 0, "the fixture fished a real ground");
});

test("S443: the catch sells through the market with memory, so a big load pays less per unit", () => {
  const yardId = "puerto-casa";
  const hold = { manifest: [{ commodityId: PESCADO, units: 40 }], cargoKg: 40 * KG_PER_UNIT };
  const small = sellCargo({ ...hold, gold: 0 }, PESCADO, 10, yardId, { memory: {} });
  const big = sellCargo({ ...hold, gold: 0 }, PESCADO, 40, yardId, { memory: {} });
  assert.ok(small && big, "the yard must buy the catch she lists");
  assert.ok(small.earned > 0 && big.earned > 0, `the catch must pay (${small?.earned} / ${big?.earned})`);
  assert.ok(
    big.earned / 40 < small.earned / 10,
    `a big sale must pay less per unit (${(big.earned / 40).toFixed(2)} vs ${(small.earned / 10).toFixed(2)})`,
  );
  // And the hold she is left with is the manifest's own arithmetic, not a number written here.
  assert.equal(big.hold.cargoKg, 0, "selling the whole load empties the line");
});

test("S443: an old save with salt in the hold keeps her salt, and salt still trades", () => {
  const salt = commodityById("sal");
  assert.ok(salt, "the good the fishing used to yield must survive as a good");
  assert.equal(salt.kgPerUnit, 320);
  assert.equal(salt.baseGold, 18);
  // A hold saved before this feature opens exactly as it was.
  const saved = holdOf([{ commodityId: "sal", units: 5 }]);
  assert.deepEqual(saved.manifest, [{ commodityId: "sal", units: 5, kg: 5 * 320 }], "an old hold keeps her salt");
  assert.equal(saved.cargoKg, 5 * 320, "and weighs what salt weighs");
  // And the salt is still a good the yards buy and sell.
  const yards = marketBoard("puerto-casa");
  assert.ok(yards.some((entry) => entry.id === "sal"), "the home port must still list the salt");
  assert.ok(buyPrice("sal", "puerto-casa") > 0, "and still ask a price for it");
  assert.ok(sellPrice("sal", "puerto-casa") > 0, "and still pay one");
  assert.equal(tradedHere("cala-del-abismo", "sal"), true, "the abyss still trades salt too");
});

