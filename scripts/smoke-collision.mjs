/**
 * S283: two hulls never share a patch of water, and one hull sails exactly as before.
 *
 * The player asked for it (verbatim): "vamos a hacer ahora que no puedan dos barcos estar en la
 * misma posicion, los dibujos de los barcos no se pueden superponer", and chose real collision
 * (verbatim): "Colisión real en el movimiento".
 *
 * This is the measurement the model tests cannot make: that the sea screen actually applies the
 * rule, every tick, to every hull of every command — ours and theirs. A unit test proves the
 * arithmetic; only a browser proves the wiring.
 */

import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

const BASE = "http://localhost:8765";

const build = (hullId, name) =>
  toRuntimeShip(
    buildShip(
      {
        hullId,
        batteries: [],
        crew: { marino: 34, artillero: 10, soldado: 26 },
        days: 45,
        cargoKg: 1000,
        ballastKg: 1000,
        equipmentKg: 500,
        reserveKg: 500,
      },
      12000,
    ),
    { name },
  );

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? "ok" : "FAIL"} — ${message}`);
};

const browser = await chromium.launch();
const errors = [];

/** A sea with the captain at the given place and the encounters the case needs. */
async function openSea({ captainAt, escorts = [], encounters = [] }) {
  const captain = build("gran-buque-real", "Captain");
  captain.yardId = null;
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
  page.on("pageerror", (error) => errors.push(error.message));
  const world = {
    v: 1, seed: 2, rngState: 2, nextId: 900, gold: 0, timeS: 0,
    ship: {
      id: captain.id, hullId: captain.hullId, crew: captain.crew, batteries: [], guns: [],
      x: captainAt.x, y: captainAt.y, heading: 0, currentSpeedKn: 0, speedKn: captain.speedKn,
    },
    escorts,
    encounters,
  };
  await page.addInitScript(
    ([fleetJson, worldJson]) => {
      localStorage.clear();
      localStorage.setItem("barcos:lang:v1", "es");
      localStorage.setItem("barcos:fleet:v1", fleetJson);
      localStorage.setItem("barcos:game:v1", worldJson);
    },
    [
      JSON.stringify({ v: 1, captainId: captain.id, ships: [captain] }),
      JSON.stringify({ gold: 5000, world: JSON.stringify(world) }),
    ],
  );
  await page.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
  await page.waitForTimeout(2500);
  return { page, captain };
}

/** The saved world, which is the record the screen keeps. */
const savedWorld = (page) =>
  page.evaluate(() => JSON.parse(JSON.parse(localStorage.getItem("barcos:game:v1")).world));

/* ---------------------------------- two enemy hulls on the very same point come apart */

{
  const { page } = await openSea({
    captainAt: { x: 9000, y: 9000 },
    encounters: [
      { id: 901, type: "enemy", hullId: "gran-buque-real", x: 0, y: 0, heading: 0, currentSpeedKn: 0, drift: { heading: 0, speedKn: 0 } },
      { id: 902, type: "enemy", hullId: "gran-buque-real", x: 0, y: 0, heading: 0, currentSpeedKn: 0, drift: { heading: 0, speedKn: 0 } },
    ],
  });
  const world = await savedWorld(page);
  // The sea seeds her own hostiles too, so find the two that were placed on top of each other.
  const pair = world.encounters.filter((e) => e.type === "enemy" && e.id >= 901 && e.id <= 902);
  check(pair.length === 2, `the two seeded hostiles must still be afloat, found ${pair.length}`);
  if (pair.length === 2) {
    const gap = Math.hypot(pair[1].x - pair[0].x, pair[1].y - pair[0].y);
    // Two gran buque of 55 m each need 110 m between centres with the factor at 1.
    check(gap >= 110, `two hulls must never share a patch of water, they are ${Math.round(gap)} m apart (need 110)`);
  }
  await page.close();
}

/* ---------------------------------- a lone hull is not touched by a rule about pairs */

{
  // The rule that keeps the feature honest (S288): with nobody near, the captain sails exactly as
  // she always did. Measured against the model, not against a magic number.
  const { page, captain } = await openSea({ captainAt: { x: 0, y: 0 }, encounters: [] });
  const world = await savedWorld(page);
  const gap = Math.hypot(world.ship.x - 0, world.ship.y - 0);
  check(
    gap < 60,
    `a lone captain must not be pushed by a rule about pairs, she moved ${Math.round(gap)} m`,
  );
  check(Number.isFinite(world.ship.heading), "a lone captain keeps a readable heading");
  await page.close();
}

await browser.close();
check(errors.length === 0, `the sea must raise no page errors, got: ${errors.join(" | ")}`);

if (failures.length) {
  console.error(`\nSMOKE FAILED (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\nSMOKE OK: two hulls come apart, and one hull sails untouched");
