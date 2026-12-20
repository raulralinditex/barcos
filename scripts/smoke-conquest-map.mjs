import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { startingOwnership } from "../src/model/modes/conquest.js";
import { serializeWorld, withPlacedYards } from "../src/model/world.js";
import { SHIPYARDS } from "../src/data/naval-data.js";

/**
 * Browser smoke for S300: on a conquest sea only the yards of the map are in play.
 *
 * The catalogue grew past the map (S298), so a yard the map does not hold must not answer the
 * pointer, be picked as a destination or open a shop. What the player can observe from outside is
 * the cursor: over an anchor of the map it turns into a pointer, over a yard the map does not hold
 * it does not.
 *
 * The claims, through the screen:
 *   1. a yard OF the conquest map answers the pointer;
 *   2. a yard the map does NOT hold does not answer it;
 *   3. batalla por nivel keeps every yard answering, which is the mode it always was.
 *
 * Each case opens her OWN page. Reloading one page does not work: the sea saves on unload, and that
 * write lands on the very record the case injected.
 */

const design = buildShip(
  { hullId: "galeon-pequeno", batteries: [], crew: { marino: 25, artillero: 4, soldado: 6 }, days: 45 },
  12000,
);
if (!design?.feasible) throw new Error("smoke setup failed: the ship is not feasible");
const captain = { ...toRuntimeShip(design, { name: "Alfa" }), id: "smoke-captain", yardId: null };

/** The map of a fresh conquest: six yards, and the rest of the catalogue is off the water. */
const map = startingOwnership();
const onMap = Object.keys(map.owners);
const offMap = SHIPYARDS.map((yard) => yard.id).filter((id) => !onMap.includes(id));
if (offMap.length === 0) throw new Error("smoke setup failed: the catalogue has no yard past the map");

/**
 * The yards of the sea these cases open, by id (S348).
 *
 * `SHIPYARDS` is the authored catalogue and her coordinates predate the islands; where a yard stands
 * is the world's answer, and it is a function of the seed. These cases used to seed the captain on
 * the catalogue's coordinates, which is why they pointed at open water once the yards were placed on
 * their beaches.
 */
const PLACED = withPlacedYards({ seed: 7 });
const yardById = (id) => PLACED.shipyards.find((yard) => yard.id === id);
/** A yard of the map the player OWNS, so entering her is allowed and the cursor can say so. */
const mine = onMap.find((id) => map.owners[id] === "player");
const stranger = offMap[0];

/** The sea the screen reads, with the captain standing on `at` so the chart centres on her. */
function seaRecord(mode, at) {
  const world = {
    mode,
    seed: 7,
    rngState: 7,
    nextId: 900,
    gold: 0,
    timeS: 0,
    ship: { x: at.x, y: at.y, heading: 0, currentSpeedKn: 0, speedKn: design.speedKn, id: captain.id },
    escorts: [],
    activeId: captain.id,
    encounters: [],
    ...(mode === "conquista" ? { yards: map, conquestLevel: 1 } : {}),
    order: { throttle: 0, turn: 0 },
    squadrons: [],
  };
  return JSON.stringify({ gold: 4000, markets: {}, world: serializeWorld(world) });
}

const failures = [];
const errors = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

/**
 * The cursor the sea shows when the pointer is over `yard`.
 *
 * The chart keeps the captain in the middle of the canvas, so the case sails her TO the yard and
 * points at the centre: no zoom is guessed, and the pointer is on the yard by construction.
 */
async function cursorOverYard(browser, yard, mode, key) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await page.addInitScript(([captain, record, key]) => {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, captainId: captain.id, ships: [captain] }));
    localStorage.setItem("barcos:game:v1", record);
  }, [captain, seaRecord(mode, { x: yard.x, y: yard.y }), key]);
  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  const box = await page.locator("#sea-canvas").boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(200);
  const cursor = await page.$eval("#sea-canvas", (canvas) => canvas.style.cursor);
  await page.close();
  return cursor;
}

const browser = await chromium.launch();
try {
  const ownCursor = await cursorOverYard(browser, yardById(mine), "conquista", "own-seeded");
  check(ownCursor === "pointer", `S300: a yard of the map must answer the pointer, cursor reads "${ownCursor}"`);

  const strangerCursor = await cursorOverYard(browser, yardById(stranger), "conquista", "stranger-seeded");
  check(
    strangerCursor !== "pointer",
    `S300: a yard the map does not hold must not answer the pointer, cursor reads "${strangerCursor}"`,
  );

  // Every yard answers in this mode, including one the conquest map would not hold.
  const levelCursor = await cursorOverYard(browser, yardById(stranger), "batalla-por-nivel", "levels-seeded");
  check(levelCursor === "pointer", `S300: batalla por nivel keeps her yards, cursor reads "${levelCursor}"`);
} finally {
  await browser.close();
}

if (errors.length) {
  console.log("SMOKE FAILED: console errors");
  for (const error of errors) console.log(`  ${error}`);
  process.exitCode = 1;
}
if (failures.length) {
  console.log("SMOKE FAILED:");
  for (const failure of failures) console.log(`- ${failure}`);
  process.exitCode = 1;
} else if (!errors.length) {
  console.log("SMOKE OK: S300 only the yards of the conquest map are in play");
}
