import { chromium } from "playwright";
import { SHIPYARDS } from "../src/data/naval-data.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for S133 and S192: the title bar's shipyard selector and her editable name.
 *
 *   S133-A  the selector lists every yard of `SHIPYARDS`, and changing it shows THAT yard's
 *           market;
 *   S133-B  a name edited in the selector is stored per yard id and survives a reload;
 *   S192-A  a yard lists the hulls moored at her and no others: another yard's hull never
 *           shows, and the squadron at sea is in no yard at all;
 *   S192-B  a yard the captain is not moored at is no longer read-only: her market trades for
 *           the hulls tied up there;
 *   S192-E  there is no voyage button and no quote: to be in another yard you sail to her.
 *
 * Prices come from the model, never from a magic number.
 */

const build = (name, id) => ({
  ...toRuntimeShip(
    buildShip(
      {
        hullId: "galeon-pequeno",
        batteries: [
          { pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
          { pieceId: "minion", qty: 2, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
        ],
        crew: { marino: 34, artillero: 10, soldado: 26 },
        days: 45,
        cargoKg: 0,
        ballastKg: 3000,
        equipmentKg: 2500,
        reserveKg: 1500,
      },
      12000,
    ),
    { name },
  ),
  id,
  yardId: "puerto-casa",
});

const captain = build("Capitana", "captain");
// The second commander is tied up at the OTHER yard, which is what S192-A/C/D measure.
const spare = { ...build("Queda", "spare"), yardId: "cala-del-abismo", commandId: "spare" };
const fleet = { v: 1, captainId: captain.id, ships: [captain, spare] };
const GOLD = 50000;
const HOME = "puerto-casa";
const ABYSS = "cala-del-abismo";

const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: "es-AR" });
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

await page.addInitScript(
  ([fleetJson, gold]) => {
    // Seed only on the first load: a reload must keep the name and the arrival.
    if (localStorage.getItem("barcos:fleet:v1")) return;
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold, ship: { x: 0, y: 0, heading: 0 } }));
  },
  [JSON.stringify(fleet), GOLD],
);

await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
await page.waitForTimeout(400);

const options = () =>
  page.locator("#yard-select option").evaluateAll((list) => list.map((option) => ({ value: option.value, label: option.textContent })));
const savedFleet = () => page.evaluate(() => JSON.parse(localStorage.getItem("barcos:fleet:v1")));
const savedNames = () => page.evaluate(() => JSON.parse(localStorage.getItem("barcos:yard-names:v1") ?? "null"));

/* --------------------------------------------------- S133-A: every yard in the selector */

await page.click('.screen-tab[data-screen="mercado"]');
await page.waitForTimeout(300);
const listed = await options();
check(
  JSON.stringify(listed.map((entry) => entry.value)) === JSON.stringify(SHIPYARDS.map((yard) => yard.id)),
  `S133-A: the selector must list every yard, it lists ${JSON.stringify(listed)}`,
);
check(
  (await page.locator("#yard-select").inputValue()) === HOME,
  "S133-A: the yard the screen is showing must be the selected one",
);

/* ------------------------------------------- S133-A/C: a far yard is a read-only visit */

await page.selectOption("#yard-select", ABYSS);
await page.waitForTimeout(300);
check(
  /Cala del abismo/i.test(await page.locator("#market-yard").textContent()),
  "S133-A: switching the selector must show that yard's market",
);
const buyButtons = page.locator(".market-row .market-buy");
check((await buyButtons.count()) > 0, "S133-A: the visited yard must paint her board");
check(
  await page.locator("#yard-travel-btn").count() === 0,
  "S192-E: the voyage button must be gone from the title bar",
);
check(
  await page.locator("#yard-visit-note").count() === 0,
  "S192-B: the visit note must be gone, because a visit is no longer refused",
);
// S192-A: the yard on screen lists what is tied up at HER, not the fleet of another port.
const abyssFleet = await page.locator("#fleet-list .fleet-item").evaluateAll((rows) => rows.map((row) => row.dataset.shipId));
check(
  JSON.stringify(abyssFleet) === JSON.stringify(["spare"]),
  `S192-A: the visited yard must list only her own hull, it lists ${JSON.stringify(abyssFleet)}`,
);

/* ------------------------------------------- S133-B: the name is edited in the selector */

await page.click("#yard-rename-btn");
await page.waitForTimeout(150);
check(await page.locator("#yard-name-input").isVisible(), "S133-B: the pencil must open the inline rename");
await page.fill("#yard-name-input", "  Cala del Sur  ");
await page.press("#yard-name-input", "Enter");
await page.waitForTimeout(250);
check(
  (await savedNames())?.[ABYSS] === "Cala del Sur",
  `S133-B: the name must be stored trimmed per yard id, it is ${JSON.stringify(await savedNames())}`,
);
const renamed = await options();
check(
  renamed.find((entry) => entry.value === ABYSS)?.label === "Cala del Sur",
  `S133-B: the selector must read the new name, it reads ${JSON.stringify(renamed)}`,
);
const untouched = await savedNames();
check(!untouched?.[HOME], "S133-B: renaming one yard must not name another");

await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(400);
check(
  (await options()).find((entry) => entry.value === ABYSS)?.label === "Cala del Sur",
  "S133-B: the name must survive a reload",
);
// An empty name brings the shipped one back.
await page.selectOption("#yard-select", ABYSS);
await page.waitForTimeout(250);
await page.click("#yard-rename-btn");
await page.fill("#yard-name-input", "   ");
await page.press("#yard-name-input", "Enter");
await page.waitForTimeout(250);
check(
  !(await savedNames())?.[ABYSS],
  "S133-B: a whitespace name must fall back to the shipped one",
);
check(
  (await options()).find((entry) => entry.value === ABYSS)?.label === "Cala del abismo",
  "S133-B: the shipped name must come back",
);

/* ------------------------- S192-B: a yard she is not moored at still trades for her hulls */

// The captain sits at HOME and a spare hull sits at ABYSS. S192-B: the yard on screen trades
// for the hulls tied up at HER, so the spare's hold is the one the market reads, and the
// buttons are open because she is there.
await page.selectOption("#yard-select", ABYSS);
await page.waitForTimeout(300);
const spareListed = await page.locator("#fleet-list .fleet-item").evaluateAll((rows) => rows.map((row) => row.dataset.shipId));
check(
  JSON.stringify(spareListed) === JSON.stringify(["spare"]),
  `S192-A: the visited yard must list only her own hull, it lists ${JSON.stringify(spareListed)}`,
);
check(
  !(await page.locator(".market-row .market-buy").first().isDisabled()),
  "S192-B: a visited yard must trade for the hull tied up there",
);

/* ------------------------------ S192-A: another yard's hull never shows in this one */

await page.selectOption("#yard-select", HOME);
await page.waitForTimeout(300);
const homeListed = await page.locator("#fleet-list .fleet-item").evaluateAll((rows) => rows.map((row) => row.dataset.shipId));
check(
  JSON.stringify(homeListed) === JSON.stringify(["captain"]),
  `S192-A: a yard must list only her own hulls, it lists ${JSON.stringify(homeListed)}`,
);

/* ------------------------------- S192-C: the yard on screen sails the commander moored there */

await page.selectOption("#yard-select", ABYSS);
await page.waitForTimeout(300);
// Sailing is a fleet action: explicitly pick the local commander, not the market's hull.
await page.click('.screen-tab[data-screen="flota"]');
await page.locator('.fleet-item[data-ship-id="spare"] [data-refit]').click();
check(
  await page.locator("#set-sail-btn").isEnabled(),
  "S192-C: the picked commander at this yard must be able to put to sea",
);
await page.click("#set-sail-btn");
await page.waitForTimeout(700);
const sailed = await savedFleet();
check(
  sailed.ships.find((ship) => ship.id === "spare")?.yardId === null,
  `S192-C: the commander of the visited yard must sail, her yard is ${JSON.stringify(sailed.ships.find((ship) => ship.id === "spare")?.yardId)}`,
);
check(
  sailed.ships.find((ship) => ship.id === "captain")?.yardId === HOME,
  "S192-D: the other commander must stay tied up at her own yard",
);

check(errors.length === 0, `console errors: ${errors.join(" | ")}`);
await browser.close();

if (failures.length) {
  console.error(`SMOKE FAILED:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(
  `SMOKE OK: S133 selector (${SHIPYARDS.length} yards) and rename, S192 a yard lists only her own hulls, trades for them and sails them`,
);
