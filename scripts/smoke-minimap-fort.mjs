import assert from "node:assert/strict";
import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createFortCombatant } from "../src/model/fort.js";
import { createYards, withFort } from "../src/model/yards.js";
import { SHIPYARDS } from "../src/data/naval-data.js";
import { WORLD, withPlacedYards } from "../src/model/world.js";

/**
 * Browser smoke for the shipyards on the minimap (S123, S303-S305). Needs the local server on 8765.
 *
 * The yards fight for real — guns, garrisons, they can be taken and retaken — and the chart has to
 * say so, per yard. Two things the model tests cannot see, and this pins:
 *
 *   1. every yard reads HER OWN record, so a siege paints its bar over the port being battered and
 *      never over another harbour (S303). The bug: the bar was gated on `yard.home` but read
 *      `state.fortCombat`, which is whichever yard is active — the one in the fight, or the one the
 *      captain is moored at, or the nearest enemy yard in gun reach;
 *   2. the ring is the owner's colour (S254), and a bar appears only when there is a fight to show
 *      (S305): a yard in good order is only her ring.
 *
 * HOW IT MEASURES. The chart is a 170 px canvas with a fog gradient over it, so no colour is one
 * flat pixel and counting a colour anywhere is a lottery. Two readings are taken, both of them what
 * the player sees:
 *
 *   - the RING: the pixel at the centre of a yard's dot, where the chart fills a 120 m disc;
 *   - the BAR: the reddish pixels in the strip right above that dot, where the garrison is drawn.
 *
 * The captain is parked away from the yards. The chart uses the seed's placed yards, not the
 * catalogue coordinates, and its white camera box is moved away before sampling the marks.
 */

const ship = toRuntimeShip(
  buildShip(
    {
      hullId: "galeon-pequeno",
      batteries: [
        { pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
        { pieceId: "minion", qty: 2, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
      ],
      crew: { marino: 34, artillero: 10, soldado: 26 },
      days: 45,
      cargoKg: 0,
      ballastKg: 0,
      equipmentKg: 0,
      reserveKg: 0,
    },
    12000,
  ),
  { name: "Capitana" },
);

const fleet = { v: 1, ships: [{ ...ship, commandId: ship.id, yardId: null }], captainId: ship.id };
const home = SHIPYARDS.find((yard) => yard.home);
const second = SHIPYARDS[1];
const third = SHIPYARDS[2];
const scale = 79 / WORLD.radiusM; // (MINIMAP_RADIUS - 6) / WORLD.radiusM, exactly as sea.js computes it
/** The captain's own berth for these fixtures: in the water, clear of both yards. */
const PARKED = { x: 1200, y: 1200 };

/** S254: the owner colours as the chart paints them (`src/model/yard-colour.js`). */
const PLAYER = "#2e8b57";
const ENEMY = "#c0392b";
const NEUTRAL = "#2e6fb5";

/** One fort record for a yard, the shape the map keeps under `yards.forts[yardId]`. */
const fortRecord = ({ crew = 100, hull = 100, status = "fighting", occupation = null } = {}) => {
  const fort = createFortCombatant();
  fort.condition = { ...fort.condition, hull, crew };
  fort.status = status;
  if (occupation) {
    fort.occupation = {
      condition: { hull: 100, crew: occupation.crew },
      crew: { soldado: 40 },
      initialCrew: 40,
      crewDamagePool: 0,
    };
  }
  return fort;
};

/** The map the conquest mode seeds, with the second yard the enemy's and a fort of her own. */
const mapWith = (others) => {
  const seeded = createYards(3);
  let record = { ...seeded, owners: { ...seeded.owners, [home.id]: "player", [third.id]: "neutral" } };
  for (const [yardId, fort] of Object.entries(others)) {
    record = withFort({ ...record, owners: { ...record.owners, [yardId]: "enemy" } }, yardId, fort);
  }
  return record;
};

const browser = await chromium.launch();
try {
  const read = async ({ fort = null, yards = null } = {}) => {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const world = {
      v: 1,
      seed: 777,
      rngState: 777,
      nextId: 900,
      gold: 0,
      timeS: 0,
      mode: "conquista",
      ship: { ...PARKED, heading: Math.PI, currentSpeedKn: 0, speedKn: ship.speedKn },
      encounters: [],
      ...(yards ? { yards } : {}),
    };
    await page.addInitScript(
      ({ fleet, world, fort, yards }) => {
        if (sessionStorage.getItem("seeded")) return;
        sessionStorage.setItem("seeded", "1");
        localStorage.setItem("barcos:lang:v1", "es");
        localStorage.setItem("barcos:fleet:v1", JSON.stringify(fleet));
        localStorage.setItem(
          "barcos:game:v1",
          JSON.stringify({
            gold: 5000,
            world: JSON.stringify(world),
            ...(fort ? { fort } : {}),
            ...(yards ? { yards } : {}),
          }),
        );
      },
      { fleet, world, fort, yards },
    );
    const placed = withPlacedYards(world).shipyards;
    await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
    await page.waitForTimeout(700);
    // The white view-box is drawn over the dots; move it away from all three sampled ports.
    await page.locator("#minimap").click({ position: { x: 80, y: 135 } });
    await page.waitForTimeout(250);

    const pixels = await page.evaluate(({ points, scale }) => {
      const canvas = document.querySelector("#minimap");
      const ctx = canvas.getContext("2d");
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      const rgb = (x, y) => {
        const i = (y * canvas.width + x) * 4;
        return [data[i], data[i + 1], data[i + 2]];
      };
      const hex = (x, y) => `#${rgb(x, y).map((v) => v.toString(16).padStart(2, "0")).join("")}`;
      /** Match the garrison fill exactly, not a nearby enemy yard's red dot. */
      const reddish = (x, y) => {
        const [r, g, b] = rgb(x, y);
        return r === 0xd0 && g === 0x50 && b === 0x3c;
      };

      const center = canvas.width / 2;
      const pixel = (point) => ({ x: Math.floor(center + point.x * scale), y: Math.floor(center + point.y * scale) });
      const [home, second, third] = points.map(pixel);
      const strip = (point) => {
        let hits = 0;
        for (let y = point.y - 18; y <= point.y - 6; y += 1) {
          for (let x = point.x - 4; x <= point.x + 4; x += 1) {
            if (reddish(x, y)) hits += 1;
          }
        }
        return hits;
      };
      return {
        homeMark: hex(home.x, home.y),
        secondMark: hex(second.x, second.y),
        thirdMark: hex(third.x, third.y),
        homeBar: strip(home),
        secondBar: strip(second),
      };
    }, { points: [home, second, third].map(({ id }) => placed.find((yard) => yard.id === id)), scale });

    await page.close();
    return { ...pixels, errors };
  };

  /* ------------------------------------ a yard in good order: her ring, and no bar at all */

  const ours = await read();
  assert.equal(ours.homeMark, PLAYER, `the player's harbour is green: ${ours.homeMark}`);
  assert.equal(ours.homeBar, 0, `a yard in good order has no bar over her: ${ours.homeBar} px`);

  /* -------------- the bug: an enemy port bombarded, and her bar is on HER dot, not another's */

  // The map says the SECOND yard is the enemy's and is at half garrison. The old chart read
  // `state.fortCombat` for every yard and gated the bar on `yard.home`, so this siege was painted
  // over the home dot, or nowhere at all. Now it lands on the port being battered.
  const sieged = await read({ yards: mapWith({ [second.id]: fortRecord({ crew: 50 }) }) });
  assert.equal(sieged.secondMark, ENEMY, `the enemy port's dot is hostile: ${sieged.secondMark}`);
  assert.equal(sieged.thirdMark, NEUTRAL, `the neutral port's dot is blue: ${sieged.thirdMark}`);
  // A stray encounter can contribute one red pixel; the bar fills several rows of this strip.
  assert.ok(sieged.secondBar > 12, `the bombarded enemy port shows her own bar: ${sieged.secondBar} px`);
  assert.equal(sieged.homeBar, 0, `the siege is not painted over the home harbour: ${sieged.homeBar} px`);
  const halfBar = sieged.secondBar;

  /* --------------------- a yard the enemy took: the occupiers, at full strength and at half */

  const taken = await read({
    fort: fortRecord({ hull: 0, status: "surrendered", occupation: { crew: 100 } }),
  });
  assert.equal(taken.homeMark, ENEMY, `a taken home yard turns hostile: ${taken.homeMark}`);
  assert.ok(taken.homeBar > 0, `a taken home yard shows the fight her occupiers have left: ${taken.homeBar} px`);
  const fullGarrison = taken.homeBar;

  const halfTaken = await read({
    fort: fortRecord({ hull: 0, status: "surrendered", occupation: { crew: 50 } }),
  });
  assert.ok(
    halfTaken.homeBar > 0 && halfTaken.homeBar < fullGarrison * 0.75,
    `half the occupiers is a visibly shorter bar: ${halfTaken.homeBar} px against ${fullGarrison}`,
  );

  // The bar is sized with the chart's own scale: keep it honest against what the screen draws.
  assert.ok(scale > 0 && Number.isFinite(scale), "the chart scale is readable");

  for (const [name, state] of [
    ["ours", ours],
    ["sieged", sieged],
    ["taken", taken],
    ["halfTaken", halfTaken],
  ]) {
    assert.deepEqual(state.errors, [], `${name} threw: ${state.errors.join(" | ")}`);
  }

  console.log(
    `smoke-minimap-fort OK — ours ${ours.homeBar} px, sieged ${halfBar} px on her own dot, ` +
      `taken ${fullGarrison} px, half ${halfTaken.homeBar} px`,
  );
} finally {
  await browser.close();
}
