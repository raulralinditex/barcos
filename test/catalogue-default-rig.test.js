/**
 * A hull created in the catalogue gets a default rig.
 *
 * The decision: "Dar aparejo por defecto" — a hull built from the screen is a first
 * class record, so it carries the same `defaultLoadout` every shipped hull carries.
 * Without it the buy screen reads `hull.defaultLoadout.batteries` and throws on the
 * first click of the new hull's card.
 *
 * The rig cannot be invented: it has to be one the model already accepts for a hull
 * of that size, so it is taken from the shipped hull whose arqueo midpoint is the
 * closest, and it is a copy, never a shared reference.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { HULLS } from "../src/data/naval-data.js";
import { newHull } from "../src/model/catalogue.js";

const RIG_FIELDS = [
  "batteries",
  "crew",
  "days",
  "cargoKg",
  "ballastKg",
  "equipmentKg",
  "reserveKg",
];

const midpoint = (hull) => (Number(hull.arqueo[0]) + Number(hull.arqueo[1])) / 2;

test("S80: a new hull carries a complete default rig", () => {
  const hull = newHull({ name: "Bergantín de prueba", arqueo: [120, 140] });
  assert.ok(hull, "the hull should be usable");
  const rig = hull.defaultLoadout;
  assert.ok(rig && typeof rig === "object", "defaultLoadout is missing");
  assert.ok(Array.isArray(rig.batteries), "defaultLoadout.batteries is not an array");
  assert.ok(rig.batteries.length > 0, "defaultLoadout.batteries is empty");
  for (const field of RIG_FIELDS) {
    assert.ok(field in rig, `defaultLoadout.${field} is missing`);
  }
});

test("S80: the default rig is a copy, not a shipped reference", () => {
  const hull = newHull({ name: "Bergantín de prueba", arqueo: [120, 140] });
  const before = structuredClone(HULLS);
  hull.defaultLoadout.batteries.push({ pieceId: "falconete", qty: 99, side: "babor" });
  hull.defaultLoadout.batteries[0].qty = 999;
  hull.defaultLoadout.crew.marino = 999;
  hull.defaultLoadout.ballastKg = 1;
  assert.deepEqual(HULLS, before, "changing the new hull's rig changed the shipped HULLS");
});

test("S80: the rig comes from the shipped hull closest in arqueo midpoint", () => {
  // Midpoints: galeon-pequeno 125, barca-costera 27, patache 70, carabela-latina 75.
  const cases = [
    { arqueo: [120, 130], id: "galeon-pequeno" },
    { arqueo: [14, 40], id: "barca-costera" },
    { arqueo: [1000, 1000], id: "gran-galeon" },
  ];
  for (const { arqueo, id } of cases) {
    const hull = newHull({ name: `Casco ${id}`, arqueo });
    const shipped = HULLS.find((entry) => entry.id === id);
    assert.equal(midpoint(shipped), (arqueo[0] + arqueo[1]) / 2, `${id} is not the closest any more`);
    assert.deepEqual(hull.defaultLoadout, shipped.defaultLoadout, `expected the rig of ${id}`);
  }
});

test("S80: a tie in midpoint distance goes to the first shipped hull", () => {
  // 72.5 is equidistant from patache (70) and carabela-latina (75).
  const hull = newHull({ name: "Casco empatado", arqueo: [70, 75] });
  const first = HULLS[0];
  const second = HULLS[1];
  assert.equal(midpoint(first), 70);
  assert.equal(midpoint(second), 75);
  assert.deepEqual(hull.defaultLoadout, first.defaultLoadout, "a tie must go to the first hull in HULLS");
});

test("S80: an explicit defaultLoadout is kept untouched", () => {
  const explicit = {
    batteries: [{ pieceId: "falconete", qty: 1, side: "babor", shotsPerPiece: 5, ammoId: "bala-hierro" }],
    crew: { marino: 4, artillero: 1, soldado: 0 },
    days: 7,
    cargoKg: 11,
    ballastKg: 22,
    equipmentKg: 33,
    reserveKg: 44,
  };
  const hull = newHull({ name: "Casco a medida", arqueo: [120, 140], defaultLoadout: explicit });
  assert.deepEqual(hull.defaultLoadout, explicit);
  assert.equal(hull.defaultLoadout.days, 7, "the explicit rig must not be overwritten");
});
