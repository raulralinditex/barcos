import { buildShip, toRuntimeShip } from "../../src/model/shipyard.js";

/** A fresh captain and fleet for the sea-model tests. */
export function captainFixture() {
  const design = buildShip(
    {
      hullId: "galeon-pequeno",
      batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
      crew: { marino: 30, artillero: 6, soldado: 12 },
      days: 45,
      cargoKg: 0,
      ballastKg: 3_000,
      equipmentKg: 2_500,
      reserveKg: 1_500,
    },
    8_000,
  );
  const captain = { ...toRuntimeShip(design, { name: "Alfa" }), id: "capA", commandId: "capA", yardId: null };
  return { captain, fleet: { v: 1, captainId: "capA", ships: [captain] } };
}

/** A minimal fleet hull; callers supply the location and command they need. */
export const ship = (id, fields = {}) => ({ id, name: id, speedKn: 5, ...fields });
