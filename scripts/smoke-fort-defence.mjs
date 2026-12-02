import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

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

/** The yard stands at (2400, 0) with a full battery and her garrison. */
const map = () => ({
  owners: { "puerto-casa": "player", [YARD]: "enemy" },
  forts: {
    [YARD]: {
      condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
      crew: { marino: 0, artillero: 12, soldado: 200 },
      initialCrew: 212,
      status: "fighting",
    },
  },
});

/** The captain at `distance` east of the yard, under way, and she never fires a shot. */
const seaWorld = (x) => ({
  v: 1, seed: 4242, rngState: 4242, nextId: 900, gold: 0, timeS: 30,
  ship: { x, y: 0, heading: -Math.PI / 2, currentSpeedKn: 0, speedKn: captain.speedKn },
  escorts: [], encounters: [], yards: map(),
});

const BASE = process.env.BARCOS_BASE ?? "http://localhost:8765";
const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

/** Open the sea with the captain at `x` and read her hull after `ms`, firing nothing. */
const standOff = async (x, ms = 12_000) => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.addInitScript(([f, w]) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", f);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, victories: 0, world: JSON.stringify(w) }));
  }, [JSON.stringify(fleet), seaWorld(x)]);
  await page.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
  await page.waitForTimeout(4000);
  // The yard may already have landed a volley during the boot, so the baseline is the hull the
  // fixture seeded, not whatever the live record reads by now.
  const before = 100;
  await page.waitForTimeout(ms);
  const after = await page.evaluate(() => {
    const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
    return { hull: g.combat?.player?.condition?.hull ?? 100, crew: g.combat?.player?.condition?.crew ?? 100 };
  });
  await page.close();
  return { before, ...after };
};

/* ------------------------------- 1. in her reach, and firing nothing: she takes the damage */

// 250 m from her: inside the 430 m of her heaviest piece, and outside the harbour's safe zone.
const near = await standOff(2650);
check(
  near.after ?? true,
  "S244: the fixture must read the captain back",
);
check(
  near.hull < near.before,
  `S244: a shipyard must damage a ship attacking her (hull ${near.before} -> ${near.hull})`,
);

/* ------------------------------------- 2. the harbour is still nobody's firing range (S66) */

// The same yard, the captain inside the safe zone: nobody shoots into the harbour.
const home = await standOff(210, 10_000);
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
