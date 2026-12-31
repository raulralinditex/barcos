import { test } from "node:test";
import assert from "node:assert/strict";
import { parseLegacyShip, parseSavedGame, prepareSave } from "../src/model/sea-save.js";
import { carryPurse, creditPurse } from "../src/model/purse.js";
import { carryMarketMoves, normaliseMarkets, recoverMarkets } from "../src/model/commerce.js";
import { normaliseGold } from "../src/model/economy.js";
import { mergeSeaFleet, withLiveCondition } from "../src/model/fleet.js";
import { serializeMissions } from "../src/model/mission-store.js";
import { destinationOf } from "../src/model/orders.js";
import { serialiseCombatant, serializeWorld } from "../src/model/world.js";

const hull = (id, extra = {}) => ({ id, speedKn: 8, yardId: null, condition: { hull: 100 }, crewAlive: { marino: 10 }, ...extra });
const fleet = (...ships) => ({ ships, captainId: ships[0]?.id ?? null });
const fighter = (hullValue) => ({ condition: { hull: hullValue }, crew: { marino: 5 }, pieces: [{ pieceId: "gun", side: "port", ammoId: "ball", shotsLeft: 3, reloadTimer: 2 }] });
function liveFixture(combat = false) {
  const playerCombat = combat ? fighter(60) : null;
  return {
    gold: 125, goldSynced: 100, markets: {}, marketsSynced: {}, marketElapsedS: 0,
    fleet: fleet(hull("a")), runtimeShip: { id: "a" }, playerCombat,
    escorts: combat ? [{ id: "e", combat: fighter(70) }] : [],
    squadrons: combat ? [{ id: "b", escorts: [{ id: "c", combat: fighter(80) }] }] : [],
    captainCombat: new Map(combat ? [["b", fighter(90)]] : []),
    world: { seed: 1, rngState: 2, nextId: 3, timeS: 4, ship: { x: 1, y: 2 }, encounters: [] },
    goldEarned: 25, ui: { throttle: 0.5 }, activeOrder: null,
    missions: {}, fishingRecords: new Map([["a", { active: true, catchKg: 4 }]]),
    supplyByHull: { a: 42, b: 12 }, victories: 3,
    fortCombat: combat ? { condition: { hull: 40 }, crew: { marino: 2 }, status: "engaged", boughtGuns: 2.8,
      occupation: { condition: { hull: 50 }, crew: { marino: 1 }, initialCrew: 5, crewDamagePool: 0.25 } } : null,
  };
}

// The pre-extraction inline settlement, fleet merge and payload assembly are kept as an oracle.
function inlineOracle(state, stored, claims) {
  const game = stored.game;
  let gold = state.gold;
  let markets = state.markets;
  if (game) {
    gold = carryPurse(state, normaliseGold(game.gold)).gold;
    markets = carryMarketMoves(normaliseMarkets(game.markets), markets, state.marketsSynced);
  }
  markets = recoverMarkets(markets, state.marketElapsedS);
  const world = { ...state.world, gold: state.goldEarned, order: { throttle: state.ui.throttle, turn: 0,
    ...(state.activeOrder ? { destination: destinationOf(state.activeOrder) } : {}) } };
  const payload = {
    gold, markets, missions: serializeMissions(state.missions), fishingByCaptain: Object.fromEntries(state.fishingRecords),
    supplyLeftS: Number(state.supplyByHull[state.runtimeShip?.id]) || 0, supplyByHull: { ...state.supplyByHull },
    victories: state.victories,
    fort: state.fortCombat ? { condition: { ...state.fortCombat.condition }, crew: { ...state.fortCombat.crew },
      status: state.fortCombat.status, boughtGuns: Math.max(0, Math.floor(Number(state.fortCombat.boughtGuns) || 0)),
      occupation: state.fortCombat.occupation ? { condition: { ...state.fortCombat.occupation.condition },
        crew: { ...state.fortCombat.occupation.crew }, initialCrew: state.fortCombat.occupation.initialCrew,
        crewDamagePool: state.fortCombat.occupation.crewDamagePool } : undefined } : undefined,
    combat: state.playerCombat ? {
      escorts: Object.fromEntries(state.escorts.filter((escort) => escort.combat).map((escort) => [escort.id, serialiseCombatant(escort.combat)])),
      player: serialiseCombatant(state.playerCombat),
      squadrons: { escorts: Object.fromEntries(state.squadrons.flatMap((squadron) => (squadron.escorts ?? [])
        .filter((escort) => escort.combat).map((escort) => [escort.id, serialiseCombatant(escort.combat)]))),
        ...Object.fromEntries([...state.captainCombat.entries()].map(([id, combat]) => [id, serialiseCombatant(combat)])) },
    } : undefined,
    world: serializeWorld({ ...world, combat: { captainId: state.runtimeShip?.id ?? null, captain: state.playerCombat,
      escorts: Object.fromEntries(state.escorts.map((escort) => [escort.id, escort.combat])),
      captains: Object.fromEntries(state.captainCombat.entries()),
      squadronEscorts: Object.fromEntries(state.squadrons.flatMap((squadron) => (squadron.escorts ?? [])
        .filter((escort) => escort.combat).map((escort) => [escort.id, escort.combat]))) } }),
  };
  const liveFleet = withLiveCondition(state.fleet, [
    { id: state.runtimeShip?.id, combat: state.playerCombat },
    ...state.escorts.map((escort) => ({ id: escort.id, combat: escort.combat })),
    ...state.squadrons.flatMap((squadron) => [{ id: squadron.id, combat: state.captainCombat.get(squadron.id) },
      ...(squadron.escorts ?? []).map((escort) => ({ id: escort.id, combat: escort.combat }))]),
  ]);
  return { payload, fleet: mergeSeaFleet(stored.fleet, liveFleet, claims),
    settled: { gold, goldSynced: gold, markets, marketsSynced: markets, marketElapsedS: 0, world } };
}

test("failed game write and retry credit a fishing sale exactly once", () => {
  const state = liveFixture();
  Object.assign(state, creditPurse(state, 30));
  assert.equal(state.goldSynced, 100);
  let game = { gold: 100, markets: {} };
  const attempt = prepareSave(state, { game }, {});
  assert.equal(attempt.payload.gold, 155);
  // The write fails: neither the stored record nor the live baseline advances.
  assert.equal(state.goldSynced, 100);
  const retry = prepareSave(state, { game }, {});
  game = JSON.parse(JSON.stringify(retry.payload));
  Object.assign(state, retry.settled);
  assert.equal(game.gold, 155);
  assert.equal(prepareSave(state, { game }, {}).payload.gold, 155);
});

test("legacy and combat payload shapes match the inline oracle byte for byte", () => {
  for (const combat of [false, true]) {
    const state = liveFixture(combat);
    const stored = { game: { gold: 90, markets: {} }, fleet: fleet(hull("a")) };
    const claims = { removed: [], holdsChanged: [] };
    const actual = prepareSave(state, stored, claims);
    const expected = inlineOracle(state, stored, claims);
    assert.equal(JSON.stringify(actual.payload), JSON.stringify(expected.payload));
    assert.deepEqual(actual, expected);
    const encoded = JSON.parse(JSON.stringify(actual.payload));
    assert.deepEqual(Object.keys(encoded), combat
      ? ["gold", "markets", "missions", "fishingByCaptain", "supplyLeftS", "supplyByHull", "victories", "fort", "combat", "world"]
      : ["gold", "markets", "missions", "fishingByCaptain", "supplyLeftS", "supplyByHull", "victories", "world"]);
    assert.equal(encoded.supplyLeftS, 42);
    if (combat) {
      assert.deepEqual(Object.keys(encoded.combat), ["escorts", "player", "squadrons"]);
      assert.deepEqual(Object.keys(encoded.combat.squadrons), ["escorts", "b"]);
      assert.equal(encoded.fort.boughtGuns, 2);
      assert.deepEqual(Object.keys(JSON.parse(encoded.world).combat), ["a", "e", "b", "c"]);
    } else assert.equal(JSON.parse(encoded.world).combat, undefined);
  }
});

test("two yard purchases and a sea sale are all retained", () => {
  const state = liveFixture();
  const yardFleet = fleet(hull("a"), hull("purchased-1"), hull("purchased-2"));
  const stored = { game: { gold: 35, markets: {} }, fleet: yardFleet };
  const result = prepareSave(state, stored, { removed: [], holdsChanged: [] });
  assert.equal(result.payload.gold, 60);
  assert.deepEqual(result.fleet.ships.map((ship) => ship.id), ["a", "purchased-1", "purchased-2"]);
});

test("representative inputs match inline decisions without mutation", () => {
  for (const combat of [false, true]) for (const hasGame of [false, true]) {
    const state = liveFixture(combat);
    state.marketElapsedS = 100;
    state.marketsSynced = { "puerto-casa": { stock: { sal: 100 } } };
    state.markets = { "puerto-casa": { stock: { sal: 80 } } };
    state.activeOrder = { kind: "destination", x: 30, y: 40 };
    state.fleet.ships[0].manifest = [{ commodityId: "sal", units: 2, kg: 640 }];
    const stored = { game: hasGame ? { gold: 12, markets: { "puerto-casa": { stock: { sal: 70 } } } } : null, fleet: fleet(hull("a"), hull("lost")) };
    const claims = { removed: ["lost"], holdsChanged: ["a"] };
    const before = structuredClone({ state, stored, claims });
    assert.deepEqual(prepareSave(state, stored, claims), inlineOracle(state, stored, claims));
    assert.deepEqual({ state, stored, claims }, before);
  }
});

test("legacy ship and saved-game parsing retain the old fallbacks", () => {
  assert.equal(parseLegacyShip(null), null);
  assert.equal(parseLegacyShip('{"speedKn":"8"}'), null);
  assert.deepEqual(parseLegacyShip('{"id":"a","speedKn":8}'), { id: "a", speedKn: 8 });
  assert.throws(() => parseLegacyShip('{'));
  assert.equal(parseSavedGame('{'), null);
  assert.equal(parseSavedGame('{"world":{}}'), null);
  assert.deepEqual(parseSavedGame('{"gold":-4,"world":{}}'), { gold: 0, world: {} });
});
