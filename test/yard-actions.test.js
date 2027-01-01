import test from "node:test";
import assert from "node:assert/strict";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { addCaptain, captains, captainShip, captainYardId, departYard, moorSquadron, reconcileCaptainPosition, shipsAtYard, withShipYard, yardSailingCaptain } from "../src/model/fleet.js";
import { buyCargo, marketBoardNow, sellCargo, shipHold, withHold, withStock } from "../src/model/commerce.js";
import { applyRefit, configFromShip } from "../src/model/refit.js";
import { lostHullIds, withoutLostHulls } from "../src/model/loss.js";
import { missionOf } from "../src/model/mission-store.js";
import { purchase, trade, refit, prepareRefit, selectRefit, selectSailingCaptain, departure, reconcileSaved, dropLost, moorSaved } from "../src/model/yard-actions.js";

const yardId = "puerto-casa";
const config = {
  hullId: "galeon-pequeno",
  batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
  crew: { marino: 34, artillero: 10, soldado: 26 }, days: 45, cargoKg: 0,
  ballastKg: 3000, equipmentKg: 2500, reserveKg: 1500,
};
const design = buildShip(config, 200000);
const runtime = (id, fields = {}) => ({ ...toRuntimeShip(design, { name: id }), id, commandId: id, yardId, ...fields });

// The pre-extraction launch arithmetic and commander choice, with the random runtime injected.
function oldPurchase(input, id) {
  const hull = { ...input.runtime, id, yardId: input.yardId };
  const previousCaptainId = input.fleet.captainId;
  let fleet = addCaptain(input.fleet, hull);
  const previous = fleet.ships.find((entry) => entry.id === previousCaptainId);
  if (previous?.sails === false && previous.yardId === null) fleet = withShipYard(fleet, previous.id, hull.yardId);
  return {
    fleet, gold: input.gold - input.ship.price.total,
    selectedCaptainId: captains(fleet).find((captain) => (captain.yardId ?? null) === (input.yardId ?? null))?.id ?? null,
    promoted: fleet.captainId === id && previousCaptainId !== id,
  };
}

test("purchase selects the local commander and preserves its input, like the inline launch", () => {
  for (const ships of [[runtime("local")], [runtime("away", { yardId: null })]]) {
    const input = { fleet: { v: 1, captainId: ships[0].id, ships }, ship: design, runtime: runtime("ignored"), gold: 200000, yardId, hullIds: [design.hull.id], refitId: null };
    const before = structuredClone(input);
    const result = purchase(input, "new-hull");
    const expected = oldPurchase(input, "new-hull");
    assert.equal(result.applied, true);
    for (const key of Object.keys(expected)) assert.deepEqual(result[key], expected[key], key);
    assert.deepEqual(input, before);
  }
});

test("quoted market purchase moves only the picked hold, purse and stock as before", () => {
  const fleet = { v: 1, captainId: "a", ships: [runtime("a"), runtime("b")] };
  const commodityId = "maderas";
  const quote = marketBoardNow(yardId, {}).find((row) => row.id === commodityId);
  const input = { side: "buy", fleet, refitId: "b", yardId, quote, gold: 10000, markets: {}, commodityId, units: 2 };
  const before = structuredClone(input);
  const ship = fleet.ships[1], hold = shipHold(ship);
  const old = buyCargo({ manifest: hold.manifest, capacityKg: ship.capacityKg, cargoKg: ship.cargoKg, gold: input.gold }, commodityId, 2, yardId, { unitPrice: quote.buy, availableStock: quote.stock });
  const result = trade(input);
  assert.equal(result.status, "traded");
  assert.deepEqual(result.fleet.ships, [fleet.ships[0], withHold(ship, old.hold)]);
  assert.equal(result.gold, old.gold);
  assert.deepEqual(result.markets[yardId], withStock(undefined, commodityId, -old.units));
  assert.equal(result.paid, old.paid);
  assert.deepEqual(input, before);
});

test("unaffordable purchase and trade leave all values unchanged", () => {
  const fleet = { v: 1, captainId: "a", ships: [runtime("a")] };
  const buying = { fleet, ship: design, runtime: runtime("new"), gold: 0, yardId, hullIds: [design.hull.id], refitId: null };
  const quote = marketBoardNow(yardId, {}).find((row) => row.id === "maderas");
  const market = { side: "buy", fleet, refitId: "a", yardId, quote, gold: 0, markets: {}, commodityId: "maderas", units: 1 };
  for (const [fn, input, args] of [[purchase, buying, ["new"]], [trade, market, []]]) {
    const before = structuredClone(input);
    const result = fn(input, ...args);
    assert.equal(result.applied ?? (result.status === "traded"), false);
    assert.deepEqual(input, before);
    assert.deepEqual(result.fleet, input.fleet);
    assert.equal(result.gold, input.gold);
    if (input.markets) assert.deepEqual(result.markets, input.markets);
  }
});

test("refit applies the existing quote's purse delta and leaves input untouched", () => {
  const ship = runtime("a");
  const fleet = { v: 1, captainId: ship.id, ships: [ship] };
  const draft = { ...configFromShip(ship), crew: { ...ship.crew, marino: ship.crew.marino + 2 } };
  const applied = applyRefit(ship, draft, 200000);
  assert.equal(applied.applied, true);
  const input = { fleet, targetId: ship.id, result: applied };
  const before = structuredClone(input);
  const result = refit(input);
  assert.equal(result.applied, true);
  assert.equal(result.gold, 200000 - applied.quote.net);
  assert.deepEqual(result.fleet.ships[0], applied.ship);
  assert.deepEqual(input, before);
});

test("sailing selection matches the inline moored and underway decisions", () => {
  for (const ownYard of [yardId, null]) for (const pickedId of [null, "local", "own", "missing"]) {
    const fleet = { v: 1, captainId: "own", ships: [runtime("own", { yardId: ownYard }), runtime("local")] };
    const input = { fleet, yardId, pickedId };
    const before = structuredClone(input);
    const underway = captainYardId(fleet) === null;
    const id = yardSailingCaptain(fleet, yardId, { underWay: underway, pickedId });
    const canSail = Boolean(captainShip(fleet)) && (underway || shipsAtYard(fleet, yardId).some((ship) => ship.id === id));
    assert.deepEqual(selectSailingCaptain(input), { id, underWay: underway, canSail });
    assert.deepEqual(input, before);
  }
});

test("selling uses the former per-unit curve and keeps the other hull untouched", () => {
  const commodityId = "maderas";
  const laden = withHold(runtime("b"), { manifest: [{ commodityId, units: 3 }] });
  const fleet = { v: 1, captainId: "a", ships: [runtime("a"), laden] };
  const markets = { [yardId]: withStock(undefined, commodityId, 5) };
  const quote = marketBoardNow(yardId, markets[yardId]).find((row) => row.id === commodityId);
  const input = { side: "sell", fleet, refitId: "b", yardId, quote, gold: 100, markets, commodityId };
  const before = structuredClone(input);
  const hold = shipHold(laden);
  const old = sellCargo({ manifest: hold.manifest, gold: input.gold }, commodityId, 3, yardId, { unitPrice: quote.sell, memory: markets[yardId] ?? {} });
  const result = trade(input);
  assert.equal(result.status, "traded");
  assert.deepEqual(result.fleet.ships, [fleet.ships[0], withHold(laden, old.hold)]);
  assert.equal(result.gold, old.gold);
  assert.equal(result.earned, old.earned);
  assert.deepEqual(result.markets[yardId], withStock(markets[yardId], commodityId, old.units));
  assert.deepEqual(input, before);
});

test("refit preparation uses the local target, name fallback and supply baseline", () => {
  const ship = runtime("a");
  const fleet = { v: 1, captainId: ship.id, ships: [ship] };
  const input = { fleet, yardId, refitId: "a", shipName: "  ", config: configFromShip(ship), refitSupplyDraft: { id: "a", startDays: 12, days: 12 } };
  const before = structuredClone(input);
  assert.deepEqual(prepareRefit(input), { target: ship, baseline: { ...ship, days: 12 }, name: ship.name, config: { ...input.config, name: ship.name } });
  assert.equal(prepareRefit({ ...input, yardId: "ensenada-abierta" }), null);
  assert.deepEqual(input, before);
});

test("refit selection keeps the original configuration and respects the live reserve", () => {
  const ship = runtime("a");
  const fleet = { v: 1, captainId: ship.id, ships: [ship] };
  const input = { fleet, yardId, ship, supplyDays: 12 };
  const before = structuredClone(input);
  assert.deepEqual(selectRefit(input), { config: { ...configFromShip(ship), days: 12 }, refitId: "a", supplyDraft: { id: "a", days: 12, startDays: 12 } });
  assert.equal(selectRefit({ ...input, yardId: "ensenada-abierta" }), null);
  assert.deepEqual(input, before);
});

test("departure matches the former moored, visit and empty branches", () => {
  const fleet = { v: 1, captainId: "a", ships: [runtime("a"), runtime("escort", { commandId: "a" })] };
  for (const [sailingId, underWay] of [["a", false], [null, true], [null, false]]) {
    const input = { fleet, yardId, sailingId, underWay };
    const before = structuredClone(input);
    const sailing = fleet.ships.find((ship) => ship.id === sailingId) ?? null;
    const here = Boolean(sailing) && (sailing.yardId ?? null) === (yardId ?? null);
    const old = here ? departYard(fleet, yardId, sailingId) : null;
    const expected = here ? { action: "depart", fleet: old.fleet ?? old, helm: old.departure?.captainId } : { action: underWay ? "return" : "empty" };
    assert.deepEqual(departure(input), expected);
    assert.deepEqual(input, before);
  }
});

test("saved losses, reconciliation and mission mooring retain the former rules", () => {
  const fleet = { v: 1, captainId: "a", ships: [runtime("a"), runtime("lost", { yardId: null, commandId: "a" }), runtime("safe")] };
  const combat = { escorts: { lost: { status: "sunk" }, safe: { status: "sunk" } } };
  const before = structuredClone({ fleet, combat });
  const gone = lostHullIds(combat).filter((id) => fleet.ships.find((ship) => ship.id === id)?.yardId === null);
  assert.deepEqual(dropLost({ fleet, combat }), withoutLostHulls(fleet, gone));
  const args = { fleet, position: { x: 90000, y: 90000 }, freshlyBought: null, yards: null, helmId: null };
  assert.deepEqual(reconcileSaved(args), reconcileCaptainPosition(fleet, args.position, { freshlyBought: null, yards: null, helmId: null }));
  for (const missions of [{}, { a: { kind: "fishing" } }]) {
    const captain = captainShip(fleet);
    const yard = captainYardId(fleet);
    const old = !captain || missionOf(missions, captain.id) || !yard ? fleet : moorSquadron(fleet, yard, captain.id);
    assert.deepEqual(moorSaved({ fleet, missions }), old);
  }
  assert.deepEqual({ fleet, combat }, before);
});
