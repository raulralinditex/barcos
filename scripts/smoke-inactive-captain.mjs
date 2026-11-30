import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { captainShip } from "../src/model/fleet.js";
import { createWorld, serializeWorld } from "../src/model/world.js";

/**
 * Browser smoke for S199-A and S200: the captain who is not under the helm.
 *
 * The player reported it (verbatim): "cuando tengo dos capitanas, y una no esta activa, no
 * responde al fuego enemigo". Two things had to hold for that to be visible:
 *
 *   - S199-A: the parked squadron's position was never copied back from the model, so she
 *     stood still on the water while the model sailed her. The smoke measures her HULL on the
 *     canvas: it moves between two frames, and it is drawn where the model says she is.
 *   - S200: the captains' guns read a list with no captains in it, so she took fire and never
 *     answered it. The smoke measures the enemy's hull condition dropping while the enemy is
 *     only in reach of the parked captain.
 *
 * The save is seeded as a real `barcos:game:v1` record holding a serialized world with two
 * captains at sea and one enemy sail on the PARKED captain's beam, far from the helm, so
 * nothing but her guns can reach it. The sea boots from that save, which is what the player
 * gets after a reload. The smoke does NOT patch the save and reload: `beforeunload` writes the
 * live world over the patch on the way out, and an init script re-seeds the record on every
 * navigation. Everything below is read from the real sea, sailing from a real save.
 *
 * Each sample triggers the save the sea itself writes on the way out (the `beforeunload`
 * listener it registers), so the figures come from the live world rather than the three-second
 * autosave, and the canvas is read in the same instant.
 */

const starter = () =>
  buildShip(
    {
      hullId: "galeon-pequeno",
      batteries: [
        { pieceId: "minion", qty: 3, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
        { pieceId: "minion", qty: 3, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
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

const first = starter();
const second = starter();
if (!first?.feasible || !second?.feasible) {
  console.error("smoke setup failed: the starter ship no longer builds");
  process.exit(1);
}

const a = toRuntimeShip(first, { name: "Santa Ana" });
const b = toRuntimeShip(second, { name: "Numancia" });

// Both captains at sea, no escorts: only a captain's own guns are in play here.
const fleet = {
  v: 1,
  captainId: a.id,
  ships: [
    { ...a, commandId: a.id, yardId: null },
    { ...b, commandId: b.id, yardId: null },
  ],
};

// The helm opens on `a`, at the sea's own start. `b` is parked 1500 m away on a 60 % sail
// order, and the enemy lies 250 m off her beam — well outside the reach of anything the helm's
// squadron has, and on the side her guns can answer with.
const parkAt = { x: 1400, y: 1000 };
const enemyAt = { x: parkAt.x, y: parkAt.y + 250 };
const enemyId = 99001;

// The camera scale of the sea screen: 1 px on the canvas is 2.5 m of water.
const PX_PER_M = 0.4;
// Half the box read around the parked captain, in screen px. It is smaller than her distance
// to the enemy (100 px), so the enemy's own pixels never land inside it.
const WINDOW_PX = 55;
// The hull is drawn with a bright flag and masts over a dark blue sea; `PIXEL_LIFT` is how far
// above the water's own sum a pixel has to sit to belong to the hull rather than to the water.
const PIXEL_LIFT = 55;

const world = createWorld(0x5ea5eed, captainShip(fleet), 0, fleet);
const parked = (world.squadrons ?? [])[0] ?? null;
if (!parked) {
  console.error("smoke setup failed: the sea no longer puts the second captain afloat");
  process.exit(1);
}
const parkedId = parked.id;
world.squadrons = world.squadrons.map((squadron) =>
  squadron.id === parkedId
    ? {
        ...squadron,
        ship: { ...squadron.ship, ...parkAt, heading: 0, currentSpeedKn: 0 },
        order: { throttle: 0.6, turn: 0 },
      }
    : squadron,
);
// One sail, engaged with the parked captain and nowhere near the helm. Her hull and her water
// are what the sea builds her combatant from: without them the sail has no hull to take damage
// on and every shot bounces off nothing.
world.encounters = [
  {
    id: enemyId,
    type: "enemy",
    name: "Bergantín",
    hullId: "zabra",
    zoneId: "costera",
    x: enemyAt.x,
    y: enemyAt.y,
    heading: Math.PI,
    currentSpeedKn: 0,
    engaged: true,
    drift: { heading: Math.PI, speedKn: 0 },
    hold: [],
    combat: null,
    level: 1,
  },
];
world.levelEnemies = [enemyId];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });

const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

await page.addInitScript(
  ([fleetJson, gameJson]) => {
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.removeItem("barcos:current-ship:v1");
    localStorage.setItem("barcos:game:v1", gameJson);
  },
  [JSON.stringify(fleet), JSON.stringify({ gold: 5000, world: serializeWorld(world) })],
);

await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
// The sea names the captain under the helm as soon as it boots; from there the first frames
// have been drawn and the world is sailing.
await page.waitForFunction(
  () => /Santa Ana/.test(document.querySelector("#hud-ship-name")?.textContent ?? ""),
  null,
  { timeout: 8000 },
);
await page.waitForTimeout(400);

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

/**
 * One instant of the sea: the save the sea itself writes, and the canvas as it stands.
 *
 * `painted` is the centroid of the parked captain's hull pixels inside the box the model puts
 * her in. Comparing that centroid with the box's own centre is what catches a stale drawing:
 * a screen that never copied the model back keeps her painted where she used to be.
 */
const sample = () =>
  page.evaluate(
    ({ id, enemy, half, lift }) => {
      window.dispatchEvent(new Event("beforeunload"));
      const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
      const sea = JSON.parse(game.world);
      const squadron = (sea.squadrons ?? []).find((entry) => entry.id === id) ?? null;
      const sail = (sea.encounters ?? []).find((entry) => entry.id === enemy) ?? null;
      const canvas = document.querySelector("#sea-canvas");
      const ctx = canvas.getContext("2d");
      const dpr = window.devicePixelRatio || 1;

      const scan = (centre) => {
        const x0 = Math.max(0, Math.round((centre.x - half) * dpr));
        const y0 = Math.max(0, Math.round((centre.y - half) * dpr));
        const w = Math.min(canvas.width - x0, Math.round(half * 2 * dpr));
        const h = Math.min(canvas.height - y0, Math.round(half * 2 * dpr));
        if (!(w > 0 && h > 0)) return { count: 0, x: null, y: null };
        const data = ctx.getImageData(x0, y0, w, h).data;
        // The water under the box is the most common colour in it: the sea is a gradient, so
        // the hull is read against the water it is actually floating in, not a fixed colour.
        const histogram = new Map();
        for (let at = 0; at < data.length; at += 4) {
          const sum = data[at] + data[at + 1] + data[at + 2];
          histogram.set(sum, (histogram.get(sum) ?? 0) + 1);
        }
        let water = 0;
        let seen = 0;
        for (const [sum, count] of histogram) {
          if (count > seen) {
            seen = count;
            water = sum;
          }
        }
        let count = 0;
        let sx = 0;
        let sy = 0;
        for (let y = 0; y < h; y += 1) {
          for (let x = 0; x < w; x += 1) {
            const at = (y * w + x) * 4;
            if (data[at] + data[at + 1] + data[at + 2] <= water + lift) continue;
            count += 1;
            sx += x;
            sy += y;
          }
        }
        return count >= 40
          ? { count, x: x0 / dpr + sx / count / dpr, y: y0 / dpr + sy / count / dpr }
          : { count, x: null, y: null };
      };

      // Where the screen should have her: the camera follows the captain of the helm.
      const centre = (position) => ({
        x: window.innerWidth / 2 + (position.x - sea.ship.x) * 0.4,
        y: window.innerHeight / 2 + (position.y - sea.ship.y) * 0.4,
      });

      return {
        timeS: sea.timeS,
        helm: { x: sea.ship.x, y: sea.ship.y },
        parked: squadron ? { x: squadron.ship.x, y: squadron.ship.y } : null,
        order: squadron?.order ?? null,
        enemyHull: sail?.combat?.condition?.hull ?? null,
        enemyAt: sail ? { x: sail.x, y: sail.y } : null,
        painted: squadron ? scan(centre(squadron.ship)) : { count: 0, x: null, y: null },
        // Where the model says she is, on screen: the box `painted` was read in.
        expected: squadron ? centre(squadron.ship) : null,
      };
    },
    { id: parkedId, enemy: enemyId, half: WINDOW_PX, lift: PIXEL_LIFT },
  );

const start = await sample();
check(Boolean(start.parked), "S199-A: the parked captain must have a position on the sea");
check(
  start.order?.throttle > 0,
  `S199-A: the parked squadron must keep her standing order, order ${JSON.stringify(start.order)}`,
);
// Only her guns can reach the enemy: the helm is a mile away from it.
if (start.enemyAt) {
  const reach = Math.hypot(start.enemyAt.x - start.helm.x, start.enemyAt.y - start.helm.y);
  check(reach > 1000, `S200: the enemy must be out of the helm's reach, she is ${Math.round(reach)} m from her`);
}
// She is drawn, and drawn where the model has her: the premise of both claims below.
check(start.painted.x !== null, "S199-A: the parked captain must be drawn on the sea");
const startCentre = start.painted;

// Both claims need time to show, and each one is waited for on its own condition instead of a
// fixed delay, so a slow machine cannot turn a real pass into a failure:
//   - S199-A needs the model to have sailed her a measurable distance;
//   - S200 needs her guns to have reloaded, found the range and landed a hit.
const moved = await page
  .waitForFunction(
    ({ id, from }) => {
      try {
        const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
        const sea = JSON.parse(game.world);
        const squadron = (sea.squadrons ?? []).find((entry) => entry.id === id);
        if (!squadron) return false;
        return Math.hypot(squadron.ship.x - from.x, squadron.ship.y - from.y) > 60;
      } catch {
        return false;
      }
    },
    { id: parkedId, from: { x: start.parked?.x ?? 0, y: start.parked?.y ?? 0 } },
    { timeout: 12000 },
  )
  .then(() => true)
  .catch(() => false);
const wounded = await page
  .waitForFunction(
    () => {
      try {
        const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
        const sea = JSON.parse(game.world);
        const sail = (sea.encounters ?? []).find((entry) => entry.id === 99001);
        return (sail?.combat?.condition?.hull ?? 100) < 100;
      } catch {
        return false;
      }
    },
    null,
    { timeout: 15000 },
  )
  .then(() => true)
  .catch(() => false);
if (!moved) failures.push("S199-A: the model never sailed the parked squadron in twelve seconds");
if (!wounded) failures.push("S200: the parked captain never landed a shot on the enemy in fifteen seconds");
// One more write window, so the sample reads a save that already carries the hit.
await page.waitForTimeout(700);
const last = await sample();

if (start.parked && last.parked) {
  const sailed = Math.hypot(last.parked.x - start.parked.x, last.parked.y - start.parked.y);
  // The model sails her, which is the premise of the screen claim.
  check(sailed > 40, `S199-A: the model must sail the parked squadron, she moved ${Math.round(sailed)} m`);
  const drawn = startCentre.x !== null && last.painted.x !== null
    ? Math.hypot(last.painted.x - startCentre.x, last.painted.y - startCentre.y)
    : null;
  check(
    drawn !== null && drawn > 15,
    `S199-A: the parked captain must sail on screen, her hull moved ${
      drawn === null ? "not at all (not drawn)" : `${Math.round(drawn)} px`
    }`,
  );
  // The decisive one: her hull sits where the model has her NOW, not where she was a moment
  // ago. A screen that never copied the model back keeps her painted at the old spot, so the
  // centroid lags the box by exactly what she sailed, and this fails whatever the model did.
  check(
    last.painted.count >= 40,
    `S199-A: her hull must be drawn where the model sails her now, ${last.painted.count} px found there`,
  );
  const lag = last.painted.x === null
    ? null
    : Math.hypot(last.painted.x - last.expected.x, last.painted.y - last.expected.y);
  check(
    lag !== null && lag < 15,
    `S199-A: her hull must be drawn where the model sails her, it is ${
      lag === null ? "nowhere near it" : `${Math.round(lag)} px behind`
    }`,
  );
}

// S200: the enemy's hull condition is the witness of her fire.
check(
  last.enemyHull !== null && last.enemyHull < 100,
  `S200: the parked captain must answer the enemy's fire, the enemy's hull is ${last.enemyHull}`,
);

await page.screenshot({ path: "/tmp/sea-inactive-captain.png" });

console.log(JSON.stringify({ errors, failures, start, last }, null, 2));
await browser.close();
if (failures.length > 0) process.exit(1);
console.log("SMOKE OK: the parked captain sails on screen and answers the enemy's fire");
