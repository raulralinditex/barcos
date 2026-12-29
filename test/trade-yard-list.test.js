/**
 * S451-S453: a trade mission carries a LIST of shipyards, and the model chooses inside it.
 *
 * The player asked for it (verbatim): "en vez de tener dos opciones una automatica y otra manual de
 * donde comprar y donde vender, vamos a hacer que se pueda elegir una lista de astilleros y que
 * automaticamente en funcion de la ganancia elija automaticamente ir a un sitio u otro". And then
 * made the list one thing and not two (verbatim): "y que pueda comprar y vender en cualquier
 * estillero de esa lista".
 *
 * So the model is ONE flat list, never a buy subset and a sell subset, and never a pair kept
 * alongside it. `planTrade` looks at every ordered pair of marked yards and takes the one that pays
 * the most this round; a yard that was the destination in one round may be the origin in the next,
 * because the player marked a set of ports and not a direction.
 *
 * Pure: the sea moves the hulls, this file only says what the mission decides.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { normaliseMarkets } from "../src/model/commerce.js";
import {
  TRADE_MISSION,
  buyAtYard,
  normaliseMission,
  planTrade,
  sellAtYard,
  startMission,
} from "../src/model/trade-mission.js";

const OWNERS = {
  "puerto-casa": "player",
  "cala-del-abismo": "neutral",
  "caleta-de-sal": "player",
  "ensenada-abierta": "enemy",
};
const yards = { owners: OWNERS };
// A market at rest: every price is the zone's base, so these numbers are the rule's and not luck.
const markets = normaliseMarkets({});
const BUDGET = 200_000;

/** The two ports a plan works, as a set: a round always sails between two different yards. */
const portsOf = (plan) => [plan.buyYardId, plan.sellYardId];

/* ------------------------------------------------------------ S451: the list is the decision */

test("S451: la misión compra y vende dentro de los astilleros marcados, y en ninguno más", () => {
  const allowed = ["puerto-casa", "cala-del-abismo"];
  const plan = planTrade({ yards, markets, budget: BUDGET, allowedYards: allowed });
  assert.ok(plan, "two marked yards that trade with each other must give a route");
  for (const yardId of portsOf(plan)) {
    assert.ok(allowed.includes(yardId), `${yardId} is not marked, the list is ${JSON.stringify(allowed)}`);
  }
  assert.notEqual(plan.buyYardId, plan.sellYardId, "a voyage needs two different ports");
  assert.ok(plan.margin > 0);
});

test("S451: la lista recorta los astilleros del mapa, no los amplía", () => {
  // With every yard of the sea marked the model picks the best of the whole sea; with two marked it
  // must settle for the best of those two, even though another pair pays more.
  const wide = planTrade({ yards, markets, budget: BUDGET, allowedYards: [] });
  const narrow = planTrade({ yards, markets, budget: BUDGET, allowedYards: ["caleta-de-sal", "cala-del-abismo"] });
  assert.ok(wide && narrow);
  for (const yardId of portsOf(narrow)) assert.ok(["caleta-de-sal", "cala-del-abismo"].includes(yardId));
  assert.ok(narrow.margin <= wide.margin, "a shorter list cannot pay more than the whole sea");
});

test("S451: sin lista marcada la misión usa todos los astilleros comerciables", () => {
  // The empty list is today's free mode: own and neutral yards, never an enemy's.
  const none = planTrade({ yards, markets, budget: BUDGET, allowedYards: [] });
  const omitted = planTrade({ yards, markets, budget: BUDGET });
  assert.deepEqual(none, omitted, "no list and an empty list are the same decision");
  assert.ok(none, "a sea with tradeable yards always has a route for an empty list");
  for (const yardId of portsOf(none)) assert.notEqual(OWNERS[yardId], "enemy");
});

/* ---------------------------------- S452: any marked yard, as origin and as destination */

test("S452: el orden de la lista no decide qué puerto compra y cuál vende", () => {
  // The player ticks a SET of ports. If the list were read as "first is the origin, second is the
  // destination", reversing it would reverse the route — and a mission would be pinned to the order
  // she happened to tick them in, which is the fixed pair by another name.
  const forward = planTrade({ yards, markets, budget: BUDGET, allowedYards: ["puerto-casa", "cala-del-abismo"] });
  const backward = planTrade({ yards, markets, budget: BUDGET, allowedYards: ["cala-del-abismo", "puerto-casa"] });
  assert.ok(forward && backward);
  assert.equal(forward.buyYardId, backward.buyYardId, "the same ports pay the same, in either order");
  assert.equal(forward.sellYardId, backward.sellYardId);
  assert.equal(forward.commodityId, backward.commodityId);
  // And with a third marked port the model may choose either of them as the origin: nothing about
  // a marked yard says it may only be bought at or only sold at.
  const three = planTrade({ yards, markets, budget: BUDGET, allowedYards: ["puerto-casa", "cala-del-abismo", "caleta-de-sal"] });
  assert.ok(three);
  for (const yardId of portsOf(three)) assert.ok(["puerto-casa", "cala-del-abismo", "caleta-de-sal"].includes(yardId));
});

test("S452: un puerto que fue destino en una ronda puede ser origen en la siguiente", () => {
  // The whole round trip, with the market's own memory (S119) moving the prices: the first round
  // sells at B, and the next one BUYS at B because that is what pays now. A list that pinned a
  // direction would keep sailing the losing way.
  const allowed = ["puerto-casa", "cala-del-abismo"];
  let live = normaliseMarkets({});
  let mission = startMission({ gold: BUDGET * 2, budget: BUDGET, allowedYards: allowed }).mission;
  const rounds = [];
  for (let i = 0; i < 4; i += 1) {
    const plan = planTrade({ yards, markets: live, budget: mission.budget, allowedYards: mission.allowedYards });
    assert.ok(plan, `round ${i + 1}: two marked yards must keep paying`);
    const bought = buyAtYard({ mission: { ...mission, ...plan }, yardId: plan.buyYardId, markets: live, capacityKg: BUDGET });
    assert.ok(bought, `round ${i + 1}: she must be able to buy`);
    live = { ...live, [plan.buyYardId]: bought.memory };
    const sold = sellAtYard({ mission: bought.mission, yardId: plan.sellYardId, markets: live, returnToPurse: false });
    assert.ok(sold?.sold, `round ${i + 1}: she must be able to sell`);
    live = { ...live, [plan.sellYardId]: sold.memory };
    rounds.push({ buy: plan.buyYardId, sell: plan.sellYardId });
    mission = sold.mission;
  }
  const sellPorts = rounds.map((round) => round.sell);
  const buyPorts = rounds.map((round) => round.buy);
  const soldThenBought = sellPorts.some((yardId) => buyPorts.includes(yardId));
  assert.ok(
    soldThenBought,
    `a port sold at in one round must be buyable in another, the rounds were ${JSON.stringify(rounds)}`,
  );
  assert.deepEqual(mission.allowedYards, allowed, "and the list itself is never rewritten by the rounds");
});

test("S452: un astillero marcado no puede ser a la vez la compra y la venta", () => {
  for (const allowed of [["puerto-casa", "cala-del-abismo"], ["cala-del-abismo", "caleta-de-sal"], []]) {
    const plan = planTrade({ yards, markets, budget: BUDGET, allowedYards: allowed });
    if (!plan) continue;
    assert.notEqual(plan.buyYardId, plan.sellYardId, `the same port is not a voyage (${JSON.stringify(allowed)})`);
  }
});

/* -------------------------------------------------------- S452: the edge cases of the list */

test("S452: una lista de un solo astillero no tiene ruta", () => {
  for (const allowed of [["puerto-casa"], ["cala-del-abismo"]]) {
    assert.equal(
      planTrade({ yards, markets, budget: BUDGET, allowedYards: allowed }),
      null,
      `one marked yard is not a voyage, the list is ${JSON.stringify(allowed)}`,
    );
  }
});

test("S452: un astillero que no comercia no cuenta, aunque esté marcado", () => {
  // The enemy's port is never a candidate (S389): marking it does not open it, and a list that only
  // marks enemy ports has nothing to work with.
  assert.equal(planTrade({ yards, markets, budget: BUDGET, allowedYards: ["ensenada-abierta"] }), null);
  assert.equal(
    planTrade({ yards, markets, budget: BUDGET, allowedYards: ["puerto-casa", "ensenada-abierta"] }),
    null,
    "one usable yard and one enemy port is still one yard",
  );
  const plan = planTrade({ yards, markets, budget: BUDGET, allowedYards: ["puerto-casa", "cala-del-abismo", "ensenada-abierta"] });
  assert.ok(plan);
  for (const yardId of portsOf(plan)) assert.notEqual(OWNERS[yardId], "enemy");
});

test("S452: la lista se guarda entera, y un astillero que no existe se rechaza", () => {
  const started = startMission({ gold: 50_000, budget: 5_000, allowedYards: ["cala-del-abismo", "puerto-casa"] });
  assert.ok(started);
  assert.deepEqual(started.mission.allowedYards, ["cala-del-abismo", "puerto-casa"], "the player's order is kept");
  assert.equal(started.mission.buyYardId, null, "no port is chosen until the model plans the round");
  assert.equal(started.mission.sellYardId, null);
  assert.equal(startMission({ gold: 50_000, budget: 5_000, allowedYards: ["nave-fantasma"] }), null);
  // Marking the same yard twice is the player's slip, not a second port.
  const repeated = startMission({ gold: 50_000, budget: 5_000, allowedYards: ["puerto-casa", "puerto-casa"] });
  assert.deepEqual(repeated.mission.allowedYards, ["puerto-casa"]);
});

/* -------------------------------------------------- S453: the missions of an older save open */

const legacy = (fields) => ({ budget: 5_000, phase: TRADE_MISSION.phase.toBuy, manifest: [], cargoKg: 0, cost: 0, earned: 0, ...fields });

test("S453: una misión vieja en modo fijo se lee como la lista de su par", () => {
  const record = legacy({ mode: "fixed", buyYardId: "puerto-casa", sellYardId: "cala-del-abismo" });
  const clean = normaliseMission(record);
  assert.ok(clean, "an old fixed mission must open");
  assert.deepEqual(clean.allowedYards, ["puerto-casa", "cala-del-abismo"]);
  // And it is exactly what it was: a mission that may work those two ports, and no other.
  const plan = planTrade({ yards, markets, budget: BUDGET, allowedYards: clean.allowedYards });
  assert.ok(plan);
  for (const yardId of portsOf(plan)) assert.ok(["puerto-casa", "cala-del-abismo"].includes(yardId));
});

test("S453: una misión vieja en modo libre se lee como lista vacía, que es 'todos'", () => {
  const clean = normaliseMission(legacy({ mode: "free", buyYardId: null, sellYardId: null }));
  assert.ok(clean, "an old free mission must open");
  assert.deepEqual(clean.allowedYards, []);
  assert.deepEqual(
    planTrade({ yards, markets, budget: BUDGET, allowedYards: clean.allowedYards }),
    planTrade({ yards, markets, budget: BUDGET }),
    "an empty list is the free mode it was",
  );
});

test("S453: el campo nuevo es aditivo y manda sobre el viejo cuando están los dos", () => {
  // No destructive migration: the record keeps whatever it carried, and the list wins.
  const both = legacy({ mode: "fixed", buyYardId: "puerto-casa", sellYardId: "cala-del-abismo", allowedYards: ["caleta-de-sal", "cala-del-abismo"] });
  const clean = normaliseMission(both);
  assert.ok(clean);
  assert.deepEqual(clean.allowedYards, ["caleta-de-sal", "cala-del-abismo"], "the new field is the decision");
  // An old record is repaired into the new shape, never the other way round.
  const old = normaliseMission(legacy({ mode: "fixed", buyYardId: "puerto-casa", sellYardId: "cala-del-abismo" }));
  assert.ok(Array.isArray(old.allowedYards), "the list is always answered, even for a record that predates it");
});
