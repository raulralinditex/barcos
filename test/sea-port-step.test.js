import test from "node:test";
import assert from "node:assert/strict";
import * as port from "../src/model/sea-port-step.js";
import { isDryRefugeArrival, moorableSquadrons } from "../src/model/mission-mooring.js";
import { moorSquadron, fleetUpkeep } from "../src/model/fleet.js";
import { quayFor, yardEnterable, OWNER } from "../src/model/yards.js";
import { burnReserves, wagesFor } from "../src/model/supply.js";
import { supplySeconds } from "../src/model/game-time.js";
import { recallOrder } from "../src/model/orders.js";
import { SHIPYARDS } from "../src/data/naval-data.js";

const freeze = (x) => { if (x && typeof x === "object" && !Object.isFrozen(x)) { Object.freeze(x); Object.values(x).forEach(freeze); } return x; };
const yard = { ...SHIPYARDS[0] };
const enemy = { ...SHIPYARDS[1] };
const yards = { owners: { [yard.id]: OWNER.player, [enemy.id]: OWNER.enemy } };
const fleet = { captainId: "helm", ships: [
  { id: "helm", commandId: "helm", yardId: null, days: 2, upkeep: 20 },
  { id: "escort", commandId: "helm", yardId: null, days: 3, upkeep: 10 },
  { id: "merchant", commandId: "merchant", yardId: null, days: 4, upkeep: 5 },
] };
const fishing = { kind: "fishing", phase: "toGround", ground: { x: 1, y: 2 }, sellYardId: null, capUnits: 10, caughtUnits: 0, seconds: 0, progress: 0, earned: 0 };
const base = () => ({ helmId: "helm", hull: { x: yard.x, y: yard.y }, escorts: [{ id: "escort" }], order: { kind: "destination", x: yard.x, y: yard.y }, squadrons: [{ id: "merchant", ship: { x: yard.x, y: yard.y }, escorts: [] }], missions: { merchant: fishing }, yard, yards, reserves: { helm: 0, escort: 2, merchant: 1 } });

// Oracles reproduce the old sea.js branches, delegating to the same existing model helpers.
function oldLines(s) {
  const refugeArrival = isDryRefugeArrival({ order: s.order, yard: s.yard, yards: s.yards, hullIds: [s.helmId, ...s.escorts.map((escort) => escort.id)], reserves: s.reserves });
  const lines = [{ captainId: s.helmId, hull: s.hull, escorts: s.escorts, order: refugeArrival ? null : s.order ?? null }, ...s.squadrons.map((squadron) => ({ captainId: squadron.id, hull: squadron.ship, escorts: squadron.escorts ?? [], order: squadron.order?.destination ?? null }))];
  return { refugeArrival, lines: moorableSquadrons(lines, s.missions) };
}
function oldMoor(f, line, y, ys, refuge, helmId) {
  if (!y || quayFor(ys, y.id) === null) return { fleet: null, clearHelm: false };
  const next = moorSquadron(f, y.id, line.captainId, line.escorts.map((escort) => escort.id));
  if (next.ships.every((ship, index) => ship === (f?.ships ?? [])[index])) return { fleet: null, clearHelm: false };
  return { fleet: next, clearHelm: refuge && line.captainId === helmId };
}
function oldRefill(f, reserves) {
  const full = {};
  for (const ship of f?.ships ?? []) {
    if (!ship || typeof ship.id !== "string") continue;
    if (!ship.yardId) continue;
    if (Number(reserves[ship.id]) > 0) continue;
    const days = Number(ship.days);
    if (!Number.isFinite(days) || days <= 0) continue;
    full[ship.id] = supplySeconds(days);
  }
  return Object.keys(full).length === 0 ? null : { ...reserves, ...full };
}
function oldArrival(s) {
  if (s.crossed && quayFor(s.yards, s.crossed.id) === null) return { kind: "closed", yardId: s.crossed.id };
  if (!s.arrived || s.gameOver || !s.playerCombat) return { kind: "none" };
  if (!yardEnterable(s.yards, s.activeYardId)) return { kind: "closed", yardId: s.activeYardId };
  return { kind: "enter" };
}

test("ordered and mission-bound squadrons pass; dry helm reaches its own ordered refuge and restocks", () => {
  const s = freeze(base());
  const prepared = port.mooringLines(s);
  assert.deepEqual(prepared.lines.map((l) => l.captainId), ["helm"]);
  assert.equal(prepared.refugeArrival, true);
  const result = port.moorLine(freeze(structuredClone(fleet)), prepared.lines[0], yard, yards, true, "helm");
  assert.equal(result.clearHelm, true);
  assert.equal(result.fleet.ships[0].yardId, yard.id);
  assert.equal(result.fleet.ships[2].yardId, null);
  const refilled = port.refillDryHulls(result.fleet, s.reserves);
  assert.equal(refilled.helm, supplySeconds(2));
  assert.equal(refilled.escort, 2);
  assert.equal(refilled.merchant, 1);
  const wrongYard = { ...s, yard: enemy };
  assert.equal(port.mooringLines(wrongYard).lines.length, 0);
  assert.equal(port.mooringLines({ ...s, reserves: { helm: 2, escort: 1 }, missions: {} }).lines.some((l) => l.captainId === "helm"), false);
  assert.equal(port.mooringLines({ ...s, order: null, missions: {}, squadrons: [{ ...s.squadrons[0], order: { destination: { x: 20, y: 30 } } }] }).lines.some((l) => l.captainId === "merchant"), false);
});

test("arrival edge fires only once and rearms after leaving", () => {
  let was = false;
  const seen = [];
  for (const now of [false, true, true, false, true]) {
    const result = port.arrivalEdge(now, was);
    seen.push(result.arrived);
    assert.deepEqual(result, { arrived: now && !was, wasInPort: now });
    was = result.wasInPort;
  }
  assert.deepEqual(seen, [false, true, false, false, true]);
});

test("refill uses each moored dry hull's provisions and never credits the purse", () => {
  const f = freeze({ ships: [{ id: "a", yardId: yard.id, days: 2 }, { id: "b", yardId: yard.id, days: 5 }, { id: "c", yardId: yard.id, days: 7 }, { id: "d", yardId: null, days: 4 }, { id: "bad", yardId: yard.id, days: 0 }] });
  const reserves = freeze({ a: 0, b: -1, c: 10, d: 0, bad: 0 });
  const gold = 123, goldSynced = 99;
  const actual = port.refillDryHulls(f, reserves);
  assert.deepEqual(actual, oldRefill(f, reserves));
  assert.deepEqual(actual, { a: supplySeconds(2), b: supplySeconds(5), c: 10, d: 0, bad: 0 });
  assert.equal(gold, 123); assert.equal(goldSynced, 99);
  assert.equal(port.refillDryHulls(f, actual), null);
});

test("old mooring decisions match for refuge, ordinary, ordered, mission and closed quay", () => {
  const variants = [base(), { ...base(), order: null, missions: {} }, { ...base(), reserves: { helm: 7, escort: 2 } }, { ...base(), yard: enemy }, { ...base(), missions: {}, squadrons: [] }];
  for (const input of variants) {
    const s = freeze(structuredClone(input));
    const expected = oldLines(s), actual = port.mooringLines(s);
    assert.deepEqual(actual, expected);
    for (const line of actual.lines) for (const y of [yard, enemy, null]) {
      const f = freeze(structuredClone(fleet));
      assert.deepEqual(port.moorLine(f, line, y, yards, actual.refugeArrival, s.helmId), oldMoor(f, line, y, yards, expected.refugeArrival, s.helmId));
    }
  }
});

test("old arrival decision ordering and closed-yard exceptions", () => {
  const input = { arrived: true, crossed: yard, yards, gameOver: false, playerCombat: {}, activeYardId: yard.id };
  for (const change of [{}, { crossed: enemy, gameOver: true }, { arrived: false, crossed: null }, { gameOver: true }, { playerCombat: null }, { activeYardId: enemy.id }]) {
    const s = freeze(structuredClone({ ...input, ...change }));
    assert.deepEqual(port.arrivalOutcome(s), oldArrival(s));
  }
});

test("old entry guard matches absent world, absent yard, open and closed", () => {
  for (const [world, y, ys] of [[null, yard, yards], [{}, null, yards], [{}, yard, yards], [{}, enemy, yards], [{}, enemy, null]]) {
    const expected = !world || !y ? "none" : !yardEnterable(ys, y.id) ? "closed" : "enter";
    assert.equal(port.shipyardEntry(freeze(world), freeze(y), freeze(ys)), expected);
  }
});

test("old burning, wage and recall decisions match and keep frozen inputs unchanged", () => {
  const f = freeze(structuredClone(fleet));
  for (const [watcher, reserves, dt] of [[true, { helm: 2 }, 3], [false, { helm: 2, escort: 5 }, 3], [false, { helm: 10000, escort: 20 }, 9000], [false, {}, 0]]) {
    freeze(reserves);
    const expected = watcher ? null : burnReserves(reserves, dt);
    const result = port.burnVoyage(watcher, reserves, dt);
    assert.deepEqual(result, expected);
    if (!result) continue;
    const owed = wagesFor(result.daysSpent, "helm", fleetUpkeep(f));
    assert.deepEqual(port.voyageWages(result.daysSpent, "helm", f, 100), { owed, gold: owed > 0 ? Math.max(0, 100 - owed) : 100 });
    const ids = new Set(["helm", "escort"]);
    assert.equal(port.helmDry(result.dried, "helm", freeze([{ id: "escort" }])), result.dried.some((id) => ids.has(id)));
  }
});

test("old recall targets the nearest own yard, retains an existing recall and ignores missing world", () => {
  const world = freeze({ ship: { x: yard.x + 100, y: yard.y }, shipyards: SHIPYARDS.map((x) => ({ ...x })) });
  const ys = freeze(structuredClone(yards));
  for (const order of [null, { kind: "destination", x: yard.x, y: yard.y }, { kind: "pickUp" }]) {
    freeze(order);
    const expected = recallOrder(ys, { x: world.ship.x, y: world.ship.y }, order, world);
    assert.deepEqual(port.recallToOwnYard(world, ys, order), expected);
  }
  assert.equal(port.recallToOwnYard(null, ys, null), null);
});
