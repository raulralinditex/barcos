import test from "node:test";
import assert from "node:assert/strict";

import { maneuverFactor, speedFactor } from "../src/model/combat.js";
import { stepHull } from "../src/model/hull-physics.js";

const combatant = (rigging, marino = 34) => ({
  condition: { hull: 100, rigging, crew: 100, morale: 100 },
  crew: { marino }, crewMin: 10,
});

// Reproduce the old sea adapter's throttle using the real combat and hull functions.
test("S89 reproduction: scaling the helm as well as the hull squares the rig penalty", () => {
  const table = [100, 50, 0].map((rigging) => {
    const combat = combatant(rigging);
    const ship = { x: 0, y: 0, heading: 0, currentSpeedKn: 0, speedKn: 10 };
    const oldSpeed = stepHull(ship, { throttle: speedFactor(combat), rigging: combat }, 10).currentSpeedKn;
    const once = stepHull(ship, { throttle: 1, rigging: combat }, 10).currentSpeedKn;
    return { rigging, oldSpeed, once };
  });
  assert.deepEqual(table.map(({ oldSpeed }) => Number(oldSpeed.toFixed(5))), [10, 4.225, 0.9]);
  assert.deepEqual(table.map(({ once }) => Number(once.toFixed(5))), [10, 6.5, 3]);
  const bytes = (value) => { const buffer = Buffer.alloc(8); buffer.writeDoubleBE(value); return buffer; };
  assert.deepEqual(bytes(table[0].oldSpeed), bytes(table[0].once), "whole-rig speed is byte-identical");
  console.log("S89 whole-rig speed IEEE-754:", bytes(table[0].oldSpeed).toString("hex"));
  assert.equal(maneuverFactor(combatant(0, 9)), 0.5);
  assert.equal(maneuverFactor(combatant(0, 10)), 1);
  console.log("S89 model speeds (kn, 10 kn hull):", JSON.stringify(table));
});
