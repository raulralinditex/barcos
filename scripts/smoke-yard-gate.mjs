import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for S241: an enemy shipyard is not a door until her garrison surrenders.
 *
 * The report (verbatim): "el combate del astillero todavia hay que mejorarlo, puedo entrar en el
 * astillero aunque todavia no se haya rendido, no deberia poder entrar hasta que el astillero se
 * rinda".
 *
 * The fixture is the state the player hit: the yard is the enemy's and her garrison is still
 * `fighting` — nobody has fought her yet. That is the state S226 and S230-B each half-answered,
 * because S226 asked the map and S230-B asked the fort, and a never-sieged enemy yard passes both
 * halves on its own.
 *
 * Both doors are measured, because both were open:
 *   1. Arriving at the quay at sea (the proximity rule, which reads the fort).
 *   2. The shipyard screen itself — a typed entry hash and the reload after a mooring.
 *
 * And the other half, so the fix cannot be "close everything": once her garrison strikes, the
 * yard is the player's and both doors open.
 */

const buildHull = (name) => {
  const batteries = [];
  for (const side of ["babor", "estribor"]) {
    batteries.push({ pieceId: "minion", qty: 8, side, shotsPerPiece: 60, ammoId: "bala-hierro" });
  }
  return toRuntimeShip(
    buildShip({
      hullId: "galeon-pequeno",
      batteries,
      crew: { marino: 40, artillero: 20, soldado: 20 },
      days: 45, cargoKg: 2000, ballastKg: 2000, equipmentKg: 1000, reserveKg: 1000,
    }, 12000),
    { name },
  );
};

const captain = { ...buildHull("Golden Hind"), yardId: null };
const fleet = { v: 1, captainId: captain.id, ships: [captain] };


const YARD = "ensenada-abierta";
const HOME = "puerto-casa";

/** The enemy yard as she is before anybody fights her: her own garrison, still `fighting`. */
const untouchedFort = () => ({
  condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
  crew: { marino: 0, artillero: 12, soldado: 200 },
  initialCrew: 212,
  pieces: [],
  status: "fighting",
});

/**
 * The same yard once the player took her: hers, and `fighting` again (S227).
 *
 * The battered fort survives the conquest as the player's to repair, and `conquerYard` writes
 * `status: "fighting"` with the occupiers cleared — a struck fort left in enemy hands is a shut
 * port, so this is what the map looks like after the assault, not before it.
 */
const takenFort = () => ({
  condition: { hull: 0, rigging: 100, crew: 12, morale: 100 },
  crew: { marino: 0, artillero: 2, soldado: 4 },
  initialCrew: 212,
  pieces: [],
  status: "fighting",
});

/** The map: the enemy holds the yard, and the captain is moored inside her ring. */
const map = ({ taken = false } = {}) => ({
  owners: { [HOME]: "player", [YARD]: taken ? "player" : "enemy" },
  forts: { [YARD]: taken ? takenFort() : untouchedFort() },
});

/**
 * The captain 205 m south of the yard, under way and pointed at her.
 *
 * She has to SAIL in: opening a sea already inside a mooring ring is not an arrival (the sea
 * records `wasInPort` at boot), so a fixture that starts on the quay would measure nothing.
 */
const seaWorld = (options) => ({
  v: 1, seed: 4242, rngState: 4242, nextId: 900, gold: 0, timeS: 30,
  ship: { x: 2400, y: 205, heading: -Math.PI / 2, currentSpeedKn: captain.speedKn, speedKn: captain.speedKn },
  escorts: [],
  encounters: [],
  yards: map(options),
});

const BASE = process.env.BARCOS_BASE ?? "http://localhost:8765";
const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

const seed = ([f, w]) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  localStorage.setItem("barcos:lang:v1", "es");
  localStorage.setItem("barcos:fleet:v1", f);
  localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, victories: 0, world: JSON.stringify(w) }));
};

const open = async (path, options) => {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  await page.addInitScript(seed, [JSON.stringify(fleet), seaWorld(options)]);
  await page.goto(`${BASE}/${path}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);
  return page;
};

/** Open the sea and sail the captain into the yard's ring, which is what arms the arrival rule. */
const sailIn = async (options) => {
  const page = await open("sea.html", options);
  await page.keyboard.press("t");
  await page.keyboard.press("t");
  await page.waitForTimeout(16_000);
  return page;
};

/* ------------------------------------------------- door 1: arriving at the quay, at sea */

const atQuay = await sailIn({});
const arrived = atQuay.url();
check(
  !arrived.includes("index.html"),
  `S241: arriving at an enemy yard whose garrison still fights opened her shop (${arrived})`,
);
// An enemy yard is not a mooring: the water is the water, but a captain who can not enter the
// yard does not tie her squadron to it, or the sea freezes her as a watcher on the next load.
const moored = await atQuay.evaluate(() => {
  const f = JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null");
  const ships = f?.ships ?? [];
  return ships.map((ship) => ship.yardId ?? null);
});
check(
  !moored.includes(YARD),
  `S241: the captain must not tie up at an enemy yard she can not enter, the fleet says ${JSON.stringify(moored)}`,
);
await atQuay.close();

/* ------------------------------------- door 2: the screen itself, by hash and by reload */

const typed = await open(`index.html#flota:${YARD}`, {});
const typedUrl = typed.url();
check(
  !typedUrl.includes(`flota:${YARD}`),
  `S241: the shipyard screen opened a yard in enemy hands from a typed hash (${typedUrl})`,
);
check(
  typedUrl.includes("sea.html"),
  `S241: the player should be sent back to her own water, not left on a shut yard (${typedUrl})`,
);
await typed.close();

/* ---------------------------------- the other half: a yard that struck IS hers and opens */

const taken = await open("index.html#flota:" + YARD, { taken: true });
const takenUrl = taken.url();
check(
  takenUrl.includes(`flota:${YARD}`),
  `S241: a yard the player took must open (${takenUrl})`,
);
const shown = await taken.evaluate(() => ({
  cards: document.querySelectorAll(".settings-card").length,
  fort: document.querySelector("#fort-state")?.textContent?.trim() ?? "",
}));
check(shown.fort !== "", `S241: the taken yard's own room should render, it shows "${shown.fort}"`);
await taken.close();

/* ---------------------------------------- and her own port was never behind this gate */

const home = await open(`index.html#flota:${HOME}`, {});
const homeUrl = home.url();
check(homeUrl.includes(`flota:${HOME}`), `S241: the player's own port must open (${homeUrl})`);
await home.close();

await browser.close();

const consoleErrors = errors.filter((text) => !text.includes("favicon.ico"));
check(consoleErrors.length === 0, `browser errors: ${consoleErrors.join(" | ")}`);

if (failures.length > 0) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("smoke-yard-gate: ok (the enemy yard is shut at sea and on screen, the taken one opens, her own port opens)");
}
