import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for S413/S415/S416: the Comercio tab, in two parts.
 *
 * The player asked for it (verbatim): "hacemos un tab separado para las acciones de comercio, con dos
 * partes, una para asignar acciones de comercio de las capitanas que estan en el astillero, y otra una
 * con todas las capitanas que tienen acciones de comercio, independientemente que este en el astillero
 * o no, en esta parte, podemos acabar con la accion de comercio de cualquier capitana recuperando el
 * dinero". And chose the scope (verbatim): "Asignar solo amarradas" and "Mover todo a Comercio".
 *
 * The claims, through the real screen:
 *   1. the tab exists and its panel opens, with both halves in it;
 *   2. assigning offers ONLY the captains tied up at the yard on screen;
 *   3. the list in force holds every captain with a mission, including one under way;
 *   4. cancelling from that list ends HER mission and gives her budget back, once;
 *   5. the market tab no longer carries the mission panel (it moved).
 */

const design = buildShip(
  {
    hullId: "galeon-pequeno",
    batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
    crew: { marino: 30, artillero: 6, soldado: 12 },
    days: 45,
    cargoKg: 0,
    ballastKg: 3_000,
    equipmentKg: 2_500,
    reserveKg: 1_500,
  },
  8000,
);
if (!design?.feasible) throw new Error("smoke setup failed: the ship is not feasible");

const HOME = "puerto-casa";
const ship = (id, name, fields = {}) => ({ ...toRuntimeShip(design, { name }), id, commandId: id, ...fields });

// Two captains at the home quay (one of them already trading), one under way with a mission.
const atHome = ship("capA", "Santa Ana", { yardId: HOME });
const trading = ship("capB", "Numancia", { yardId: HOME });
const away = ship("capC", "Trinidad", { yardId: null });

const mission = (budget) => ({
  mode: "free",
  budget,
  phase: "toBuy",
  buyYardId: "puerto-casa",
  sellYardId: "cala-del-abismo",
  commodityId: "maderas",
  manifest: [],
  cargoKg: 0,
  cost: 0,
  earned: 0,
  waitingReason: null,
});

const fleet = { v: 1, captainId: "capA", ships: [atHome, trading, away] };
const PURSE = 40000;

const browser = await chromium.launch();
const failures = [];
const errors = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

try {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, locale: "es-AR" });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

  await page.addInitScript(([fleetJson, gold, missions]) => {
    if (sessionStorage.getItem("s413-seeded")) return;
    sessionStorage.setItem("s413-seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold, missions }));
  }, [JSON.stringify(fleet), PURSE, { capB: mission(5000), capC: mission(3000) }]);

  await page.goto("http://localhost:8765/index.html#comercio", { waitUntil: "networkidle" });
  await page.waitForTimeout(900);

  /* ------------------------------------------------- 1. the tab and its two halves */

  check(await page.locator('.screen-tab[data-screen="comercio"]').isVisible(), "S413: the Comercio tab must exist");
  check(await page.locator('[data-screen-panel="comercio"]').isVisible(), "S413: the Comercio panel must open");
  check(await page.locator("#mission-captain").isVisible(), "S413: the assign half must be there");
  check(await page.locator("#mission-active").isVisible(), "S413: the missions-in-force half must be there");

  /* --------------------------- 2. assigning offers only the captains at this yard */

  const offered = await page.locator("#mission-captain option").evaluateAll((nodes) => nodes.map((n) => n.value));
  check(
    offered.includes("capA"),
    `S413: a captain tied up here with no mission must be offered, the list is ${JSON.stringify(offered)}`,
  );
  check(!offered.includes("capB"), `S413: a captain already trading is not offered a second mission (${JSON.stringify(offered)})`);
  check(!offered.includes("capC"), `S413: a captain under way is not at this quay (${JSON.stringify(offered)})`);

  /* ----------------------------- 3. the list in force holds every trading captain */

  const rows = await page.locator("#mission-active [data-cancel-mission]").evaluateAll((nodes) =>
    nodes.map((n) => n.dataset.cancelMission),
  );
  check(
    rows.includes("capB") && rows.includes("capC"),
    `S415: both trading captains must be listed, at the yard or under way, the list is ${JSON.stringify(rows)}`,
  );

  /* --------------------- 4. cancelling ends HER mission and gives the budget back */

  await page.locator('#mission-active [data-cancel-mission="capC"]').click();
  await page.waitForTimeout(500);
  const after = await page.evaluate(() => {
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    return { gold: game?.gold ?? null, missions: Object.keys(game?.missions ?? {}) };
  });
  check(!after.missions.includes("capC"), `S415: her mission must be gone, the record has ${JSON.stringify(after.missions)}`);
  check(after.missions.includes("capB"), `S415: the other captain's mission must be untouched (${JSON.stringify(after.missions)})`);
  check(after.gold === PURSE + 3000, `S388: her budget must come back once (${after.gold} vs ${PURSE + 3000})`);

  /* ---------------------------------- 5. the mission panel left the market tab */

  const inMarket = await page.locator('[data-screen-panel="mercado"] #mission-captain').count();
  check(inMarket === 0, "S413: the mission panel must have moved out of the market tab");
} finally {
  await browser.close();
}

console.log(JSON.stringify({ failures, errors }, null, 2));
if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-trade-tab: all checks passed");
