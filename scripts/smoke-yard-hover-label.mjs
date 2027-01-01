import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createWorld, serializeWorld, shipyardsOf } from "../src/model/world.js";

/**
 * Browser smoke for S409: the sea says the NAME of the shipyard under the pointer.
 *
 * The player asked for it (verbatim): "cuando pase el raton por un astillero me tiene que decir el
 * nombre de ese astillero". The sea already lit the anchor on hover and said nothing about which
 * harbour it was, so two yards side by side were the same ring.
 *
 * The name is a DOM label (`#yard-label`), not a glyph on the canvas, so this measures exactly what
 * the player reads: the element is hidden over open water, says the yard's name when the pointer is
 * on her, and is hidden again when the pointer leaves.
 */

const built = buildShip(
  {
    hullId: "galeon-pequeno",
    batteries: [
      { pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
      { pieceId: "minion", qty: 2, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
    ],
    crew: { marino: 34, artillero: 10, soldado: 26 },
    days: 45,
    cargoKg: 0,
    ballastKg: 3_000,
    equipmentKg: 2_500,
    reserveKg: 1_500,
  },
  8000,
);
if (!built?.feasible) {
  console.error("smoke setup failed: the starter ship no longer builds");
  process.exit(1);
}

const captain = { ...toRuntimeShip(built, { name: "Santa Ana" }), id: "capA", commandId: "capA", yardId: null };
const fleet = { v: 1, captainId: "capA", ships: [captain] };

const world = createWorld(4242, captain, 0, fleet, "batalla-nivel");
world.encounters = [];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });

const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

await page.addInitScript(
  ([fleetJson, gameJson]) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.removeItem("barcos:current-ship:v1");
    localStorage.setItem("barcos:game:v1", gameJson);
  },
  [JSON.stringify(fleet), JSON.stringify({ gold: 5000, world: serializeWorld(world) })],
);

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await page.waitForTimeout(1200);

const labelText = async () => {
  const label = page.locator("#yard-label");
  const hidden = await label.evaluate((node) => node.classList.contains("is-hidden"));
  return hidden ? null : (await label.textContent())?.trim() ?? "";
};

/* ------------------------------------ S409: open water says nothing */

await page.mouse.move(60, 60);
await page.waitForTimeout(200);
check((await labelText()) === null, "S409: open water must not show a yard name");

/* ---------------------- S409: the pointer on an anchor says which yard it is */

// The yard to hover is the one the sea placed nearest the captain, found through the same model the
// page uses, and then converted to screen pixels the way the sea converts a point.
const target = await page.evaluate(() => {
  const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const saved = JSON.parse(game.world);
  const ship = saved.ship;
  return { x: ship.x, y: ship.y, seed: saved.seed, yards: saved.yards ?? null };
});
const yard = shipyardsOf(world).find((entry) => entry && Number.isFinite(entry.x)) ?? null;
check(Boolean(yard), "S409: the sea must have a placed yard to hover");

if (yard) {
  // The camera looks at the captain, and the sea draws at 0.4 px per metre.
  const PX_PER_M = 0.4;
  const px = 1400 / 2 + (yard.x - target.x) * PX_PER_M;
  const py = 900 / 2 + (yard.y - target.y) * PX_PER_M;
  if (px > 0 && px < 1400 && py > 0 && py < 900) {
    await page.mouse.move(px, py);
    await page.waitForTimeout(300);
    const shown = await labelText();
    check(shown !== null, `S409: hovering the anchor at ${Math.round(px)},${Math.round(py)} must show the yard's name`);
    check(
      Boolean(shown) && shown.length > 0 && !shown.startsWith("shipyard.") && !shown.includes("undefined"),
      `S409: the label must say a real name, it said "${shown}"`,
    );
    // And leaving the anchor hides it again.
    await page.mouse.move(60, 60);
    await page.waitForTimeout(200);
    check((await labelText()) === null, "S409: leaving the anchor must hide the name");
  } else {
    failures.push(`S409: the yard is off screen at ${Math.round(px)},${Math.round(py)}`);
  }
}

console.log(JSON.stringify({ yard: yard?.id ?? null, failures, errors }, null, 2));
if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-yard-hover-label: all checks passed");

await browser.close();
