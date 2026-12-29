import test from "node:test";
import assert from "node:assert/strict";
import { SHIPYARDS } from "../src/data/naval-data.js";
import { normaliseMarkets } from "../src/model/commerce.js";
import {
  TRADE_MISSION,
  buyAtYard,
  cancelMission,
  normaliseMission,
  planTrade,
  sellAtYard,
  startMission,
  tradeableYardIds,
} from "../src/model/trade-mission.js";

/**
 * S388-S391: the trade mission of a squadron.
 *
 * The player's request (verbatim): "poder asignar a un barco la mision de comercio con un dinero
 * asignado y que este barco compre mercancia por ese valor en un astillaro mio o neutral y lo venda
 * en otro y asi sucesivamente". Her decisions: the route may be fixed or free ("las dos opciones"),
 * and the mission never sells at a loss ("No, espera a que haya margen").
 *
 * Pure: the sea screen moves the hulls and lays the cargo out; this file only says what the
 * mission does when a squadron is moored at a yard.
 */

const OWNERS = {
  "puerto-casa": "player",
  "ensenada-abierta": "enemy",
  "cala-del-abismo": "neutral",
  "caleta-de-sal": "player",
};
const yards = { owners: OWNERS };
// No saved memory is a market at rest: every price is the zone's base (S119).
const markets = normaliseMarkets({});
const ALL_ENEMY = { owners: Object.fromEntries(SHIPYARDS.map((yard) => [yard.id, "enemy"])) };

test("S388: el presupuesto sale de la bolsa, y uno que no alcanza se rechaza entero", () => {
  assert.equal(startMission({ gold: 1000, budget: 5000, mode: "free" }), null);
  assert.equal(startMission({ gold: 5000, budget: 0, mode: "free" }), null);
  assert.equal(startMission({ gold: 5000, budget: -100, mode: "free" }), null);

  const started = startMission({ gold: 5000, budget: 2000, mode: "free" });
  assert.ok(started);
  assert.equal(started.gold, 3000);
  assert.equal(started.mission.budget, 2000);
  assert.deepEqual(started.mission.manifest, []);
  assert.equal(started.mission.cargoKg, 0);
  assert.equal(started.mission.phase, TRADE_MISSION.phase.toBuy);
});

test("S388: cancelar devuelve a la bolsa el presupuesto y lo ganado", () => {
  const { mission } = startMission({ gold: 5000, budget: 2000, mode: "free" });
  assert.equal(cancelMission(mission).gold, 2000);
  assert.equal(cancelMission({ ...mission, budget: 2600 }).gold, 2600);
});

test("S390: en modo libre elige el par con mejor margen entre mis astilleros y los neutrales", () => {
  const plan = planTrade({ yards, markets, budget: 20000, mode: "free" });
  assert.ok(plan, "a sea with a player yard and a neutral one has a route");
  assert.notEqual(plan.buyYardId, plan.sellYardId);
  assert.ok(plan.margin > 0);
  for (const yardId of [plan.buyYardId, plan.sellYardId]) {
    assert.ok(tradeableYardIds(yards).includes(yardId));
    assert.notEqual(OWNERS[yardId], "enemy");
  }
});

test("S389: un astillero enemigo no es destino de comercio, ni libre ni fijo", () => {
  assert.equal(planTrade({ yards: ALL_ENEMY, markets, budget: 20000 }), null);
  assert.deepEqual(tradeableYardIds(ALL_ENEMY), []);
  // S451/S453: the old "fixed pair" is now a LIST of yards (S452), so the same case is a mission
  // marked at a player port and at the enemy's: the enemy one is not usable, one yard is left, and
  // one yard is not a voyage.
  assert.equal(
    planTrade({ yards, markets, budget: 20000, allowedYards: ["puerto-casa", "ensenada-abierta"] }),
    null,
    "ensenada-abierta is the enemy's",
  );
});

test("S389: comprar gasta del presupuesto, carga el manifiesto y pasa a vender", () => {
  const plan = planTrade({ yards, markets, budget: 20000, mode: "free" });
  const { mission } = startMission({ gold: 30000, budget: 20000, mode: "free" });
  const planned = { ...mission, ...plan };
  const bought = buyAtYard({ mission: planned, yardId: plan.buyYardId, markets, capacityKg: 200000 });
  assert.ok(bought);
  assert.ok(bought.units > 0);
  assert.equal(bought.mission.budget, 20000 - bought.paid);
  assert.equal(bought.mission.cost, bought.paid);
  assert.ok(bought.mission.cargoKg > 0);
  assert.equal(bought.mission.phase, TRADE_MISSION.phase.toSell);
  assert.equal(bought.mission.manifest[0].commodityId, plan.commodityId);
});

test("S387: no se compra lo que no entra en las bodegas de la escuadra", () => {
  const plan = planTrade({ yards, markets, budget: 20000, mode: "free" });
  const { mission } = startMission({ gold: 30000, budget: 20000, mode: "free" });
  const planned = { ...mission, ...plan };
  const refused = buyAtYard({ mission: planned, yardId: plan.buyYardId, markets, capacityKg: 1 });
  assert.equal(refused, null, "a hold of one kilo takes no load");
  const bought = buyAtYard({ mission: planned, yardId: plan.buyYardId, markets, capacityKg: 1000 });
  assert.ok(bought.units > 0, "and the same load fits when the squadron can carry it");
});

test("S391: sin margen no vende: se queda esperando", () => {
  const plan = planTrade({ yards, markets, budget: 20000, mode: "free" });
  const { mission } = startMission({ gold: 30000, budget: 20000, mode: "free" });
  const planned = { ...mission, ...plan };
  const bought = buyAtYard({ mission: planned, yardId: plan.buyYardId, markets, capacityKg: 200000 });
  // The same load, bought as if the market had charged ten times what it did on the way out.
  const dear = { ...bought.mission, cost: bought.paid * 10 };
  const held = sellAtYard({ mission: dear, yardId: plan.sellYardId, markets });
  assert.ok(held);
  assert.equal(held.sold, false);
  assert.equal(held.earned, 0);
  assert.equal(held.mission.phase, TRADE_MISSION.phase.waiting);
  assert.equal(held.mission.waitingReason, "no-margin");
  assert.deepEqual(held.mission.manifest, dear.manifest, "the cargo stays aboard");
  assert.equal(held.mission.budget, dear.budget, "and nothing is paid");
});

test("S391: cuando el mercado da margen, vende todo y vuelve a comprar", () => {
  const plan = planTrade({ yards, markets, budget: 20000, mode: "free" });
  const { mission } = startMission({ gold: 30000, budget: 20000, mode: "free" });
  const planned = { ...mission, ...plan };
  const bought = buyAtYard({ mission: planned, yardId: plan.buyYardId, markets, capacityKg: 200000 });
  // S414: with the switch OFF the mission keeps her own books, which is the behaviour this test
  // describes. With it ON (the shipped default) the same sale sends the margin to the common purse
  // instead, and that half is measured in `trade-income-purse.test.js`.
  const sold = sellAtYard({ mission: bought.mission, yardId: plan.sellYardId, markets, returnToPurse: false });
  assert.ok(sold);
  assert.equal(sold.sold, true);
  assert.ok(sold.earned > bought.paid, "the route pays more than it cost");
  assert.deepEqual(sold.mission.manifest, []);
  assert.equal(sold.mission.cargoKg, 0);
  assert.equal(sold.mission.cost, 0);
  assert.equal(sold.mission.phase, TRADE_MISSION.phase.toBuy);
  assert.equal(sold.mission.budget, bought.mission.budget + sold.earned);
  assert.equal(sold.mission.earned, sold.earned - bought.paid, "and the gain, not the takings, is on the books");
  // The default mode is the other half of the same rule, and it is what ships.
  const shipped = sellAtYard({ mission: bought.mission, yardId: plan.sellYardId, markets });
  assert.ok(shipped.toPurse > 0, "by default the margin goes back to the common purse (S414)");
  // S433: the mission does not keep the margin — but she does get her CAPITAL back, which is the
  // money the purchase took out of her purse. Without it she drains to zero in two rounds and can
  // never find a route again, which is the loop dying of an empty purse rather than of a bad sea.
  assert.equal(
    shipped.mission.budget,
    bought.mission.budget + bought.paid,
    "and the mission does not keep the margin, only the capital she spent to buy",
  );
});

test("S390/S451: la misión repite el viaje dentro de la lista marcada, no un par fijo", () => {
  // S451 replaces the old `fixed` pair: the player marks a LIST and the model chooses the pair in
  // it. What survives of the old rule is that the mission stays inside what the player marked.
  const allowedYards = ["puerto-casa", "cala-del-abismo"];
  const started = startMission({ gold: 30000, budget: 20000, allowedYards });
  assert.deepEqual(started.mission.allowedYards, allowedYards);
  const plan = planTrade({ yards, markets, budget: 20000, allowedYards: started.mission.allowedYards });
  assert.ok(plan);
  for (const yardId of [plan.buyYardId, plan.sellYardId]) assert.ok(allowedYards.includes(yardId));
  const bought = buyAtYard({ mission: { ...started.mission, ...plan }, yardId: plan.buyYardId, markets, capacityKg: 200000 });
  const sold = sellAtYard({ mission: bought.mission, yardId: plan.sellYardId, markets });
  assert.equal(sold.sold, true);
  // S452: the round's ports go with the round, and the list is what stays.
  assert.equal(sold.mission.buyYardId, null, "no port is pinned: the next round chooses inside the list");
  assert.equal(sold.mission.sellYardId, null);
  assert.deepEqual(sold.mission.allowedYards, allowedYards, "the player's list survives the round");
});

test("S390: en modo libre, la misión vuelve a elegir ruta después de vender", () => {
  const plan = planTrade({ yards, markets, budget: 20000, mode: "free" });
  const { mission } = startMission({ gold: 30000, budget: 20000, mode: "free" });
  const bought = buyAtYard({ mission: { ...mission, ...plan }, yardId: plan.buyYardId, markets, capacityKg: 200000 });
  const sold = sellAtYard({ mission: bought.mission, yardId: plan.sellYardId, markets });
  assert.equal(sold.mission.buyYardId, null, "no pair in force: the next port is chosen again");
  assert.equal(sold.mission.sellYardId, null);
});

test("S389: operar fuera del astillero de la fase no hace nada", () => {
  const plan = planTrade({ yards, markets, budget: 20000, mode: "free" });
  const { mission } = startMission({ gold: 30000, budget: 20000, mode: "free" });
  const planned = { ...mission, ...plan };
  assert.equal(buyAtYard({ mission: planned, yardId: plan.sellYardId, markets, capacityKg: 200000 }), null);
  assert.equal(sellAtYard({ mission: planned, yardId: plan.sellYardId, markets }), null);
});

test("S395: un registro de misión roto se descarta, y uno bueno se conserva", () => {
  assert.equal(normaliseMission(null), null);
  assert.equal(normaliseMission({ mode: "free", budget: "mucho", phase: "toBuy" }), null);
  assert.equal(normaliseMission({ mode: "free", budget: 0, phase: "toBuy" }), null);
  assert.equal(normaliseMission({ mode: "libre", budget: 100, phase: "toBuy" }), null);
  assert.equal(normaliseMission({ mode: "free", budget: 100, phase: "volando" }), null);
  assert.equal(normaliseMission({ mode: "fixed", budget: 100, phase: "toBuy", buyYardId: "nave-fantasma", sellYardId: "cala-del-abismo" }), null);

  const good = normaliseMission({
    mode: "free",
    budget: 100,
    phase: "toSell",
    buyYardId: "puerto-casa",
    sellYardId: "cala-del-abismo",
    commodityId: "sal",
    manifest: [{ commodityId: "sal", units: 4 }],
    cargoKg: 1000,
    cost: 60,
    earned: 20,
  });
  assert.ok(good);
  assert.equal(good.budget, 100);
  assert.equal(good.manifest.length, 1);
  assert.equal(good.cost, 60);
  assert.equal(good.earned, 20);
});
