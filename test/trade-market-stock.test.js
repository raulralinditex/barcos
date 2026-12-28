import test from "node:test";
import assert from "node:assert/strict";

import { MARKET_MEMORY, carryMarketMoves, normaliseMarkets, stockOf, withStock } from "../src/model/commerce.js";
import {
  TRADE_MISSION,
  buyAtYard,
  normaliseMission,
  planTrade,
  sellAtYard,
} from "../src/model/trade-mission.js";

/**
 * S424-S425: the trade mission moves the market she works, and that is what makes the way back
 * a business of its own.
 *
 * The player's report (verbatim): "en las misiones de comercio, las misiones son de doble
 * sentido, se compra en A y se vende en B luego se compra en B y se vende en A, etc". The
 * market she traded was immovable: `buyAtYard` bought at the quoted stock and never wrote it
 * back, and `sellAtYard` handed the memory to `sellCargo` only to quote the per-unit price, so
 * the stock never travelled with the operation. With the market at rest the free mission picked
 * the same pair and the same commodity every round, because nothing about the market had
 * changed.
 *
 * The market's memory belongs to the SEA (it travels in the game save with `markets`), never to
 * the mission record: the two functions answer the moved memory and the sea persists it.
 */

const ABYSS = "cala-del-abismo";
const SAL = "caleta-de-sal";
const COMMODITY = "seda";
// The pair the free mission picks with the market at rest: cheap in the abyss, dear in the
// coastal yard. A fixture, not a price drift, so the numbers below are the rule's and not luck.
const yards = { owners: { [ABYSS]: "neutral", [SAL]: "player" } };
const atRest = () => normaliseMarkets({});

/** A mission moored at ABYSS, ready to buy. */
function buyingMission(overrides = {}) {
  return {
    mode: TRADE_MISSION.mode.free,
    budget: 20000,
    phase: TRADE_MISSION.phase.toBuy,
    buyYardId: ABYSS,
    sellYardId: SAL,
    commodityId: COMMODITY,
    manifest: [],
    cargoKg: 0,
    cost: 0,
    earned: 0,
    waitingReason: null,
    ...overrides,
  };
}

/** A mission moored at SAL with a load aboard, ready to sell. */
function loadedMission(units, overrides = {}) {
  return {
    mode: TRADE_MISSION.mode.free,
    budget: 20000,
    phase: TRADE_MISSION.phase.toSell,
    buyYardId: ABYSS,
    sellYardId: SAL,
    commodityId: COMMODITY,
    manifest: [{ commodityId: COMMODITY, units }],
    cargoKg: units * 25,
    cost: 1000,
    earned: 0,
    waitingReason: null,
    ...overrides,
  };
}

test("S424: buying at A lowers A's stock by the units bought", () => {
  const markets = atRest();
  const bought = buyAtYard({ mission: buyingMission(), yardId: ABYSS, markets, capacityKg: 200000 });
  assert.ok(bought, "the fixture must buy a load");
  assert.ok(bought.units > 0);
  assert.equal(
    stockOf(bought.memory, COMMODITY),
    MARKET_MEMORY.baseStock - bought.units,
    "the yard must be that many units poorer for having sold them",
  );
  assert.equal(stockOf(bought.memory, COMMODITY), 0, "and this load drains her, which is the point");
  // The memory handed in is not mutated: the caller persists what it is given.
  assert.equal(stockOf(markets[ABYSS], COMMODITY), MARKET_MEMORY.baseStock, "the input market is untouched");
});

test("S424: a small purchase moves the stock by exactly those units", () => {
  const markets = atRest();
  // Ten units is what a purse of 2880 doblones buys at the resting ask of 288.
  const bought = buyAtYard({ mission: buyingMission({ budget: 2880 }), yardId: ABYSS, markets, capacityKg: 200000 });
  assert.ok(bought);
  assert.equal(bought.units, 10);
  assert.equal(stockOf(bought.memory, COMMODITY), 50, "sixty at rest, ten sold: fifty left");
});

test("S424: selling at B raises B's stock by the units sold, and only once", () => {
  const markets = atRest();
  const sold = sellAtYard({ mission: loadedMission(10), yardId: SAL, markets });
  assert.equal(sold?.sold, true);
  // `sellCargo` already walks the stock up unit by unit while it prices the load; the memory the
  // mission answers must be the same walk applied once, never twice (60 + 10, not 60 + 20).
  assert.equal(stockOf(sold.memory, COMMODITY), 70, "sixty at rest plus the ten units sold");
  assert.equal(stockOf(markets[SAL], COMMODITY), MARKET_MEMORY.baseStock, "the input market is untouched");
});

test("S424: a glutted yard stays capped, so the memory is always a legal market", () => {
  const markets = atRest();
  const sold = sellAtYard({ mission: loadedMission(100), yardId: SAL, markets });
  assert.equal(sold?.sold, true);
  assert.equal(stockOf(sold.memory, COMMODITY), MARKET_MEMORY.maxStock, "a hundred units sold into a sixty-unit yard glut her");
});

test("S424: a refused operation moves nothing", () => {
  const markets = atRest();
  // Not enough hold, wrong port of the phase, wrong yard: all refused whole, and a refusal has no
  // memory to persist because it moved nothing.
  assert.equal(buyAtYard({ mission: buyingMission(), yardId: ABYSS, markets, capacityKg: 1 }), null);
  assert.equal(buyAtYard({ mission: buyingMission(), yardId: SAL, markets, capacityKg: 200000 }), null);
  assert.equal(sellAtYard({ mission: loadedMission(10), yardId: ABYSS, markets }), null);
});

test("S424: a sale that waits for margin does not move the market", () => {
  const markets = atRest();
  // S391: she never sells at a loss. The cargo stays aboard, so nothing was traded.
  const held = sellAtYard({ mission: loadedMission(10, { cost: Number.MAX_SAFE_INTEGER }), yardId: SAL, markets });
  assert.equal(held.sold, false);
  assert.equal(stockOf(held.memory, COMMODITY), MARKET_MEMORY.baseStock, "a waiting port is a port that did not buy");
});

test("S424: the market's memory is the sea's, never the mission's", () => {
  const markets = atRest();
  const bought = buyAtYard({ mission: buyingMission(), yardId: ABYSS, markets, capacityKg: 200000 });
  assert.ok(bought);
  assert.equal(bought.mission.memory, undefined, "the moved memory is answered beside the mission, not inside it");
  // And a record saved before this rule — or one carrying a stray memory from anywhere else — is
  // still a mission, with no market state of its own.
  const legacy = normaliseMission({
    mode: "free",
    budget: 100,
    phase: "toBuy",
    buyYardId: ABYSS,
    sellYardId: SAL,
    commodityId: COMMODITY,
    manifest: [],
    cargoKg: 0,
  });
  assert.ok(legacy, "a mission saved before the market moved is still a mission");
  assert.equal(legacy.memory, undefined);
  const stray = normaliseMission({ ...legacy, memory: { stock: { [COMMODITY]: 3 } } });
  assert.ok(stray);
  assert.equal(stray.memory, undefined, "market state is not the mission's to keep");
});

test("S424: the sea's own stock moves ride the autosave instead of being rolled back", () => {
  // The sea save is reconciled against the record as it stands (S151): the yard may have traded
  // while the sea was alive. What the sea applies is only the movement it made itself, measured
  // against the market it last agreed with that record.
  const synced = atRest();
  const live = { ...synced, [ABYSS]: withStock(synced[ABYSS], COMMODITY, -60) };
  // The record as it stands: the yard sold ten units at the quay while the sea was afloat.
  const stored = { ...synced, [SAL]: withStock(synced[SAL], COMMODITY, -10) };
  const settled = carryMarketMoves(stored, live, synced);
  assert.equal(stockOf(settled[ABYSS], COMMODITY), 0, "the drained port must stay drained after the autosave");
  assert.equal(stockOf(settled[SAL], COMMODITY), 50, "and the yard's own trade must not be undone either");
  // A sea that moved nothing leaves the record exactly as it found it.
  assert.equal(stockOf(carryMarketMoves(stored, synced, synced)[SAL], COMMODITY), 50);
});

test("S425: a round A->B degrades that pair until B->A is the best plan", () => {
  // The captain chooses the best margin pair at each port (S390, free mode). Nothing forces the
  // pair to alternate: what makes the way back possible is that the round she just worked left
  // A poorer and B fuller, and that is a fact about the market, not about the mission.
  const first = planTrade({ yards, markets: atRest(), budget: 20000, mode: "free" });
  assert.ok(first);
  assert.equal(first.buyYardId, ABYSS, "the fixture must sail out of the abyss");
  assert.equal(first.sellYardId, SAL);
  assert.equal(first.commodityId, COMMODITY);

  // One round, with the memory the operations answer persisted the way the sea persists it.
  let markets = atRest();
  const bought = buyAtYard({ mission: buyingMission(), yardId: first.buyYardId, markets, capacityKg: 200000 });
  assert.ok(bought);
  markets = { ...markets, [first.buyYardId]: bought.memory };
  const sold = sellAtYard({ mission: bought.mission, yardId: first.sellYardId, markets });
  assert.equal(sold?.sold, true, "the way out must pay, or the fixture proves nothing");
  markets = { ...markets, [first.sellYardId]: sold.memory };

  // With the market at rest the same plan would come back for ever (that was the defect). Now the
  // pair she just worked is the worse one, so the way back is the plan she picks next.
  const back = planTrade({ yards, markets, budget: 20000, mode: "free" });
  assert.ok(back);
  assert.equal(back.buyYardId, SAL, "she now buys where she just sold");
  assert.equal(back.sellYardId, ABYSS, "and sells where she just bought");
  assert.ok(back.margin > first.margin, `the way back must pay better than the way out did (${back.margin} vs ${first.margin})`);
});
