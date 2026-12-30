/**
 * Code-review batch A: small defects found in the general review, each pinned through the public
 * functions the screens call.
 *
 *   - a retaken fort comes back with a real crew (it used to read `FORT.gunners`, which no longer
 *     exists, and answered `undefined` / `NaN`);
 *   - entering one yard spends only the arriving command's station, never another captain's;
 *   - casualties never remove more crew than the damage reported;
 *   - a broadside ammo switch counts every gun once, swivels included;
 *   - a trade order keeps its mooring radius through the handover and a save.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { enterYard } from "../src/model/fleet.js";
import {
  FORT,
  createFortCombatant,
  damageFort,
  damageOccupiedFort,
  fortCaptured,
  fortGunners,
  occupyFort,
} from "../src/model/fort.js";
import { COMBAT, applyDamage, createPlayerCombatant, setBroadsideAmmo } from "../src/model/combat.js";
import { destinationOf, tradeOrder } from "../src/model/orders.js";
import { pieceById } from "../src/data/naval-data.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createWorld, deserializeWorld, serializeWorld } from "../src/model/world.js";

/* ------------------------------------------------------------------ fort recovery */

test("review A: a retaken yard comes back with a crew that serves her guns", () => {
  const fort = createFortCombatant();
  damageFort(fort, { hull: 0, rigging: 0, crew: 100_000 });
  assert.equal(fortCaptured(fort), true);
  occupyFort(fort);
  damageOccupiedFort(fort, { hull: 0, rigging: 0, crew: 100_000 });

  assert.equal(fort.status, "fighting");
  assert.equal(fort.crew.artillero, fortGunners(), "the gunners are the ones her battery needs");
  assert.ok(Number.isFinite(fort.initialCrew) && fort.initialCrew > 0, `initialCrew ${fort.initialCrew}`);
  assert.equal(fort.initialCrew, fort.crew.artillero + FORT.soldiers);
});

/* ------------------------------------------------------------------ station of another captain */

test("review A: entering a yard spends only the arriving captain's station", () => {
  const yard = { id: "caleta-de-sal", x: 1624, y: -225, mooringM: 120 };
  const arriving = { id: "cap1", name: "Alfa", speedKn: 5, yardId: null, commandId: "cap1", stationYardId: "caleta-de-sal" };
  const other = { id: "cap2", name: "Bravo", speedKn: 5, yardId: null, commandId: "cap2", stationYardId: "puerto-lejano" };
  const fleet = { captainId: "cap1", ships: [arriving, other] };

  const entered = enterYard(fleet, "caleta-de-sal", "cap1", { at: { x: yard.x, y: yard.y }, yard });

  const alfa = entered.ships.find((ship) => ship.id === "cap1");
  const bravo = entered.ships.find((ship) => ship.id === "cap2");
  assert.equal(alfa.stationYardId, undefined, "her own station is spent: she is in port");
  assert.equal(bravo.stationYardId, "puerto-lejano", "another command keeps the anchor she sailed from");
});

/* ------------------------------------------------------------------ casualties */

test("review A: casualties never take more men than the damage reported", () => {
  const combatant = {
    crew: { marino: 50, artillero: 50, soldado: 0, remero: 0 },
    initialCrew: 100,
    condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
    crewDamagePool: 0,
    hullToughness: 1,
    status: "fighting",
    pieces: [],
  };
  const { casualties } = applyDamage(combatant, { hull: 0, rigging: 0, crew: 3 * COMBAT.casualtyPoints });
  const alive = Object.values(combatant.crew).reduce((sum, n) => sum + n, 0);

  assert.equal(casualties, 3);
  assert.equal(alive, 100 - casualties, "three casualties remove exactly three men");
});

/* ------------------------------------------------------------------ swivel ammunition */

const withSwivels = () =>
  createPlayerCombatant(
    toRuntimeShip(
      buildShip(
        {
          hullId: "galeon-pequeno",
          batteries: [
            { pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
            { pieceId: "minion", qty: 2, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
            { pieceId: "verso", qty: 2, side: "swivel", shotsPerPiece: 40, ammoId: "metralla" },
          ],
          crew: { marino: 34, artillero: 10, soldado: 26 },
          days: 45,
          cargoKg: 6000,
          ballastKg: 3000,
          equipmentKg: 2500,
          reserveKg: 1500,
        },
        12000,
      ),
      { name: "Golden Hind" },
    ),
  );

test("review A: a broadside ammo switch counts each swivel once", () => {
  const combatant = withSwivels();
  const cannotCarry = combatant.pieces.filter((p) => !pieceById(p.pieceId).ammo.includes("cadena")).length;
  assert.ok(cannotCarry > 0, "the fixture needs a gun that cannot take chain shot");

  const result = setBroadsideAmmo(combatant, "cadena");

  assert.equal(result.kept, cannotCarry, "every gun that keeps her round is counted once");
});

/* ------------------------------------------------------------------ trade order radius */

test("review A: the destination of a trade order keeps the yard's mooring radius", () => {
  const order = tradeOrder("caleta-de-sal", { x: 0, y: 0 });
  assert.ok(order && Number.isFinite(order.radiusM) && order.radiusM > 0);

  assert.equal(destinationOf(order).radiusM, order.radiusM);
});

test("review A: a saved trade destination keeps its mooring radius", () => {
  const order = tradeOrder("caleta-de-sal", { x: 0, y: 0 });
  let world = createWorld(31, { speedKn: 8 });
  world = { ...world, order: { throttle: 0, turn: 0, destination: destinationOf(order) } };

  const restored = deserializeWorld(serializeWorld(world));

  assert.equal(restored.order.destination.radiusM, order.radiusM);
});
