/**
 * A capture of the coast, for looking at the islands with the eye (S346, S343).
 *
 * Not a test: it seeds a world, sails the camera to one island's shore and takes screenshots, so a
 * human can say whether the shape reads as an island or as a scribble. Prints the terrain numbers it
 * used, so the picture is a measurement and not a decoration.
 */
import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createTerrain, depthAt, shoreRadiusAt } from "../src/model/terrain.js";

const SEED = Number(process.argv[2]) || 4;
const terrain = createTerrain({ seed: SEED });
const island = [...terrain.islands].sort((a, b) => a.radiusM - b.radiusM)[Math.floor(terrain.islands.length / 2)];
const bearing = 0.6;
const shore = shoreRadiusAt(island, bearing);
const AT = {
  x: island.x + Math.cos(bearing) * (shore + island.shelfM * 1.2),
  y: island.y + Math.sin(bearing) * (shore + island.shelfM * 1.2),
};
const radii = [];
for (let i = 0; i < 96; i += 1) radii.push(shoreRadiusAt(island, (i / 96) * Math.PI * 2));
console.log(JSON.stringify({
  seed: SEED,
  island: island.id,
  radiusM: Math.round(island.radiusM),
  shoreM: Math.round(shore),
  wobble: `${Math.round(Math.min(...radii))}..${Math.round(Math.max(...radii))}`,
  depthAtCaptain: Number(depthAt(terrain, AT.x, AT.y).toFixed(2)),
  captain: AT,
}));

const ship = toRuntimeShip(
  buildShip(
    {
      hullId: "galeon-pequeno",
      batteries: [{ pieceId: "minion", qty: 3, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
      crew: { marino: 34, artillero: 10, soldado: 10 },
      days: 45,
      cargoKg: 0,
      ballastKg: 3_000,
      equipmentKg: 2_500,
      reserveKg: 1_500,
    },
    12000,
  ),
  { name: "Alfa" },
);

const world = {
  v: 1, seed: SEED, rngState: SEED, nextId: 500, gold: 20000, timeS: 0,
  ship: { ...AT, heading: 0, currentSpeedKn: 0, speedKn: ship.speedKn },
  escorts: [], level: 1, levelEnemies: [], levelVictories: 0,
  order: { throttle: 0, turn: 0 }, squadrons: [], encounters: [], activeId: ship.id,
};

const browser = await chromium.launch();
const errors = [];
const context = await browser.newContext({ viewport: { width: 1500, height: 1000 }, locale: "es-AR" });
const page = await context.newPage();
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
await page.addInitScript(
  ([fleetJson, worldJson]) => {
    localStorage.clear();
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 20000, world: worldJson }));
  },
  [JSON.stringify({ v: 1, captainId: ship.id, ships: [{ ...ship, commandId: ship.id, yardId: null }] }), JSON.stringify(world)],
);
await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await page.waitForTimeout(1500);
await page.locator("#sea-canvas").screenshot({ path: `/tmp/coast-${SEED}.png` });
await page.locator("#minimap").screenshot({ path: `/tmp/coast-${SEED}-chart.png` });
await page.screenshot({ path: `/tmp/coast-${SEED}-full.png` });
console.log(JSON.stringify({ errors }));
await browser.close();
