import { chromium } from "playwright";

import { commodityById } from "../src/data/naval-data.js";
import { createTerrain, depthAt, terrainIslands } from "../src/model/terrain.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { canFish, fishableGrounds, freeRoomKg, FISHING } from "../src/model/fishing.js";
import { createWorld, serializeWorld } from "../src/model/world.js";

/**
 * Browser smoke for la pesca (S437-S440). Needs the local server on 8765.
 *
 * What it measures, on the real screen:
 *   1. the sea opens on a caladero and shows it: the shoal next to the coast carries a mark, and the
 *      water of that mark is water the model calls fishable (S440);
 *   2. a captain in open water is REFUSED: P says why and lands nothing (S437);
 *   3. she sails into the shoal, P starts the fishing, and after a stretch of game time the HOLD has
 *      the catch and the HUD says she is fishing (S438/S440);
 *   4. what the screen loaded is what the model says it should be, measured in node with the same
 *      model the page runs — the smoke never trusts the screen's own arithmetic.
 *
 * The fixture is a real seed, a real hull and a real ground found by measuring the sea, so nothing
 * here is a coordinate written by hand.
 */

const SEED = 4;
const HULL_ID = "barca-costera";

/** A real hull from the shipyard's builder, with the load a fresh voyage starts with. */
const design = buildShip(
  {
    hullId: HULL_ID,
    batteries: [],
    crew: { marino: 20, artillero: 2, soldado: 6 },
    days: 20,
    cargoKg: 0,
    ballastKg: 0,
    equipmentKg: 0,
    reserveKg: 0,
  },
  1_000_000,
);
if (!design?.feasible) throw new Error("smoke setup failed: the fishing hull no longer builds");
const captain = { ...toRuntimeShip(design, { name: "Pescadora" }), id: "capFish", commandId: "capFish", yardId: null };
const fleet = { v: 1, captainId: captain.id, ships: [captain] };

/* ------------------------------------------------- the ground, measured in the model */

const terrain = createTerrain({ seed: SEED });
const grounds = fishableGrounds(terrain);
if (grounds.length === 0) throw new Error(`smoke setup failed: seed ${SEED} marks no caladero`);

/** The widest marked ground, which is the one with the most room to sail into. */
const ground = grounds.reduce((best, entry) => (entry.widthM > best.widthM ? entry : best), grounds[0]);

/** The island that ground belongs to, so the approach can be sailed from the open sea. */
const island = terrainIslands(terrain).reduce((nearest, entry) => {
  const distance = Math.hypot(entry.x - ground.x, entry.y - ground.y);
  return !nearest || distance < nearest.distance ? { ...entry, distance } : nearest;
}, null);

/** A point `metres` seaward of the ground, on the same bearing: where the voyage starts. */
const seaward = (metres) => ({
  x: ground.x + Math.cos(ground.angle) * metres,
  y: ground.y + Math.sin(ground.angle) * metres,
});

const start = seaward(260);
if (depthAt(terrain, start.x, start.y) <= 0) throw new Error("smoke setup failed: the start point is on land");

/** The world the sea will open on: the captain off the shoal, her bow pointed at the coast. */
const world = createWorld(SEED, { ...captain, x: start.x, y: start.y }, 0, fleet, "batalla-nivel");
world.encounters = [];
world.ship = { ...world.ship, x: start.x, y: start.y, heading: ground.angle + Math.PI, currentSpeedKn: 0 };
const seedWorld = serializeWorld(world);

/** The model's verdict for the captain at a point, with a given hold: what the screen must agree with. */
const verdictAt = (point, holdKg = 0) =>
  canFish({ world: { seed: SEED }, hull: { ...captain, ...point }, hold: { manifest: [], cargoKg: holdKg } });

if (!verdictAt(start).ok) {
  // The start point is in open water by construction: the model must refuse it, or the smoke's
  // "refused in open water" check below would be measuring nothing.
  const offshore = verdictAt(start);
  if (offshore.ok) throw new Error("smoke setup failed: the start point is already a caladero");
}
if (!verdictAt(ground).ok) throw new Error(`smoke setup failed: the marked ground is not fishable (${verdictAt(ground).reason})`);

const unitKg = commodityById(FISHING.commodityId).kgPerUnit;
const roomKg = freeRoomKg(captain, { manifest: [], cargoKg: 0 });

/* ---------------------------------------------------------------- the browser */

const browser = await chromium.launch();
const failures = [];
const errors = [];
/** The hold before and after the trip, so the report says what the catch really was. */
let beforeFishingKg = 0;
let afterFishingKg = 0;
let afterFishingManifest = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

  await page.addInitScript(
    ([fleetJson, gameJson]) => {
      localStorage.setItem("barcos:lang:v1", "es");
      localStorage.setItem("barcos:fleet:v1", fleetJson);
      localStorage.setItem("barcos:game:v1", gameJson);
    },
    [JSON.stringify(fleet), JSON.stringify({ gold: 5000, world: seedWorld })],
  );

  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);
  check(errors.length === 0, `the sea must open without console errors, got ${JSON.stringify(errors.slice(0, 3))}`);

  /** The captain's place and load as the sea has them, read from the world it autosaves. */
  const liveShip = async () => {
    const saved = await page.evaluate(() => {
      const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
      if (!game?.world) return null;
      const world = JSON.parse(game.world);
      return { x: world.ship?.x ?? null, y: world.ship?.y ?? null, cargoKg: world.ship?.cargoKg ?? null };
    });
    return saved;
  };

  /** The hold of the captain as the fleet sheet has it: what she really carries. */
  const fleetHold = async () => {
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null"));
    const ship = (saved?.ships ?? []).find((entry) => entry.id === captain.id) ?? null;
    return { manifest: ship?.manifest ?? [], cargoKg: Number(ship?.cargoKg) || 0 };
  };

  const hudFishing = async () => {
    const row = page.locator("#hud-fishing-row");
    const visible = (await row.count()) > 0 && (await row.isVisible());
    return {
      visible,
      text: visible ? String(await page.locator("#hud-fishing").textContent()) : "",
      title: visible ? String(await page.locator("#hud-fishing-row").getAttribute("title")) : "",
    };
  };

  /* ---------------- 1. S437: in open water the key is refused, and nothing comes aboard */

  const openedAt = await liveShip();
  check(Boolean(openedAt), "the sea must autosave a world to read the captain from");
  const opened = verdictAt(openedAt ?? start);
  check(opened.ok === false, `S437: the voyage must open in open water, the model says ${opened.reason}`);

  await page.keyboard.press("p");
  await page.waitForTimeout(900);
  const refused = await fleetHold();
  check(refused.cargoKg === 0, `S437: a refused fishing must land nothing, the hold has ${refused.cargoKg} kg`);
  check((await hudFishing()).visible === false, "S437: a refused fishing must not open the fishing row");
  check(errors.length === 0, `S437: the refusal must not raise, got ${JSON.stringify(errors.slice(0, 3))}`);

  /* ---------------- 2. S440: the caladero is drawn on the water */

  // The mark is painted in world metres, so the smoke projects the ground to the screen the same way
  // the sea does: the camera follows the captain, at the shipped scale of 0.4 px per metre.
  const markPixel = await page.evaluate(
    ([groundX, groundY, shipX, shipY]) => {
      const canvas = document.querySelector("#sea-canvas");
      const ctx = canvas.getContext("2d");
      const scale = 0.4;
      const px = Math.round(window.innerWidth / 2 + (groundX - shipX) * scale);
      const py = Math.round(window.innerHeight / 2 + (groundY - shipY) * scale);
      const read = (x, y, size = 16) => {
        const data = ctx.getImageData(Math.max(0, x - size), Math.max(0, y - size), size * 2, size * 2).data;
        // The mark's own colour: a pale teal that is greener and bluer than the sea it sits on.
        let best = 0;
        for (let index = 0; index < data.length; index += 4) {
          const [r, g, b] = [data[index], data[index + 1], data[index + 2]];
          if (g > 150 && b > 150 && g > r + 20 && b > r + 20) best += 1;
        }
        return best;
      };
      return { mark: read(px, py), open: read(Math.round(window.innerWidth / 2), Math.round(window.innerHeight * 0.9)) };
    },
    [ground.x, ground.y, openedAt?.x ?? start.x, openedAt?.y ?? start.y],
  );
  check(
    markPixel.mark > markPixel.open,
    `S440: the caladero must be marked on the water (mark ${markPixel.mark} teal px vs open sea ${markPixel.open})`,
  );

  /* ---------------- 3. she sails in, fishes, and the hold says so */

  await page.keyboard.press("w");
  let arrived = null;
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    await page.waitForTimeout(500);
    const ship = await liveShip();
    if (!ship || !Number.isFinite(ship.x)) continue;
    if (verdictAt(ship).ok) {
      arrived = ship;
      break;
    }
  }
  check(Boolean(arrived), "S438: the captain must be able to sail into the shoal the smoke marked");
  // Stop her way: a hull making speed leaves the ground before the net is full.
  await page.keyboard.press("s");
  await page.keyboard.press("s");
  await page.keyboard.press("s");
  await page.waitForTimeout(1200);

  const beforeFishing = await fleetHold();
  await page.keyboard.press("p");
  await page.waitForTimeout(1500);
  const fishing = await hudFishing();
  check(fishing.visible, "S440: the HUD must say she is fishing");
  check(/pescando/.test(fishing.text), `S440: the HUD must say she is fishing, it says «${fishing.text}»`);
  check(/kg/.test(fishing.text), `S440: the HUD must say what she carries and what is left, it says «${fishing.text}»`);
  check(/Caladero/.test(fishing.title), `S440: the HUD must name the ground, it says «${fishing.title}»`);

  // Time warp makes the game seconds pass faster, which is what the catch is measured in.
  await page.keyboard.press("t");
  await page.keyboard.press("t");
  await page.waitForTimeout(9000);

  const afterFishing = await fleetHold();
  check(
    afterFishing.cargoKg > beforeFishing.cargoKg,
    `S438: the catch must load the hold (${beforeFishing.cargoKg} -> ${afterFishing.cargoKg} kg)`,
  );
  const caught = afterFishing.manifest.find((entry) => entry.commodityId === FISHING.commodityId) ?? null;
  check(Boolean(caught), `S438: the catch must be a manifest line, the hold has ${JSON.stringify(afterFishing.manifest)}`);
  check(
    afterFishing.manifest.length === 1,
    `S438: the catch must be ONE commodity, the hold has ${JSON.stringify(afterFishing.manifest)}`,
  );
  check(
    Boolean(caught) && afterFishing.cargoKg === caught.units * unitKg,
    `S438: the hold's weight must be the manifest's own (${afterFishing.cargoKg} kg vs ${caught?.units} x ${unitKg})`,
  );
  check(
    afterFishing.cargoKg <= roomKg,
    `S438: the hold may never pass the budget's room (${afterFishing.cargoKg} of ${roomKg} kg)`,
  );

  const hudAfter = await hudFishing();
  check(/pescando|bodega/.test(hudAfter.text), `S440: the HUD must keep saying what she has, it says «${hudAfter.text}»`);
  check(errors.length === 0, `the fishing must not raise, got ${JSON.stringify(errors.slice(0, 3))}`);

  /* ---------------- 4. the screen's world agrees with the model */

  const finalShip = await liveShip();
  check(Boolean(finalShip), "the sea must still be autosaving after the fishing");
  check(
    Number(finalShip?.cargoKg) === afterFishing.cargoKg,
    `the hull on the water must carry the hold the fleet sheet has (${finalShip?.cargoKg} vs ${afterFishing.cargoKg})`,
  );

  await page.screenshot({ path: "/tmp/smoke-fishing.png" });
  beforeFishingKg = beforeFishing.cargoKg;
  afterFishingKg = afterFishing.cargoKg;
  afterFishingManifest = afterFishing.manifest;
} finally {
  await browser.close();
}

console.log(
  JSON.stringify(
    {
      seed: SEED,
      ground: { x: Math.round(ground.x), y: Math.round(ground.y), widthM: Math.round(ground.widthM), depth: Number(ground.depth.toFixed(2)) },
      island: island ? { id: island.id, distanceM: Math.round(island.distance) } : null,
      roomKg,
      hold: { before: beforeFishingKg, after: afterFishingKg, manifest: afterFishingManifest },
      failures,
      errors: errors.slice(0, 5),
    },
    null,
    2,
  ),
);
if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-fishing: all checks passed");
