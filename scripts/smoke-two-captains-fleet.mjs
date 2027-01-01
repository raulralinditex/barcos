import assert from "node:assert/strict";
import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createWorld, serializeWorld } from "../src/model/world.js";

/**
 * Browser smoke for S400-S403: la flota que desaparece.
 *
 * The player's own reproduction (verbatim): "cree dos capitanas con sus flotas, cuando le di a
 * zarpar, desalarece una flota y cuando pierdo la otra van apareciendo los barcos de la flota
 * desaparecida uno a uno segun me los van hundiendo, rarisimo".
 *
 * The scenario is exactly hers: two captains, each with her own hulls, ALL of them moored at a
 * yard, and one of captain A's hulls already at `condition.hull: 0` on her sheet — the yard's own
 * business, not the sea's. The sea save has captain B at sea with her squadron, and still carries
 * A's squadron from when she was on the water. Opening `sea.html` is the whole trigger: the boot
 * rebuilds the parked squadron from the sheet and resolved each of her escorts against the WHOLE
 * sheet, so A's already-damaged hull came back `sunk`, was pruned on the first frame, and vanished
 * from the shipyard's list.
 *
 * What is measured, after the autosave has run:
 *   - every hull of captain A is still on `barcos:fleet:v1`;
 *   - A's sheets are exactly as the yard wrote them (the boot marked nobody sunk, so nothing of
 *     hers was pruned);
 *   - captain B is still the helm (the voyage was not disturbed).
 *
 * Needs the static server on 8765 (`node scripts/serve.mjs`).
 */

const build = (name) =>
  toRuntimeShip(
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
    { name },
  );

const home = "puerto-casa";
// S401: A's escort is moored at the yard with `condition.hull: 0` on her sheet. The yard may show
// her as a wreck; the sea must not derive a loss from it on boot.
const A = { ...build("Santa Ana"), id: "capA", commandId: "capA", yardId: home };
const A_ESCORT = {
  ...build("Aviso"),
  id: "escA",
  commandId: "capA",
  yardId: home,
  condition: { hull: 0, rigging: 40, crew: 60, morale: 60 },
};
// B is the one who sailed. Her hulls are on the water, and hers alone.
const B = { ...build("Numancia"), id: "capB", commandId: "capB", yardId: null };
const B_ESCORT = { ...build("Guarda"), id: "escB", commandId: "capB", yardId: null };

const fleet = { v: 1, captainId: "capA", ships: [A, A_ESCORT, B, B_ESCORT] };

// The sea save: B holds the helm, in open water, with her squadron. A's squadron is still in the
// save from when she was on the water — she has since tied up at the yard, so her sheet says so
// but the sea save still carries her, which is exactly the state the boot has to survive.
const world = createWorld(4242, B, 0, fleet, "batalla-nivel");
world.activeId = "capB";
world.ship = { ...world.ship, id: "capB", x: 900, y: -600, heading: 0, currentSpeedKn: 0 };
world.escorts = [{ ...world.ship, id: "escB", x: 1020, y: -600 }];
world.squadrons = [
  {
    id: "capA",
    ship: { ...world.ship, id: "capA", x: 300, y: 200 },
    escorts: [{ ...world.ship, id: "escA", x: 420, y: 200 }],
    order: { throttle: 0, turn: 0 },
  },
];
world.encounters = [];

const seaSave = {
  gold: 50000,
  world: serializeWorld(world),
  combat: {
    player: { condition: { hull: 100, rigging: 100, crew: 100, morale: 100 }, crew: B.crew },
    escorts: { escB: { condition: { hull: 100, rigging: 100, crew: 100, morale: 100 }, crew: B_ESCORT.crew } },
  },
};

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 950 }, locale: "es-ES" });
const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

await page.addInitScript(
  ([fleetJson, gameJson]) => {
    if (sessionStorage.getItem("flota-desaparece-seeded")) return;
    sessionStorage.setItem("flota-desaparece-seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.removeItem("barcos:current-ship:v1");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", gameJson);
  },
  [JSON.stringify(fleet), JSON.stringify(seaSave)],
);

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await page.waitForFunction(
  () => /Numancia|Santa Ana/.test(document.querySelector("#hud-ship-name")?.textContent ?? ""),
  null,
  { timeout: 8000 },
);
// Let the 3 s autosave run at least once: that is the write that used to erase A.
await page.waitForTimeout(4200);

const stored = await page.evaluate(() => {
  const sheet = JSON.parse(localStorage.getItem("barcos:fleet:v1"));
  const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
  return {
    ships: (sheet?.ships ?? []).map((ship) => ({
      id: ship.id,
      commandId: ship.commandId,
      condition: ship.condition,
    })),
    captainId: sheet?.captainId,
    world: game?.world ? JSON.parse(game.world) : null,
  };
});
const ids = stored.ships.map((ship) => ship.id);
const shipOf = (id) => stored.ships.find((ship) => ship.id === id) ?? null;

// S400: a loss belongs to the squadron that suffered it. A never sailed, so nothing about her
// may be written by this voyage.
check(ids.includes("capA"), `S400: captain A must still be on the sheet, it holds ${JSON.stringify(ids)}`);
check(ids.includes("escA"), `S400: A's escort must still be on the sheet, it holds ${JSON.stringify(ids)}`);

// S401: the boot does not change the state of a hull that did not sail. Her sheet is the yard's.
const aEscort = shipOf("escA");
check(
  aEscort?.condition?.hull === 0,
  `S401: A's escort keeps the condition the yard wrote, her hull reads ${aEscort?.condition?.hull}`,
);
check(
  aEscort?.commandId === "capA",
  `S403: she still answers to her own captain, she answers to ${aEscort?.commandId}`,
);
// The sea's status is not on the sheet, so a hull the boot derived `sunk` shows up as a hull the
// prune deleted. Both of A's are still listed above; here her captain's sheet must also be whole.
const aCaptain = shipOf("capA");
check(
  aCaptain?.condition?.hull === A.condition.hull,
  `S401: captain A's sheet condition is the yard's, her hull reads ${aCaptain?.condition?.hull} of ${A.condition.hull}`,
);

// The voyage itself is untouched: B still holds the helm and her escort is still with her.
check(stored.world?.activeId === "capB", `the save must still name capB as the helm, it says ${stored.world?.activeId}`);
check(ids.includes("capB"), "captain B must still be on the sheet");
check(ids.includes("escB"), `B's escort must still be on the sheet, it holds ${JSON.stringify(ids)}`);

await page.screenshot({ path: "/tmp/sea-two-captains-fleet.png" });
await browser.close();

console.log(JSON.stringify({ errors, failures, ids, aEscort: aEscort ?? null }, null, 2));
if (failures.length > 0) {
  console.error("SMOKE FAILED: the sea erased a hull that never sailed");
  process.exit(1);
}
console.log("SMOKE OK: the moored captain's fleet survives the sea's boot and its autosave");
