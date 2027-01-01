/**
 * S410: a merchant on a trade mission does not stay tied up at the yard she just traded at.
 *
 * The player asked for it (verbatim): "los barcos en mision de comercio no tienen que depender de
 * donde estoy yo, si yo estoy en un astillero, y el entra en el astillero, yo no tengo que decirle
 * que zarpe, el zarpara sin que yo tenga que hacer nada".
 *
 * The sea moors every squadron that reaches a quay (S192, S204), and a moored hull waits for the
 * player's order to sail. A merchant working a round has her order already — the mission — so being
 * moored is what made her wait for the player instead of working. The rule is a fact about the
 * squadron: the one on a trade mission keeps her own business, and the quay does not hold her.
 *
 * The model already knows both halves (`moorSquadron`, `missionOf`), so what is measured here is
 * which squadrons the sea is allowed to moor.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { moorableSquadrons } from "../src/model/mission-mooring.js";
import { TRADE_MISSION } from "../src/model/trade-mission.js";

const mission = () => ({
  mode: TRADE_MISSION.mode.free,
  budget: 5000,
  phase: TRADE_MISSION.phase.toBuy,
  buyYardId: "cala-del-abismo",
  sellYardId: "puerto-casa",
  commodityId: null,
  manifest: [],
  cargoKg: 0,
  cost: 0,
  earned: 0,
  waitingReason: null,
});

const lines = () => [
  { captainId: "capA", hull: { x: 0, y: 0 }, escorts: [] },
  { captainId: "capB", hull: { x: 10, y: 10 }, escorts: [] },
];

test("S410: a merchant on a mission is not moored by the quay", () => {
  const missions = { capA: mission() };
  const kept = moorableSquadrons(lines(), missions);
  assert.deepEqual(kept.map((line) => line.captainId), ["capB"], "only the squadron with no mission moors");
});

test("S410: with no missions every squadron moors exactly as before", () => {
  assert.deepEqual(moorableSquadrons(lines(), {}).map((line) => line.captainId), ["capA", "capB"]);
  assert.deepEqual(moorableSquadrons(lines(), null).map((line) => line.captainId), ["capA", "capB"]);
  assert.deepEqual(moorableSquadrons(lines(), undefined).map((line) => line.captainId), ["capA", "capB"]);
});

test("S410: a broken mission store never keeps a squadron out of her quay", () => {
  // A record that is not a mission is not a mission: the normaliser drops it, and the hull moors.
  const broken = { capA: { phase: "nonsense" }, capB: "no" };
  assert.deepEqual(moorableSquadrons(lines(), broken).map((line) => line.captainId), ["capA", "capB"]);
});

test("S410: a line with no captain is skipped, as the caller's own loop did", () => {
  const withGap = [{ captainId: null, hull: { x: 0, y: 0 } }, { captainId: "capB", hull: { x: 1, y: 1 } }];
  assert.deepEqual(moorableSquadrons(withGap, {}).map((line) => line.captainId), ["capB"]);
});
