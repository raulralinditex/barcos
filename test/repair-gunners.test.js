import test from "node:test";
import assert from "node:assert/strict";

import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { gunnersRequired } from "../src/model/gunnery.js";
import { crewHirePrice } from "../src/model/economy.js";
import { repairCost, repairShip } from "../src/model/repair.js";

/* Repair checks the gunners: a ship short of artilleros for her guns gets the missing ones, paid at the hire price. */

const BATTERIES = [
  { pieceId: "minion", qty: 3, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
  { pieceId: "minion", qty: 3, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
  { pieceId: "falcon", qty: 2, side: "babor", shotsPerPiece: 30, ammoId: "metralla" },
  { pieceId: "falcon", qty: 2, side: "estribor", shotsPerPiece: 30, ammoId: "metralla" },
];

function ship({ artilleros, damaged }) {
  const built = buildShip({
    hullId: "galeon-pequeno",
    batteries: BATTERIES,
    crew: { marino: 34, artillero: artilleros, soldado: 26 },
    days: 45, cargoKg: 6000, ballastKg: 3000, equipmentKg: 2500, reserveKg: 1500,
  }, 12000);
  const runtime = toRuntimeShip(built, { name: "Test" });
  const condition = damaged ? { ...runtime.condition, hull: 40 } : { ...runtime.condition, hull: 100, rigging: 100, crew: 100, morale: 100 };
  return { ...runtime, condition, crewAlive: { ...runtime.crew } };
}

const required = () => Math.ceil(gunnersRequired(BATTERIES));

test("gunners: a damaged ship short of artilleros gets the missing ones, paid at the hire price", () => {
  const short = ship({ artilleros: 0, damaged: true });
  const missing = required();
  const hire = crewHirePrice({ artillero: missing });
  const cost = repairCost(short);
  const result = repairShip(short, cost + 100);

  assert.equal(result.repaired, true);
  assert.equal(result.spent, cost);
  assert.equal(result.gold, 100);
  assert.ok(hire > 0);
  assert.equal(result.ship.crew.artillero, missing);
  assert.equal(result.ship.crewAlive.artillero, missing);
});

test("gunners: the quote is exactly what a short-gunner ship is charged", () => {
  const short = ship({ artilleros: 0, damaged: true });
  const quote = repairCost(short);
  assert.equal(repairShip(short, quote + 1).spent, quote);
});

test("gunners: a ship with enough artilleros pays only the repair", () => {
  const full = ship({ artilleros: required(), damaged: true });
  const cost = repairCost(full);
  const result = repairShip(full, cost + 5000);
  assert.equal(result.spent, cost);
  assert.equal(result.ship.crew.artillero, required());
});

test("gunners: a sound ship is not hired for, whatever her gunners", () => {
  const sound = ship({ artilleros: 0, damaged: false });
  assert.equal(repairCost(sound), 0);
  const result = repairShip(sound, 5000);
  assert.equal(result.reason, "no-damage");
  assert.equal(result.ship.crew.artillero ?? 0, 0);
});

test("gunners: a purse that cannot pay the hires too makes a partial repair and hires nobody", () => {
  const short = ship({ artilleros: 0, damaged: true });
  const total = repairCost(short);
  const result = repairShip(short, total - 1);
  assert.equal(result.partial, true);
  assert.equal(result.ship.crew.artillero ?? 0, 0);
});
