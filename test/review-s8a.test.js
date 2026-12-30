import test from "node:test";
import assert from "node:assert/strict";
import { commodityById } from "../src/data/naval-data.js";
import { holdOf, shipHold, withHold } from "../src/model/commerce.js";
import * as trade from "../src/model/trade-mission.js";
const { buyAtYard, mergeMissionHold, missionPurchaseCapacityKg, sellAtYard } = trade;

const commodityId = "plata";
const kg = commodityById(commodityId).kgPerUnit;
const mission = {
  allowedYards: [], mode: "free", budget: 5000, phase: "toBuy",
  buyYardId: "cala-del-abismo", sellYardId: "puerto-casa", commodityId,
  manifest: [], cargoKg: 0, cost: 0, earned: 0, waitingReason: null,
};
const entries = (hold, id) => hold.manifest.filter((entry) => entry.commodityId === id)
  .reduce((sum, entry) => sum + entry.units, 0);

test("purchase uses only the captain's whole units of free room including generic and same-commodity cargo", () => {
  const hold = holdOf([{ commodityId: "maderas", units: 3 }, { commodityId, units: 2 }]);
  const ship = { capacityKg: hold.cargoKg + kg * 3 + kg / 2, cargoKg: hold.cargoKg + kg, manifest: hold.manifest };
  const original = structuredClone(ship);
  const capacityKg = missionPurchaseCapacityKg(ship, mission);
  assert.equal(capacityKg, kg * 2);
  const bought = buyAtYard({ mission, yardId: mission.buyYardId, markets: {}, capacityKg });
  assert.equal(bought.units, 2);
  const combined = mergeMissionHold(shipHold(ship), mission, bought.mission);
  const written = withHold(ship, combined);
  assert.equal(entries(combined, "maderas"), 3);
  assert.equal(entries(combined, commodityId), 4);
  assert.equal(written.cargoKg, ship.cargoKg + 2 * kg);
  assert.ok(written.cargoKg <= ship.capacityKg);
  assert.deepEqual(ship, original);
});

test("existing mission cargo is counted once while the buyAtYard contract still subtracts it", () => {
  const old = holdOf([{ commodityId, units: 2 }]);
  const current = { ...mission, manifest: old.manifest, cargoKg: old.cargoKg };
  const ship = { capacityKg: kg * 7 + kg / 2, cargoKg: kg * 5, manifest: old.manifest };
  const capacityKg = missionPurchaseCapacityKg(ship, current);
  assert.equal(capacityKg, kg * 4);
  const bought = buyAtYard({ mission: current, yardId: current.buyYardId, markets: {}, capacityKg });
  assert.equal(bought.units, 2);
  assert.equal(entries(mergeMissionHold(shipHold(ship), current, bought.mission), commodityId), 4);
});

test("a full, missing or unweighable captain buys nothing and does not change the mission or market", () => {
  const held = holdOf([{ commodityId, units: 3 }]);
  const full = { capacityKg: held.cargoKg - 1, cargoKg: 0, manifest: held.manifest };
  for (const ship of [full, null, {}, { capacityKg: NaN }]) {
    const markets = {};
    assert.equal(missionPurchaseCapacityKg(ship, mission), 0);
    assert.equal(buyAtYard({ mission, yardId: mission.buyYardId, markets, capacityKg: missionPurchaseCapacityKg(ship, mission) }), null);
    assert.deepEqual(markets, {});
    assert.equal(mission.budget, 5000);
    assert.deepEqual(mission.manifest, []);
  }
  assert.equal(missionPurchaseCapacityKg(full, { ...mission, commodityId: "unknown" }), 0);
});

test("sale removes only mission units, including when unrelated cargo is the same commodity", () => {
  const missionLoad = holdOf([{ commodityId, units: 3 }]);
  const current = { ...mission, phase: "toSell", manifest: missionLoad.manifest, cargoKg: missionLoad.cargoKg, cost: 1 };
  const aboard = holdOf([{ commodityId: "maderas", units: 3 }, { commodityId, units: 2 }, ...missionLoad.manifest]);
  const sold = sellAtYard({ mission: current, yardId: current.sellYardId, markets: {} });
  assert.equal(sold.sold, true);
  const merged = mergeMissionHold(aboard, current, sold.mission);
  assert.equal(entries(merged, "maderas"), 3);
  assert.equal(entries(merged, commodityId), 2);
  assert.equal(merged.cargoKg, aboard.cargoKg - missionLoad.cargoKg);
  assert.equal(sold.mission.manifest.length, 0);
});

test("a waiting sale leaves the captain's hold exactly unchanged", () => {
  const load = holdOf([{ commodityId, units: 3 }]);
  const current = { ...mission, phase: "toSell", manifest: load.manifest, cargoKg: load.cargoKg, cost: 999999 };
  const aboard = holdOf([{ commodityId: "maderas", units: 3 }, ...load.manifest, { commodityId, units: 2 }]);
  const sold = sellAtYard({ mission: current, yardId: current.sellYardId, markets: {} });
  assert.equal(sold.sold, false);
  assert.deepEqual(mergeMissionHold(aboard, current, sold.mission), aboard);
});
