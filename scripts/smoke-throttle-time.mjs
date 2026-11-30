import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for S183, driven through the keyboard and read off the screen.
 *
 * The player asked (verbatim): "cuando despues de darle varias veces a la flecha arriba
 * llega a su tope, si le volvemos a dar es como si dieramos a la tecla T x2, x4,x8 y si le
 * damos a la flecha abajo x8,x4 x2 o empezamos a disminuir la velocidad".
 *
 * The two readings are the HUD's own: the sail percentage in `#hud-throttle` and the
 * multiplier in `#time-badge` (hidden at x1). The clock itself is proved by the world
 * clock, the same way `smoke-time.mjs` proves T, so a badge that lies cannot pass.
 */

const runtime = toRuntimeShip(
  buildShip(
    {
      hullId: "galeon-pequeno",
      batteries: [
        { pieceId: "minion", qty: 3, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
        { pieceId: "minion", qty: 3, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
      ],
      crew: { marino: 34, artillero: 10, soldado: 26 },
      days: 45,
      cargoKg: 6_000,
      ballastKg: 3_000,
      equipmentKg: 2_500,
      reserveKg: 1_500,
    },
    12000,
  ),
  { name: "Golden Hind" },
);

// Far from the port and from everything else: nothing to dock at, nothing to fight.
const world = {
  v: 1,
  seed: 99,
  rngState: 99,
  nextId: 900,
  gold: 0,
  timeS: 0,
  ship: { x: 1200, y: 0, heading: 0, currentSpeedKn: 0, speedKn: runtime.speedKn },
  encounters: [],
};

const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
await page.addInitScript(
  ([shipJson, worldJson]) => {
    localStorage.setItem("barcos:lang:v1", "es");
    const s = JSON.parse(shipJson);
    localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, ships: [s], captainId: s.id }));
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, world: worldJson }));
  },
  [JSON.stringify(runtime), JSON.stringify(world)],
);
await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await page.waitForTimeout(500);

/** The sail the HUD says the captain is carrying, as a whole percentage. */
const sail = async () => {
  const text = (await page.locator("#hud-throttle").textContent()) ?? "";
  return Number(text.replace(/[^0-9]/g, ""));
};
/** The multiplier on the badge, or 1 while the badge is hidden. */
const clock = async () => {
  const badge = page.locator("#time-badge");
  if (await badge.isHidden()) return 1;
  const text = (await badge.textContent()) ?? "";
  return Number(text.replace(/[^0-9]/g, ""));
};
/** World seconds elapsed in `ms` of real time, read off the save the page writes on close. */
async function rate(ms) {
  const read = () =>
    page.evaluate(() => {
      window.dispatchEvent(new Event("beforeunload"));
      const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
      return JSON.parse(game.world).timeS;
    });
  const before = await read();
  await page.waitForTimeout(ms);
  return ((await read()) - before) / (ms / 1000);
}

const tap = async (key) => {
  await page.keyboard.press(key);
  await page.waitForTimeout(90);
};

/* S183-A — four taps of the up arrow set full sail and leave the clock alone. */

const ladder = [];
for (let i = 0; i < 4; i += 1) {
  await tap("ArrowUp");
  ladder.push({ sail: await sail(), clock: await clock() });
}
check(
  ladder.map((step) => step.sail).join(",") === "25,50,75,100",
  `the up arrow does not set one step of sail per tap: ${JSON.stringify(ladder)}`,
);
check(
  ladder.every((step) => step.clock === 1),
  `the clock moved before the sail was full: ${JSON.stringify(ladder)}`,
);

/* S183-B — at the top, each further tap is a tap of T, and the clock really runs faster. */

const climbing = [];
for (const expected of [2, 4, 8]) {
  await tap("ArrowUp");
  const shown = await clock();
  climbing.push(shown);
  check(shown === expected, `at full sail the up arrow should reach ×${expected}, badge says ×${shown}`);
  check((await sail()) === 100, `the sail changed while climbing the clock (${await sail()} %)`);
}
check(climbing.join(",") === "2,4,8", `the clock did not climb ×2, ×4, ×8: ${climbing.join(",")}`);
const banner = (await page.locator("#banner").textContent()) ?? "";
check(/×8/.test(banner), `the banner does not announce the multiplier the arrow set: "${banner}"`);
const fast = await rate(1200);
check(fast > 6.4 && fast < 10, `the world clock is not running at ×8 after the arrows (${fast.toFixed(2)}x)`);

/* S183-B — at ×8 there is nothing above: the tap changes nothing. */

await tap("ArrowUp");
check((await clock()) === 8, `the up arrow left ×8 (badge ×${await clock()})`);
check((await sail()) === 100, `the up arrow at ×8 took sail off (${await sail()} %)`);

/* S183-C — going down, the clock comes off first and the sail is kept. */

for (const expected of [4, 2, 1]) {
  await tap("ArrowDown");
  const shown = await clock();
  check(shown === expected, `the down arrow should unwind to ×${expected}, badge says ×${shown}`);
  check((await sail()) === 100, `the sail gave way before the clock was back at ×1 (${await sail()} %)`);
}
const back = await rate(1200);
check(back > 0.8 && back < 1.25, `the world clock did not come back to real time (${back.toFixed(2)}x)`);

/* S183-D — at ×1 the down arrow takes sail off, and stops at nothing. */

for (const expected of [75, 50, 25, 0]) {
  await tap("ArrowDown");
  check((await sail()) === expected, `the down arrow should leave ${expected} % of sail, got ${await sail()} %`);
  check((await clock()) === 1, `the clock moved below ×1 (×${await clock()})`);
}
await tap("ArrowDown");
check((await sail()) === 0, `the down arrow took sail below nothing (${await sail()} %)`);

/* S183-E — a held key never changes the clock.
   Playwright's `keyboard.down` does not auto-repeat (the OS does), so the repeat is fed as
   the browser really sends it: the same keydown with `repeat: true`. That is the flag the
   sea reads, and the point of the rule: leaning on the arrow sets sail and stops there. */

const repeatArrow = async (key, times) => {
  await page.evaluate(
    ([k, n]) => {
      for (let i = 0; i < n; i += 1) {
        window.dispatchEvent(new KeyboardEvent("keydown", { key: k, repeat: true, bubbles: true }));
      }
    },
    [key, times],
  );
  await page.waitForTimeout(150);
};

await repeatArrow("ArrowUp", 8);
check((await sail()) === 100, `a repeated up arrow did not set full sail (${await sail()} %)`);
check((await clock()) === 1, `a repeated up arrow ran the clock up by itself (×${await clock()})`);

/* S183-F — W and S are sail only: they stop at the ends and never touch the clock. */

for (let i = 0; i < 4; i += 1) await tap("s");
check((await sail()) === 0, `four taps of S did not take the sail off (${await sail()} %)`);
check((await clock()) === 1, `S changed the clock (×${await clock()})`);
await tap("s");
check((await sail()) === 0, `S took sail below nothing (${await sail()} %)`);
for (let i = 0; i < 5; i += 1) await tap("w");
check((await sail()) === 100, `W did not set full sail (${await sail()} %)`);
check((await clock()) === 1, `W changed the clock (×${await clock()})`);
await tap("w");
check((await clock()) === 1, `W at full sail climbed the clock (×${await clock()})`);

/* The help line tells the player the arrows now carry both ladders (S183-F). */

const help = (await page.locator(".hud-help").textContent()) ?? "";
check(/↑/.test(help) && /↓/.test(help), `the help line does not mention the arrows: "${help}"`);
check(/W \/ S/.test(help), `the help line no longer mentions W / S: "${help}"`);

await page.close();
await browser.close();

if (errors.length) failures.push(`console errors: ${errors.join(" | ")}`);
console.log(JSON.stringify({ ladder, climbing, fast, back, failures }, null, 2));
if (failures.length) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("SMOKE OK: the arrows carry the sail and then the clock, and W/S stay sail only");
