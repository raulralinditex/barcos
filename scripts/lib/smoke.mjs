import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../../src/model/shipyard.js";

/** Shared browser, checks and explicitly allowed console/page errors for a smoke. */
export async function launchSmoke({ allowErrors = [] } = {}) {
  const browser = await chromium.launch();
  const errors = [];
  const failures = [];
  const record = (message) => {
    if (!allowErrors.some((allowed) => allowed.test(message))) errors.push(message);
  };
  const attach = (page) => {
    page.on("console", (message) => { if (message.type() === "error") record(message.text()); });
    page.on("pageerror", (error) => record(`pageerror: ${error.message}`));
  };
  const check = (ok, message) => { if (!ok) failures.push(message); };
  return { browser, errors, failures, attach, check };
}

/** The armed galleon used by the fort smokes. */
export function fortShip() {
  return toRuntimeShip(buildShip({
    hullId: "galeon-pequeno",
    batteries: [
      { pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
      { pieceId: "minion", qty: 2, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
    ],
    crew: { marino: 34, artillero: 10, soldado: 26 },
    days: 45, cargoKg: 6000, ballastKg: 3000, equipmentKg: 2500, reserveKg: 1500,
  }, 12000), { name: "Golden Hind" });
}

export const fleetOf = (ship) => ({ v: 1, captainId: ship.id, ships: [ship] });
