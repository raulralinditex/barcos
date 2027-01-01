import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { shipyardIn, withPlacedYards } from "../src/model/world.js";

/**
 * Browser smoke for S244: the shipyard defends herself and damages the ships attacking her.
 *
 * The report (verbatim): "el astillero deberia defenderse y producir daño a los barcos que le
 * atacan".
 *
 * She already fired — `updateFortCombat` volleys both beams at every hostile in range — but only
 * at `state.world.encounters`, the sails the sea puts there. A player bombarding her took no
 * return fire at all: her guns answered everybody except the ship attacking her. Two things had
 * to be true for the fix to mean anything, and both are measured here:
 *
 *   1. A captain in her reach takes damage from her, without firing a shot herself.
 *   2. The safe zone still holds (S66): the harbour is not a place anybody shoots into, the yard
 *      included — that rule exists so a captain who has not weighed anchor is not sunk on the quay.
 */

const buildHull = (name) => {
  const batteries = [];
  for (const side of ["babor", "estribor"]) {
    batteries.push({ pieceId: "minion", qty: 8, side, shotsPerPiece: 60, ammoId: "bala-hierro" });
  }
  return toRuntimeShip(
    buildShip({
      hullId: "galeon-pequeno", batteries,
      crew: { marino: 40, artillero: 20, soldado: 20 },
      days: 45, cargoKg: 2000, ballastKg: 2000, equipmentKg: 1000, reserveKg: 1000,
    }, 12000),
    { name },
  );
};

const captain = { ...buildHull("Golden Hind"), yardId: null };
const fleet = { v: 1, captainId: captain.id, ships: [captain] };
const YARD = "ensenada-abierta";
const placedWorld = withPlacedYards({ seed: 4242 });
const yard = shipyardIn(placedWorld, YARD);
const homeYard = shipyardIn(placedWorld, "puerto-casa");

/** The selected yard has a full battery and her garrison. */
const map = (fortYard) => ({
  owners: { "puerto-casa": fortYard === "puerto-casa" ? "enemy" : "player", [YARD]: "enemy" },
  forts: {
    [fortYard]: {
      condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
      crew: { marino: 0, artillero: 12, soldado: 200 },
      initialCrew: 212,
      status: "fighting",
    },
  },
});

/** The captain is under way and never fires a shot. */
const seaWorld = ({ x, y }, fortYard) => ({
  v: 1, seed: 4242, rngState: 4242, nextId: 900, gold: 0, timeS: 30,
  ship: { x, y, heading: -Math.PI / 2, currentSpeedKn: 0, speedKn: captain.speedKn },
  // A quiet sea isolates the fort: newly spawned garrison ships can otherwise sink the captain.
  garrisonSeeded: true, garrisonClock: { costera: 0, abierto: 0, abismo: 0 },
  escorts: [], encounters: [], yards: map(fortYard),
});

const BASE = process.env.BARCOS_BASE ?? "http://localhost:8765";
const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

/** Open the sea at the chosen point and read the captain's hull after `ms`, firing nothing. */
const standOff = async (point, ms = 12_000, fortYard = YARD) => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.addInitScript(([f, w]) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", f);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, victories: 0, world: JSON.stringify(w) }));
  }, [JSON.stringify(fleet), seaWorld(point, fortYard)]);
  await page.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
  await page.waitForTimeout(4000);
  // The yard may already have landed a volley during the boot, so the baseline is the hull the
  // fixture seeded, not whatever the live record reads by now.
  const before = 100;
  await page.waitForTimeout(ms);
  // A lost voyage is not saved, so the live HUD is authoritative even if the captain sinks.
  const after = await page.evaluate(() => {
    const text = document.querySelector("#hud-hull")?.textContent?.trim() ?? "";
    return { hull: text ? Number(text.replace(/[^0-9.]/g, "")) : null };
  });
  await page.close();
  return { before, ...after };
};

/* ------------------------------- 1. in her reach, and firing nothing: she takes the damage */

// 250 m from her: inside the 430 m of her heaviest piece, and outside the harbour's safe zone.
const near = await standOff({ x: yard.x + 250, y: yard.y });
check(
  Number.isFinite(near.hull),
  "S244: the fixture must read the captain back",
);
check(
  near.hull < near.before,
  `S244: a shipyard must damage a ship attacking her (hull ${near.before} -> ${near.hull})`,
);

/* ------------------------------------- 2. the harbour is still nobody's firing range (S66) */

// The same battery at the enemy-held home port is in range of the captain in the safe zone.
const home = await standOff({ x: homeYard.x + 210, y: homeYard.y }, 10_000, homeYard.id);
check(
  home.hull >= home.before,
  `S244: the safe zone must still hold (hull ${home.before} -> ${home.hull})`,
);

await browser.close();

const consoleErrors = errors.filter((text) => !text.includes("favicon.ico") && !text.includes("404 (Not Found)"));
check(consoleErrors.length === 0, `browser errors: ${consoleErrors.join(" | ")}`);

if (failures.length > 0) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`smoke-fort-defence: ok (she hits a ship in her reach: ${near.before} -> ${near.hull.toFixed(1)}; the safe zone still holds)`);
}
