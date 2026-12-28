import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke: the player reported (verbatim) "selecciono capitana en el astillero, le doy a
 * zarpar, aparecen los barcos como amarrados y despues de un segundo desaparecen del mar, si
 * vuelvo a entrar al astillero ahí estan".
 *
 * The flow is the real one: two captains moored at a player yard, the shipyard screen picks one and
 * presses Zarpar, and the sea opens on the captain who left. What is measured is who is on the water
 * once the first second has passed — the sea's own pruning must not eat a hull that never sailed.
 */

const starter = (name) =>
  buildShip(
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

const YARD = "puerto-casa";
const A = { ...toRuntimeShip(starter(), { name: "Santa Ana" }), id: "capA", commandId: "capA", yardId: YARD };
const A_ESCORT = { ...toRuntimeShip(starter(), { name: "Aviso" }), id: "escA", commandId: "capA", yardId: YARD };
const B = { ...toRuntimeShip(starter(), { name: "Numancia" }), id: "capB", commandId: "capB", yardId: YARD };
const B_ESCORT = { ...toRuntimeShip(starter(), { name: "Guarda" }), id: "escB", commandId: "capB", yardId: YARD };
const fleet = { v: 1, captainId: "capA", ships: [A, A_ESCORT, B, B_ESCORT] };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 }, locale: "es-AR" });
const errors = [];
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

try {
  await page.addInitScript(([fleetJson]) => {
    if (sessionStorage.getItem("s-moored")) return;
    sessionStorage.setItem("s-moored", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 20000 }));
  }, [JSON.stringify(fleet)]);

  await page.goto("http://localhost:8765/index.html#flota", { waitUntil: "networkidle" });
  await page.waitForTimeout(600);

  /* ------------------ the player picks the captain of this yard and presses Zarpar */

  const picked = await page.locator('[data-refit="capB"]').count();
  check(picked > 0, "setup: the fleet list must show the captain to pick");
  if (picked > 0) await page.locator('[data-refit="capB"]').first().click();
  await page.waitForTimeout(300);
  const enabled = await page.locator("#set-sail-btn").isEnabled();
  check(enabled, "setup: Zarpar must be enabled with a captain moored at this yard");
  if (enabled) await page.locator("#set-sail-btn").click();

  await page.waitForURL(/sea\.html/, { timeout: 8000 });
  await page.waitForTimeout(6000);

  /* -------------------------------------------------- who is on the water, and who is not */

  const state = await page.evaluate(() => {
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const world = game?.world ? JSON.parse(game.world) : null;
    const fleet = JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null");
    const moored = (fleet?.ships ?? []).filter((ship) => ship.yardId !== null && ship.yardId !== undefined)
      .map((ship) => ship.id);
    return {
      hud: document.querySelector("#hud-ship-name")?.textContent ?? "",
      ship: world?.ship?.id ?? null,
      escorts: (world?.escorts ?? []).map((escort) => escort.id),
      squadrons: (world?.squadrons ?? []).map((squadron) => squadron.id),
      moored,
      sheet: (fleet?.ships ?? []).map((ship) => `${ship.id}@${ship.yardId ?? "sea"}`),
    };
  });

  check(state.ship === "capB", `the captain who sailed must hold the helm, the sea has ${state.ship}`);
  check(state.moored.includes("capA"), `the captain left in the yard must stay moored, the sheet says ${JSON.stringify(state.sheet)}`);
  check(
    state.sheet.includes("capA@puerto-casa"),
    `the yard must still hold her captain, the sheet says ${JSON.stringify(state.sheet)}`,
  );

  /* ------------- back to the yard with the sea alive, then sail the OTHER captain */

  // The real way back: the sea's port panel opens the shipyard of that yard (S226), and that is a
  // `saveGame` plus a navigation, which is what leaves the sea save holding the voyage.
  await page.goto("http://localhost:8765/index.html#astillero:puerto-casa", { waitUntil: "networkidle" });
  await page.waitForTimeout(600);
  // The hash alone does not open the fleet room, so `#set-sail-btn` is hidden (it lives in the
  // Flota tab, S98/S105). Clicking the tab is what the player does.
  await page.locator('.screen-tab[data-screen="flota"]').click();
  await page.waitForTimeout(300);
  const backToYard = await page.evaluate(() => {
    const fleet = JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null");
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const world = game?.world ? JSON.parse(game.world) : null;
    return {
      sheet: (fleet?.ships ?? []).map((ship) => `${ship.id}@${ship.yardId ?? "sea"}`),
      helm: world?.activeId ?? null,
      afloat: world?.ship?.id ?? null,
      squadrons: (world?.squadrons ?? []).map((squadron) => squadron.id),
    };
  });

  const pickA = await page.locator('[data-refit="capA"]').count();
  check(pickA > 0, `the yard must list the captain left behind, it lists ${JSON.stringify(backToYard.sheet)}`);
  if (pickA > 0) await page.locator('[data-refit="capA"]').first().click();
  await page.waitForTimeout(300);
  const sailA = await page.locator("#set-sail-btn").isEnabled();
  check(sailA, "the captain left in the yard must be able to sail");
  if (sailA) await page.locator("#set-sail-btn").click();
  await page.waitForURL(/sea\.html/, { timeout: 8000 });
  // Past the sea's own autosave (3 s), or the record read below is the one the shipyard left and
  // the smoke measures its own seed instead of the voyage.
  await page.waitForTimeout(4500);

  const second = await page.evaluate(() => {
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const world = game?.world ? JSON.parse(game.world) : null;
    const fleet = JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null");
    return {
      hud: document.querySelector("#hud-ship-name")?.textContent ?? "",
      ship: world?.ship?.id ?? null,
      activeId: world?.activeId ?? null,
      escorts: (world?.escorts ?? []).map((escort) => escort.id),
      squadrons: (world?.squadrons ?? []).map((squadron) => squadron.id),
      sheet: (fleet?.ships ?? []).map((ship) => `${ship.id}@${ship.yardId ?? "sea"}`),
    };
  });
  check(second.ship === "capA", `the second captain must hold the helm, the sea has ${second.ship}`);
  check(/Santa Ana/.test(second.hud), `the HUD must name the captain who sailed, it says "${second.hud}"`);
  check(
    second.sheet.includes("capB@puerto-casa"),
    `the captain who stayed must be moored, the sheet says ${JSON.stringify(second.sheet)}`,
  );

  console.log(JSON.stringify({ state, backToYard, second, errors: errors.slice(0, 5), failures }, null, 2));
} finally {
  await browser.close();
}

if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-moored-companion: all checks passed");
