import test from "node:test";
import assert from "node:assert/strict";
import { commodityById } from "../src/data/naval-data.js";
import { buyCargo, holdBuyTotal, holdBuyUnits, holdRepeatAllowed } from "../src/model/commerce.js";

const commodityId = "maderas";
const yardId = "puerto-casa";
const kg = commodityById(commodityId).kgPerUnit;
const baseShip = { manifest: [], capacityKg: 20 * kg, cargoKg: 0, gold: 200 };
const baseQuote = { unitPrice: 10, availableStock: 20 };

// The current hold and purse are the repeat's starting point.
const repeatAllowed = holdRepeatAllowed;

for (const limit of [9, 10, 11, 20]) {
  for (const kind of ["purse", "stock", "room"]) {
    test(`repeat with ${kind} ceiling ${limit} units`, () => {
      const ship = { ...baseShip, manifest: [] };
      const quote = { ...baseQuote };
      if (kind === "purse") ship.gold = limit * quote.unitPrice;
      if (kind === "stock") quote.availableStock = limit;
      if (kind === "room") ship.capacityKg = limit * kg;
      const before = structuredClone({ ship, quote });
      const allowed = repeatAllowed(ship, commodityId, yardId, quote);
      assert.equal(allowed, limit >= 10);
      assert.deepEqual({ ship, quote }, before);
      const trade = buyCargo(ship, commodityId, 10, yardId, quote);
      if (allowed) {
        assert.equal(trade.units, 10);
        assert.equal(trade.hold.cargoKg, 10 * kg);
        assert.equal(trade.gold, ship.gold - 100);
      } else {
        assert.equal(trade, null);
      }
      assert.deepEqual({ ship, quote }, before);
    });
  }
}

test("room uses commodity kilograms and includes generic cargo", () => {
  assert.ok(kg > 1);
  const ship = { ...baseShip, capacityKg: 11 * kg, cargoKg: kg + 1 };
  assert.equal(repeatAllowed(ship, commodityId, yardId, baseQuote), false);
  assert.equal(buyCargo(ship, commodityId, 10, yardId, baseQuote), null);
  ship.cargoKg = kg;
  assert.equal(repeatAllowed(ship, commodityId, yardId, baseQuote), true);
  assert.equal(buyCargo(ship, commodityId, 10, yardId, baseQuote).units, 10);
});

test("invalid and zero limits cannot start a repeat", () => {
  for (const value of [0, -1, NaN, Infinity, undefined]) {
    assert.equal(repeatAllowed({ ...baseShip, gold: value }, commodityId, yardId, baseQuote), false, `gold ${value}`);
    assert.equal(repeatAllowed({ ...baseShip, capacityKg: value }, commodityId, yardId, baseQuote), false, `capacity ${value}`);
    assert.equal(repeatAllowed(baseShip, commodityId, yardId, { ...baseQuote, unitPrice: value }), false, `price ${value}`);
    assert.equal(repeatAllowed(baseShip, commodityId, yardId, { ...baseQuote, availableStock: value }), false, `stock ${value}`);
  }
  for (const value of [-1, NaN, Infinity, undefined]) {
    assert.equal(repeatAllowed({ ...baseShip, cargoKg: value }, commodityId, yardId, baseQuote), false, `cargo ${value}`);
  }
  assert.equal(repeatAllowed(baseShip, "unknown", yardId, baseQuote), false);
});

test("the existing held-press total and step retain their S138 behavior", () => {
  assert.equal(holdBuyUnits(0), 1);
  assert.equal(holdBuyUnits(1), 10);
  assert.equal(holdBuyTotal({ unitPrice: 10, gold: 100, room: 20, stock: 20 }), 1);
  assert.equal(holdBuyTotal({ unitPrice: 10, gold: 110, room: 20, stock: 20 }), 11);
});
