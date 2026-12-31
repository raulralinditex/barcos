import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for S167: the fog of war.
 *
 * The player asked for it (verbatim): "ahora vamos a hacer niebla, todo el mapa tiene niebla
 * y no se ve ningun barco, segun van navegando tus barcos vas descubriendo el mapa, lo
 * implementamos con una flag en configuraciones niebla si o no". Then she reported the first
 * build (verbatim): "cuando activo la niebla no la veo".
 *
 * That report is the shape of this smoke. It walks the player's own road: an OLD save (no
 * discovery record, like a voyage in progress), the switch turned on in Configuración, and
 * the sea. The first build opened such a save "fully discovered", wrote that to disk on the
 * first autosave, and the switch did nothing.
 *
 * The claims, measured through the screen and the saves:
 *   1. the switch exists in Configuración and is stored;
 *   2. an old save opens DARK, not "complete";
 *   3. the water far from the fleet is actually painted over (a pixel of the canvas);
 *   4. sailing lights more of the sea, and what was lit stays lit;
 *   5. with the fog off nothing is hidden and nothing is recorded.
 */

const ship = toRuntimeShip(
  buildShip(
    {
      hullId: "galeon-pequeno",
      batteries: [],
      crew: { marino: 20 },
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

/** A voyage in progress, written before the fog existed: no `discovered` field at all. */
const oldWorld = () => ({
  v: 1,
  seed: 4,
  rngState: 4,
  nextId: 500,
  gold: 20000,
  timeS: 0,
  ship: { x: 900, y: 300, heading: 0, currentSpeedKn: 0, speedKn: ship.speedKn },
  escorts: [],
  level: 1,
  levelEnemies: [],
  levelVictories: 0,
  order: { throttle: 0, turn: 0 },
  squadrons: [],
  encounters: [],
  activeId: ship.id,
});

const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const open = async () => {
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 }, locale: "es-AR" });
  const page = await context.newPage();
  // Capture the fog draw on its own transparent canvas, using the sea's actual transform,
  // opacity and interpolation. Scene edges under the fog must not count as edges in the fog.
  await page.addInitScript(() => {
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (image, ...args) {
      if (window.captureFog && this.canvas.id === "sea-canvas" && this.globalAlpha === 0.93) {
        const layer = document.createElement("canvas");
        layer.width = this.canvas.width;
        layer.height = this.canvas.height;
        const ctx = layer.getContext("2d");
        ctx.setTransform(this.getTransform());
        ctx.globalAlpha = this.globalAlpha;
        ctx.imageSmoothingEnabled = this.imageSmoothingEnabled;
        ctx.imageSmoothingQuality = this.imageSmoothingQuality;
        drawImage.call(ctx, image, ...args);
        const dpr = window.devicePixelRatio || 1;
        const row = ctx.getImageData(Math.round(600 * dpr), Math.round(window.innerHeight / 2 * dpr), Math.round(380 * dpr), 1).data;
        let min = 255, max = 0, worst = 0;
        for (let i = 3; i < row.length; i += 4) {
          min = Math.min(min, row[i]);
          max = Math.max(max, row[i]);
          if (i > 3) worst = Math.max(worst, Math.abs(row[i] - row[i - 4]));
        }
        window.fogEdge = { min, max, worst };
        window.captureFog = false;
      }
      return drawImage.call(this, image, ...args);
    };
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await page.addInitScript(
    ([fleetJson, worldJson]) => {
      if (localStorage.getItem("barcos:fleet:v1")) return;
      localStorage.setItem("barcos:lang:v1", "es");
      localStorage.setItem("barcos:fleet:v1", fleetJson);
      localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 20000, world: worldJson }));
    },
    [
      JSON.stringify({ v: 1, captainId: ship.id, ships: [{ ...ship, commandId: ship.id, yardId: null }] }),
      JSON.stringify(oldWorld()),
    ],
  );
  return { page, context };
};

/** The discovery record the sea wrote, flushed first. */
const discovered = async (page) => {
  await page.evaluate(() => window.dispatchEvent(new Event("beforeunload")));
  return page.evaluate(() => {
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const world = game?.world ? JSON.parse(game.world) : null;
    return world?.discovered ?? null;
  });
};

/** Whether the sea canvas is painted dark at a corner far from the ship: the fog itself. */
const cornerIsDark = (page) =>
  page.evaluate(() => {
    const canvas = document.querySelector("#sea-canvas");
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    // The bottom-left corner: the fleet is in the middle, so this is water it has not lit.
    const [r, g, b] = ctx.getImageData(Math.round(8 * dpr), Math.round((window.innerHeight - 8) * dpr), 1, 1).data;
    return r + g + b < 120;
  });

/** Sample the actual painted veil: a hard grid jumps in alpha, a feathered edge does not. */
const edgeStep = async (page) => {
  await page.evaluate(() => { window.fogEdge = null; window.captureFog = true; });
  await page.waitForFunction(() => window.fogEdge !== null, null, { timeout: 8000 });
  return page.evaluate(() => window.fogEdge);
};

/* ------------------------- 1: the switch, turned on the way the player does */

const on = await open();
await on.page.goto("http://localhost:8765/config.html", { waitUntil: "networkidle" });
await on.page.waitForTimeout(900);
const switchBox = on.page.locator('input[id="field-fog.enabled"]');
check((await switchBox.count()) === 1, "S167-A: Configuración must have the fog switch");
check(
  (await on.page.locator('label[for="field-fog.enabled"]').textContent())?.trim() === "Niebla de guerra",
  "S167-H: the fog switch must be named, not a raw key",
);
check((await on.page.locator('input[id="field-fog.rule"]').count()) === 1, "S167-D: the visibility rule must be a setting");
check(
  (await on.page.locator('input[id="field-fog.revealRadiusM"]').count()) === 1,
  "S167-C: the reveal radius must be a setting",
);
await switchBox.check({ force: true });
await on.page.locator("#settings-apply").click();
await on.page.waitForTimeout(400);
check(
  await on.page.evaluate(() => (localStorage.getItem("barcos:settings:v1") ?? "").includes('"fog.enabled":1')),
  "S167-A: turning the switch on must be stored",
);

/* ------------------------- 2 and 3: an old save opens dark, and the sea is painted over */

await on.page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await on.page.waitForTimeout(1500);
const opened = await discovered(on.page);
check(opened !== null, "S167-F: the sea save must carry a discovery record");
check(opened?.complete === false, "S167-F: an old save must open dark, not 'fully discovered'");
check(
  (opened?.cells?.length ?? 0) > 0 && opened.cells.length < 400,
  `S167-C: the fleet must light the water around it and no more, it lit ${opened?.cells?.length} cells`,
);
check(await cornerIsDark(on.page), "S167-B: the water far from the fleet must be painted over by the fog");
const edge = await edgeStep(on.page);
check(edge.max - edge.min > 150, `S167-B: the sampled row must cross the fog edge, alpha range is ${edge.min}–${edge.max}`);
check(edge.worst * 3 < 90, `S167-B: the edge of the lit water must be soft, the biggest one-pixel alpha jump is ${edge.worst}`);

/* ------------------------- 4: sailing lights more, and keeps what it lit */

const before = opened.cells.length;
await on.page.keyboard.down("w");
await on.page.waitForTimeout(6000);
await on.page.keyboard.up("w");
const after = await discovered(on.page);
check(after.cells.length > before, `S167-C: sailing must light more sea, it went ${before} → ${after.cells.length} cells`);
check(
  opened.cells.every((cell) => after.cells.includes(cell)),
  "S167-B: what was discovered must stay discovered",
);
check(await cornerIsDark(on.page), "S167-B: the far corner must still be dark after a short sail");
await on.context.close();

/* ------------------------- 5: with the fog off nothing is hidden or recorded */

const off = await open();
await off.page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await off.page.waitForTimeout(1500);
check(!(await cornerIsDark(off.page)), "S167-A: with the fog off the corner must be plain sea");
const record = await discovered(off.page);
check(
  (record?.cells?.length ?? 0) === 0,
  `S167-A: with the fog off nothing must be recorded, it recorded ${record?.cells?.length} cells`,
);
await off.context.close();

/* ------------------------- 6: a fight is not hidden, whatever the reveal radius */

// The smallest radius the settings allow is 100 m, and a hostile engages from far beyond it.
// The combat panel listed a sail that was shooting at her while the water where it lay was
// painted over: the fog hides sails, not a battle (S167-G).
const fighting = {
  id: 601,
  type: "enemy",
  x: 1350,
  y: 300,
  hullId: "patache",
  zoneId: "costera",
  level: 1,
  engaged: true,
  heading: 0,
  currentSpeedKn: 0,
  drift: { heading: 0, speedKn: 0 },
  combat: {
    name: "Patache",
    status: "fighting",
    condition: { hull: 95, rigging: 95, crew: 100, morale: 100 },
    crew: { marino: 14, artillero: 2, soldado: 4 },
    initialCrew: 20,
    crewMin: 6,
    hullToughness: 1,
    maxSpeedKn: 0.01,
    pieces: [],
    damageDealt: { babor: 0, estribor: 0 },
    crewDamagePool: 0,
  },
};
const fight = await browser.newContext({ viewport: { width: 1000, height: 700 }, locale: "es-AR" });
const fightPage = await fight.newPage();
fightPage.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
await fightPage.addInitScript(
  ([fleetJson, worldJson]) => {
    if (localStorage.getItem("barcos:fleet:v1")) return;
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 20000, world: worldJson }));
    localStorage.setItem("barcos:settings:v1", JSON.stringify({ "fog.enabled": 1, "fog.revealRadiusM": 100 }));
  },
  [
    JSON.stringify({ v: 1, captainId: ship.id, ships: [{ ...ship, commandId: ship.id, yardId: null }] }),
    JSON.stringify({ ...oldWorld(), levelEnemies: [601], encounters: [fighting] }),
  ],
);
await fightPage.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await fightPage.waitForTimeout(800);
check(
  /Patache/.test((await fightPage.locator("#duel-roster").textContent()) ?? ""),
  "S167-G: the combat panel must list the sail that is fighting",
);
// 450 m east of the ship at 0.4 px/m is 180 px to the right of the centre; a little below the
// sail is open water inside the clearing the fog leaves around a hostile in the fight.
const beside = await fightPage.evaluate(() => {
  const ctx = document.querySelector("#sea-canvas").getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const [r, g, b] = ctx.getImageData(Math.round((window.innerWidth / 2 + 180) * dpr), Math.round((window.innerHeight / 2 + 50) * dpr), 1, 1).data;
  return r + g + b;
});
check(beside > 120, `S167-G: the water around a hostile in the fight must not be painted over, the pixel is ${beside}`);
await fight.close();

await browser.close();

if (errors.length > 0) {
  console.error("Console errors:");
  for (const error of errors) console.error(`  - ${error}`);
}
if (failures.length > 0) {
  console.error(`\n${failures.length} check(s) failed:`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log("smoke-fog: all checks passed");
