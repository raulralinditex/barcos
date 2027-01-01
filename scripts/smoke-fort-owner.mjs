import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { shipyardIn, withPlacedYards } from "../src/model/world.js";

/**
 * Browser smoke for S246: a yard of the player's does not fire at her own ships.
 *
 * The player reported (verbatim): "ahora cuando empiezo el juego y salgo al mar mi propio astillero
 * me dispara". A regression introduced by S244, which gave the yard her own defence: the new
 * `defendAgainstTheSquadrons` fired at every allied hull in range without asking whose the yard
 * was. A port she had just taken — or her own home port, once she owns a fort — shot her as she
 * left it.
 *
 * The measurement is a comparison, because that is what the bug was: the SAME yard, the SAME guns,
 * the SAME captain, and only the owner on the map changes. Her guns have a side, and the side is
 * the map's:
 *
 *   - owner `enemy`: her battery answers, and the captain in her ring takes damage;
 *   - owner `player`: her own guns do not fire at her, and the hull is untouched.
 *
 * A captain inside the yard's own ring is the case that broke, because that is where `activeYardId`
 * resolves to the yard she is moored at.
 */

const YARD = "ensenada-abierta";
const yard = shipyardIn(withPlacedYards({ seed: 4242 }), YARD);

const buildHull = () => {
  const batteries = [];
  for (const side of ["babor", "estribor"]) {
    batteries.push({ pieceId: "minion", qty: 8, side, shotsPerPiece: 60, ammoId: "bala-hierro" });
  }
  return toRuntimeShip(
    buildShip({
      hullId: "galeon-pequeno", batteries,
      crew: { marino: 40, artillero: 20, soldado: 60 },
      days: 45, cargoKg: 2000, ballastKg: 2000, equipmentKg: 1000, reserveKg: 1000,
    }, 12000),
    { name: "Golden Hind" },
  );
};

const captain = { ...buildHull(), yardId: null };
const fleet = { v: 1, captainId: captain.id, ships: [captain] };

/** The captain moored inside the yard's 140 m ring, which is what makes that yard the active one. */
const seaWorld = (owner) => ({
  v: 1, seed: 4242, rngState: 4242, nextId: 900, gold: 5000, timeS: 30,
  ship: { x: yard.x, y: yard.y + 100, heading: -Math.PI / 2, currentSpeedKn: 0, speedKn: captain.speedKn },
  // Exclude newly spawned garrison ships so only the yard can damage the captain.
  garrisonSeeded: true, garrisonClock: { costera: 0, abierto: 0, abismo: 0 },
  escorts: [], encounters: [],
  yards: {
    owners: { "puerto-casa": "player", [YARD]: owner, "cala-del-abismo": "enemy" },
    forts: {
      [YARD]: {
        condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
        crew: { marino: 0, artillero: 12, soldado: 200 },
        initialCrew: 212,
        status: "fighting",
      },
    },
  },
});

const BASE = process.env.BARCOS_BASE ?? "http://localhost:8765";
const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

/** Open the sea on that yard with that owner and read the captain's hull after `ms`. */
const standAtTheYard = async (owner, ms = 14_000) => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.addInitScript(([f, w]) => {
    if (localStorage.getItem("barcos:game:v1")) return;
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", f);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, victories: 0, world: JSON.stringify(w) }));
  }, [JSON.stringify(fleet), seaWorld(owner)]);
  await page.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
  await page.waitForTimeout(4000);
  await page.waitForTimeout(ms);
  // Read the HUD, not the save: `saveGame` refuses to write once the voyage is lost, so a captain
  // who sank keeps the old record and her `combat` reads undefined. The HUD is the live figure.
  const end = await page.evaluate(() => {
    const text = document.querySelector("#hud-hull")?.textContent?.trim() ?? "";
    const value = Number(String(text).replace(/[^0-9.]/g, ""));
    return { hull: Number.isFinite(value) ? value : null, hud: text };
  });
  await page.close();
  return end;
};

/* ------------------------------ her guns have a side: somebody else's yard answers */

const theirs = await standAtTheYard("enemy");
check(theirs.hull !== null, `S246: the fixture must read the captain back (HUD "${theirs.hud}")`);
check(
  theirs.hull < 100,
  `S246: a yard somebody else holds must still fire at the captain in her ring (hull ${theirs.hull})`,
);

/* ------------------------- her own yard does not shoot her, which is the reported bug */

const hers = await standAtTheYard("player");
check(
  hers.hull === 100,
  `S246: the player's own yard must NOT fire at her (hull ${hers.hull}, HUD "${hers.hud}")`,
);

await browser.close();

const consoleErrors = errors.filter((text) => !text.includes("favicon.ico") && !text.includes("404 (Not Found)"));
check(consoleErrors.length === 0, `browser errors: ${consoleErrors.join(" | ")}`);

if (failures.length > 0) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`smoke-fort-owner: ok (an enemy yard hits her: ${theirs.hull.toFixed(1)}; her own yard does not: ${hers.hull})`);
}
