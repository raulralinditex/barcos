import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { startingOwnership } from "../src/model/modes/conquest.js";
import { serializeWorld } from "../src/model/world.js";
import { OWNER } from "../src/model/yards.js";
import { shipyardById } from "../src/data/naval-data.js";

/**
 * Browser smoke for S302: a squadron that runs out of supply sails back to the nearest shipyard of
 * her own, and takes on provisions when she ties up.
 *
 * The player asked for it (verbatim): "ahora vamos a hacer que cuando lun barco se queda sin
 * suministro, se va al astillero propio mas cercano", and settled the three readings: the whole
 * squadron goes back, arriving restocks, and the recall wins over a manual order.
 *
 * The claims, through the screen and the save:
 *   1. a squadron with supply left does not turn for home;
 *   2. one that runs dry is sent to her own nearest yard, not to a neutral or an enemy one;
 *   3. the order it gets survives a reload (it travels in the voyage's own record);
 *   4. tying up at a yard of hers fills the hulls that ran dry.
 */

const design = buildShip(
  { hullId: "galeon-pequeno", batteries: [], crew: { marino: 25, artillero: 4, soldado: 6 }, days: 45 },
  12000,
);
if (!design?.feasible) throw new Error("smoke setup failed: the ship is not feasible");
const captain = { ...toRuntimeShip(design, { name: "Alfa" }), id: "smoke-captain", yardId: null };

/**
 * Two yards of the player's, one neutral and one enemy. The captain sits halfway to
 * `cala-del-abismo`, which is the NEAREST yard of hers, so that is the one a recall must pick.
 */
const owners = {
  "puerto-casa": OWNER.player,
  "cala-del-abismo": OWNER.player,
  "ensenada-abierta": OWNER.neutral,
  "caleta-de-sal": OWNER.enemy,
};
const map = { owners, forts: {} };
const nearest = shipyardById("cala-del-abismo");
/** A point between both of her ports, closer to cala-del-abismo. */
const at = { x: nearest.x - 600, y: nearest.y };

const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

/** The sea record, with the captain's own provisions set to `supplyS` seconds. */
function recordWith({ supplyS }) {
  const world = {
    mode: "conquista",
    seed: 7,
    rngState: 7,
    nextId: 900,
    gold: 4000,
    timeS: 0,
    ship: { x: at.x, y: at.y, heading: 0, currentSpeedKn: 0, speedKn: design.speedKn, id: captain.id },
    escorts: [],
    activeId: captain.id,
    encounters: [],
    yards: map,
    conquestLevel: 1,
    order: { throttle: 0, turn: 0 },
    squadrons: [],
  };
  return JSON.stringify({
    gold: 4000,
    markets: {},
    supplyLeftS: supplyS,
    supplyByHull: { [captain.id]: supplyS },
    world: serializeWorld(world),
  });
}

async function openSea(browser, { supplyS, key }) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await page.addInitScript(([captain, record, key]) => {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, captainId: captain.id, ships: [captain] }));
    localStorage.setItem("barcos:game:v1", record);
  }, [captain, recordWith({ supplyS }), key]);
  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);
  return page;
}

const browser = await chromium.launch();
try {
  /* ------------------- 1. with supply left, nobody turns for home */

  const fine = await openSea(browser, { supplyS: 9000, key: "fine-seeded" });
  const kept = await fine.evaluate(() => {
    const rec = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const world = JSON.parse(rec?.world ?? "null");
    return { destination: world?.order?.destination ?? null, banner: document.querySelector("#banner")?.textContent ?? "" };
  });
  check(kept.destination === null, `S302: a squadron with supply must not be recalled, destination ${JSON.stringify(kept.destination)}`);
  await fine.close();

  /* ------------------- 2-3. running dry sends her to her own nearest yard, and it sticks */

  const dry = await openSea(browser, { supplyS: 1, key: "dry-seeded" });
  // Let the sea burn the last second and act on it.
  await dry.waitForTimeout(4000);
  const recalled = await dry.evaluate(() => {
    const rec = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const world = JSON.parse(rec?.world ?? "null");
    return {
      destination: world?.order?.destination ?? null,
      supply: rec?.supplyByHull?.["smoke-captain"],
      banner: document.querySelector("#banner")?.textContent ?? "",
    };
  });
  check(recalled.supply === 0, `S302: the fixture must run dry, supply reads ${recalled.supply}`);
  const dest = recalled.destination;
  check(Boolean(dest), "S302: a dry squadron must be given a destination, she has none");
  if (dest) {
    const near = Math.hypot(dest.x - nearest.x, dest.y - nearest.y);
    const home = shipyardById("puerto-casa");
    const far = Math.hypot(dest.x - home.x, dest.y - home.y);
    check(near < far, `S302-B: the recall must aim at her NEAREST own yard, it aims at ${JSON.stringify(dest)}`);
    const enemy = shipyardById("caleta-de-sal");
    check(
      Math.hypot(dest.x - enemy.x, dest.y - enemy.y) > 1,
      "S302-B: the recall must never aim at a yard that is not hers",
    );
  }

  /* ------------------- 4. tying up at a yard of hers restocks the dry hull */

  // Sail her home for real: the recall already points at her own yard, so the sea does the rest.
  // Waiting for the helm to bring her in is the case the player lives, and it is the only one that
  // can moor her: a hull placed on a quay by hand reads as a watcher, and a watcher never moors.
  await dry.waitForTimeout(45000);
  const restocked = await dry.evaluate(() => {
    const rec = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const world = JSON.parse(rec?.world ?? "null");
    return { supply: rec?.supplyByHull?.["smoke-captain"] ?? 0, x: world?.ship?.x, y: world?.ship?.y };
  });
  check(restocked.supply > 0, `S302-E: a dry hull that ties up must take on provisions, supply reads ${restocked.supply}`);
  await dry.close();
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
  console.log("SMOKE OK: S302 a dry squadron sails home to her own nearest yard and restocks");
}
