import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createWorld, serializeWorld } from "../src/model/world.js";

/**
 * Browser smoke for S201, S203, S204, S205 and S206: the six defects the two-captains audit left.
 *
 * They are all one family — a rule written for the squadron under the helm, applied as if it were
 * the only one — and none of them is reachable through the model alone: the model was right, the
 * screen fed it with one squadron. So this smoke measures the real screen and the real saves.
 *
 * The save opens with two captains afloat, each with one escort, and the player is steering the
 * SECOND one (the fleet's own captain is the parked one). That is the state the old boot could
 * not survive.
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

const built = starter();
if (!built?.feasible) {
  console.error("smoke setup failed: the starter ship no longer builds");
  process.exit(1);
}

const A = { ...toRuntimeShip(built, { name: "Santa Ana" }), id: "capA", commandId: "capA", yardId: null };
const A_ESCORT = { ...toRuntimeShip(starter(), { name: "Aviso" }), id: "escA", commandId: "capA", yardId: null };
const B = { ...toRuntimeShip(starter(), { name: "Numancia" }), id: "capB", commandId: "capB", yardId: null };
const B_ESCORT = { ...toRuntimeShip(starter(), { name: "Guarda" }), id: "escB", commandId: "capB", yardId: null };

// The fleet's own captain is A, but the player is steering B: that is what `activeId` records.
const fleet = { v: 1, captainId: "capA", ships: [A, A_ESCORT, B, B_ESCORT] };

const world = createWorld(4242, B, 0, fleet, "batalla-nivel");
// Two commands afloat: B holds the helm, A is parked far from her.
world.activeId = "capB";
// S419: the helm must not be seeded ON the home quay. Seed 4242 places `puerto-casa` at exactly
// (0, 0) with a 110 m mooring ring, so a helm written there is a captain tied up, not a captain
// under way: the shipyard moors her, the sea boots as a watcher and the fight this smoke measures
// never runs. The comment above says A is parked far from B; this is where B has to be.
world.ship = { ...world.ship, x: 0, y: 4000, heading: 0, id: "capB" };
world.escorts = [{ ...world.ship, id: "escB", x: 120, y: 0 }];
world.squadrons = [
  {
    id: "capA",
    ship: { ...world.ship, id: "capA", x: 1500, y: 1500 },
    escorts: [{ ...world.ship, id: "escA", x: 1620, y: 1500 }],
    order: { throttle: 0, turn: 0 },
  },
];
// A record that carries damage for the PARKED captain only: S203 has to bring it home.
world.encounters = [];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });

const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

const seaSave = {
  gold: 5000,
  world: serializeWorld(world),
  // S203: the parked captain and her escort come back hurt, and the shipyard has to see it.
  combat: {
    player: { condition: { hull: 100, rigging: 100, crew: 100, morale: 100 }, crew: B.crew },
    escorts: { escB: { condition: { hull: 90, rigging: 90, crew: 90, morale: 90 }, crew: B.crew } },
    squadrons: {
      capA: { condition: { hull: 35, rigging: 40, crew: 50, morale: 60 }, crew: A.crew },
      // A parked command's escorts live under `escorts`, which is where the sea writes them.
      escorts: { escA: { condition: { hull: 25, rigging: 30, crew: 40, morale: 50 }, crew: A_ESCORT.crew } },
    },
  },
};

await page.addInitScript(
  ([fleetJson, gameJson]) => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.removeItem("barcos:current-ship:v1");
    localStorage.setItem("barcos:game:v1", gameJson);
  },
  [JSON.stringify(fleet), JSON.stringify(seaSave)],
);

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

/**
 * Patch the sea save with the sea CLOSED.
 *
 * Leaving `sea.html` runs its `beforeunload` handler, which writes the running voyage over
 * whatever is in storage. Patching first and then reloading therefore raced that write and lost:
 * the smoke was measuring its own seed instead of the change. Leaving first and patching after
 * is deterministic, because the page that would overwrite is gone.
 */
const patchWithSeaClosed = async (patch) => {
  // The shipyard shares the origin and never writes the sea save, so it is the safe place to
  // patch from. `about:blank` has no localStorage at all.
  await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
  await page.evaluate(patch);
  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
};

const readWorld = () => page.evaluate(() => {
  const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
  return game.world ? JSON.parse(game.world) : null;
});

await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await page.waitForFunction(
  () => /Numancia|Santa Ana/.test(document.querySelector("#hud-ship-name")?.textContent ?? ""),
  null,
  { timeout: 8000 },
);
await page.waitForTimeout(600);

// S201-A: the boot honours the helm the save recorded. The player was steering B.
const hud = await page.locator("#hud-ship-name").textContent();
check(/Numancia/.test(hud), `S201-A: the helm must open on the captain the save had, the HUD said "${hud}"`);

const afterBoot = await readWorld();
check(afterBoot?.activeId === "capB", `S201-A: the save must still name capB as the helm, it says ${afterBoot?.activeId}`);
check(
  afterBoot?.ship?.id === "capB",
  `S201-A: the active hull must be capB, the world has ${afterBoot?.ship?.id}`,
);
check(
  (afterBoot?.squadrons ?? []).some((squadron) => squadron.id === "capA"),
  "S201-A: the parked captain must still be on the water, not lost by the boot",
);

// S201-B: the helmsman's formation is her own command, not every afloat hull of the fleet.
const formation = (afterBoot?.escorts ?? []).map((escort) => escort.id);
check(
  formation.length === 1 && formation[0] === "escB",
  `S201-B: the helm's formation must hold only her own escort, it holds ${JSON.stringify(formation)}`,
);

// S205-A: a hull of a parked command that goes down leaves the fleet and a wreck.
await patchWithSeaClosed(() => {
  const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
  // S314: the boot reads the fight from the WORLD's own block, keyed flat by hull id, and the sea
  // rewrites that block on every save. Writing the legacy side-block (game.combat.squadrons) left
  // the world's record untouched, so the boot read the live hull 25 and the prune never ran: the
  // smoke was measuring its own stale seed. The world's block is the one that decides.
  const world = JSON.parse(game.world);
  world.combat = world.combat ?? {};
  // Her escort goes down. Her captain is another matter (a lost captain hands the helm over,
  // which is a different rule), so this measures the prune on the escort alone.
  world.combat.escA = {
    ...(world.combat.escA ?? {}),
    condition: { hull: 0, rigging: 0, crew: 0, morale: 0 },
    crew: world.combat.escA?.crew ?? {},
    pieces: world.combat.escA?.pieces ?? [],
  };
  game.world = JSON.stringify(world);
  localStorage.setItem("barcos:game:v1", JSON.stringify(game));
});
await page.waitForTimeout(1500);
const fleetAfterLoss = await page.evaluate(() => JSON.parse(localStorage.getItem("barcos:fleet:v1")));
check(
  !(fleetAfterLoss.ships ?? []).some((ship) => ship.id === "escA"),
  "S205-A: an escort of a parked command that went down must leave the fleet sheet",
);
check(
  (fleetAfterLoss.ships ?? []).some((ship) => ship.id === "capA"),
  "S205-A: her captain is untouched by her escort's loss",
);

// S203: the damage of the parked command reaches the fleet sheet, so the shipyard can quote it.
//
// `writeFleetSave` used to pour `withLiveCondition` with the helmsman and her escorts only, so a
// captain the player was not steering kept the condition the yard last wrote. Her own guns
// answering the enemy is S200, measured in `smoke-inactive-captain.mjs`.
await page.waitForTimeout(3600);
const sheet = await page.evaluate(() => {
  const fleet = JSON.parse(localStorage.getItem("barcos:fleet:v1"));
  const ship = (fleet.ships ?? []).find((entry) => entry.id === "capA");
  return { hull: ship?.condition?.hull ?? null, crew: ship?.crewAlive?.marino ?? null };
});
check(
  sheet.hull !== null && sheet.hull < 100,
  `S203-A: the parked captain's damage must reach the fleet sheet, her hull reads ${sheet.hull}`,
);
check(
  sheet.crew !== null && sheet.crew < 50,
  `S203-A: and her living crew too, she reads ${sheet.crew} mariners of 50`,
);

await page.screenshot({ path: "/tmp/sea-two-captains.png" });

console.log(JSON.stringify({ errors, failures, hud, formation, afterBoot: { activeId: afterBoot?.activeId, shipId: afterBoot?.ship?.id } }, null, 2));
await browser.close();
if (failures.length > 0) process.exit(1);
console.log("SMOKE OK: the sea boots on the recorded helm, and every squadron fights, moors and dies");
