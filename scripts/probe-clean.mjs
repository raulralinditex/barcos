import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { shipyardById } from "../src/data/naval-data.js";

const BASE = "http://localhost:8765";
const browser = await chromium.launch();
const batteries = [];
for (const side of ["babor", "estribor"]) batteries.push({ pieceId: "minion", qty: 12, side, shotsPerPiece: 300, ammoId: "bala-hierro" });
const captain = { ...toRuntimeShip(buildShip({ hullId: "gran-galeon", batteries, crew: { marino: 200, artillero: 80, soldado: 200 }, days: 99, cargoKg: 1000, ballastKg: 1000, equipmentKg: 1000, reserveKg: 1000 }, 12000), { name: "Test" }), yardId: null };
const fleet = { v: 1, captainId: captain.id, ships: [captain] };
const yard = shipyardById("caleta-de-sal");

const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.addInitScript(([f]) => {
  localStorage.clear();
  localStorage.setItem("barcos:lang:v1", "es");
  localStorage.setItem("barcos:fleet:v1", f);
  localStorage.setItem("barcos:mode:v1", "conquista");
}, [JSON.stringify(fleet)]);
await page.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
await page.waitForTimeout(3000);

const snap = () => page.evaluate(() => {
  const s = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "{}");
  const w = s.world ? JSON.parse(s.world) : null;
  const f = w?.yards?.forts?.["caleta-de-sal"];
  return {
    ship: w?.ship ? { x: Math.round(w.ship.x), y: Math.round(w.ship.y) } : null,
    hud: document.querySelector("#hud-hull")?.textContent?.trim(),
    fortKeys: Object.keys(w?.yards?.forts ?? {}),
    fort: f ? { st: f.status, hull: Math.round(f.condition?.hull ?? -1), rig: Math.round(f.condition?.rigging ?? -1), crew: Math.round(f.condition?.crew ?? -1), guns: Array.isArray(f.pieces) ? f.pieces.length : null } : null,
    theirs: [...document.querySelectorAll("#duel-theirs .duel-row")].map(r => ({ n: r.querySelector(".duel-name")?.textContent?.trim(), d: r.querySelector(".duel-distance")?.textContent?.trim(), b: [...r.querySelectorAll(".duel-fill")].map(x => x.style.width) })),
  };
});
console.log("A) partida nueva:", JSON.stringify(await snap()));

// Mover la capitana junto al astillero enemigo DENTRO del mundo ya sembrado, y recargar.
await page.evaluate(([yx, yy]) => {
  const s = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = JSON.parse(s.world);
  w.ship.x = yx; w.ship.y = yy - 400;
  s.world = JSON.stringify(w);
  localStorage.setItem("barcos:game:v1", JSON.stringify(s));
}, [yard.x, yard.y]);
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(3000);
for (let i = 0; i < 3; i++) { await page.waitForTimeout(2500); console.log(`B${i}) `, JSON.stringify(await snap())); }
if (errs.length) console.log("errors:", errs.join(" | "));
await browser.close();
