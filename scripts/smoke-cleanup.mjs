import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Characterization guard for behavior-preserving cleanup.
 * Start `node scripts/serve.mjs` first, then run `node scripts/smoke-cleanup.mjs`.
 * Each scenario uses a fresh browser context, never a player's saved profile.
 * Optional BANNER_SNAPSHOT writes computed styles; BANNER_BASELINE compares a prior snapshot.
 * Both variables name JSON files, for before/after CSS checks without pinning browser colors.
 */
const origin = "http://localhost:8765";
const fleetKey = "barcos:fleet:v1";
const gameKey = "barcos:game:v1";
const runtime = toRuntimeShip(buildShip({
  hullId: "galeon-pequeno",
  batteries: [
    { pieceId: "minion", qty: 3, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
    { pieceId: "minion", qty: 3, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
  ],
  crew: { marino: 34, artillero: 10, soldado: 26 },
  days: 45, cargoKg: 6000, ballastKg: 3000, equipmentKg: 2500, reserveKg: 1500,
}, 12000), { name: "Cleanup captain" });
const fleet = { v: 1, captainId: runtime.id, ships: [runtime] };
const world = {
  v: 1, seed: 99, rngState: 99, nextId: 900, gold: 0, timeS: 0,
  ship: { x: 1200, y: 0, heading: 0, currentSpeedKn: 0, speedKn: runtime.speedKn },
  encounters: [],
};
const browser = await chromium.launch();
const errors = [];
const watch = (page) => {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
};

try {
  const context = await browser.newContext();
  const page = await context.newPage();
  watch(page);
  await page.addInitScript(({ fleet, world, fleetKey, gameKey }) => {
    if (localStorage.getItem("cleanup-seeded")) return;
    localStorage.setItem("cleanup-seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem(fleetKey, JSON.stringify(fleet));
    localStorage.setItem(gameKey, JSON.stringify({ gold: 5000, world: JSON.stringify(world) }));
  }, { fleet, world, fleetKey, gameKey });
  await page.goto(`${origin}/sea.html`, { waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelector("#hud-ship-name")?.textContent === "Cleanup captain — Galeón pequeño");
  const sail = async () => Number((await page.locator("#hud-throttle").textContent()).replace(/[^0-9]/g, ""));
  assert.equal(await sail(), 0, "startup must leave the sails at rest");
  for (const expected of [25, 50, 75, 100]) {
    await page.keyboard.press("w");
    await page.waitForFunction((value) => Number(document.querySelector("#hud-throttle").textContent.replace(/[^0-9]/g, "")) === value, expected);
    assert.equal(await sail(), expected);
  }
  assert.equal(await page.locator("#time-badge").isHidden(), true, "W must not accelerate time");
  for (const expected of [75, 50, 25, 0]) {
    await page.keyboard.press("s");
    await page.waitForFunction((value) => Number(document.querySelector("#hud-throttle").textContent.replace(/[^0-9]/g, "")) === value, expected);
    assert.equal(await sail(), expected);
  }
  // Flush through the same public lifecycle event used by navigation, not internal state.
  const saved = await page.evaluate((key) => {
    window.dispatchEvent(new Event("beforeunload"));
    return JSON.parse(localStorage.getItem(key));
  }, gameKey);
  assert.equal(saved.gold, 5000, "controls must not spend the purse");
  assert.ok(saved.world, "the sea must save a parseable world");
  const position = JSON.parse(saved.world).ship;
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForFunction(() => document.querySelector("#hud-ship-name")?.textContent === "Cleanup captain — Galeón pequeño");
  // Read the restored record before another autosave: running frames may legitimately drift.
  const reloaded = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), gameKey);
  assert.equal(reloaded.gold, saved.gold);
  const restoredPosition = JSON.parse(reloaded.world).ship;
  assert.equal(restoredPosition.x, position.x, "reload must preserve the resting position");
  assert.equal(restoredPosition.y, position.y, "reload must preserve the resting position");
  const banners = await page.evaluate(() => {
    const banner = document.querySelector("#banner");
    const original = banner.className;
    const styles = {};
    for (const kind of ["gold", "danger", "info"]) {
      banner.className = `banner banner-${kind}`;
      const style = getComputedStyle(banner);
      styles[kind] = Object.fromEntries(["color", "backgroundColor", "borderColor", "boxShadow", "fontSize"].map((key) => [key, style[key]]));
    }
    banner.className = original;
    return styles;
  });
  if (process.env.BANNER_BASELINE) assert.deepEqual(banners, JSON.parse(await readFile(process.env.BANNER_BASELINE, "utf8")), "banner computed styles changed");
  if (process.env.BANNER_SNAPSHOT) await writeFile(process.env.BANNER_SNAPSHOT, JSON.stringify(banners, null, 2));
  await context.close();

  const watcherContext = await browser.newContext();
  const watcher = await watcherContext.newPage();
  watch(watcher);
  await watcher.goto(`${origin}/index.html`, { waitUntil: "networkidle" });
  const moored = { ...fleet, ships: [{ ...runtime, commandId: runtime.id, yardId: "puerto-casa" }] };
  await watcher.evaluate(({ moored, fleetKey, gameKey }) => {
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem(fleetKey, JSON.stringify(moored));
    localStorage.setItem(gameKey, JSON.stringify({ gold: 5000 }));
  }, { moored, fleetKey, gameKey });
  await watcher.reload({ waitUntil: "networkidle" });
  const before = await watcher.evaluate((key) => JSON.parse(localStorage.getItem(key)), fleetKey);
  assert.equal(await watcher.locator("#go-to-sea-btn").isEnabled(), true);
  await Promise.all([watcher.waitForURL("**/sea.html"), watcher.locator("#go-to-sea-btn").click()]);
  await watcher.keyboard.press("w");
  await watcher.waitForTimeout(3500); // Cross the autosave interval while trying to steer a watcher.
  const after = await watcher.evaluate(({ fleetKey, gameKey }) => {
    window.dispatchEvent(new Event("beforeunload"));
    return { fleet: JSON.parse(localStorage.getItem(fleetKey)), game: JSON.parse(localStorage.getItem(gameKey)) };
  }, { fleetKey, gameKey });
  assert.deepEqual(after.fleet, before, "watching must not rewrite the moored fleet");
  assert.equal(Boolean(after.game.gameOver), false, "watching must not end the game");
  assert.equal(JSON.parse(after.game.world).ship.currentSpeedKn, 0, "watcher controls must not sail a hull");
  await watcherContext.close();
  assert.deepEqual(errors, [], "browser startup and interaction must be error-free");
  console.log("Cleanup guard OK: startup, W/S, reload, banners and moored watcher preserved");
} finally {
  await browser.close();
}
