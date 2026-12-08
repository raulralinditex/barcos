import { chromium } from "playwright";
import { SHIPYARDS } from "../src/data/naval-data.js";
import { berthsOf } from "../src/model/quay.js";

/**
 * Browser smoke for S290 and S292: the player's own hulls moored at a shipyard are DRAWN on the
 * map, each in her berth, bow to the quay; the overflow goes to the second ring; a hull with no
 * berth (`berth: null`) is not drawn at all.
 *
 * The player asked for it (verbatim): "unos muelles en los astilleros donde los barcos que esten
 * en el astillero se puedan ver amarrados en el mapa", and chose "sólo tus barcos" (enemies are
 * not drawn moored) and "segundo anillo" for the surplus.
 *
 * What this measures, through the real screen and real saves: the sea is opened as a WATCHER (a
 * captain moored at a yard, so nothing sails and nothing departs), the camera follows the hull the
 * world save carries, and the canvas pixels at the screen position of a berth are sampled.
 *
 * The berth position is turned into screen pixels with the same projection the sea uses: the view
 * is centred on the captain, one screen px is `PX_PER_M` metres, and the canvas is scaled by the
 * device pixel ratio. A berth of the home yard is used, which lies OUTSIDE the yard's ring
 * (120 m and 170 m against a 110 m mooring ring), so the only thing painted there is water and the
 * hull this smoke is looking for.
 */

const PX_PER_M = 0.4; // `src/ui/sea.js:228`
const VIEWPORT = { width: 1500, height: 950 };

/** The colours a moored allied hull is painted with, and no other thing on the water uses. */
const HULL_COLOURS = [
  [0x3c, 0x5a, 0x7a], // procedural ally hull, `#3c5a7a`
  [0x17, 0x36, 0x5d], // illustrated ally atlas, `#17365d`
  [0x62, 0x48, 0x3b], // illustrated ally atlas, `#62483b`
];
const COLOUR_TOLERANCE = 26;

const home = SHIPYARDS.find((yard) => yard.home) ?? SHIPYARDS[0];
const berths = berthsOf(home);
if (berths.length < 8) throw new Error("smoke setup failed: the home yard needs both rings of berths");

/** A hull `deserializeFleet` keeps: a finite `speedKn` and a string id (see `fleet.js:771`). */
const hull = (id, over = {}) => ({
  id,
  name: id,
  hullId: "galeon-pequeno",
  country: "espana",
  commandId: "cap",
  sails: true,
  speedKn: 6,
  loadFraction: 0.4,
  condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
  crew: { marino: 25, artillero: 4, soldado: 10 },
  crewAlive: { marino: 25, artillero: 4, soldado: 10 },
  batteries: [],
  days: 30,
  cargoKg: 0,
  ballastKg: 0,
  equipmentKg: 0,
  reserveKg: 0,
  capacityKg: 100000,
  paidGold: 10000,
  ...over,
});

/**
 * The world the sea opens on: the captain is the hull the camera follows, parked far enough from
 * the yard that its berths are all on screen, and no enemy is seeded so nothing else is painted.
 */
const world = (x, y) => ({
  v: 1,
  seed: 424242,
  rngState: 424242,
  nextId: 900,
  gold: 5000,
  timeS: 0,
  ship: { id: "cap", x, y, heading: 0, currentSpeedKn: 0, speedKn: 6 },
  encounters: [],
  activeId: "cap",
});

const browser = await chromium.launch();
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

try {
  const page = await browser.newPage({ viewport: VIEWPORT });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));

  /** Seed the saves from the shipyard screen and reload, so the sea boots on them. */
  const seed = async (ships, worldSave) => {
    await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
    await page.evaluate(({ fleet, worldJson }) => {
      localStorage.setItem("barcos:lang:v1", "es");
      localStorage.setItem("barcos:fleet:v1", JSON.stringify(fleet));
      localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, world: worldJson }));
      // Nothing in the sea may be reloaded from a previous leg of this smoke.
      localStorage.removeItem("barcos:current-ship:v1");
      localStorage.removeItem("barcos:arrival:v1");
    }, {
      fleet: { v: 1, captainId: "cap", ships },
      worldJson: JSON.stringify(worldSave),
    });
    await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
    // The sea paints from `requestAnimationFrame`; a watcher never moves, so two frames are enough.
    await page.waitForTimeout(1500);
  };

  /**
   * Count the hull pixels in a box around the screen position of one berth, and report where the
   * sample was taken so a failure can be read without re-running the smoke. `half` is the side of
   * the box in screen pixels: the anchor sample uses a tighter box, because the flag and the
   * ring's own furniture sit around the yard centre.
   */
  const sample = async (berth, { half = 35 } = {}) => page.evaluate(({ berth, colours, tolerance, pxPerM, half }) => {
    const canvas = document.querySelector("#sea-canvas");
    const dpr = window.devicePixelRatio || 1;
    const save = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const view = JSON.parse(save?.world ?? "null")?.ship ?? { x: 0, y: 0 };
    const x = window.innerWidth / 2 + (berth.x - view.x) * pxPerM;
    const y = window.innerHeight / 2 + (berth.y - view.y) * pxPerM;
    const ctx = canvas.getContext("2d");
    const left = Math.max(0, Math.round((x - half) * dpr));
    const top = Math.max(0, Math.round((y - half) * dpr));
    const width = Math.min(canvas.width - left, Math.round(2 * half * dpr));
    const height = Math.min(canvas.height - top, Math.round(2 * half * dpr));
    const data = ctx.getImageData(left, top, width, height).data;
    let matches = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      for (const [r, g, b] of colours) {
        if (Math.abs(data[i] - r) <= tolerance &&
            Math.abs(data[i + 1] - g) <= tolerance &&
            Math.abs(data[i + 2] - b) <= tolerance) {
          matches += 1;
          break;
        }
      }
    }
    return {
      x: Math.round(x),
      y: Math.round(y),
      onScreen: x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight,
      matches,
    };
  }, { berth, colours: HULL_COLOURS, tolerance: COLOUR_TOLERANCE, pxPerM: PX_PER_M, half });

  const watcherOf = async () => page.evaluate(() => {
    const fleet = JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null");
    return (fleet?.ships ?? []).map((ship) => ({ id: ship.id, berth: ship.berth, yardId: ship.yardId }));
  });

  /* ------------------------------------------- 1. a hull in the first ring is drawn there */

  await seed([hull("cap", { yardId: home.id, berth: 0 })], world(300, 0));
  const moored = await watcherOf();
  check(moored[0]?.berth === 0, `S290: the seed must keep berth 0, the sheet says ${JSON.stringify(moored)}`);

  const firstRing = await sample(berths[0]);
  check(firstRing.onScreen, `S290: the first berth must be on screen, it is at ${firstRing.x},${firstRing.y}`);
  check(
    firstRing.matches > 40,
    `S290: a hull moored in the first ring must be drawn at her berth (${firstRing.x},${firstRing.y}); ` +
      `only ${firstRing.matches} hull pixels were painted there`,
  );

  /* ------------------------------------------- 2. a hull with no berth is not drawn */

  await seed([hull("cap", { yardId: home.id, berth: null })], world(300, 0));
  const unberthed = await sample(berths[0]);
  check(
    unberthed.matches <= 2,
    `S292: a hull with no berth must not be drawn at a berth; ${unberthed.matches} hull pixels ` +
      `were painted at ${unberthed.x},${unberthed.y}`,
  );

  /* ------------------------------------------- 3. the overflow ring is drawn too (S292) */

  const secondRingBerth = berths.find((berth) => berth.ring === 2);
  await seed([hull("cap", { yardId: home.id, berth: secondRingBerth.index })], world(300, 0));
  const secondRing = await sample(secondRingBerth);
  check(
    secondRing.onScreen,
    `S292: the second ring must be on screen, it is at ${secondRing.x},${secondRing.y}`,
  );
  check(
    secondRing.matches > 40,
    `S292: a hull in the overflow ring must be drawn at her berth (${secondRing.x},${secondRing.y}); ` +
      `only ${secondRing.matches} hull pixels were painted there`,
  );

  /* ------------------------------------------- 4. she is drawn ONLY in her berth (S295) */

  // The player decided (verbatim): "Dibujar sólo en su plaza". The watcher stand-in sits on the
  // yard's anchor, so the sea used to paint her twice: once here and once at her berth. The same
  // fixture as the first check, with the camera on the anchor (the stand-in's world position).
  await seed([hull("cap", { yardId: home.id, berth: 0 })], world(home.x, home.y));
  const anchor = await sample(home, { half: 12 });
  const berthUnderAnchor = await sample(berths[0], { half: 12 });
  check(
    anchor.onScreen,
    `S295: the yard centre must be on screen, it is at ${anchor.x},${anchor.y}`,
  );
  check(
    berthUnderAnchor.matches > 40,
    `S295: the moored captain must still be drawn in her berth (${berthUnderAnchor.x},${berthUnderAnchor.y}); ` +
      `only ${berthUnderAnchor.matches} hull pixels were painted there`,
  );
  check(
    anchor.matches <= 12,
    `S295: in watcher mode a moored captain must be drawn only in her berth, never also at her ` +
      `world position (the anchor): ${anchor.matches} hull pixels were painted at ` +
      `${anchor.x},${anchor.y}`,
  );

  check(errors.length === 0, `the sea must not throw: ${errors.join(" | ")}`);
} finally {
  await browser.close();
}

if (failures.length > 0) {
  console.error(`SMOKE FAILED: ${failures.join(" | ")}`);
  process.exit(1);
}
console.log(
  `SMOKE OK: a hull moored in the first ring is drawn at her berth, the overflow ring is drawn too, ` +
    `a hull with no berth is not drawn, and a moored watcher is drawn only in her berth`,
);
