import test from "node:test";
import assert from "node:assert/strict";
import { stepCaptainMission, resumeCaptainTrade } from "../src/model/mission-step.js";
import { holdOf, normaliseMarkets } from "../src/model/commerce.js";
import { creditPurse } from "../src/model/purse.js";
import { FISHING, freeRoomKg, unitMassKg } from "../src/model/fishing.js";
import { FISHING_MISSION, fishingMissionNeedsSell, fishingMissionToGround, nearestFishingBuyer, startFishingMission, sellFishingMission } from "../src/model/fishing-mission.js";
import { TRADE_MISSION, startMission, planTrade, buyAtYard, sellAtYard, mergeMissionHold, missionDestination, missionPurchaseCapacityKg } from "../src/model/trade-mission.js";
import { tradeOrder, resumeTrade } from "../src/model/orders.js";

const markets = normaliseMarkets({});
const yards = { owners: { "puerto-casa": "player", "ensenada-abierta": "enemy", "cala-del-abismo": "neutral", "caleta-de-sal": "player" } };
const ground = { x: 15, y: 30 };
const position = { x: 0, y: 0 };
const fishMission = { ...startFishingMission({ ground, sellYardId: "puerto-casa" }), phase: FISHING_MISSION.phase.toSell };
const fishHold = holdOf([{ commodityId: FISHING.commodityId, units: 4 }]);
const fishInput = { kind: "fishing", mission: fishMission, hold: fishHold, markets, position, yardId: "puerto-casa", captain: { id: "fisher", capacityKg: 100000 }, world: { yards }, fishing: { active: false, progress: 0 }, atHelm: false };
function tradeInput() {
  const plan = planTrade({ yards, markets, budget: 20000 });
  const started = startMission({ gold: 30000, budget: 20000, mode: "free" });
  const bought = buyAtYard({ mission: { ...started.mission, ...plan }, yardId: plan.buyYardId, markets, capacityKg: 200000 });
  assert.ok(bought);
  return { kind: "trade", mission: bought.mission, hold: holdOf(bought.mission.manifest), captain: { id: "merchant", capacityKg: 200000 }, markets, position, yardId: plan.sellYardId, world: { yards }, atHelm: false };
}
function freeze(value) {
  if (value && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const child of Object.values(value)) freeze(child);
  }
  return value;
}

// Oracle copied from the old sea adapter's toSell branch; the model primitives remain shared.
function oldFishingSale(input) {
  const { mission, yardId, markets, hold } = input;
  if (!yardId || yardId !== mission.sellYardId) return null;
  const sale = sellFishingMission({ mission, yardId, markets, hold });
  if (!sale) return null;
  return { mission: sale.mission, hold: sale.hold, markets: { ...markets, [yardId]: sale.memory }, purseDelta: sale.earned, units: sale.units };
}
// Oracle copied from the old trade adapter's sale and retry branch.
function oldTradeSale(input) {
  const { mission: current, yardId, markets, hold } = input;
  const retrySale = current.phase === TRADE_MISSION.phase.waiting && current.waitingReason === TRADE_MISSION.reason.noMargin;
  if (!((current.phase === TRADE_MISSION.phase.toSell || retrySale) && yardId && yardId === current.sellYardId)) return null;
  const sold = sellAtYard({ mission: retrySale ? { ...current, phase: TRADE_MISSION.phase.toSell } : current, yardId, markets });
  if (!sold) return null;
  return { mission: sold.mission, hold: mergeMissionHold(hold, current, sold.mission), markets: { ...markets, [yardId]: sold.memory }, purseDelta: sold.toPurse, sold: sold.sold, earned: sold.earned, retrySale };
}

for (const [name, makeInput, oracle] of [["fishing", () => fishInput, oldFishingSale], ["trade", tradeInput, oldTradeSale]]) {
  test(`${name} sale credits the delta without moving goldSynced`, () => {
    const input = makeInput();
    const expected = oracle(input);
    assert.ok(expected && expected.purseDelta > 0);
    const result = stepCaptainMission(input, 1);
    assert.equal(result.purseDelta, expected.purseDelta);
    assert.deepEqual(result.hold, expected.hold);
    assert.deepEqual(result.mission, expected.mission);
    assert.deepEqual(result.markets, expected.markets);
    assert.deepEqual(creditPurse({ gold: 100, goldSynced: 72 }, result.purseDelta), { gold: 100 + expected.purseDelta, goldSynced: 72 });
  });
}

test("a suspended merchant is unchanged", () => {
  const input = { ...tradeInput(), suspended: true };
  const result = stepCaptainMission(input, 1);
  assert.equal(result.mission, input.mission);
  assert.equal(result.hold, input.hold);
  assert.equal(result.markets, input.markets);
  assert.equal(result.purseDelta, 0);
  assert.deepEqual(result.events, []);
});

test("sequential captains use the updated purse and markets without changing the parked captain's hold", () => {
  const seller = fishInput;
  const parked = { ...tradeInput(), suspended: true };
  let purse = { gold: 100, goldSynced: 80 };
  let liveMarkets = markets;
  const holds = {};
  for (const input of [seller, parked]) {
    const result = stepCaptainMission({ ...input, markets: liveMarkets }, 1);
    purse = creditPurse(purse, result.purseDelta);
    liveMarkets = result.markets;
    holds[input.captain.id] = result.hold;
  }
  assert.ok(purse.gold > 100);
  assert.equal(purse.goldSynced, 80);
  assert.deepEqual(holds.fisher, oldFishingSale(seller).hold);
  assert.deepEqual(holds.merchant, parked.hold);
});

test("resume uses each captain's parked order before deriving a route", () => {
  const first = tradeInput().mission;
  const second = { ...first, sellYardId: "puerto-casa" };
  const firstOrder = tradeOrder(first.sellYardId, position);
  const secondOrder = tradeOrder(second.sellYardId, position);
  const parked = new Map([["first", firstOrder], ["second", secondOrder]]);
  for (const [id, mission] of [["second", second], ["first", first]]) {
    const old = resumeTrade(parked.get(id) ?? tradeOrder(missionDestination(mission), position));
    assert.deepEqual(resumeCaptainTrade({ mission, parkedOrder: parked.get(id), position, world: null }).order, old);
  }
  assert.deepEqual(resumeCaptainTrade({ mission: first, parkedOrder: null, position, world: null }).order, resumeTrade(tradeOrder(missionDestination(first), position)));
  assert.equal(resumeCaptainTrade({ mission: null, position }).reason, "no-mission");
  assert.deepEqual(resumeCaptainTrade({ mission: first, parkedOrder: { kind: "destination" }, position }), { order: null, reason: "no-route" });
});

test("no-margin retries preserve cargo and capital until margin returns", () => {
  const input = tradeInput();
  const expensive = { ...input, mission: { ...input.mission, cost: input.mission.cost * 100 } };
  const first = stepCaptainMission(expensive, 1);
  assert.equal(first.mission.waitingReason, TRADE_MISSION.reason.noMargin);
  assert.deepEqual(first.hold, expensive.hold);
  assert.equal(first.mission.budget, expensive.mission.budget);
  assert.equal(first.purseDelta, 0);
  assert.deepEqual(first.events, [{ kind: "trade-waiting" }]);
  const retry = { ...expensive, mission: first.mission };
  const again = stepCaptainMission(retry, 1);
  const expected = oldTradeSale(retry);
  assert.deepEqual(again.mission, expected.mission);
  assert.deepEqual(again.hold, expected.hold);
  assert.equal(again.purseDelta, 0);
  assert.deepEqual(again.events, []);
  assert.deepEqual(again.markets, expected.markets);
  const recovered = { ...retry, mission: { ...retry.mission, cost: 0 } };
  assert.ok(stepCaptainMission(recovered, 1).purseDelta > 0);
});

test("deep-frozen inputs survive representative sale and wait steps", () => {
  for (const input of [fishInput, tradeInput(), { ...tradeInput(), suspended: true }, { ...tradeInput(), yardId: null }]) {
    const before = structuredClone(input);
    stepCaptainMission(freeze(input), 1);
    assert.deepEqual(input, before);
  }
});

// The previous fishing phase branches, apart from rendering and writing the result.
function oldFishingPhases({ mission, position, hold, captain, world, fishing, atHelm, yardId }) {
  const ground = mission.ground;
  if (mission.phase === FISHING_MISSION.phase.toGround) {
    const near = Math.hypot(position.x - ground.x, position.y - ground.y) <= Math.max(60, Number(ground.widthM) || 0);
    if (!near) return { mission, fishing, navigation: { kind: "ground", ground }, events: [] };
    return { mission: { ...mission, phase: FISHING_MISSION.phase.fishing }, fishing: fishing.active ? fishing : { ...fishing, active: true }, navigation: null, events: [] };
  }
  if (mission.phase === FISHING_MISSION.phase.fishing) {
    const caughtUnits = hold.manifest.find((entry) => entry.commodityId === FISHING.commodityId)?.units ?? 0;
    const full = freeRoomKg(captain, hold) < unitMassKg();
    const trip = { ...mission, caughtUnits };
    if (!fishingMissionNeedsSell(trip, { holdFull: full })) return { mission: trip, fishing, navigation: null, events: [] };
    const buyer = nearestFishingBuyer({ yards: world?.yards, point: position, world, shipyards: world?.shipyards });
    if (!buyer) return { mission: trip, fishing, navigation: null, events: atHelm ? [{ kind: "fishing-no-buyer" }] : [] };
    return { mission: { ...trip, phase: FISHING_MISSION.phase.toSell, sellYardId: buyer, caughtUnits }, fishing: { ...fishing, active: false, progress: 0 }, navigation: { kind: "yard", yardId: buyer }, events: [] };
  }
  if (!yardId || yardId !== mission.sellYardId) return { mission, fishing, navigation: { kind: "yard", yardId: mission.sellYardId }, events: [] };
  return { mission: { ...fishingMissionToGround(mission), sellYardId: null }, fishing, navigation: null, events: [] };
}

test("fishing phase decisions match the former inline branches", () => {
  const start = startFishingMission({ ground, sellYardId: "puerto-casa" });
  const cases = [
    { mission: start, position: { x: 1000, y: 1000 } },
    { mission: start, position: ground },
    { mission: { ...start, phase: "fishing", capUnits: 10 } },
    { mission: { ...start, phase: "fishing", capUnits: 1 } },
    { mission: { ...start, phase: "fishing", capUnits: 1 }, world: { yards: { owners: {} } }, atHelm: true },
    { mission: fishMission, yardId: null },
    { mission: fishMission, yardId: "puerto-casa", hold: holdOf([]) },
  ];
  for (const changes of cases) {
    const input = { ...fishInput, ...changes };
    const expected = oldFishingPhases(input);
    const actual = stepCaptainMission(freeze(input), 1);
    assert.deepEqual({ mission: actual.mission, fishing: actual.fishing, navigation: actual.navigation, events: actual.events }, expected);
  }
});

// The former trade loop's replan and purchase branches, before the adapter writes the result.
function oldTradePurchase({ mission, markets, world, yardId, captain, hold, atHelm }) {
  let current = mission;
  if (mission.waitingReason === TRADE_MISSION.reason.noRoute || !mission.buyYardId || !mission.sellYardId || !mission.commodityId) {
    const plan = planTrade({ yards: world.yards, markets, budget: mission.budget, allowedYards: mission.allowedYards, world });
    if (!plan) return { mission: { ...mission, phase: TRADE_MISSION.phase.waiting, waitingReason: TRADE_MISSION.reason.noRoute }, hold, markets, navigation: null };
    current = { ...mission, ...plan, phase: TRADE_MISSION.phase.toBuy, waitingReason: null };
  }
  if (current.phase === TRADE_MISSION.phase.toBuy && yardId && yardId === current.buyYardId) {
    const bought = buyAtYard({ mission: current, yardId, markets, capacityKg: missionPurchaseCapacityKg(captain, current) });
    if (bought) return { mission: bought.mission, hold: mergeMissionHold(hold, current, bought.mission), markets: { ...markets, [yardId]: bought.memory }, navigation: atHelm ? { kind: "trade-reset", yardId: bought.mission.sellYardId } : null };
  }
  const destination = missionDestination(current);
  return { mission: current, hold, markets, navigation: destination ? { kind: "trade-phase", yardId: destination } : null };
}

test("trade planning, purchase and sailing match the former inline branches", () => {
  const base = tradeInput();
  const plan = planTrade({ yards, markets, budget: 20000 });
  const fresh = startMission({ gold: 30000, budget: 20000, mode: "free" }).mission;
  const cases = [
    { mission: fresh, yardId: null },
    { mission: fresh, yardId: plan.buyYardId, atHelm: true },
    { mission: fresh, world: { yards: { owners: {} } }, yardId: null },
    { mission: { ...fresh, ...plan }, yardId: plan.sellYardId },
    { mission: { ...fresh, ...plan }, captain: { capacityKg: 1 }, yardId: plan.buyYardId },
  ];
  for (const changes of cases) {
    const input = { ...base, hold: holdOf([]), ...changes };
    const expected = oldTradePurchase(input);
    const actual = stepCaptainMission(freeze(input), 1);
    assert.deepEqual({ mission: actual.mission, hold: actual.hold, markets: actual.markets, navigation: actual.navigation }, expected);
  }
});

test("replanning at the buying yard exposes the planned mission before the bought mission", () => {
  const base = tradeInput();
  const mission = startMission({ gold: 30000, budget: 20000, mode: "free" }).mission;
  const plan = planTrade({ yards, markets, budget: mission.budget, allowedYards: mission.allowedYards, world: base.world });
  assert.ok(plan);
  const planned = { ...mission, ...plan, phase: TRADE_MISSION.phase.toBuy, waitingReason: null };
  const input = { ...base, mission, hold: holdOf([]), yardId: plan.buyYardId, atHelm: true };
  const bought = buyAtYard({ mission: planned, yardId: input.yardId, markets, capacityKg: missionPurchaseCapacityKg(input.captain, planned) });
  assert.ok(bought);
  const result = stepCaptainMission(freeze(input), 1);
  assert.deepEqual(result.plannedMission, planned);
  assert.deepEqual(result.mission, bought.mission);
  assert.notDeepEqual(result.plannedMission, result.mission);
  assert.deepEqual(result.markets, { ...markets, [input.yardId]: bought.memory });
  assert.deepEqual(result.hold, mergeMissionHold(input.hold, planned, bought.mission));
  assert.deepEqual(result.navigation, { kind: "trade-reset", yardId: bought.mission.sellYardId });
  const withoutPurchase = stepCaptainMission({ ...input, yardId: null }, 1);
  assert.equal(withoutPurchase.plannedMission, undefined);
  assert.deepEqual(withoutPurchase.mission, planned);
});

test("no fishing buyer orders the banner before writing the caught trip", () => {
  for (const atHelm of [true, false]) {
    const mission = { ...startFishingMission({ ground, sellYardId: "puerto-casa" }), phase: FISHING_MISSION.phase.fishing, capUnits: 1 };
    const input = { ...fishInput, mission, world: { yards: { owners: {} } }, atHelm };
    const result = stepCaptainMission(freeze(input), 1);
    assert.deepEqual(result.effectOrder, ["banner", "mission"]);
    assert.deepEqual(result.events, atHelm ? [{ kind: "fishing-no-buyer" }] : []);
    assert.deepEqual(result.mission, { ...mission, caughtUnits: 4 });
    assert.equal(result.missionChanged, true);
    assert.equal(result.navigation, null);
  }
});

test("trade sales and no-margin waits order navigation before the banner", () => {
  const base = tradeInput();
  for (const atHelm of [true, false]) {
    for (const factor of [0, 100]) {
      const input = { ...base, atHelm, mission: { ...base.mission, cost: base.mission.cost * factor } };
      const expected = oldTradeSale(input);
      assert.ok(expected);
      const result = stepCaptainMission(freeze(input), 1);
      assert.deepEqual(result.effectOrder, ["navigation", "banner"]);
      assert.deepEqual(result.events, expected.sold ? [{ kind: "trade-sold", earned: expected.earned }] : [{ kind: "trade-waiting" }]);
      assert.deepEqual(result.navigation, atHelm ? { kind: "trade-reset", yardId: expected.mission.buyYardId ?? missionDestination(input.mission) ?? null } : null);
      assert.deepEqual(result.mission, expected.mission);
      assert.deepEqual(result.hold, expected.hold);
    }
  }
});

test("old sale branches agree for multiple cargo sizes and no-margin outcomes", () => {
  for (const units of [1, 4, 8]) {
    const input = { ...fishInput, hold: holdOf([{ commodityId: FISHING.commodityId, units }]) };
    const expected = oldFishingSale(input);
    const actual = stepCaptainMission(input, 1);
    assert.deepEqual([actual.mission, actual.hold, actual.markets, actual.purseDelta], [expected.mission, expected.hold, expected.markets, expected.purseDelta]);
  }
  for (const factor of [0, 1, 100]) {
    const input = tradeInput();
    input.mission = { ...input.mission, cost: input.mission.cost * factor };
    const expected = oldTradeSale(input);
    const actual = stepCaptainMission(input, 1);
    assert.deepEqual([actual.mission, actual.hold, actual.markets, actual.purseDelta], [expected.mission, expected.hold, expected.markets, expected.purseDelta]);
  }
});
