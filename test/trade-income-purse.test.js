/**
 * S414: whether the money a trade mission makes goes back to the common purse, and when.
 *
 * The player asked for the switch (verbatim): "vamos a hacer una variable configurable devolver los
 * ingresos a la caja comun o no, por defecto devuelve los ingresos". And chose the moment (verbatim
 * of the option): "A la caja al vender".
 *
 * Two behaviours, and they are the same rule read twice:
 *   - ON (the shipped default): the margin of a sale lands in the common purse as she sells. The
 *     mission's budget is untouched, so cancelling still gives the budget back (S388) and nothing is
 *     paid twice.
 *   - OFF: the mission keeps her own money, exactly as she did before this rule, and it only reaches
 *     the purse when the mission is cancelled.
 *
 * Pure: `sellAtYard` answers what happened, including how much of the margin left the mission, and
 * the screen is the one that writes the purse.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { COMMERCE, normaliseMarkets } from "../src/model/commerce.js";
import { TRADE_MISSION, buyAtYard, sellAtYard } from "../src/model/trade-mission.js";

const markets = normaliseMarkets({});
// A real profitable pair of this market: bought cheap at home, sold dear at the abyss. Measured, not
// guessed — the other way round loses money and would make every case a "no margin" case.
const BUY = "puerto-casa";
const SELL = "cala-del-abismo";

/** A mission that has just bought a load at BUY and is sailing to SELL. */
function loaded() {
  const fresh = {
    mode: TRADE_MISSION.mode.fixed,
    budget: 50000,
    phase: TRADE_MISSION.phase.toBuy,
    buyYardId: BUY,
    sellYardId: SELL,
    commodityId: null,
    manifest: [],
    cargoKg: 0,
    cost: 0,
    earned: 0,
    waitingReason: null,
  };
  const planned = { ...fresh, commodityId: "maderas" };
  const bought = buyAtYard({ mission: planned, yardId: BUY, markets, capacityKg: 200000 });
  assert.ok(bought, "the fixture must buy a load");
  return bought.mission;
}

test("S414: the switch ships ON, so the money returns to the common purse", () => {
  // A switch of this screen is a 1/0 (S88), and the rule reads it as a truth value.
  assert.equal(Boolean(COMMERCE.returnToPurse), true, "the shipped default is the one the player asked for");
});

test("S414: ON, the margin leaves the mission for the purse as she sells", () => {
  const sold = sellAtYard({ mission: loaded(), yardId: SELL, markets, returnToPurse: true });
  assert.equal(sold?.sold, true, "a profitable port must take the load");
  assert.ok(sold.toPurse > 0, `the margin must leave for the purse, it is ${sold.toPurse}`);
  // The budget is not credited with the SALE: what she makes goes to the purse, so it is not also
  // kept. What comes back is her CAPITAL — the money the purchase took out of her purse — which is
  // S433: without it the mission drains to zero after two rounds and can never find a route again,
  // no matter how good the sea is.
  const before = loaded();
  assert.equal(
    sold.mission.budget,
    before.budget + before.cost,
    "the sale returns her capital, and not one coin of the margin",
  );
  assert.ok(
    sold.mission.budget - (before.budget + before.cost) === 0,
    "and nothing else is added to it",
  );
  assert.equal(sold.mission.earned, 0, "the mission keeps no running total when the purse takes it");
});

test("S414: OFF, the mission keeps her earnings until she is cancelled", () => {
  const sold = sellAtYard({ mission: loaded(), yardId: SELL, markets, returnToPurse: false });
  assert.equal(sold?.sold, true);
  assert.equal(sold.toPurse, 0, "nothing leaves the mission when the switch is off");
  assert.ok(sold.mission.earned > 0, "the mission accumulates what she made, as it always did");
  // And the round can go on: the money she made is hers to trade with again.
  assert.ok(sold.mission.budget > 50000, `her own purse grows with the round, it is ${sold.mission.budget}`);
});

test("S414: the two modes never both keep the same money", () => {
  // The same load sold twice: `sellAtYard` is pure, so one purchase is enough and the market's own
  // memory cannot drift between the two calls and make the numbers incomparable.
  const mission = loaded();
  const fresh = () => normaliseMarkets({});
  const toPurse = sellAtYard({ mission, yardId: SELL, markets: fresh(), returnToPurse: true });
  const kept = sellAtYard({ mission, yardId: SELL, markets: fresh(), returnToPurse: false });
  assert.equal(toPurse.earned, kept.earned, "the same trade earns the same, whichever pocket it lands in");
  // `earned` is the gross sale; `toPurse` is the margin over what the load cost. The margin is the
  // money that moves between the two modes, and it is exactly what the OFF mode accumulates.
  assert.equal(toPurse.toPurse, kept.mission.earned);
  assert.ok(toPurse.toPurse < toPurse.earned, "the margin is not the gross sale");
});

test("S414: a port that pays no margin behaves the same either way", () => {
  // S391: she never sells at a loss, and the switch must not change that.
  const loss = { ...loaded(), cost: Number.MAX_SAFE_INTEGER };
  for (const returnToPurse of [true, false]) {
    const sold = sellAtYard({ mission: loss, yardId: SELL, markets, returnToPurse });
    assert.equal(sold?.sold, false, `no margin means waiting, switch ${returnToPurse}`);
    assert.equal(sold.toPurse, 0);
  }
});
