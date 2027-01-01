/**
 * S408: the sea's detail panel says which mission the captain is on, from where to where, and
 * how much she has earned.
 *
 * The player asked for it (verbatim): "cuando estas en el mar, en el panel de detalle tiene que
 * poner en que mision esta desde donde a donde y cuanto ha ganado".
 *
 * The screen is the only place that can paint it, so what is measured here is the rule: given a
 * mission record, is there a line to show, and what does it say. The names of the yards are the
 * player's (`yardDisplayName`), so the model answers ids and the screen resolves them — the same
 * split the mission panel of the shipyard already uses.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { missionHud } from "../src/model/mission-hud.js";
import { TRADE_MISSION } from "../src/model/trade-mission.js";

/** A real mission record: the same normaliser the save goes through accepts it. */
const mission = (fields = {}) => ({
  mode: TRADE_MISSION.mode.free,
  budget: 5000,
  phase: TRADE_MISSION.phase.toBuy,
  buyYardId: "cala-del-abismo",
  sellYardId: "puerto-casa",
  commodityId: "trigo",
  manifest: [],
  cargoKg: 0,
  cost: 0,
  earned: 0,
  waitingReason: null,
  ...fields,
});

test("S408: a captain with no mission has no line to show", () => {
  assert.equal(missionHud(null).visible, false);
  assert.equal(missionHud(undefined).visible, false);
  assert.equal(missionHud({}).visible, false);
});

test("S408: the line says the phase, the two ports and what she has earned", () => {
  const line = missionHud(mission({ earned: 1750 }));
  assert.equal(line.visible, true);
  assert.equal(line.phase, TRADE_MISSION.phase.toBuy);
  // Sailing to buy: she comes FROM the port she last sold at and makes FOR the yard she buys at.
  assert.equal(line.fromYardId, "puerto-casa");
  assert.equal(line.toYardId, "cala-del-abismo");
  assert.equal(line.earned, 1750);
  assert.equal(line.budget, 5000);
});

test("S408: the ports are read in the order of the phase, so the line is a direction", () => {
  // Sailing to sell: she bought where the round started and is making for the buyer's port.
  const selling = missionHud(mission({ phase: TRADE_MISSION.phase.toSell }));
  assert.equal(selling.fromYardId, "cala-del-abismo");
  assert.equal(selling.toYardId, "puerto-casa");
  // Sailing to buy: the same two ports, but she is making for the yard she buys at.
  const buying = missionHud(mission({ phase: TRADE_MISSION.phase.toBuy }));
  assert.equal(buying.fromYardId, "puerto-casa");
  assert.equal(buying.toYardId, "cala-del-abismo");
});

test("S408: a mission with no route yet still shows, saying so", () => {
  // S390: a free mission chooses its pair when the markets allow it. Until then there is no port
  // to name, and the line must not invent one.
  const waiting = missionHud(mission({ buyYardId: null, sellYardId: null, phase: TRADE_MISSION.phase.waiting }));
  assert.equal(waiting.visible, true);
  assert.equal(waiting.fromYardId, null);
  assert.equal(waiting.toYardId, null);
  assert.equal(waiting.phase, TRADE_MISSION.phase.waiting);
});

test("S408: a broken record is not a mission, and never invents earnings", () => {
  // The same normaliser the save goes through decides: a record with no readable phase or budget
  // is dropped whole (S395), so the panel says nothing rather than painting nonsense.
  assert.equal(missionHud({ phase: "nonsense", earned: "mucho", budget: Number.NaN }).visible, false);
  // A readable record with a number that cannot be read earns nothing, and never reads NaN.
  const odd = missionHud(mission({ earned: "mucho" }));
  assert.equal(odd.visible, true);
  assert.equal(odd.earned, 0);
});
