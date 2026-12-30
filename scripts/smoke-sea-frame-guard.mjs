import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createWorld, serializeWorld } from "../src/model/world.js";

/**
 * Browser smoke for S418: a bad frame must not freeze the sea.
 *
 * The player reported (verbatim): "cuando hay misiones de comercio cada cierto tiempo se queda
 * bloqueado el mapa y cuando se recarga la pagina vuelve a funcionar". The cause was a throw inside
 * the frame loop, outside the guard of `updateWorld`: the sale of a trade mission called a
 * `savePurse` the sea does not have, the `ReferenceError` escaped `frame`, and
 * `requestAnimationFrame` was never scheduled again. A reload brought the sea back because it threw
 * the broken state away.
 *
 * Two claims, measured on the real screen:
 *   1. the sea keeps drawing and moving after an exception inside a frame — the loop survives it;
 *   2. the sea's own clock keeps running afterwards, which is what "not frozen" means.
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
const failures = [];
const errors = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

  await page.addInitScript(() => {
    window.__seaFrames = 0;
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (callback) => raf((time) => {
      window.__seaFrames += 1;
      return callback(time);
    });
  });

  await page.addInitScript(([fleetJson, gameJson]) => {
    if (sessionStorage.getItem("s418-seeded")) return;
    sessionStorage.setItem("s418-seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", gameJson);
  }, [JSON.stringify(fleet), JSON.stringify({ gold: 5000, world: serializeWorld(world) })]);

  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);

  /** Frames the sea has run, counted by wrapping `requestAnimationFrame` before the page loads. */
  const frames = () => page.evaluate(() => window.__seaFrames);
  const worldTime = () => page.evaluate(() => {
    window.dispatchEvent(new Event("beforeunload"));
    const record = JSON.parse(localStorage.getItem("barcos:game:v1"));
    return JSON.parse(record.world).timeS;
  });

  /* ----------- 1. the sea is alive before the injection, so the test has a baseline */

  const before = await frames();
  await page.waitForTimeout(800);
  const idle = await frames();
  const timeBefore = await worldTime();
  check(idle > before, `S418: the sea must be drawing before the injection (${before} -> ${idle})`);

  /* --------- 2. break one frame on purpose, inside the frame body, and see it survive */

  // A throw from the canvas is raised inside `frameOnce` (drawSea), which is the same place
  // the `savePurse` ReferenceError of the trade loop was raised: past the guard of `updateWorld`.
  await page.evaluate(() => {
    const original = CanvasRenderingContext2D.prototype.clearRect;
    let thrown = false;
    window.__seaFrameThrew = 0;
    CanvasRenderingContext2D.prototype.clearRect = function patched(...args) {
      if (!thrown && this.canvas?.id !== "minimap") {
        thrown = true;
        window.__seaFrameThrew += 1;
        throw new ReferenceError("savePurse is not defined");
      }
      return original.apply(this, args);
    };
  });

  await page.waitForTimeout(600);
  const afterThrow = await frames();
  await page.waitForTimeout(1200);
  const later = await frames();
  const timeAfter = await worldTime();
  check(Number.isFinite(timeBefore) && timeAfter > timeBefore, `S418: world time must advance after the exception (${timeBefore} -> ${timeAfter})`);
  check((await page.evaluate(() => window.__seaFrameThrew)) === 1, "S418: the smoke must have thrown inside a frame");
  check(later > afterThrow + 5, `S418: the sea must keep drawing after a frame threw (${afterThrow} -> ${later})`);
} finally {
  await browser.close();
}

const expected = errors.filter((error) => /^sea: a frame step failed and was skipped ReferenceError: savePurse is not defined(?:\n|$)/.test(error));
const unexpected = errors.filter((error) => !expected.includes(error));
check(expected.length === 1, `S418: expected exactly one injected frame error, got ${expected.length}`);
check(unexpected.length === 0, `S418: unexpected browser errors: ${unexpected.join(" | ")}`);
console.log(JSON.stringify({ failures, errors }, null, 2));
if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-sea-frame-guard: all checks passed");
