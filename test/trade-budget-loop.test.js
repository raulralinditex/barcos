import test from "node:test";
import assert from "node:assert/strict";
import { SHIPYARDS } from "../src/data/naval-data.js";
import { normaliseMarkets } from "../src/model/commerce.js";
import { buyAtYard, planTrade, sellAtYard, startMission } from "../src/model/trade-mission.js";

/**
 * S433: a mission's budget is capital, and it comes back when she sells.
 *
 * Found while measuring whether the trade loop can keep going. It cannot, and the reason was not the
 * market: it was the purse.
 *
 * The spec of S414 says, in the player's own decision: "El presupuesto de la misión no cambia y sigue
 * siendo cancelable entero". Measured, it did change: a mission with 20000 bought a load, sold it
 * with the common-purse switch ON, and came out with 288; the next round spent that and left 0. From
 * there `planTrade` answers no route at all, because a unit costs more than the mission can pay — so
 * the voyage ends not because the sea ran out of trade, but because the mission ran out of money it
 * had already earned.
 *
 * The rule: with the switch ON the mission keeps her capital whole. What she EARNED leaves for the
 * common purse; what she SPENT to buy comes back to her budget on the sale. With the switch OFF the
 * mission keeps both, which is the older behaviour and stays as it was.
 */

// Every yard the game ships, owned by the player: the fixture must not be the limit.
const yards = { owners: Object.fromEntries(SHIPYARDS.map((yard) => [yard.id, "player"])) };
const markets = normaliseMarkets({});

/** One round of trade for a mission with the given budget. */
const round = (budget, { returnToPurse = true } = {}) => {
  const { mission } = startMission({ gold: budget * 2, budget, mode: "free" });
  const plan = planTrade({ yards, markets, budget: mission.budget, mode: "free" });
  assert.ok(plan, "the fixture needs a route at rest");
  const bought = buyAtYard({ mission: { ...mission, ...plan }, yardId: plan.buyYardId, markets, capacityKg: 200_000 });
  assert.ok(bought, "the fixture needs the purchase to succeed");
  const sold = sellAtYard({ mission: bought.mission, yardId: plan.sellYardId, markets, returnToPurse });
  assert.ok(sold?.sold, "the fixture needs the sale to pay");
  return { mission: mission.budget, bought, sold };
};

test("S433: with the income going to the common purse, the capital comes back whole", () => {
  const { sold } = round(20_000);
  assert.equal(
    sold.mission.budget,
    20_000,
    `the mission must keep her budget whole, it went to ${sold.mission.budget} (spent ${sold.earned})`,
  );
  assert.ok(sold.toPurse > 0, "and what she earned still leaves for the common purse");
  assert.equal(sold.mission.earned, 0, "she keeps no earnings of her own in this mode");
});

test("S433: the loop survives ten rounds instead of dying of an empty purse", () => {
  // The whole point: a mission is a LOOP. If her capital drains, the loop ends after two rounds no
  // matter how good the sea is, which is exactly what was measured.
  let mission = startMission({ gold: 40_000, budget: 20_000, mode: "free" }).mission;
  let live = markets;
  const hops = [];
  for (let i = 0; i < 10; i += 1) {
    const plan = planTrade({ yards, markets: live, budget: mission.budget, mode: "free" });
    assert.ok(plan, `round ${i + 1}: a mission with ${mission.budget} must still find a route`);
    hops.push(`${plan.buyYardId}->${plan.sellYardId}`);
    const bought = buyAtYard({ mission: { ...mission, ...plan }, yardId: plan.buyYardId, markets: live, capacityKg: 200_000 });
    assert.ok(bought, `round ${i + 1}: she must be able to buy`);
    if (bought.memory) live = { ...live, [plan.buyYardId]: bought.memory };
    const sold = sellAtYard({ mission: bought.mission, yardId: plan.sellYardId, markets: live });
    assert.ok(sold?.sold, `round ${i + 1}: she must be able to sell`);
    if (sold.memory) live = { ...live, [plan.sellYardId]: sold.memory };
    mission = sold.mission;
  }
  assert.equal(hops.length, 10, "ten rounds ran");
  assert.ok(new Set(hops).size >= 2, `the loop must move between ports, it went ${hops.join(" ")}`);
});

test("S433: with the switch off the mission still keeps her earnings", () => {
  // The older behaviour, unchanged: she keeps the margin AND her capital, so cancelling pays her
  // whole book back.
  const { bought, sold } = round(20_000, { returnToPurse: false });
  assert.equal(sold.toPurse, 0, "nothing leaves for the common purse");
  assert.ok(sold.mission.budget > 20_000, `she keeps the margin, her budget is ${sold.mission.budget}`);
  // The books, from the capital she started with: capital - what the load cost + what the sale paid.
  assert.equal(sold.mission.budget, 20_000 - bought.paid + sold.earned, "and the books add up");
});
