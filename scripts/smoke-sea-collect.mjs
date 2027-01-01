import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { es } from "../src/i18n/es.js";

/**
 * Browser smoke for S158: the pick-up order is a round, not a loop.
 *
 * The player reported (verbatim): "cuando le das a la tecla G recogida de doblones, entra en
 * un ciclo, seleccion de destello, ir a destello recoger doblones, y empieza otra vez". The
 * sea tops its treasures back up to the zone's quota on every tick, so waiting for an empty
 * sea never ends. The claims that matter:
 *
 *   - G starts the order and the banner says so;
 *   - the captain collects the buoys she set out for, and the order then ENDS by itself;
 *   - she does not keep sailing after the round is over.
 */

const ship = toRuntimeShip(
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
    12000,
  ),
  { name: "Santa Ana" },
);

// Fill the initial treasure quota with nearby, uniquely named buoys. Otherwise the first tick
// seeds distant buoys before G and reuses fixture ids, making this a much longer round.
const world = {
  v: 1,
  seed: 7,
  rngState: 7,
  nextId: 1000,
  gold: 0,
  timeS: 0,
  ship: { x: 210, y: 70, heading: 0, currentSpeedKn: 0, speedKn: ship.speedKn },
  escorts: [],
  encounters: [
    { id: 901, type: "treasure", x: 320, y: 90, gold: 60, zoneId: "costera" },
    { id: 902, type: "treasure", x: 200, y: 260, gold: 60, zoneId: "costera" },
    { id: 903, type: "treasure", x: 150, y: -120, gold: 60, zoneId: "costera" },
    ...Array.from({ length: 7 }, (_, i) => ({
      id: 904 + i, type: "treasure", x: 320 + i, y: 90, gold: 60, zoneId: "costera",
    })),
  ],
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 950 }, locale: "es-AR" });
const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

await page.addInitScript(
  ([shipsJson, worldJson]) => {
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", shipsJson);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, world: worldJson }));
  },
  [JSON.stringify({ v: 1, captainId: ship.id, ships: [{ ...ship, commandId: ship.id, yardId: null }] }), JSON.stringify(world)],
);

await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await page.waitForTimeout(700);

// The saved world is updated every three seconds; it records both the order and encounters.
const readGame = () => page.evaluate(() => {
  const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
  return { gold: game.gold, world: typeof game.world === "string" ? JSON.parse(game.world) : game.world };
});
const before = (await readGame()).gold;
await page.keyboard.press("g");
await page.waitForTimeout(400);
const started = await page.locator("#banner").textContent();
check(started === es["sea.banner.collectOn"].replace("{name}", ship.name),
  `S158: G must start the round, banner said "${started}"`);

// Wait for an autosave with the order, then one without it. The completion banner can be
// overwritten by a treasure banner in the same tick (sea.js), so it is not an end signal.
const namedIds = world.encounters.map((entry) => entry.id);
let observedOrder = false;
let ended = false;
let snapshot;
for (let i = 0; i < 120 && !ended; i += 1) {
  await page.waitForTimeout(500);
  snapshot = await readGame();
  const destination = snapshot.world?.order?.destination;
  if (destination?.kind === "pickUp") observedOrder = true;
  else if (observedOrder && !destination) ended = true;
}
const collected = snapshot.gold - before;
const remaining = snapshot.world?.encounters?.filter((entry) => namedIds.includes(entry.id)).map((entry) => entry.id) ?? namedIds;
check(observedOrder, "S158: G must persist a pick-up order");
check(ended, `S158: the round must end by itself, order is ${JSON.stringify(snapshot.world?.order)}`);
check(remaining.length === 0, `S158: the round must collect its named buoys, remaining ${JSON.stringify(remaining)}`);
const expectedGold = world.encounters.reduce((sum, entry) => sum + entry.gold, 0);
check(collected >= expectedGold, `S158: the round must collect the buoys it set out for, collected ${collected} of ${expectedGold} gold`);

// Once the round is over she is not sailing to another one. Wait through another autosave.
await page.waitForTimeout(3200);
const after = await readGame();
check(
  after.gold === before + collected,
  `S158: the order must stop when the round is over, gold went from ${before + collected} to ${after.gold}`,
);
check(!after.world?.order?.destination, `S158: the order must stay ended, order is ${JSON.stringify(after.world?.order)}`);

await page.screenshot({ path: "/tmp/sea-collect.png" });
await browser.close();
console.log(JSON.stringify({ errors, failures, collected, started, observedOrder, ended, remaining, order: after.world?.order }, null, 2));
if (failures.length > 0) process.exit(1);
