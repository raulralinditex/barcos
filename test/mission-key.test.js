/**
 * S444/S445/S447: las dos teclas de misión, y una capitana con una sola orden.
 *
 * The player's request (verbatim): "si a una capitana en el mar, le doy a la tecla m y no tiene
 * ninguna mision, se crea una con ese saldo y destino elegido automaticamente, igualmente pasa con la
 * pesca y la tecla p cuando se le da a la tecla p a una capitana que pueda entrar en el bajio, se
 * crea una mision de pesca".
 *
 * The decision the key makes is the same for both, and it is the whole of S444/S445:
 *
 *   no mission in force      → CREATE, with the model's own budget/route (m) or ground/buyer (p)
 *   mission in force         → the key does what it did before (m resumes, p stops)
 *   a mission of the OTHER kind in force → refuse: one captain, one mission (S447)
 *
 * The decision is pure (`missionKeyPlan`), so the two keys cannot drift apart, and this file pins it
 * without a canvas. What the screen does with the answer — start the fishing, park the helm, say it
 * out loud — is `sea.js`'s, and the smokes measure it.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { COMMERCE, normaliseMarkets as marketsOf } from "../src/model/commerce.js";
import {
  MISSION_KEY,
  missionBudgetGold,
  missionKeyPlan,
  missionKindOf,
} from "../src/model/mission-store.js";
import { FISHING_MISSION, startFishingMission } from "../src/model/fishing-mission.js";
import { TRADE_MISSION, startMission } from "../src/model/trade-mission.js";

const yards = { owners: { "puerto-casa": "player", "cala-del-abismo": "neutral", "ensenada-abierta": "enemy" } };
const markets = marketsOf({});

const tradeMission = () => startMission({ gold: 50000, budget: 5000, mode: TRADE_MISSION.mode.free }).mission;
const fishingMission = () => startFishingMission({ ground: { x: 10, y: 20 } });

/* --------------------------------------------------------- the kind of a record */

test("S447: una misión dice de qué clase es, y una de comercio sin marca sigue siendo de comercio", () => {
  assert.equal(missionKindOf(tradeMission()), "trade", "an old trade mission has no `kind`, and it is still a trade");
  assert.equal(missionKindOf(fishingMission()), "fishing");
  assert.equal(missionKindOf(null), null);
  assert.equal(missionKindOf({}), null, "an unreadable record is not a mission of either kind");
  assert.equal(missionKindOf({ kind: "nonsense" }), null);
});

/* ----------------------------------------------------------------- S444: the m key */

test("S444: sin misión, m crea una de comercio con el saldo configurado y la ruta del modelo", () => {
  const plan = missionKeyPlan({ key: "m", mission: null, gold: 20000, yards, markets, world: null });
  assert.equal(plan.action, MISSION_KEY.create);
  assert.equal(plan.kind, "trade");
  assert.equal(plan.budget, COMMERCE.missionBudget, "the budget is the configurable one, not the whole purse");
  assert.ok(plan.started, "and the model already made the mission");
  assert.equal(plan.started.gold, 20000 - COMMERCE.missionBudget, "the budget leaves the purse in the same step");
  assert.equal(plan.started.mission.budget, COMMERCE.missionBudget);
  assert.equal(plan.started.mission.mode, TRADE_MISSION.mode.free, "the route is the model's own (S390)");
});

test("S444: con una misión de comercio en vigor, m reanuda y no crea nada", () => {
  const plan = missionKeyPlan({ key: "m", mission: tradeMission(), gold: 20000, yards, markets });
  assert.equal(plan.action, MISSION_KEY.resume);
  assert.equal(plan.kind, "trade");
  assert.equal(plan.started, undefined, "resuming never starts a second mission");
});

test("S444: un saldo que no alcanza no crea nada, y lo dice con el motivo del modelo", () => {
  const poor = missionKeyPlan({ key: "m", mission: null, gold: 100, yards, markets });
  assert.equal(poor.action, MISSION_KEY.refuse);
  assert.equal(poor.reason, MISSION_KEY.reason.noBudget);
  const noRoute = missionKeyPlan({
    key: "m",
    mission: null,
    gold: 20000,
    yards: { owners: { "puerto-casa": "enemy", "cala-del-abismo": "enemy" } },
    markets,
  });
  assert.equal(noRoute.action, MISSION_KEY.refuse);
  assert.equal(noRoute.reason, MISSION_KEY.reason.noRoute);
});

/* ----------------------------------------------------------------- S445: the p key */

test("S445: sin misión y con caladero, p crea una de pesca en ese caladero", () => {
  const plan = missionKeyPlan({
    key: "p",
    mission: null,
    ground: { ok: true, reason: null, x: 10, y: 20, richness: 0.5 },
  });
  assert.equal(plan.action, MISSION_KEY.create);
  assert.equal(plan.kind, "fishing");
  assert.equal(plan.mission.kind, FISHING_MISSION.kind);
  assert.equal(plan.mission.phase, FISHING_MISSION.phase.toGround);
  assert.deepEqual(plan.mission.ground, { x: 10, y: 20 });
});

test("S445: si el casco no cabe en el bajío, p no crea nada y el motivo es del modelo", () => {
  const plan = missionKeyPlan({ key: "p", mission: null, ground: { ok: false, reason: "aground" } });
  assert.equal(plan.action, MISSION_KEY.refuse);
  assert.equal(plan.reason, "aground", "the refusal is the model's own code, not a second one");
});

test("S445: con una misión de pesca en vigor, p no crea nada", () => {
  const plan = missionKeyPlan({ key: "p", mission: fishingMission(), ground: { ok: true } });
  assert.equal(plan.action, MISSION_KEY.toggleFishing);
});

/* ------------------------------------------------------------- S447: one captain, one mission */

test("S447: con una misión de pesca en vigor, m se niega y no crea nada", () => {
  const plan = missionKeyPlan({ key: "m", mission: fishingMission(), gold: 20000, yards, markets });
  assert.equal(plan.action, MISSION_KEY.refuse);
  assert.equal(plan.reason, MISSION_KEY.reason.busy);
  assert.equal(plan.started, undefined);
});

test("S447: con una misión de comercio en vigor, p se niega y no crea nada", () => {
  const plan = missionKeyPlan({ key: "p", mission: tradeMission(), ground: { ok: true } });
  assert.equal(plan.action, MISSION_KEY.refuse);
  assert.equal(plan.reason, MISSION_KEY.reason.busy);
});

test("S447: un registro roto no bloquea: no es una misión", () => {
  const plan = missionKeyPlan({ key: "m", mission: { phase: "volando" }, gold: 20000, yards, markets });
  assert.equal(plan.action, MISSION_KEY.create, "a record that cannot be read is not an order in force");
});

/* ---------------------------------------------------------- the budget is one number */

test("S444: el saldo de la misión es el configurable, y su valor de fábrica no cambia la partida", () => {
  assert.ok(Number.isFinite(COMMERCE.missionBudget) && COMMERCE.missionBudget > 0);
  assert.equal(missionBudgetGold(), COMMERCE.missionBudget);
  // A broken value falls back to the shipped one instead of handing the model NaN.
  const shipped = COMMERCE.missionBudget;
  for (const broken of [undefined, null, NaN, "mucho", 0, -5]) {
    COMMERCE.missionBudget = broken;
    assert.equal(missionBudgetGold(), 5000, `budget ${String(broken)}`);
  }
  COMMERCE.missionBudget = shipped;
});

test("S444: el saldo es la mitad de una partida recién empezada, para que la tecla funcione de entrada", () => {
  // The shipped purse is 12000 (START.gold): a mission that could not be started on the first frame
  // of a voyage would make the key read as broken.
  assert.ok(COMMERCE.missionBudget < 12000, `the shipped budget is ${COMMERCE.missionBudget}`);
  assert.deepEqual(marketsOf({}), markets, "the market fixture is a market at rest");
});
