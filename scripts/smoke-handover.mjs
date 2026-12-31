import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { captainShip } from "../src/model/fleet.js";
import { createWorld, serializeWorld } from "../src/model/world.js";

/**
 * Browser smoke for S264: a captain who loses the helm does not stop.
 *
 * The player reported it (verbatim): "cuando tenemos dos capitanas a una con una velocidad o un
 * destino, y cambiamos a otra capitana, la primera se para, si cambiamos a otra capinata la primera
 * tiene que seguir como si no hubiera perdido el foco durante un tiempo digamos 10 segundo o
 * similar, estos 10 segundos configurables".
 *
 * Her decisions (verbatim): what she keeps = "Conserva todo lo que tenía"; after the margin =
 * "El destino sigue, la velocidad caduca".
 *
 * The world is BUILT by `createWorld`, not written by hand: the model is the one that knows how
 * to put a second captain afloat, and a hand-written world is silently dropped by the boot when it
 * does not carry what the loader needs. Each sample then triggers the save the sea itself writes on
 * the way out, so the figures come from the live world and not from the three-second autosave.
 *
 * The claims:
 *   1. a captain left under a DESTINATION keeps sailing it, and keeps the trip in her record;
 *   2. taking a parked captain's helm gives HER trip back, not the previous captain's;
 *   3. a captain left with only a SPEED keeps it while the margin lasts, and the margin is spent;
 *   4. a margin of zero is the off switch: the sail comes down at once.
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

const alfa = toRuntimeShip(first, { name: "Alfa" });
const beta = toRuntimeShip(second, { name: "Beta" });

/** Both captains afloat, each commanding her own hull: `commandId` is what makes them captains. */
const fleet = {
  v: 1,
  captainId: alfa.id,
  ships: [
    { ...alfa, commandId: alfa.id, yardId: null },
    { ...beta, commandId: beta.id, yardId: null },
  ],
};

/**
 * A sea with the second captain parked on `parkedOrder`, far from the helm and out of every port.
 *
 * `createWorld` places the parked command on the ring around the home port; the test then gives her
 * the order under test, which is what the player's captain would have when the helm changes hands.
 */
function sea({ parkedOrder }) {
  const world = createWorld(0x5ea5eed, captainShip(fleet), 0, fleet);
  const parked = (world.squadrons ?? [])[0] ?? null;
  if (!parked) throw new Error("smoke setup failed: the sea no longer puts the second captain afloat");
  return {
    parkedId: parked.id,
    world: {
      ...world,
      squadrons: world.squadrons.map((squadron) =>
        squadron.id === parked.id ? { ...squadron, order: parkedOrder } : squadron,
      ),
    },
  };
}

const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const browser = await chromium.launch();

/**
 * Open the sea on one seeded world. The seed runs ONCE per page: an init script runs on every
 * navigation, so without the guard a reload would write the fixture over the live voyage.
 */
async function open(world, tag, graceS = 10) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await page.addInitScript(
    ([fleetJson, gameJson, tag, graceS]) => {
      if (sessionStorage.getItem(`seeded-${tag}`)) return;
      sessionStorage.setItem(`seeded-${tag}`, "1");
      localStorage.setItem("barcos:lang:v1", "es");
      localStorage.setItem("barcos:fleet:v1", fleetJson);
      localStorage.removeItem("barcos:current-ship:v1");
      localStorage.setItem("barcos:game:v1", gameJson);
      localStorage.setItem("barcos:settings:v1", JSON.stringify({ "escort.handoverGraceS": graceS }));
    },
    [JSON.stringify(fleet), JSON.stringify({ gold: 5000, world: serializeWorld(world) }), tag, graceS],
  );
  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  // The sea names the captain under the helm as soon as it boots: from there the world is sailing.
  await page.waitForFunction(
    () => /Alfa|Beta/.test(document.querySelector("#hud-ship-name")?.textContent ?? ""),
    null,
    { timeout: 8000 },
  );
  await page.waitForTimeout(600);
  return page;
}

/** One instant of the sea, read from the save the sea writes on the way out. */
const byId = (snap, id) => snap?.squadrons?.find((squadron) => squadron.id === id) ?? null;

const seaNow = (page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event("beforeunload"));
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const world = game?.world ? JSON.parse(game.world) : null;
    if (!world) return null;
    const squadrons = (world.squadrons ?? []).map((squadron) => ({
      id: squadron.id,
      name: squadron.id,
      x: Math.round(squadron.ship?.x ?? -1),
      speedKn: Number(squadron.ship?.currentSpeedKn ?? -1),
      throttle: squadron.order?.throttle ?? null,
      graceLeftS: squadron.order?.graceLeftS ?? null,
      destination: squadron.order?.destination ?? null,
    }));
    return {
      activeId: world.activeId ?? null,
      helm: { x: Math.round(world.ship?.x ?? -1), speedKn: Number(world.ship?.currentSpeedKn ?? -1) },
      helmOrder: world.order ?? null,
      squadrons,
    };
  });

try {
  /* ---------------- 1 and 2: a destination outlives the helm */

  const trip = sea({ parkedOrder: { throttle: 0, turn: 0, destination: { kind: "destination", x: 6000, y: 3000 } } });
  const page = await open(trip.world, "trip");
  const boot = await seaNow(page);
  check(boot?.activeId === alfa.id, `S264: the helm must open on Alfa, it is ${boot?.activeId}`);
  check(byId(boot, beta.id) !== null, "S264: Beta must be a squadron of the sea at all");

  // The player gives Alfa a destination with a double click on the water, which is the order the
  // report is about, and THEN changes captain. The destination is the live order of the helm.
  // At this seed (1150, 450) names the placed Ensenada Abierta anchor, not open water:
  // the first click enters the yard and the later keyboard input never reaches the sea.
  await page.dblclick("#sea-canvas", { position: { x: 976, y: 502 } });
  await page.waitForTimeout(1500);
  const ordered = await seaNow(page);
  check(
    ordered?.helmOrder?.destination?.kind === "destination",
    `S264: the double click must give the helm a destination, it reads ${JSON.stringify(ordered?.helmOrder)}`,
  );

  // The player switches helm with the keyboard, exactly as she reported it.
  await page.keyboard.press("c");
  await page.waitForTimeout(5000);
  const handed = await seaNow(page);
  check(handed?.activeId === beta.id, `S264: the helm must change hands, it is ${handed?.activeId}`);

  const parkedAlfa = byId(handed, alfa.id);
  check(parkedAlfa !== null && parkedAlfa !== undefined, "S264: Alfa must still be a squadron after losing the helm");
  if (parkedAlfa) {
    check(
      parkedAlfa.destination !== null && parkedAlfa.destination !== undefined,
      "S264-A: her destination must still be in her record after the switch",
    );
    check(
      parkedAlfa.speedKn > 0.5,
      `S264-B: a captain left under a destination must keep sailing, she makes ${parkedAlfa.speedKn} kn`,
    );
    check(
      parkedAlfa.x > boot.helm.x + 20,
      `S264-B: she must close the distance, she went from x=${boot.helm.x} to x=${parkedAlfa.x}`,
    );
  }
  // S264-E: Beta had her own trip parked; taking her helm must give it back, not Alfa's nothing.
  check(
    handed?.helmOrder?.destination?.x === 6000,
    `S264-E: the incoming captain must get HER trip back, it reads ${JSON.stringify(handed?.helmOrder)}`,
  );
  await page.close();

  /* -------------------- 3: a bare speed runs out of margin */

  const bare = sea({ parkedOrder: { throttle: 1, turn: 0, graceLeftS: 10 } });
  const barePage = await open(bare.world, "bare", 10);
  await barePage.keyboard.press("c");
  await barePage.waitForTimeout(4000);
  const early = await seaNow(barePage);
  const parkedBare = byId(early, alfa.id);
  check(parkedBare !== null && parkedBare !== undefined, "S264-C: Alfa must still be a squadron with a bare speed");
  check(
    parkedBare?.graceLeftS !== null && parkedBare?.graceLeftS !== undefined && parkedBare.graceLeftS < 10,
    `S264-D: the margin must be spent on world time, ${parkedBare?.graceLeftS} is not below 10`,
  );
  await barePage.close();

  /* -------------------- 4: a margin of zero is the off switch */

  const off = sea({ parkedOrder: { throttle: 0, turn: 0 } });
  const offPage = await open(off.world, "off", 0);
  // Alfa gets a bare speed from the helm, and the player then leaves her with no margin at all.
  await offPage.keyboard.press("w");
  await offPage.waitForTimeout(1200);
  await offPage.keyboard.press("c");
  await offPage.waitForTimeout(2500);
  const stopped = await seaNow(offPage);
  const parkedOff = byId(stopped, alfa.id);
  check(
    parkedOff?.throttle === 0,
    `S265-C: with no margin the sail must come down, it reads ${parkedOff?.throttle}`,
  );
  await offPage.close();

  if (errors.length) failures.push(`console errors: ${errors.join(" | ")}`);
} finally {
  await browser.close();
}

if (failures.length) {
  for (const failure of failures) console.error(`SMOKE FAILED: ${failure}`);
  process.exit(1);
}
console.log("SMOKE OK: S264/S265 a captain who loses the helm keeps her trip, and her speed for a margin");
