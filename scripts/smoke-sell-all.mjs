import { chromium } from "playwright";
import { COMMODITIES } from "../src/data/naval-data.js";
import { shipHold, tradedHere, withHold } from "../src/model/commerce.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

// --fault changes only the served page module, proving this smoke catches a partial sale.
const fault = process.argv.includes("--fault");
const yardId = "puerto-casa";
const unsold = COMMODITIES.find((good) => !tradedHere(yardId, good.id)).id;
const design = buildShip({
  hullId: "galeon-pequeno",
  batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
  crew: { marino: 34, artillero: 10, soldado: 26 }, days: 45, cargoKg: 0,
  ballastKg: 3000, equipmentKg: 2500, reserveKg: 1500,
}, 200000);
if (!design.feasible) throw new Error("smoke setup: infeasible ship");
const ship = (id, manifest) => withHold({ ...toRuntimeShip(design, { name: id }), id, commandId: id, yardId }, { manifest });
const captain = ship("captain", [{ commodityId: "vino", units: 1 }]);
const picked = ship("picked", [{ commodityId: "maderas", units: 3 }, { commodityId: "vino", units: 2 }, { commodityId: unsold, units: 1 }]);
const fleet = { v: 1, captainId: captain.id, ships: [captain, picked] };
const failures = [], errors = [];
const check = (condition, message) => { if (!condition) failures.push(message); };
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, locale: "es-AR" });
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  if (fault) {
    await page.route("**/src/model/yard-actions.js", async (route) => {
      const response = await route.fetch();
      const source = await response.text();
      const original = "for (const commodityId of ids)";
      if (!source.includes(original)) throw new Error("fault injection target missing");
      await route.fulfill({ response, body: source.replace(original, "for (const commodityId of ids.slice(0, 1))") });
    });
  }
  await page.addInitScript(({ fleet }) => {
    if (!sessionStorage.getItem("sell-all-seeded")) {
      sessionStorage.setItem("sell-all-seeded", "1");
      localStorage.setItem("barcos:lang:v1", "es");
      localStorage.setItem("barcos:fleet:v1", JSON.stringify(fleet));
      localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 20000, ship: { x: 0, y: 0, heading: 0 } }));
    }
    window.saleWrites = [];
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function(key, value) {
      if (this === localStorage && (key === "barcos:fleet:v1" || key === "barcos:game:v1")) window.saleWrites.push(key);
      return setItem.call(this, key, value);
    };
  }, { fleet });
  await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
  await page.click('.screen-tab[data-screen="mercado"]');
  await page.locator("#market-ship").selectOption("picked");
  const button = page.locator("#market-sell-all");
  check(await button.isEnabled(), "sell-all must be enabled for the picked mixed hold");
  const before = await page.evaluate(() => JSON.parse(localStorage.getItem("barcos:game:v1")));
  await page.evaluate(() => { window.saleWrites = []; });
  await button.click();
  const notice = await page.locator("#market-status").textContent();
  const match = notice.match(/por\s+([\d.,]+)\s+doblones/i);
  const earned = match ? Number(match[1].replace(/[.,]/g, "")) : NaN;
  const saved = await page.evaluate(() => ({
    fleet: JSON.parse(localStorage.getItem("barcos:fleet:v1")),
    game: JSON.parse(localStorage.getItem("barcos:game:v1")),
    writes: window.saleWrites,
  }));
  const cargo = shipHold(saved.fleet.ships.find((entry) => entry.id === "picked")).manifest;
  check(!cargo.some((entry) => entry.commodityId === "maderas"), "sellable maderas must be gone");
  check(!cargo.some((entry) => entry.commodityId === "vino"), "sellable vino must be gone");
  check(cargo.some((entry) => entry.commodityId === unsold && entry.units === 1), "untraded cargo must stay");
  check(shipHold(saved.fleet.ships.find((entry) => entry.id === "captain")).manifest.some((entry) => entry.commodityId === "vino" && entry.units === 1), "other hull must stay unchanged");
  check(Number.isFinite(earned) && earned > 0 && saved.game.gold - before.gold === earned, `notice must equal saved purse gain: ${notice}`);
  check(JSON.stringify(saved.writes) === JSON.stringify(["barcos:fleet:v1", "barcos:game:v1"]), `writes must be fleet then game once: ${JSON.stringify(saved.writes)}`);
  check(await button.isDisabled(), "sell-all must be disabled when only unsellable cargo remains");
  check(Boolean(await button.getAttribute("title")), "disabled sell-all needs a tooltip");
  await page.reload({ waitUntil: "networkidle" });
  await page.click('.screen-tab[data-screen="mercado"]');
  await page.locator("#market-ship").selectOption("picked");
  const reloaded = await page.evaluate(() => ({ fleet: JSON.parse(localStorage.getItem("barcos:fleet:v1")), game: JSON.parse(localStorage.getItem("barcos:game:v1")) }));
  check(JSON.stringify(reloaded.fleet) === JSON.stringify(saved.fleet), "saved fleet must survive reload");
  check(reloaded.game.gold === saved.game.gold && JSON.stringify(reloaded.game.markets) === JSON.stringify(saved.game.markets), "saved game gold and market stock must survive reload");
  check(await button.isDisabled(), "sell-all must remain disabled after reload");
  check(errors.length === 0, `browser errors: ${errors.join(" | ")}`);
} finally {
  await browser.close();
}
if (failures.length) {
  console.error(`SMOKE FAILED:\n- ${failures.join("\n- ")}`);
  process.exitCode = 1;
} else console.log("smoke-sell-all: selected hull, earnings, writes and reload passed");
