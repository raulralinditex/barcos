import test from "node:test";
import assert from "node:assert/strict";

import { carryPurse, creditPurse } from "../src/model/purse.js";

test("credit carries through a save of an unchanged record", () => {
  const purse = { gold: 100, goldSynced: 100 };
  const credited = creditPurse(purse, 6);
  assert.deepEqual(carryPurse(credited, 100), { gold: 106, goldSynced: 106 });
  assert.deepEqual(purse, { gold: 100, goldSynced: 100 });
});

test("credit carries on top of a concurrent yard change", () => {
  assert.deepEqual(carryPurse(creditPurse({ gold: 100, goldSynced: 100 }, 6), 70), {
    gold: 76, goldSynced: 76,
  });
});

test("credit coerces its amount and never moves the baseline", () => {
  const purse = { gold: 100, goldSynced: 80 };
  assert.deepEqual(creditPurse(purse, "6"), { gold: 106, goldSynced: 80 });
  assert.deepEqual(creditPurse(purse, -150), { gold: 0, goldSynced: 80 });
});

test("carry floors the resulting purse at zero", () => {
  assert.deepEqual(carryPurse({ gold: 20, goldSynced: 100 }, 30), { gold: 0, goldSynced: 0 });
});

test("credit ignores non-finite amounts", () => {
  for (const amount of [NaN, Infinity, -Infinity, "invalid", undefined]) {
    assert.deepEqual(creditPurse({ gold: 100, goldSynced: 80 }, amount), { gold: 100, goldSynced: 80 });
  }
});

test("carrying a saved credit again does not double count", () => {
  const saved = carryPurse(creditPurse({ gold: 100, goldSynced: 100 }, 6), 100);
  assert.deepEqual(carryPurse(saved, 106), { gold: 106, goldSynced: 106 });
});
