import test from "node:test";
import assert from "node:assert/strict";
import { COMMODITIES } from "../src/data/naval-data.js";
import { marketBoardNow, shipHold, tradedHere, withHold, withStock } from "../src/model/commerce.js";
import { startFishingMission } from "../src/model/fishing-mission.js";
import { startMission } from "../src/model/trade-mission.js";
import { creditPurse } from "../src/model/purse.js";
import { trade, sellAll } from "../src/model/yard-actions.js";

const yardId = "puerto-casa";
const untraded = COMMODITIES.find((good) => !tradedHere(yardId, good.id)).id;
const freeze = (object) => {
  if (object && typeof object === "object" && !Object.isFrozen(object)) {
    Object.values(object).forEach(freeze);
    Object.freeze(object);
  }
  return object;
};
function input(manifest, missions = {}) {
  const ship = (id, entries) => withHold({ id, commandId: id, yardId, cargoKg: 0, capacityKg: 200000 }, { manifest: entries });
  return freeze({ fleet: { captainId: "a", ships: [ship("a", [{ commodityId: "vino", units: 1 }]), ship("b", manifest)] }, refitId: "b", yardId, gold: 100, goldSynced: 100, markets: { [yardId]: withStock(undefined, "maderas", 20) }, missions });
}
const line = (commodityId, units) => ({ commodityId, units });
const held = (result) => shipHold(result.fleet.ships.find((ship) => ship.id === "b")).manifest;

test("sell all matches sequential single sales for the selected hull, including stock and purse", () => {
  const initial = input([line("maderas", 4), line("vino", 3), line(untraded, 2)]);
  const before = structuredClone(initial);
  let state = initial;
  const sold = [];
  for (const commodityId of ["maderas", "vino"]) {
    const quote = marketBoardNow(yardId, state.markets[yardId]).find((row) => row.id === commodityId);
    const result = trade({ ...state, side: "sell", commodityId, quote });
    assert.equal(result.status, "traded");
    sold.push({ commodityId, units: result.units, earned: result.earned });
    state = { ...state, ...result };
  }
  const result = sellAll(initial);
  assert.equal(result.ok, true);
  assert.equal(result.status, "traded");
  assert.deepEqual(result.sold, sold);
  assert.deepEqual(result.skipped, [untraded]);
  assert.deepEqual(result.fleet, state.fleet);
  assert.deepEqual(result.markets, state.markets);
  assert.equal(result.gold, state.gold);
  assert.equal(result.earned, sold.reduce((sum, item) => sum + item.earned, 0));
  assert.equal(result.gold - initial.gold, result.earned);
  const purse = { gold: initial.gold, goldSynced: initial.goldSynced };
  assert.deepEqual({ ...purse, gold: result.gold }, creditPurse(purse, result.earned));
  assert.equal(initial.goldSynced, 100);
  assert.deepEqual(held(result).map(({ commodityId, units }) => ({ commodityId, units })), [line(untraded, 2)]);
  assert.deepEqual(initial, before);
});

test("nothing sellable refuses without mutating frozen input", () => {
  for (const manifest of [[], [line(untraded, 2)]]) {
    const initial = input(manifest);
    const before = structuredClone(initial);
    const result = sellAll(initial);
    assert.equal(result.ok, false);
    assert.equal(result.status, "nothing");
    assert.equal(result.earned, 0);
    assert.deepEqual(result.sold, []);
    assert.deepEqual(result.skipped, manifest.map((entry) => entry.commodityId));
    assert.deepEqual(result.fleet, initial.fleet);
    assert.deepEqual(result.markets, initial.markets);
    assert.equal(result.gold, initial.gold);
    assert.deepEqual(initial, before);
  }
});

test("a hold containing only reserved cargo is refused unchanged", () => {
  const mission = { ...startMission({ gold: 10000, budget: 1000, allowedYards: [] }).mission, manifest: [line("maderas", 1)] };
  const initial = input([line("maderas", 4)], { b: mission });
  const before = structuredClone(initial);
  const result = sellAll(initial);
  assert.equal(result.ok, false);
  assert.equal(result.status, "nothing");
  assert.deepEqual(result.skipped, ["maderas"]);
  assert.deepEqual(result.sold, []);
  assert.equal(result.earned, 0);
  assert.equal(result.gold, initial.gold);
  assert.deepEqual(result.fleet, initial.fleet);
  assert.deepEqual(result.markets, initial.markets);
  assert.deepEqual(initial, before);
});

test("trade-mission cargo reserves the entire commodity, not unrelated goods or another captain's cargo", () => {
  const mission = { ...startMission({ gold: 10000, budget: 1000, allowedYards: [] }).mission, manifest: [line("maderas", 1)] };
  const initial = input([line("maderas", 4), line("vino", 2)], { b: mission, a: { ...mission, manifest: [line("vino", 1)] } });
  const result = sellAll(initial);
  assert.equal(result.ok, true);
  assert.deepEqual(result.skipped, ["maderas"]);
  assert.deepEqual(result.sold.map((item) => item.commodityId), ["vino"]);
  assert.deepEqual(held(result).map(({ commodityId, units }) => ({ commodityId, units })), [line("maderas", 4)]);
  assert.equal(initial.missions.b.manifest[0].units, 1);
});

test("an active fishing mission reserves all fish while other goods can be sold", () => {
  const mission = startFishingMission({ ground: { x: 10, y: 10 } });
  assert.ok(mission);
  const initial = input([line("pescado", 3), line("vino", 2)], { b: mission });
  const result = sellAll(initial);
  assert.equal(result.ok, true);
  assert.deepEqual(result.skipped, ["pescado"]);
  assert.deepEqual(result.sold.map((item) => item.commodityId), ["vino"]);
  assert.deepEqual(held(result).map(({ commodityId, units }) => ({ commodityId, units })), [line("pescado", 3)]);
});
