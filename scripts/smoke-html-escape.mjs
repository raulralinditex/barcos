/**
 * Browser smoke: stored names reach the yard screen as text, never as markup.
 *
 * Seeds ships, hulls and pieces whose names are HTML payloads and checks the fleet, refit, hull
 * shelf and battery rows render them literally. It needs Chromium, so it lives outside `npm test`:
 *
 *   node --test scripts/smoke-html-escape.mjs
 *
 * It serves the public files itself on an ephemeral port; set BARCOS_TEST_SERVER to use a running one.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, resolve, sep } from "node:path";
import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

// Serve only the application's public files, on an ephemeral port, for a real DOM test.
test("yard renders stored names as text, including in attributes", async (t) => {
  const root = resolve(import.meta.dirname, "..");
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp" };
  const server = createServer(async (req, res) => {
    const path = resolve(root, `.${new URL(req.url, "http://localhost").pathname}`);
    if (!(path === resolve(root, "index.html") || path === resolve(root, "config.html") || path.startsWith(resolve(root, "src") + sep) || path.startsWith(resolve(root, "assets") + sep))) return res.writeHead(403).end();
    try {
      const body = await readFile(path);
      res.writeHead(200, { "Content-Type": types[extname(path)] ?? "application/octet-stream", "Cache-Control": "no-store" }).end(body);
    } catch { res.writeHead(404).end(); }
  });
  let baseUrl = process.env.BARCOS_TEST_SERVER;
  if (!baseUrl) {
    await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
    t.after(() => new Promise((resolveClose) => server.close(resolveClose)));
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  }
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const url = `${baseUrl}/index.html`;
  const payload = '<img src=x onerror="window.__xss=1">Boom';
  const makeShip = (name) => toRuntimeShip(buildShip({
    hullId: "galeon-pequeno",
    batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
    crew: { marino: 34, artillero: 10, soldado: 26 }, days: 45,
    cargoKg: 0, ballastKg: 0, equipmentKg: 0, reserveKg: 0,
  }, 12000), { name });

  await t.test("fleet names survive flat and grouped views and attribute interpolation", async () => {
    const captain = makeShip(payload);
    const second = makeShip('" onmouseover="window.__xss=2');
    second.commandId = second.id;
    captain.commandId = captain.id;
    const page = await browser.newPage();
    try {
      await page.addInitScript(({ captain, second }) => {
        localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, ships: [captain, second], captainId: captain.id }));
        localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 200000 }));
      }, { captain, second });
      await page.goto(url, { waitUntil: "networkidle" });
      await page.locator('.screen-tab[data-screen="flota"]').click();
      const captainRow = page.locator(`[data-ship-id="${captain.id}"]`);
      const secondRow = page.locator(`[data-ship-id="${second.id}"]`);
      assert.equal(await captainRow.locator(".fleet-name").textContent(), payload);
      assert.equal(await page.locator(`[data-captain-block="${captain.id}"] .fleet-captain-name`).textContent(), payload);
      assert.ok((await secondRow.locator(".fleet-check").getAttribute("aria-label")).includes(second.name));
      assert.ok((await secondRow.getAttribute("title")).includes(second.name));
      assert.equal(await secondRow.locator(".fleet-check").getAttribute("onmouseover"), null);
      assert.equal(await page.locator(".fleet-list img, .fleet-item img, .fleet-captain-block img").count(), 0);
      assert.equal(await page.evaluate(() => window.__xss), undefined);
      await captainRow.locator(".fleet-ship").click();
      assert.equal(await page.locator("#fleet-detail-name").textContent(), payload);
    } finally { await page.close(); }
  });

  await t.test("a normal name still renders in the flat fleet and refit", async () => {
    const ship = makeShip("Santa María & Golden Hind");
    const page = await browser.newPage();
    try {
      await page.addInitScript((ship) => {
        localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, ships: [ship], captainId: ship.id }));
        localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 200000 }));
      }, ship);
      await page.goto(url, { waitUntil: "networkidle" });
      await page.locator('.screen-tab[data-screen="flota"]').click();
      assert.equal(await page.locator(".fleet-name").textContent(), ship.name);
      assert.ok((await page.locator(".fleet-check").getAttribute("aria-label")).includes(ship.name));
      await page.locator(".fleet-ship").click();
      assert.equal(await page.locator("#fleet-detail-name").textContent(), ship.name);
    } finally { await page.close(); }
  });

  await t.test("stored numeric fields and ship identifiers cannot break attributes", async () => {
    const ship = makeShip("Golden Hind");
    ship.id = 'ship" onmouseover="window.__xss=3';
    ship.commandId = ship.id;
    const value = '1" onfocus="window.__xss=4';
    ship.batteries[0].qty = value;
    ship.batteries[0].shotsPerPiece = value;
    ship.crew.marino = value;
    ship.days = value;
    const page = await browser.newPage();
    try {
      await page.addInitScript(({ ship, value }) => {
        localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, ships: [ship], captainId: ship.id }));
      }, { ship, value });
      await page.goto(url, { waitUntil: "networkidle" });
      const battery = page.locator(".battery").first();
      assert.equal(await battery.locator('[data-field="qty"]').getAttribute("value"), value);
      assert.equal(await battery.locator('[data-field="shotsPerPiece"]').getAttribute("value"), value);
      assert.equal(await page.locator('[data-role="marino"]').first().getAttribute("value"), value);
      assert.equal(await page.locator('[data-supply="days"]').getAttribute("value"), value);
      await page.locator('.screen-tab[data-screen="flota"]').click();
      assert.equal(await page.locator(".fleet-item").getAttribute("data-ship-id"), ship.id);
      assert.equal(await page.locator(".fleet-item").getAttribute("onmouseover"), null);
      assert.equal(await page.evaluate(() => window.__xss), undefined);
    } finally { await page.close(); }
  });

  await t.test("custom hull and piece names render literally", async () => {
    const page = await browser.newPage();
    const pieceName = '" onmouseover="window.__xss=2';
    try {
      await page.addInitScript(({ payload, pieceName }) => {
        localStorage.setItem("barcos:catalogue:v1", JSON.stringify({
          hulls: [{ id: "custom-hull", name: payload, countries: ["inglaterra"], country: payload, arqueo: [100, 200], lengthM: 20, beamM: 6, draftRefM: 2, maxPiecesPerSide: 8, crewMin: 12, priceGold: 800 }],
          pieces: [{ id: "custom-piece", name: pieceName, family: payload, countries: ["inglaterra"], shotKg: 1, rangeM: 300, reloadS: 10, mountKg: 100, priceGold: 50 }],
        }));
        localStorage.setItem("barcos:config:v1", JSON.stringify({ country: "inglaterra", hullId: "galeon-pequeno", batteries: [{ pieceId: "custom-piece", qty: 1, side: "babor", shotsPerPiece: 5, ammoId: "bala-hierro" }] }));
      }, { payload, pieceName });
      await page.goto(url, { waitUntil: "networkidle" });
      assert.equal(await page.locator('.hull-card[data-hull-id="custom-hull"] .hull-card-name').textContent(), payload);
      assert.ok((await page.locator('.hull-card[data-hull-id="custom-hull"] .hull-card-meta').textContent()).includes(payload));
      assert.equal(await page.locator(".battery-name").first().textContent(), pieceName);
      assert.ok((await page.locator(".battery-family").first().textContent()).includes(payload));
      assert.ok((await page.locator(".battery-remove").first().getAttribute("aria-label")).includes(pieceName));
      assert.equal(await page.locator(".battery-remove").first().getAttribute("onmouseover"), null);
      assert.equal(await page.locator(".hull-card img, .battery img").count(), 0);
      assert.equal(await page.evaluate(() => window.__xss), undefined);
    } finally { await page.close(); }
  });
});
