import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { shipyardById } from "../src/data/naval-data.js";

/**
 * Browser smoke for S196 and S197: the hull does not leave the yard it was repaired in.
 *
 * The player reported it twice (verbatim): "estando en el astillero 'ensenada abierta' despues
 * de reparar el barco, este aparecio en otro astillero 'Puerto de casa'", and then "el mismo
 * barco, cuando le hago capitana, vuelvee al astillero origen".
 *
 * The two records that answer "where is she" are the fleet sheet and the sea save's position.
 * The sea's position is the fresher one while a voyage is on, so the shipyard used to write the
 * sheet alone and the stale position teleported her back on the next screen change. This smoke
 * measures, through the real UI and both real saves, that she is still at the visited yard after
 * a repair, after a promotion, and after a reload.
 */

const VISITED = "ensenada-abierta";
const visitedAt = shipyardById(VISITED);
const homeAt = shipyardById("puerto-casa");

const starter = () =>
  buildShip(
    {
      hullId: "galeon-pequeno",
      batteries: [
        { pieceId: "minion", qty: 3, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
        { pieceId: "minion", qty: 3, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
      ],
      crew: { marino: 34, artillero: 10, soldado: 26 },
      days: 45,
      cargoKg: 0,
      ballastKg: 3_000,
      equipmentKg: 2_500,
      reserveKg: 1_500,
    },
    8000,
  );

const built = starter();
if (!built?.feasible) {
  console.error("smoke setup failed: the starter ship no longer builds");
  process.exit(1);
}

// The fleet's captain is moored at the HOME port: that is where the sea save has her, and the
// two records agree. The damaged hull waits at the visited yard, which is where the player goes
// to look at her.
const captain = { ...toRuntimeShip(built, { name: "Santa Ana" }), id: "captain", yardId: "puerto-casa", commandId: "captain" };
const hurt = {
  ...toRuntimeShip(starter(), { name: "Numancia" }),
  id: "hurt",
  yardId: VISITED,
  commandId: "captain",
  sails: false,
  condition: { hull: 40, rigging: 45, crew: 50, morale: 60 },
  crewAlive: { marino: 20, artillero: 6, soldado: 18 },
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, locale: "es-AR" });

const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

await page.addInitScript(
  ([fleetJson, gameJson]) => {
    // The init script runs on every navigation, and this smoke reloads on purpose: seeding
    // again would overwrite what the promotion just wrote.
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.removeItem("barcos:current-ship:v1");
    localStorage.setItem("barcos:game:v1", gameJson);
  },
  [
    JSON.stringify({ v: 1, captainId: "captain", ships: [captain, hurt] }),
    // The sea save holds the FLEET CAPTAIN at the home port, which is where she is. The hull
    // the player repairs and then promotes is the one at the visited yard, and promoting her
    // makes her the fleet's captain: from that moment the sea's position claims her, and it
    // claimed her at the home port. That is the teleport the player reported.
    JSON.stringify({ gold: 50000, ship: { x: homeAt.x, y: homeAt.y, heading: 0 } }),
  ],
);

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const yardOf = (id) => page.evaluate((shipId) => {
  const fleet = JSON.parse(localStorage.getItem("barcos:fleet:v1"));
  return fleet.ships.find((ship) => ship.id === shipId)?.yardId ?? "missing";
}, id);

await page.goto(`http://localhost:8765/index.html#flota:${VISITED}`, { waitUntil: "networkidle" });
await page.waitForTimeout(600);

check(
  (await yardOf("captain")) === "puerto-casa",
  `S196: the fleet captain starts at the home port, her sheet says ${await yardOf("captain")}`,
);
check(
  (await yardOf("hurt")) === VISITED,
  `S196: the damaged hull starts at the visited yard, her sheet says ${await yardOf("hurt")}`,
);

// Pick the damaged hull in the visited yard and repair her from her own panel.
await page.click('.screen-tab[data-screen="flota"]');
const row = page.locator(`.fleet-item[data-ship-id="hurt"]`);
check((await row.count()) === 1, "S196: the damaged hull must be listed in the yard she is moored at");
if (await row.count()) {
  await row.click();
  await page.waitForTimeout(200);
  const repair = page.locator("#fleet-repair-btn");
  check(await repair.isEnabled(), "S196: a damaged hull in this yard must offer a repair");
  if (await repair.isEnabled()) {
    await repair.click();
    await page.waitForTimeout(500);
  }
}

// S196-A: the repair wrote the sheet, and the sea's position has to have moved with it.
check(
  (await yardOf("hurt")) === VISITED,
  `S196-A: the repaired hull must stay at the visited yard, her sheet says ${await yardOf("hurt")}`,
);
const repairedCondition = await page.evaluate(() => {
  const fleet = JSON.parse(localStorage.getItem("barcos:fleet:v1"));
  return fleet.ships.find((ship) => ship.id === "hurt")?.condition?.hull ?? null;
});
check(repairedCondition === 100, `S196-A: the hull must actually be repaired, her hull is ${repairedCondition}`);

// The same rule has to hold after the screens reconcile again, which is what every tab click does.
await page.click('.screen-tab[data-screen="mercado"]');
await page.waitForTimeout(300);
await page.click('.screen-tab[data-screen="flota"]');
await page.waitForTimeout(300);
check(
  (await yardOf("hurt")) === VISITED,
  `S196-A: a tab change must not move her, her sheet says ${await yardOf("hurt")}`,
);

// S197-A: promoting her to captain changes who commands and nothing about where she is.
const promote = page.locator(`[data-captain="hurt"]`);
if (await promote.count()) {
  await promote.click();
  await page.waitForTimeout(500);
  check(
    (await yardOf("hurt")) === VISITED,
    `S197-A: a promotion must not move her, her sheet says ${await yardOf("hurt")}`,
  );
} else {
  failures.push("S197-A: the promoted hull must offer a promotion control");
}

// S196-A: the two records have to agree. The sea save's position is what settles her mooring on
// the next screen change, so the shipyard moves it with the sheet; before, it was written alone
// and the stale position won.
const seaPosition = () => page.evaluate(() => {
  const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const world = game.world ? JSON.parse(game.world) : null;
  return (world?.ship ?? game.ship ?? null);
});
const promotedAt = await seaPosition();
check(
  promotedAt && Math.abs(promotedAt.x - visitedAt.x) < 1 && Math.abs(promotedAt.y - visitedAt.y) < 1,
  `S196-A: the sea's position must follow her to the visited yard, it is ${JSON.stringify(promotedAt)}`,
);

// And it survives a reload: both records are in agreement, so the boot cannot disagree.
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(700);
check(
  (await yardOf("hurt")) === VISITED,
  `S197-A: a reload must not move her either, her sheet says ${await yardOf("hurt")}`,
);
const reloadedAt = await seaPosition();
check(
  reloadedAt && Math.abs(reloadedAt.x - visitedAt.x) < 1 && Math.abs(reloadedAt.y - visitedAt.y) < 1,
  `S196-A: the reload must not move the sea's position either, it is ${JSON.stringify(reloadedAt)}`,
);

await page.screenshot({ path: "/tmp/repair-keeps-mooring.png" });

console.log(JSON.stringify({ errors, failures }, null, 2));
await browser.close();
if (failures.length > 0) process.exit(1);
console.log("SMOKE OK: repairing and promoting leave the hull at the yard she was repaired in");
