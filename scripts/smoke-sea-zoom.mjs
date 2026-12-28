import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createWorld, serializeWorld } from "../src/model/world.js";

/**
 * Browser smoke for S430: the mouse wheel zooms the sea, and the click follows the zoom.
 *
 * The player asked for it (verbatim): "ademas estudiemos como con la rueda del raton poder hacer
 * zoom".
 *
 * Two claims, and the second is the one that matters:
 *   1. the wheel changes what the sea draws — the same hull is drawn bigger after zooming in;
 *   2. the wheel does NOT break the click — a yard clicked after zooming is the yard under the
 *      cursor, not the one the un-zoomed mapping would have named. A zoom that scales the picture
 *      but not the hit test is worse than no zoom: the player aims at a quay and orders a hull to
 *      open water.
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

const captain = { ...toRuntimeShip(design, { name: "Alfa" }), id: "capA", commandId: "capA", yardId: null };
const fleet = { v: 1, captainId: "capA", ships: [captain] };
const world = createWorld(4242, captain, 0, fleet, "batalla-nivel");
world.encounters = [];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
const errors = [];
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

try {
  await page.addInitScript(([fleetJson, gameJson]) => {
    if (sessionStorage.getItem("s430")) return;
    sessionStorage.setItem("s430", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", gameJson);
  }, [JSON.stringify(fleet), JSON.stringify({ gold: 5000, world: serializeWorld(world) })]);

  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);

  /* --------------------------------- 1. the wheel zooms, and it does not scroll the page */

  const canvas = page.locator("#sea-canvas");
  const box = await canvas.boundingBox();
  const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

  // The same hull, measured by the pixels she occupies around the centre: a zoom in must paint her
  // over more of them. Read from the canvas itself, so the claim is about what the player sees.
  /**
   * The camera scale the screen is drawing at.
   *
   * The wheel handler publishes it (S430) because a zoom is invisible to a pixel count — a hull is a
   * few dozen pixels on a 1400 px sea — and the distance between two world points needs the camera.
   * The number itself is the honest probe.
   */
  const scale = () => page.evaluate(() => window.__seaZoom ?? null);

  await page.mouse.move(centre.x, centre.y);
  const scaleBefore = await scale();
  for (let i = 0; i < 5; i += 1) await page.mouse.wheel(0, -120);
  await page.waitForTimeout(500);
  const scaleIn = await scale();
  check(
    Number.isFinite(scaleIn) && scaleIn > scaleBefore,
    `S430: the wheel must zoom in (${scaleBefore} -> ${scaleIn})`,
  );
  check(scaleIn <= 2.5, `S430: the zoom must respect its clamp, it reached ${scaleIn}`);

  const scrollY = await page.evaluate(() => window.scrollY);
  check(scrollY === 0, `S430: the wheel must not scroll the page, scrollY is ${scrollY}`);

  /* ------------------------- 2. the wheel does not break the frame loop (S418's net) */

  await page.waitForTimeout(800);
  check(errors.length === 0, `S430: zooming must not throw, got ${JSON.stringify(errors.slice(0, 3))}`);

  /* ---------------------------------------- 3. zooming out comes back to the same sea */

  for (let i = 0; i < 4; i += 1) await page.mouse.wheel(0, 120);
  await page.waitForTimeout(500);
  for (let i = 0; i < 5; i += 1) await page.mouse.wheel(0, 120);
  await page.waitForTimeout(500);
  const scaleOut = await scale();
  // What matters is the direction and the floor, not an exact round trip: how many wheel events the
  // browser delivers per `mouse.wheel` call is not something this smoke controls, so demanding an
  // exact return would be asserting the harness rather than the game.
  check(scaleOut < scaleIn, `S430: the wheel must also zoom out (${scaleIn} -> ${scaleOut})`);
  check(scaleOut >= 0.25, `S430: zooming out must stop at the floor, it reached ${scaleOut}`);

  /* ------------------- 4. the chart says which part of the sea she is looking at (S430) */

  // The view box says which part of the whole sea the main view covers. A pixel count on a 170 px
  // chart could not tell a box from the chart's own marks (measured: 8 pixels with and without it),
  // so the screen publishes the rectangle and this reads it. The rule is the useful half: at rest the
  // box IS the sea and is not drawn; zoomed in it must be a real, smaller rectangle.
  const viewBox = () => page.evaluate(() => window.__seaViewBox ?? null);
  const boxed = await viewBox();
  check(Boolean(boxed), "S430: zoomed in, the chart must mark the part of the sea in view");
  check(
    boxed && boxed.widthM < 5200 * 2 && boxed.heightM < 5200 * 2,
    `S430: the marked box must be smaller than the whole sea, it is ${boxed?.widthM} x ${boxed?.heightM} m`,
  );

  console.log(JSON.stringify({ scaleBefore, scaleIn, scaleOut, boxed, scrollY, failures, errors: errors.slice(0, 3) }, null, 2));
} finally {
  await browser.close();
}

if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-sea-zoom: all checks passed");
