import test from "node:test";
import assert from "node:assert/strict";
import { COMMODITIES, SHIPYARDS, pieceById } from "../src/data/naval-data.js";
import { COMBAT } from "../src/model/combat.js";
import { createFortCombatant, fortFire, occupierFire, fortReadyGuns, occupierReadyGuns } from "../src/model/fort.js";
import { fireOccupiersAtCaptain, tickFortCombat, stepHostileSails } from "../src/model/sea-combat.js";
import { createWorld, updateWorld, WORLD } from "../src/model/world.js";
import { recallOrder } from "../src/model/orders.js";
import { SETTINGS_FIELDS } from "../src/model/settings.js";
import { MARKET_MEMORY, stockFactor, buyPriceNow, sellPriceNow, priceStanding, sellStanding, tradedHere } from "../src/model/commerce.js";

const gun = () => createFortCombatant();
const enemy = (x, y) => ({ id: 901, type: "enemy", x, y, heading: 0, speedKn: 5, hullId: "zabra", engaged: true, combat: gun() });
const remote = (x, y, escorts = []) => ({ id: "remote", ship: { id: "remote", x, y, heading: 0, currentSpeedKn: 0, speedKn: 6 }, escorts, order: {} });
const held = () => { const f = gun(); f.status = "surrendered"; f.occupation = { condition: { hull: 100, crew: 100 }, crew: { artillero: 12, soldado: 40 }, initialCrew: 52, crewDamagePool: 0 }; return f; };
const sea = (encounters, squadrons = []) => ({ ...createWorld(11, { speedKn: 6 }), encounters, squadrons, gold: 0 });

test("S9 occupiers measure from the placed yard", () => {
  const result = fireOccupiersAtCaptain({ fort: held(), position: { x: 5000, y: 0 }, ship: { x: 5100, y: 0 }, combatant: gun(), rnd: () => 0, damageScale: 1 });
  assert.ok(result.events.length > 0);
});
test("S9 fort measures from the placed yard", () => {
  const result = tickFortCombat({ fort: gun(), position: { x: 5000, y: 0 }, enemies: [enemy(5100, 0)], rnd: () => 0 });
  assert.ok(result.events.length > 0);
  assert.equal(result.events[0].distance, 100);
});
test("S9 assault measures from the target yard", () => {
  const fort = gun();
  const result = stepHostileSails({ fort, encounters: [enemy(5100, 0)], yardTarget: { id: "fort", x: 5000, y: 0, combat: fort }, rnd: () => 0 });
  assert.equal(result.assaulted, true);
  assert.equal(result.firedAtYard, true);
});
test("S10 enemy-owned fort does not spend fire on enemy sails", () => {
  const fort = gun();
  const before = JSON.stringify(fort.pieces);
  const result = tickFortCombat({ fort, yards: { owners: { y: "enemy" } }, activeYardId: "y", ownerOf: (yards, id) => yards.owners[id], enemies: [enemy(100, 0)], rnd: () => 0 });
  assert.deepEqual(result.events, []);
  assert.equal(JSON.stringify(result.fort.pieces), before);
});
test("S11 other squadrons collect wreck gold and report the finder and hold", () => {
  const wreck = { id: 999, type: "wreck", x: 5000, y: 0, gold: 75, cargoKg: 20, manifest: [{ commodityId: "trigo", units: 2 }] };
  const before = sea([wreck], [remote(5000, 0)]);
  const after = updateWorld(before, {}, 0);
  assert.equal(after.gold, 75);
  assert.equal(after.collected, 1);
  assert.equal(after.encounters.some(e => e.id === 999), false);
  assert.deepEqual(after.salvaged[0], { encounterId: 999, hullId: "remote", isCaptain: false, manifest: wreck.manifest, cargoKg: 20 });
});
test("S11 remote pickup order advances through its original prizes", () => {
  const first = { id: 991, type: "treasure", x: 5000, y: 0, gold: 10 };
  const second = { id: 992, type: "treasure", x: 5500, y: 0, gold: 20 };
  const squadron = remote(5000, 0);
  squadron.order = { destination: { kind: "pickUp", targetId: 991, x: 5000, y: 0, remaining: 2, ids: [991, 992] } };
  const after = updateWorld(sea([first, second], [squadron]), {}, 0);
  assert.equal(after.squadrons[0].order.destination.targetId, 992);
  assert.equal(after.squadrons[0].order.destination.remaining, 1);
});
test("S12 distant helm does not end a fight beside a remote squadron", () => {
  const after = updateWorld(sea([enemy(5100, 0)], [remote(5000, 0)]), {}, 0);
  const sail = after.encounters.find(e => e.id === 901);
  assert.equal(sail.engaged, true);
  assert.ok(sail.combat);
});
test("S13 recall selects and targets the placed yards", () => {
  const placed = SHIPYARDS.map(y => ({ ...y }));
  Object.assign(placed.find(y => y.id === "puerto-casa"), { x: 6000, y: 0 });
  Object.assign(placed.find(y => y.id === "cala-del-abismo"), { x: 100, y: 0 });
  const yards = { owners: { "puerto-casa": "player", "cala-del-abismo": "player" } };
  const order = recallOrder(yards, { x: 0, y: 0 }, null, { shipyards: placed });
  assert.equal(order.yardId, "cala-del-abismo");
  assert.equal(order.x, 100);
  assert.equal(order.y, 0);
});
test("S14 existing controls do not change the no-despawn rule", () => {
  const far = { ...enemy(9000, 0), engaged: false, combat: undefined, drift: { heading: 0, speedKn: 1 } };
  const before = WORLD.despawnRadiusM;
  try { WORLD.despawnRadiusM = 500; assert.ok(updateWorld(sea([far]), {}, 0).encounters.some(e => e.id === 901)); WORLD.despawnRadiusM = 12000; assert.ok(updateWorld(sea([far]), {}, 0).encounters.some(e => e.id === 901)); } finally { WORLD.despawnRadiusM = before; }
  assert.equal(SETTINGS_FIELDS.filter(f => f.group === "world" && ["despawnRadiusM", "disengagedDespawnRadiusM"].includes(f.key)).length, 0);
});
test("S15 unused elasticity is not offered as tuning", () => {
  const had = Object.hasOwn(MARKET_MEMORY, "elasticity");
  const before = MARKET_MEMORY.elasticity;
  try { MARKET_MEMORY.elasticity = 0; const low = stockFactor(12); MARKET_MEMORY.elasticity = 100; assert.equal(stockFactor(12), low); } finally { if (had) MARKET_MEMORY.elasticity = before; else delete MARKET_MEMORY.elasticity; }
  assert.equal(Object.hasOwn(MARKET_MEMORY, "elasticity"), false);
});

test("preserve: default origins, player fort, active pickup, disengage and catalogue recall", () => {
  assert.ok(fireOccupiersAtCaptain({ fort: held(), ship: { x: 100, y: 0 }, combatant: gun(), rnd: () => 0, damageScale: 1 }).events.length);
  const result = tickFortCombat({ fort: gun(), yards: { owners: { y: "player" } }, activeYardId: "y", ownerOf: (yards, id) => yards.owners[id], enemies: [enemy(100, 0)], rnd: () => 0 });
  assert.ok(result.events.length);
  const base = sea([]);
  base.encounters = [{ id: 999, type: "treasure", x: base.ship.x, y: base.ship.y, gold: 42 }, enemy(9000, 0)];
  const after = updateWorld(base, {}, 0);
  assert.equal(after.gold, 42);
  assert.equal(after.encounters.find(e => e.id === 901).engaged, false);
  const order = recallOrder({ owners: { "puerto-casa": "player" } }, { x: 10, y: 0 });
  assert.equal(order.yardId, "puerto-casa");
  assert.equal(order.x, 0);
});

// Reference the pre-refactor public behavior, including gun mutation and random call order.
function oldVolley(fort, side, distance, rnd, ready) {
  const guns = ready(fort, side).filter(p => { const piece = pieceById(p.pieceId); return piece && piece.rangeM >= distance; });
  const volley = [];
  for (const p of guns) {
    const piece = pieceById(p.pieceId);
    p.reloadTimer = piece.reloadS / COMBAT.timeScale;
    p.shotsLeft -= 1;
    const x = distance / piece.rangeM;
    const chance = COMBAT.baseAccuracy * (1 - Math.pow(x, 1.6));
    volley.push({ pieceId: p.pieceId, side, ammoId: p.ammoId, hit: rnd() < chance, distanceM: distance });
  }
  return { fort, volley };
}
function oldStanding(commodityId, yardId, memories, sell) {
  const commodity = COMMODITIES.find(c => c.id === commodityId);
  if (!commodity || !SHIPYARDS.find(y => y.id === yardId)) return "even";
  const prices = [];
  for (const yard of SHIPYARDS) {
    if (!tradedHere(yard.id, commodity.id)) continue;
    prices.push({ id: yard.id, price: (sell ? sellPriceNow : buyPriceNow)(commodity.id, yard.id, memories?.[yard.id] ?? {}) });
  }
  const mine = prices.find(e => e.id === yardId);
  if (!mine) return "even";
  const lowest = Math.min(...prices.map(e => e.price));
  const highest = Math.max(...prices.map(e => e.price));
  if (lowest === highest) return "even";
  if (sell && mine.price === highest) return "best";
  if (sell && mine.price === lowest) return "worst";
  if (!sell && mine.price === lowest) return "cheaper";
  if (!sell && mine.price === highest) return "dearer";
  return "even";
}
test("S16 equivalence: standing and fort volleys retain exact results and mutations", () => {
  const memories = Object.fromEntries(SHIPYARDS.map((y, i) => [y.id, { stock: Object.fromEntries(COMMODITIES.map(c => [c.id, i % 2 ? 0 : 120])) }]));
  for (const c of [...COMMODITIES.map(c => c.id), "missing"]) for (const y of [...SHIPYARDS.map(y => y.id), "missing"]) for (const m of [undefined, memories]) {
    assert.equal(priceStanding(c, y, m), oldStanding(c, y, m, false));
    assert.equal(sellStanding(c, y, m), oldStanding(c, y, m, true));
  }
  for (const [factory, fn, ready] of [[gun, fortFire, fortReadyGuns], [held, occupierFire, occupierReadyGuns]]) for (const side of ["babor", "estribor", "none"]) for (const distance of [0, 100, 10000]) {
    const a = factory(); const b = structuredClone(a); let n = 0; let m = 0;
    const actual = fn(a, side, distance, () => ((n++ % 2) ? 0.99 : 0));
    const expected = oldVolley(b, side, distance, () => ((m++ % 2) ? 0.99 : 0), ready);
    assert.equal(JSON.stringify(actual), JSON.stringify(expected));
    assert.equal(n, m);
  }
});
