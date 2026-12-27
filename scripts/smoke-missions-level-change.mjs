import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { startingOwnership, mapYards } from "../src/model/modes/conquest.js";
import { serializeWorld } from "../src/model/world.js";
import { TRADE_MISSION, startMission } from "../src/model/trade-mission.js";

/**
 * Browser smoke for S417: winning the level closes the trade missions and gives the budget back.
 *
 * The player reported it (verbatim): "cuando se consigue hundir todos los enemigos y se vuelve al
 * astillero, cambiando el mapa, todas las capitanas con misiones se cancelan y devuelven el dinero".
 * The missions of the finished voyage were being written into the record of the level just born.
 *
 * The player chose the outcome (verbatim of the option): "Terminan y devuelven dinero". So the smoke
 * measures, through the screen and the saves:
 *   1. a voyage opens with a live mission, and its budget is out of the purse;
 *   2. winning and pressing "Volver al astillero" leaves no mission behind;
 *   3. the budget comes back to the purse exactly once — not zero times, not twice.
 */

const design = buildShip(
  { hullId: "galeon-pequeno", batteries: [], crew: { marino: 25, artillero: 4, soldado: 6 }, days: 45 },
  12000,
);
if (!design?.feasible) throw new Error("smoke setup failed: the ship is not feasible");
const captain = { ...toRuntimeShip(design, { name: "Alfa" }), id: "smoke-captain", yardId: null };

const BUDGET = 5000;
const PURSE_BEFORE = 40000;

/** A map the player holds entirely, and a merchant working a mission. */
const mine = startingOwnership();
for (const yardId of mapYards()) mine.owners[yardId] = "player";

const started = startMission({ gold: PURSE_BEFORE, budget: BUDGET, mode: TRADE_MISSION.mode.free });
if (!started) throw new Error("smoke setup failed: the mission could not start");
const purseAfterMission = started.gold;

function record() {
  const world = {
    mode: "conquista",
    seed: 7,
    rngState: 7,
    nextId: 900,
    gold: 0,
    timeS: 0,
    ship: { x: 210, y: 70, heading: 0, currentSpeedKn: 0, speedKn: design.speedKn, id: captain.id },
    escorts: [],
    activeId: captain.id,
    encounters: [],
    yards: mine,
    order: { throttle: 0, turn: 0 },
    squadrons: [],
  };
  return JSON.stringify({
    gold: purseAfterMission,
    markets: {},
    missions: { [captain.id]: started.mission },
    world: serializeWorld(world),
  });
}

const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

  await page.addInitScript(([captain, sea]) => {
    if (sessionStorage.getItem("s417-seeded")) return;
    sessionStorage.setItem("s417-seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, captainId: captain.id, ships: [captain] }));
    localStorage.setItem("barcos:game:v1", sea);
  }, [captain, record()]);

  const gameRecord = () =>
    page.evaluate(() => {
      const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
      return { gold: game?.gold ?? null, missions: game?.missions ?? null };
    });

  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);

  /* ---------------------------------------- 1. the voyage opens with her mission */

  const opening = await gameRecord();
  check(
    Boolean(opening.missions?.[captain.id]),
    `S417: the voyage must open with the mission, the record says ${JSON.stringify(opening.missions)}`,
  );
  check(opening.gold === purseAfterMission, `S417: the budget must be out of the purse (${opening.gold} vs ${purseAfterMission})`);

  /* --------------------- 2 and 3. the victory closes it and gives the money back, once */

  // The map is already hers and the water is empty, so the victory card comes up on its own.
  await page.waitForFunction(
    () => !document.querySelector("#victory-overlay")?.classList.contains("is-hidden"),
    null,
    { timeout: 12000 },
  ).catch(() => failures.push("S417: the victory card must come up on a clean map"));
  await page.click("#victory-back");
  await page.waitForTimeout(2500);

  // The shipyard is open now; the sea save is the one the victory path wrote.
  const after = await page.evaluate(() => {
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    return { gold: game?.gold ?? null, missions: game?.missions ?? null };
  });
  check(
    !after.missions || Object.keys(after.missions).length === 0,
    `S417: no mission may survive the level change, the record says ${JSON.stringify(after.missions)}`,
  );
  check(
    after.gold === PURSE_BEFORE,
    `S417: the budget must come back exactly once (${after.gold} vs ${PURSE_BEFORE})`,
  );
} finally {
  await browser.close();
}

console.log(JSON.stringify({ purse: { before: PURSE_BEFORE, afterMission: purseAfterMission }, failures, errors }, null, 2));
if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-missions-level-change: all checks passed");
