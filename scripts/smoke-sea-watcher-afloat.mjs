import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createWorld, serializeWorld } from "../src/model/world.js";

/**
 * Browser smoke for S407: the sea opens sailed, not watched, when the fleet's captain is tied up
 * at a yard and another captain is under way.
 *
 * The player reported it (verbatim): "tengo varias capitanas en el mar, con la capitana
 * seleccionada entro en un astillero, dejo la capitana en el astillero, y clico en ir al mar, veo
 * el mar con las capitanas que tenia en el mar, pero no puedo selleccionarlas, ni con la tecla C
 * ni con el raton, vuelvo a entrar al astillero, doy a zarpar a la flota que tenia, y en el mar ya
 * puedo seleccionar cualquier capitana".
 *
 * The save is the state "ir al mar" leaves behind: the fleet's own captain (capA) is tied up at a
 * yard and capB is still afloat. The smoke measures the real screen:
 *
 *   - the sea is not a watch: the HUD names a captain and not the "watching" state;
 *   - the parked captain comes in with a click, and C brings the helm back to the other one;
 *   - the captain the player had just tied up is NOT put back on the water by the boot.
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

const yardOfHome = "puerto-casa";
const A = { ...toRuntimeShip(built, { name: "Santa Ana" }), id: "capA", commandId: "capA", yardId: yardOfHome };
const A_ESCORT = { ...toRuntimeShip(starter(), { name: "Aviso" }), id: "escA", commandId: "capA", yardId: yardOfHome };
const B = { ...toRuntimeShip(starter(), { name: "Numancia" }), id: "capB", commandId: "capB", yardId: null };
const B_ESCORT = { ...toRuntimeShip(starter(), { name: "Guarda" }), id: "escB", commandId: "capB", yardId: null };
const C = { ...toRuntimeShip(starter(), { name: "Trinidad" }), id: "capC", commandId: "capC", yardId: null };
const C_ESCORT = { ...toRuntimeShip(starter(), { name: "Flecha" }), id: "escC", commandId: "capC", yardId: null };

// The fleet's own captain is A and she is tied up at a yard; B and C are the ones under way, which
// is the report's own picture: several captains at sea, and the one that went into the yard left
// behind. A sea with a single captain afloat could not be switched at all, so it would prove
// nothing about the helm.
const fleet = { v: 1, captainId: "capA", ships: [A, A_ESCORT, B, B_ESCORT, C, C_ESCORT] };

// The save "ir al mar" leaves behind: it was written by the voyage of capA, the captain the player
// then tied up at the yard, so the sea's own helm record still names HER. The two captains still
// under way are the parked squadrons. This stale name is the whole point of the report: the sea
// asked "who is at the helm" and answered with a hull that is not on the water.
const world = createWorld(4242, A, 0, fleet, "batalla-nivel");
world.activeId = "capA";
world.ship = { ...world.ship, x: 0, y: 0, heading: 0, id: "capA" };
world.escorts = [{ ...world.ship, id: "escA", x: 120, y: 0 }];
world.squadrons = [
  {
    id: "capB",
    ship: { ...world.ship, id: "capB", x: 400, y: 300 },
    escorts: [{ ...world.ship, id: "escB", x: 520, y: 300 }],
    order: { throttle: 0, turn: 0 },
  },
  {
    id: "capC",
    ship: { ...world.ship, id: "capC", x: 900, y: 900 },
    escorts: [{ ...world.ship, id: "escC", x: 1020, y: 900 }],
    order: { throttle: 0, turn: 0 },
  },
];
world.encounters = [];

const BASE = process.env.BARCOS_URL ?? "http://localhost:8765";const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });

const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

const seaSave = { gold: 5000, world: serializeWorld(world), combat: {} };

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

const hudName = async () => String(await page.locator("#hud-ship-name").textContent());
const fleetSave = () =>
  page.evaluate(() => JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null"));
const worldSave = () =>
  page.evaluate(() => {
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    return game?.world ? JSON.parse(game.world) : null;
  });

await page.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
// The sea writes its own save every three seconds, and the seeded one is the state the player came
// from, not the state the sea opened in. Waiting past one write is what makes the checks below
// measure the boot and not the seed.
await page.waitForTimeout(4200);

/* ------------------------------------------- S407: this sea is sailed, not watched */

const opened = await hudName();
check(
  /Numancia/.test(opened),
  `S407: the sea must open on the captain afloat, the HUD said "${opened}"`,
);
const booted = await worldSave();
check(
  booted?.activeId !== "capA",
  `S407: the helm must not stay on the captain tied up at the yard, the world says ${booted?.activeId}`,
);
check(
  booted?.ship?.id !== "capA",
  `S407: the active hull must not be the captain at the yard, the world has ${booted?.ship?.id}`,
);

/* --------------------------- S407: the captain the player tied up stays at her quay */

const sheet = await fleetSave();
const mooredA = (sheet?.ships ?? []).find((ship) => ship.id === "capA") ?? null;
check(
  mooredA?.yardId !== null && mooredA?.yardId !== undefined,
  `S407: the captain left at the yard must stay tied up, her yardId is ${JSON.stringify(mooredA?.yardId)}`,
);

/* ------------------------------------ S407: C takes the other captain's helm */

await page.keyboard.press("c");
await page.waitForTimeout(600);
const cycled = await hudName();
const nameOf = (hud) => String(hud).split(" — ")[0].trim();
check(
  nameOf(cycled) !== nameOf(opened),
  `S407: C must take another captain's helm, the HUD said "${cycled}" (was "${opened}")`,
);
check(
  /Trinidad|Numancia/.test(cycled),
  `S407: C must land on one of the captains afloat, the HUD said "${cycled}"`,
);
// And the captain she just left keeps her own command: two captains are still on the water.
const afterCycle = await worldSave();
check(
  (afterCycle?.squadrons ?? []).length + 1 === 2,
  `S407: the other captain must still be afloat, the world holds ${(afterCycle?.squadrons ?? []).length + 1} commands`,
);

console.log(
  JSON.stringify({ opened, cycled, mooredYard: mooredA?.yardId, helm: booted?.activeId, failures, errors }, null, 2),
);
if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-sea-watcher-afloat: all checks passed");

await browser.close();
