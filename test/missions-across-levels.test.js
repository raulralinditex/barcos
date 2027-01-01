/**
 * S417: what happens to the trade missions when the level changes.
 *
 * The player reported it (verbatim): "cuando se consigue hundir todos los enemigos y se vuelve al
 * astillero, cambiando el mapa, todas las capitanas con misiones se cancelan y devuelven el dinero".
 *
 * Winning a level ("Volver al astillero", S261-B) builds the next sea and calls `saveGame`, which
 * writes the whole record — missions included (S395). Nothing on that path touched the missions, so
 * the sea of the level just finished wrote ITS missions into the record of the level just born: a
 * merchant of the new level read a mission she never took, for a voyage that no longer existed.
 *
 * The player chose what should happen instead (verbatim of the option): "Terminan y devuelven
 * dinero". A mission belongs to the voyage that was given it, so a voyage that ends closes them and
 * the budget goes back to the purse, exactly as a cancellation does (S388).
 */

import test from "node:test";
import assert from "node:assert/strict";

import { missionsForNextVoyage } from "../src/model/mission-store.js";
import { TRADE_MISSION, startMission } from "../src/model/trade-mission.js";

const mission = (budget = 5000) => {
  const started = startMission({ gold: 50000, budget, mode: TRADE_MISSION.mode.free });
  assert.ok(started, "the fixture must be able to start a mission");
  return started.mission;
};

test("S417: the missions of a finished voyage do not travel into the next one", () => {
  const { missions } = missionsForNextVoyage({ capA: mission() });
  assert.deepEqual(missions, {}, "a new sea opens with every squadron free");
});

test("S417: their budget goes back to the common purse, as a cancellation does", () => {
  const { gold } = missionsForNextVoyage({ capA: mission(5000) });
  assert.equal(gold, 5000, "the player does not lose the money");
});

test("S417: every merchant's budget comes back, and only once each", () => {
  const { missions, gold } = missionsForNextVoyage({ capA: mission(5000), capB: mission(3000), capC: mission(1000) });
  assert.deepEqual(missions, {});
  assert.equal(gold, 9000, "three missions, three budgets");
});

test("S417: a voyage with no missions gives nothing back, and a broken record is not a mission", () => {
  assert.deepEqual(missionsForNextVoyage({}), { missions: {}, gold: 0 });
  assert.deepEqual(missionsForNextVoyage(null), { missions: {}, gold: 0 });
  assert.deepEqual(missionsForNextVoyage(undefined), { missions: {}, gold: 0 });
  // A record the normaliser rejects has no budget to give back, and it must not survive either.
  assert.deepEqual(missionsForNextVoyage({ capA: { phase: "nonsense" }, capB: "no" }), { missions: {}, gold: 0 });
});
