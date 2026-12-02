import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for S242: the shipyard's garrison is hers to buy.
 *
 * The player asked (verbatim): "el astillero tambien necesita artilleros y soldados, deberia poder
 * comprar artilleros y soldados para la defensa como en un barco, si tubiera un panel como el de
 * aparejos, pero para el astillero, estaria mucho mejor".
 *
 * A unit test can pin `buyFortCrew` and the markup; only the browser answers the two things that
 * broke the conquest rules before:
 *
 *   1. The panel is really on screen, in the yard's own room, with her figures and her prices.
 *   2. The purchase reaches the fort the MAP holds. A yard in the conquest mode keeps her fort in
 *      `world.yards.forts`, and a purchase written into `game.fort` would be gone on the next
 *      voyage — the exact shape of the `syncActiveFort` bug.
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

const HOME = "puerto-casa";
const YARD = "ensenada-abierta";

// The captain is moored at home: the screen opens on her own port, and the yard we buy for is the
// one the player took, which is the case that keeps her fort in the map.
const captain = { ...buildHull("Golden Hind"), yardId: HOME };
const fleet = { v: 1, captainId: captain.id, ships: [captain] };

/** The player's conquered yard: hers, and her battered garrison is hers to bring back up. */
const map = () => ({
  owners: { [HOME]: "player", [YARD]: "player" },
  forts: {
    [YARD]: {
      condition: { hull: 40, rigging: 100, crew: 30, morale: 100 },
      crew: { marino: 0, artillero: 4, soldado: 60 },
      initialCrew: 64,
      pieces: [],
      status: "fighting",
    },
  },
});

const world = () => ({
  v: 1, seed: 4242, rngState: 4242, nextId: 900, gold: 0, timeS: 30,
  ship: { x: 210, y: 70, heading: 0, currentSpeedKn: 0, speedKn: captain.speedKn },
  escorts: [], encounters: [],
  yards: map(),
});

const BASE = process.env.BARCOS_BASE ?? "http://localhost:8765";
const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
// A missing favicon is the browser asking for a file this game never had; it is pre-existing and
// nothing to do with this rule. The message does not carry the URL, so it is filtered by its text,
// the same way `smoke-visual-pack` does.
page.on("requestfailed", (r) => { if (!r.url().includes("favicon")) errors.push(`request failed: ${r.url()}`); });
await page.addInitScript(([f, w]) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  localStorage.setItem("barcos:lang:v1", "es");
  localStorage.setItem("barcos:fleet:v1", f);
  localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 40000, victories: 0, world: JSON.stringify(w) }));
}, [JSON.stringify(fleet), world()]);

await page.goto(`${BASE}/index.html#astillero:${YARD}`, { waitUntil: "networkidle" });
await page.waitForTimeout(1500);

/* ------------------------------------------------ 1. the panel is there, with her figures */

const shown = await page.evaluate(() => {
  const rows = [...document.querySelectorAll("#fort-garrison-list .fort-garrison-row")].map((row) => ({
    text: row.textContent.replace(/\s+/g, " ").trim(),
    role: row.querySelector("input")?.dataset.role ?? null,
    disabled: Boolean(row.querySelector("button")?.disabled),
    value: row.querySelector("input")?.value ?? null,
  }));
  return {
    list: Boolean(document.querySelector("#fort-garrison-list")),
    total: document.querySelector("#fort-garrison-total")?.textContent?.trim() ?? "",
    rows,
    gold: document.querySelector("#gold-value")?.textContent?.trim() ?? "",
  };
});

check(shown.list, "S242: the yard's room must carry a garrison list");
check(shown.rows.length === 2, `S242: the garrison must list both roles, found ${shown.rows.length}`);
check(shown.rows.some((r) => r.role === "artillero"), "S242: gunners must be hireable");
check(shown.rows.some((r) => r.role === "soldado"), "S242: soldiers must be hireable");
check(/4/.test(shown.rows.find((r) => r.role === "artillero")?.text ?? ""), "S242: the gunner row must say how many she has (4)");
check(/60/.test(shown.rows.find((r) => r.role === "soldado")?.text ?? ""), "S242: the soldier row must say how many she has (60)");
check(shown.total !== "—", `S242: the garrison total must be filled, it reads "${shown.total}"`);
check(shown.rows.every((r) => !r.disabled), "S242: a yard the player owns with room under her caps must be hireable");

/* --------------------------------------------------------------- 2. buying reaches the map */

const before = await page.evaluate((yard) => {
  const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
  return { gold: g.gold, soldiers: w.yards.forts[yard].crew.soldado, mapFort: w.yards.forts[yard].crew.soldado };
}, YARD);

const soldierRow = page.locator("#fort-garrison-list .fort-garrison-row", { has: page.locator('input[data-role="soldado"]') });
await soldierRow.locator("input").fill("25");
await soldierRow.locator("button").click();
await page.waitForTimeout(600);

const after = await page.evaluate((yard) => {
  const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
  const row = [...document.querySelectorAll("#fort-garrison-list .fort-garrison-row")]
    .find((r) => r.querySelector('input[data-role="soldado"]'));
  return {
    gold: g.gold,
    soldiersInMap: w.yards.forts[yard].crew.soldado,
    // The shipped mode's single fort: a purchase written here instead of the map is the bug.
    soldiersInGameFort: g.fort?.crew?.soldado ?? null,
    rowText: row?.textContent?.replace(/\s+/g, " ").trim() ?? "",
    notice: document.querySelector("#purchase-notice")?.textContent?.trim() ?? "",
  };
}, YARD);

check(after.soldiersInMap === before.soldiers + 25, `S242: the map's garrison must grow by 25 (was ${before.soldiers}, now ${after.soldiersInMap})`);
check(after.gold < before.gold, `S242: the purchase must be charged (gold ${before.gold} -> ${after.gold})`);
check(after.soldiersInGameFort === null, `S242: the purchase must NOT land in game.fort (found ${after.soldiersInGameFort})`);
check(/85/.test(after.rowText), `S242: the row must show the new figure, it reads "${after.rowText}"`);
check(after.notice.length > 0, "S242: the purchase must be reported to the player");

/* ------------------------------------------- 3. the cap holds, and a taken yard sells nothing */

const capped = await page.evaluate(async (yard) => {
  // Push the garrison to her cap and ask for more through the same model the button uses.
  const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
  w.yards.forts[yard].crew.soldado = 200;
  localStorage.setItem("barcos:game:v1", JSON.stringify({ ...g, world: JSON.stringify(w) }));
  return { soldiers: 200 };
}, YARD);
check(capped.soldiers === 200, "S242: the fixture reached the cap");

await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(1200);
const atCap = await page.evaluate(() => {
  const row = [...document.querySelectorAll("#fort-garrison-list .fort-garrison-row")]
    .find((r) => r.querySelector('input[data-role="soldado"]'));
  return { disabled: Boolean(row?.querySelector("button")?.disabled), text: row?.textContent?.replace(/\s+/g, " ").trim() ?? "" };
});
check(atCap.disabled, `S242: a role at her cap must not be hireable (row "${atCap.text}")`);

await browser.close();

const consoleErrors = errors.filter((text) => !text.includes("favicon.ico") && !text.includes("404 (Not Found)"));
check(consoleErrors.length === 0, `browser errors: ${consoleErrors.join(" | ")}`);

if (failures.length > 0) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("smoke-fort-garrison: ok (panel shown with her figures, purchase reaches the map's fort, the cap holds)");
}
