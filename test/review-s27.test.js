import test from "node:test";
import assert from "node:assert/strict";
import { isDryRefugeArrival, moorableSquadrons } from "../src/model/mission-mooring.js";

const yard = { id: "placed-home", x: -120, y: 500 };
const yards = { owners: { "placed-home": "player", other: "neutral" } };
const input = () => ({
  order: { kind: "destination", x: yard.x, y: yard.y }, yard, yards,
  hullIds: ["captain", "escort"], reserves: { captain: 0, escort: 300 },
});

test("S302: a dry squadron arriving at its ordered own placed yard may moor", () => {
  assert.equal(isDryRefugeArrival(input()), true);
  assert.equal(isDryRefugeArrival({ ...input(), reserves: { captain: 300, escort: 0 } }), true);
  // Saved destinations omit the yard id; an explicit matching id is not required.
  assert.equal(isDryRefugeArrival({ ...input(), order: { kind: "destination", x: -120, y: 500, yardId: yard.id } }), true);
});

test("S302: passing a yard or healthy or unknown reserves do not interrupt an order", () => {
  const base = input();
  for (const change of [
    { yard: null },
    { yards: { owners: { "placed-home": "neutral" } } },
    { yards: { owners: { "placed-home": "enemy" } } },
    { order: null },
    { order: { kind: "pickUp", x: yard.x, y: yard.y } },
    { order: { kind: "destination", x: yard.x + 2, y: yard.y } },
    { order: { kind: "destination", x: null, y: yard.y } },
    { reserves: { captain: 1, escort: 1 } },
    { reserves: {} },
    { reserves: { captain: null, escort: -1 } },
  ]) assert.equal(isDryRefugeArrival({ ...base, ...change }), false, JSON.stringify(change));
});

test("S450: the ordinary mooring filter still protects live orders", () => {
  const sailing = { captainId: "captain", hull: { x: 0, y: 0 }, order: { kind: "destination", x: 9, y: 9 } };
  const idle = { captainId: "idle", hull: { x: 1, y: 1 } };
  assert.deepEqual(moorableSquadrons([sailing, idle], {}), [idle]);
});
