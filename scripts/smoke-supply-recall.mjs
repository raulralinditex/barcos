import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { serializeWorld, shipyardsOf, withPlacedYards } from "../src/model/world.js";
import { OWNER } from "../src/model/yards.js";

/**
 * S302: a dry squadron recalls to its nearest own placed yard, keeps that order across a real
 * reload, and takes on provisions when it ties up. Needs the local server on port 8765.
 */
const design = buildShip(
  { hullId: "galeon-pequeno", batteries: [], crew: { marino: 25, artillero: 4, soldado: 6 }, days: 45 },
  12000,
);
if (!design?.feasible) throw new Error("smoke setup failed: the ship is not feasible");
const captain = { ...toRuntimeShip(design, { name: "Alfa" }), id: "smoke-captain", yardId: null };
const owners = {
  "puerto-casa": OWNER.player,
  "cala-del-abismo": OWNER.player,
  "ensenada-abierta": OWNER.neutral,
  "caleta-de-sal": OWNER.enemy,
};
const map = { owners, forts: {} };
// The placed cala is not at its catalogue coordinates. Start outside its mooring ring, in water,
// with enough room to save and reload the order before the hull reaches the quay.
const placedCala = shipyardsOf(withPlacedYards({ seed: 7 })).find((yard) => yard.id === "cala-del-abismo");
const at = { x: placedCala.x, y: placedCala.y + 450 };

const errors = [];
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

function recordWith({ supplyS }) {
  const world = {
    mode: "conquista", seed: 7, rngState: 7, nextId: 900, gold: 4000, timeS: 0,
    ship: { ...at, heading: -Math.PI / 2, currentSpeedKn: 0, speedKn: design.speedKn, id: captain.id },
    escorts: [], activeId: captain.id, encounters: [], yards: map, conquestLevel: 1,
    order: { throttle: 0, turn: 0 }, squadrons: [],
  };
  return JSON.stringify({
    gold: 4000, markets: {}, supplyLeftS: supplyS, supplyByHull: { [captain.id]: supplyS },
    world: serializeWorld(world),
  });
}

async function openSea(browser, { supplyS, key }) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await page.addInitScript(([captain, record, key]) => {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, captainId: captain.id, ships: [captain] }));
    localStorage.setItem("barcos:game:v1", record);
  }, [captain, recordWith({ supplyS }), key]);
  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);
  return page;
}

// A beforeunload save reads the screen's live order, not merely the record left by the last page.
async function snapshot(page) {
  return page.evaluate(() => {
    window.dispatchEvent(new Event("beforeunload"));
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const fleet = JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null");
    return {
      world: JSON.parse(game?.world ?? "null"), supply: game?.supplyByHull?.["smoke-captain"],
      yardId: fleet?.ships?.find((ship) => ship.id === "smoke-captain")?.yardId,
      gold: game?.gold,
    };
  });
}

const browser = await chromium.launch();
try {
  const fine = await openSea(browser, { supplyS: 9000, key: "fine-seeded" });
  const kept = await snapshot(fine);
  check((kept.world?.order?.destination ?? null) === null, `S302: a squadron with supply must not be recalled: ${JSON.stringify(kept.world?.order)}`);
  await fine.close();

  const dry = await openSea(browser, { supplyS: 1, key: "dry-seeded" });
  const recalled = await snapshot(dry);
  check(recalled.supply === 0, `S302: the fixture must run dry, supply reads ${recalled.supply}`);
  // Rebuild the positions from the actual saved world's seed, and compare the exact anchor of the
  // nearest owned yard; being merely closer to it than another yard is not sufficient.
  const ownYards = shipyardsOf(withPlacedYards(recalled.world)).filter((yard) => recalled.world?.yards?.owners?.[yard.id] === OWNER.player);
  const nearest = ownYards.sort((a, b) => Math.hypot(a.x - at.x, a.y - at.y) - Math.hypot(b.x - at.x, b.y - at.y))[0];
  const destination = recalled.world?.order?.destination;
  check(Boolean(nearest && destination?.kind === "destination" && destination.x === nearest.x && destination.y === nearest.y),
    `S302-B: expected nearest placed own yard ${nearest?.id} at ${nearest?.x},${nearest?.y}, got ${JSON.stringify(destination)}`);

  await dry.reload({ waitUntil: "networkidle" });
  await dry.waitForTimeout(1000);
  const reloaded = await snapshot(dry);
  const restored = reloaded.world?.order?.destination;
  check(Boolean(destination && restored && restored.kind === destination.kind && restored.x === destination.x && restored.y === destination.y && reloaded.world?.order?.throttle === 1),
    `S302-D: live recall must survive reload, before ${JSON.stringify(destination)}, after ${JSON.stringify(restored)}`);

  // The actual voyage crosses the ring; opening the yard then saves the fleet and provisions.
  try { await dry.waitForURL(/\/index\.html/, { timeout: 30000 }); } catch { /* reported by S302-E below */ }
  const arrived = await snapshot(dry);
  await dry.reload({ waitUntil: "networkidle" });
  const persisted = await snapshot(dry);
  check(Boolean(nearest && arrived.yardId === nearest.id && arrived.supply > 0 && !arrived.world?.order?.destination &&
    persisted.yardId === nearest.id && persisted.supply === arrived.supply && persisted.gold === arrived.gold),
  `S302-E: arrival must moor, restock, clear the order and persist without changing the purse: ${JSON.stringify({ arrived, persisted })}`);
  await dry.close();
} finally {
  await browser.close();
}

if (errors.length || failures.length) {
  console.error(`SMOKE FAILED:\n${[...errors.map((error) => `console: ${error}`), ...failures].map((failure) => `- ${failure}`).join("\n")}`);
  process.exitCode = 1;
} else {
  console.log("SMOKE OK: S302 placed nearest own yard, reload, mooring and persisted provisions");
}
