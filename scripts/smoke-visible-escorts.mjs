import assert from "node:assert/strict";
import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

// Run with a local server on port 8765. Each browser context has an isolated save.
const build = (hullId, name) => toRuntimeShip(buildShip({
  hullId,
  batteries: [
    { pieceId: "minion", qty: 3, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
    { pieceId: "minion", qty: 3, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
  ],
  crew: { marino: 34, artillero: 10, soldado: 26 },
  days: 45, cargoKg: 6000, ballastKg: 3000, equipmentKg: 2500, reserveKg: 1500,
}, 12000), { name });

const captain = build("galeon-pequeno", "Captain");
captain.yardId = "puerto-casa";
const escort = build("zabra", "Escort");
escort.id = `${escort.id}-escort`;
// Both hulls are moored at the home port (S184-B). The check this smoke clicks only exists
// for a hull the yard lists, and `shipsAvailableAtYard` (`fleet.js:77-82`) leaves a hull
// with `sails: false` out of the captain's squadron: with `yardId: null` she is at sea and
// unmarked, so the yard draws no row and no check. Moored and unmarked, the row is there and
// its check is the control that puts her to sea.
const fleet = { captainId: captain.id, ships: [captain, { ...escort, sails: false, yardId: "puerto-casa" }] };
const world = {
  v: 1, seed: 2, rngState: 2, nextId: 900, gold: 0, timeS: 0,
  // The sea save agrees with the fleet sheet (S130): a captain seeded in open water is
  // reconciled to `yardId: null` on the yard's boot, so the home port would not list her.
  ship: { x: 0, y: 0, heading: 0, currentSpeedKn: 0, speedKn: captain.speedKn },
  encounters: [],
};

const browser = await chromium.launch();
const errors = [];
async function openVoyage(selected) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(([fleetJson, worldJson]) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, world: worldJson }));
    // S279: this smoke counts the PROCEDURAL hull fill, so it asks for the pack that draws it.
    // Since S240 the illustrated pack paints hulls from a vector atlas and the procedural shape is
    // only the fallback (`drawAtlasHull`), so the colour this test looks for is simply not on
    // screen under the default pack. Choosing the classic pack is what makes the measurement mean
    // what it says: "is a hull drawn in this band", against ink the test can name.
    localStorage.setItem("barcos:settings:v1", JSON.stringify({ "visual.pack": 0 }));
  }, [JSON.stringify(fleet), JSON.stringify(world)]);
  await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
// The flota room owns this control now (S105).
await page.click('.screen-tab[data-screen="flota"]').catch(() => {});

  const checkbox = page.locator(`.fleet-check[data-sail="${escort.id}"]`);
  if (selected) await checkbox.check();
  assert.equal(await checkbox.isChecked(), selected);
  assert.equal(await page.locator(`.fleet-check[data-sail="${captain.id}"]`).isChecked(), true);
  await Promise.all([
    page.waitForURL("**/sea.html"),
    page.locator("#set-sail-btn").click(),
  ]);
  await page.waitForTimeout(300);
  return { page, context };
}

async function snapshot(page) {
  return page.evaluate(() => {
    window.dispatchEvent(new Event("beforeunload"));
    const saved = JSON.parse(JSON.parse(localStorage.getItem("barcos:game:v1")).world);
    const canvas = document.querySelector("#sea-canvas");
    const ctx = canvas.getContext("2d");
    // A hull's fill is `#3c5a7a`, but counting that exact colour over the whole canvas does
    // not tell two scenes apart: the bars, the flags and the antialiasing put the same ink
    // elsewhere, and both scenes came out at 68 px. What this smoke is really about is "is
    // she on screen", so it samples the band where the escort is drawn (120 m astern, 48 px
    // to the left of the captain at PX_PER_M 0.4) and returns the pixels of that band.
    // The captain sits at the centre; the escort is 120 m astern of her, which at PX_PER_M
    // 0.4 is 48 px to the left. The band starts left of the captain's own hull so the two
    // counts cannot be the same hull.
    // The captain sits at the centre; the escort is 120 m astern, which at PX_PER_M 0.4 is
    // 48 px to the left. Two separate windows, so neither count can be the other hull.
    const row = Math.round(canvas.height / 2);
    const mid = Math.round(canvas.width / 2);
    // The procedural hull's fill. This smoke asks for the classic pack (see the init script), which
    // is the one that draws it: under the illustrated pack the hulls come from a vector atlas and
    // this colour never reaches the canvas (`drawAtlasHull` keeps the shape as the fallback).
    const HULL = [60, 90, 122];
    const countHull = (from, to) => {
      const band = ctx.getImageData(from, row - 20, to - from, 40).data;
      let n = 0;
      for (let i = 0; i < band.length; i += 4) {
        // A little tolerance: the hull is filled and stroked, and the seam is antialiased.
        if (
          Math.abs(band[i] - HULL[0]) <= 6 &&
          Math.abs(band[i + 1] - HULL[1]) <= 6 &&
          Math.abs(band[i + 2] - HULL[2]) <= 6
        ) {
          n += 1;
        }
      }
      return n;
    };
    return {
      captain: saved.ship,
      escorts: saved.escorts,
      captainPixels: countHull(mid - 20, mid + 30),
      escortPixels: countHull(mid - 110, mid - 30),
    };
  });
}

try {
  const single = await openVoyage(false);
  const withoutEscort = await snapshot(single.page);
  assert.equal(withoutEscort.escorts.length, 0, "an unchecked ship must stay in port");
  assert.ok(withoutEscort.captainPixels > 0, "the captain remains visible when sailing alone");
  await single.context.close();

  const pair = await openVoyage(true);
  const before = await snapshot(pair.page);
  const failures = [];
  if (before.escorts.length !== 1 || before.escorts[0]?.id !== escort.id) {
    failures.push("the checked escort must put to sea");
  }
  if (before.captainPixels <= 0) failures.push("the captain must remain visible");
  if (before.escortPixels <= withoutEscort.escortPixels) {
    failures.push(`the checked escort must be visible (pixels with/without: ${before.escortPixels}/${withoutEscort.escortPixels})`);
  }
  await pair.page.keyboard.press("w");
  await pair.page.waitForTimeout(4000);
  const after = await snapshot(pair.page);
  if (Math.hypot(after.captain.x - before.captain.x, after.captain.y - before.captain.y) < 10) {
    failures.push("the captain did not move");
  }
  if (!after.escorts[0] || Math.hypot(after.escorts[0].x - before.escorts[0].x, after.escorts[0].y - before.escorts[0].y) < 5) {
    failures.push("the escort did not follow the moving captain");
  }
  await pair.context.close();
  if (errors.length) failures.push(`browser errors: ${errors.join("; ")}`);
  assert.deepEqual(failures, [], failures.join("; "));
  console.log("PASS: checked escort is visible and follows; unchecked escort stays in port; captain remains visible");
} finally {
  await browser.close();
}
