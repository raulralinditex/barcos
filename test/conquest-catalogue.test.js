/**
 * S298-A/B: the catalogue grows by six shipyards, and the conquest map can grow with it.
 *
 * The player chose it (verbatim): "Ampliar el catálogo (Recomendada)". The six yards the level-1
 * map uses are already the whole catalogue, so new enemy ports need new harbours. They go AFTER
 * the six that exist, so the level-1 map does not move, and the last one of the catalogue stays
 * abyssal (`test/shipyard-zones.test.js`). Each new yard needs her own name in both languages, her
 * own position, her zone read from that position, and a market of her own that no other yard
 * repeats.
 *
 * S298-B: twelve is the ceiling. The map stops here; past this level only the sails and the loose
 * ships grow.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { COMMODITIES, SHIPYARDS, shipyardById } from "../src/data/naval-data.js";
import { zoneOfYard } from "../src/model/garrison.js";
import { conquestPlan } from "../src/model/modes/conquest.js";
import { WORLD, shipyardZone, zoneAtRadius } from "../src/model/world.js";
import { en, es } from "../src/i18n/index.js";

/** The six yards the level-1 conquest map ships, as they were: they may not move. */
const LEVEL_ONE = [
  { id: "puerto-casa", x: 0, y: 0 },
  { id: "ensenada-abierta", x: 2400, y: 0 },
  { id: "cala-del-abismo", x: 4600, y: 0 },
  { id: "caleta-de-sal", x: 700, y: 900 },
  { id: "rada-del-mediodia", x: -2200, y: 1400 },
  { id: "fondeadero-del-fin", x: 300, y: -3900 },
];

/** The six yards S298-A adds, in the order they must appear. */
const ADDED = [
  { id: "bahia-de-los-faros", zone: "costera", x: -800, y: -600, mooringM: 120 },
  { id: "rada-del-levante", zone: "abierto", x: 1600, y: -1800, mooringM: 130 },
  { id: "fondeadero-de-las-brumas", zone: "abismo", x: -3900, y: -1200, mooringM: 150 },
  { id: "caleta-del-sur", zone: "costera", x: -500, y: 950, mooringM: 120 },
  { id: "ensenada-del-oeste", zone: "abierto", x: -1700, y: -2300, mooringM: 130 },
  { id: "cala-profunda", zone: "abismo", x: 3000, y: 3000, mooringM: 160 },
];

const goodsOf = (yard) => COMMODITIES.filter((c) => yard.market?.[c.id]).map((c) => c.id);
const zoneOf = (yard) => shipyardZone(yard)?.id ?? null;
const addedYards = () => SHIPYARDS.slice(LEVEL_ONE.length);

/* ------------------------------------ S298-A: six new yards, appended, in this order */

test("S298-A: the catalogue holds twelve shipyards, the six new ones at the end", () => {
  assert.equal(SHIPYARDS.length, 12, `the catalogue must hold twelve yards, it holds ${SHIPYARDS.length}`);
  assert.deepEqual(
    SHIPYARDS.map((yard) => yard.id),
    [...LEVEL_ONE.map((yard) => yard.id), ...ADDED.map((yard) => yard.id)],
    "the new yards go after the six of the level-1 map, in the order the spec fixes",
  );
});

test("S298-A: the six yards of the level-1 map do not move", () => {
  for (const [index, expected] of LEVEL_ONE.entries()) {
    const yard = SHIPYARDS[index];
    assert.equal(yard.id, expected.id, `yard ${index} of the map must still be ${expected.id}`);
    assert.equal(yard.x, expected.x, `${expected.id} moved on x`);
    assert.equal(yard.y, expected.y, `${expected.id} moved on y`);
  }
  // And the home port is still the only home, so the voyage still starts where it did.
  const homes = SHIPYARDS.filter((yard) => yard.home);
  assert.equal(homes.length, 1);
  assert.equal(homes[0].id, "puerto-casa");
});

test("S298-A: every new yard has her own id, name, position and mooring", () => {
  const ids = SHIPYARDS.map((yard) => yard.id);
  assert.equal(new Set(ids).size, ids.length, `two yards share an id: ${ids.join(", ")}`);
  const positions = SHIPYARDS.map((yard) => `${yard.x},${yard.y}`);
  assert.equal(new Set(positions).size, positions.length, `two yards share a position: ${positions.join(" | ")}`);

  for (const expected of ADDED) {
    const yard = shipyardById(expected.id);
    assert.ok(yard, `${expected.id} is not in the catalogue`);
    assert.equal(yard.nameKey, `shipyard.${expected.id}`, `${expected.id} names herself`);
    assert.equal(yard.x, expected.x, `${expected.id} x`);
    assert.equal(yard.y, expected.y, `${expected.id} y`);
    assert.equal(yard.mooringM, expected.mooringM, `${expected.id} mooring`);
    assert.equal(yard.home, undefined, `${expected.id} must not be a second home port`);
    assert.equal(yard.zoneId, undefined, `${expected.id} must not declare her zone`);
  }
});

test("S298-A: the new yards name themselves, and no two names collide", () => {
  for (const expected of ADDED) {
    for (const catalogue of [es, en]) {
      const name = catalogue[`shipyard.${expected.id}`];
      assert.equal(typeof name, "string", `${expected.id} has no name`);
      assert.ok(name.trim().length > 0, `${expected.id} has an empty name`);
    }
  }
  for (const catalogue of [es, en]) {
    const names = SHIPYARDS.map((yard) => catalogue[yard.nameKey]);
    assert.equal(new Set(names).size, SHIPYARDS.length, `two yards share a name: ${names.join(" | ")}`);
  }
});

/* ------------------------------ S298-A: zone by distance, and the table agrees with it */

test("S298-A: every yard sits inside the world, in the water her position gives her", () => {
  for (const yard of SHIPYARDS) {
    const radius = Math.hypot(yard.x, yard.y);
    assert.ok(radius < WORLD.radiusM * 0.9, `${yard.id} sits outside the world (${Math.round(radius)} m)`);
    assert.ok(zoneAtRadius(radius), `${yard.id} stands in no zone`);
  }
  for (const expected of ADDED) {
    assert.equal(zoneOf(shipyardById(expected.id)), expected.zone, `${expected.id} is not ${expected.zone}`);
  }
});

test("S298-A: every yard of the catalogue has her row in ZONE_OF_YARD, and it is her zone", () => {
  // `zoneOfYard` is the table's only reader: a yard the table does not know answers null.
  for (const yard of SHIPYARDS) {
    assert.equal(
      zoneOfYard(yard.id)?.id,
      zoneOf(yard),
      `${yard.id} is in ${zoneOf(yard)} but the table says ${zoneOfYard(yard.id)?.id}`,
    );
  }
});

test("S298-A: the last yard of the catalogue is still abyssal", () => {
  const last = SHIPYARDS[SHIPYARDS.length - 1];
  assert.equal(zoneOf(last), "abismo", `the last yard (${last.id}) must be in the abyss`);
});

/* -------------------------------- S298-A: a market of her own, and no yard repeats it */

test("S298-A: every new yard trades seven to nine goods, and her list is hers alone", () => {
  for (const expected of ADDED) {
    const goods = goodsOf(shipyardById(expected.id));
    assert.ok(goods.length >= 7, `${expected.id} must trade at least seven goods, she trades ${goods.length}`);
    assert.ok(goods.length <= 9, `${expected.id} must not list the whole catalogue (${goods.length})`);
  }
  const lists = SHIPYARDS.map((yard) => goodsOf(yard).join(","));
  assert.equal(new Set(lists).size, SHIPYARDS.length, `two yards trade the same goods: ${lists.join(" | ")}`);
});

test("S298-A: a new yard pays less than she asks, and every good still has two harbours", () => {
  for (const expected of ADDED) {
    const yard = shipyardById(expected.id);
    for (const id of goodsOf(yard)) {
      const { buy, sell } = yard.market[id];
      assert.ok(buy >= 0.5 && buy <= 2.0, `${expected.id}/${id} buys at ${buy}, out of range`);
      assert.ok(sell > buy, `${expected.id}/${id} pays ${sell} for what she asks ${buy}`);
    }
  }
  for (const commodity of COMMODITIES) {
    const where = SHIPYARDS.filter((yard) => yard.market?.[commodity.id]);
    assert.ok(where.length >= 2, `${commodity.id} is traded in ${where.length} yard(s)`);
  }
});

/* -------------------------------------- S298-B: twelve is the ceiling of the map */

test("S298-B: the catalogue is the ceiling the map stops at", () => {
  // The plan caps her yards at the catalogue, so a level that asks for more cannot invent a port.
  assert.equal(addedYards().length, 6, "the map may grow by exactly six yards, no more");
  // With one new enemy yard per level, level 7 reaches the whole catalogue and level 8 cannot
  // grow any further: past the ceiling only the sails and the loose ships keep climbing.
  const ceiling = { levelYards: 1, levelShips: 1, levelCorsairs: 1 };
  assert.equal(conquestPlan(7, ceiling).yards, SHIPYARDS.length, "level 7 fills the catalogue");
  assert.equal(conquestPlan(8, ceiling).yards, SHIPYARDS.length, "level 8 cannot grow past it");
  assert.equal(conquestPlan(20, ceiling).yards, SHIPYARDS.length, "nor can any level after it");
  assert.ok(conquestPlan(20, ceiling).shipsPerYard > conquestPlan(8, ceiling).shipsPerYard, "the sails keep growing");
});
