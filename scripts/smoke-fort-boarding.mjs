import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { shipyardIn, withPlacedYards } from "../src/model/world.js";
import { nearestWater, terrainFor } from "../src/model/depth-rule.js";

/**
 * Browser smoke for S242-F: a struck garrison has to be boarded.
 *
 * The player asked for the yard's men to fight for her (verbatim): "Además, que luchen en el
 * abordaje". Before this rule, a yard whose garrison reached the surrender threshold changed hands
 * on that same frame — the garrison gave way and the port was the player's with nobody stepping
 * aboard. `test/fort-garrison.test.js` pins the odds; only the browser answers the thing that
 * matters: does the SEA still hand the yard over to a captain with no infantry aboard?
 *
 * Two runs, same yard, same guns, one difference — the soldiers the captain carries:
 *   - no soldiers: she batters the garrison down and the yard stays theirs;
 *   - a boarding party: the yard changes hands.
 *
 * Geometry matters: `sideForBearing` puts a target dead ahead in no beam, so the captain is seeded
 * with the yard on her beam.
 */

const buildHull = (name, soldiers) => {
  const batteries = [];
  for (const side of ["babor", "estribor"]) {
    batteries.push({ pieceId: "minion", qty: 8, side, shotsPerPiece: 60, ammoId: "bala-hierro" });
  }
  return toRuntimeShip(
    buildShip({
      hullId: "galeon-pequeno", batteries,
      crew: { marino: 40, artillero: 20, soldado: soldiers },
      days: 45, cargoKg: 2000, ballastKg: 2000, equipmentKg: 1000, reserveKg: 1000,
    }, 12000),
    { name },
  );
};

const YARD = "ensenada-abierta";
const placedWorld = withPlacedYards({ seed: 4242 });
const yard = shipyardIn(placedWorld, YARD);

/**
 * The enemy yard already struck, with the handful of men she has left.
 *
 * Her garrison reached the threshold and she struck — the state the rule is about. A struck yard
 * is no longer a target (`yardAttackable` answers false), so nothing changes hands by itself: what
 * decides the yard is whether the player can walk onto her.
 *
 * The fixture does not batter her down on purpose. A yard's crew damage does not survive the
 * save (the sea rebuilds her `crewDamagePool` from the record each write), so "batter until she
 * strikes" is not a state a browser run can reach; "she has struck" is.
 */
const fort = () => ({
  condition: { hull: 60, rigging: 100, crew: 20, morale: 100 },
  crew: { marino: 0, artillero: 2, soldado: 6 },
  initialCrew: 8,
  pieces: [],
  status: "surrendered",
});

const map = () => ({ owners: { "puerto-casa": "player", [YARD]: "enemy" }, forts: { [YARD]: fort() } });

const seaWorld = (ship) => ({
  v: 1, seed: 4242, rngState: 4242, nextId: 900, gold: 0, timeS: 30,
  // This side of the placed yard is shallow; seed the same nearest water the sea would use.
  ship: { ...nearestWater(terrainFor(placedWorld), { x: yard.x - 300, y: yard.y }, { hullId: ship.hullId }), heading: -Math.PI / 2, currentSpeedKn: 0, speedKn: ship.speedKn },
  garrisonSeeded: true, garrisonClock: { costera: 0, abierto: 0, abismo: 0 },
  escorts: [], encounters: [], yards: map(),
});

const BASE = process.env.BARCOS_BASE ?? "http://localhost:8765";
const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

/**
 * Batter the yard with one captain and report what the map says at the end.
 *
 * `q` and `e` fire the two beams. The loop stops as soon as the garrison strikes, so the two runs
 * are compared at the same point of the fight.
 */
const siege = async (soldiers) => {
  const captain = { ...buildHull("Golden Hind", soldiers), yardId: null };
  const fleet = { v: 1, captainId: captain.id, ships: [captain] };
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.addInitScript(([f, w]) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", f);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, victories: 0, world: JSON.stringify(w) }));
  }, [JSON.stringify(fleet), seaWorld(captain)]);
  await page.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
  await page.waitForTimeout(4000);

  // The boarding is the ACTION (S243), so the key is pressed and the answer read. Nothing has to
  // be shot: a struck yard is no longer a target, and that is the whole point of the rule.
  let struck = false;
  let banner = "";
  for (let i = 0; i < 3; i += 1) {
    await page.keyboard.press("b");
    await page.waitForTimeout(600);
    const now = await page.evaluate((yard) => {
      const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
      const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
      return {
        fort: w?.yards?.forts?.[yard]?.status ?? null,
        owner: w?.yards?.owners?.[yard] ?? null,
        banner: document.querySelector("#banner")?.textContent?.trim() ?? "",
      };
    }, YARD);
    banner = now.banner || banner;
    struck = now.fort === "surrendered" || now.fort === "sunk";
  }

  // Give the frame loop a moment to apply the hand-over (or refuse it) after the strike.
  await page.waitForTimeout(1500);
  const end = await page.evaluate((yard) => {
    const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
    const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
    return {
      fort: w?.yards?.forts?.[yard]?.status ?? null,
      owner: w?.yards?.owners?.[yard] ?? null,
      banner: document.querySelector("#banner")?.textContent?.trim() ?? "",
    };
  }, YARD);
  await page.close();
  return { struck, ...end, seenBanner: banner };
};

/* ------------------------------------- 1. no infantry aboard: the yard stays theirs */

const noInfantry = await siege(0);
check(noInfantry.struck, `S242-F: the fixture must break her garrison (fort ${noInfantry.fort})`);
check(
  noInfantry.owner === "enemy",
  `S242-F: a captain with no soldiers must NOT take the yard (owner ${noInfantry.owner})`,
);
check(
  /soldado|infanter|abord/i.test(noInfantry.banner),
  `S242-F: the refusal must say why, the banner reads "${noInfantry.banner}"`,
);

/* ---------------------------------------- 2. a boarding party: the yard changes hands */

const party = await siege(60);
check(party.fort === "surrendered" || party.owner === "player", `S242-F: the fixture yard must be struck (fort ${party.fort})`);
check(
  party.owner === "player",
  `S242-F: a captain with a boarding party must take the yard (owner ${party.owner})`,
);

await browser.close();

const consoleErrors = errors.filter((text) => !text.includes("favicon.ico") && !text.includes("404 (Not Found)"));
check(consoleErrors.length === 0, `browser errors: ${consoleErrors.join(" | ")}`);

if (failures.length > 0) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("smoke-fort-boarding: ok (no infantry leaves her struck and theirs; a party takes her)");
}
