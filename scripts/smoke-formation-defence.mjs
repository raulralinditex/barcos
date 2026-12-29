import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for the defence formation (S454-S456), driven through the UI.
 *
 * The claims that matter and cannot be read off a screenshot:
 *   - a squadron in `defensa` sits in a ring around a captain who does not sail;
 *   - an enemy inside the detection radius turns the WHOLE squadron on her;
 *   - the captain still does not move while her escorts fight;
 *   - once the enemy is gone the escorts come back to the ring, and they SAIL back — no teleport.
 *
 * Everything is read from the autosaved world, sampled over time, so the assertions are about the
 * voyage the game actually wrote and not about any module's internal state. The enemy is sunk by the
 * escorts themselves, because that is the rule being smoked: the squadron reacts, and then reforms.
 */

const build = (overrides = {}, name = "Golden Hind") =>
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
        cargoKg: 6_000,
        ballastKg: 3_000,
        equipmentKg: 2_500,
        reserveKg: 1_500,
        ...overrides,
      },
      12000,
    ),
    { name },
  );

const captain = build({}, "Golden Hind");
// S290: a captain whose `yardId` is left undefined reads as MOORED, and a moored captain opens the
// sea as a watcher — no helm, so she never gets under way. `yardId: null` is what "at sea" means.
captain.yardId = null;
const escorts = [
  build({ hullId: "zabra" }, "Santa Ana"),
  build({ hullId: "zabra" }, "Santa Isabel"),
  build({ hullId: "zabra" }, "Santa Clara"),
];
for (const [index, escort] of escorts.entries()) {
  escort.id = `${escort.id}-escort${index}`;
  escort.yardId = null;
}

/** The sea the page opens with: a captain in defence, three escorts on a ring, and one hostile. */
const ringRadius = 260;
const enemy = {
  id: 901,
  type: "enemy",
  hullId: "patache",
  zoneId: "costera",
  // Inside `COMBAT.engageRadiusM` (620 m) from the captain, which is what the rule reads.
  x: 420,
  y: 0,
  heading: Math.PI,
  currentSpeedKn: 0,
  drift: { heading: Math.PI, speedKn: 0 },
};

const seaWorld = () => ({
  v: 1,
  seed: 2,
  rngState: 2,
  nextId: 900,
  gold: 0,
  timeS: 0,
  // S454/S457: the voyage stores the formation, so the sea opens in the one it had.
  formation: "defensa",
  ship: {
    id: captain.id,
    hullId: captain.hullId,
    crew: captain.crew,
    batteries: captain.batteries,
    guns: captain.guns,
    x: 0,
    y: 0,
    heading: 0,
    currentSpeedKn: 0,
    speedKn: captain.speedKn,
  },
  escorts: escorts.map((escort, index) => {
    const angle = (Math.PI * 2 * index) / escorts.length;
    return {
      id: escort.id,
      hullId: escort.hullId,
      x: Math.cos(angle) * ringRadius,
      y: Math.sin(angle) * ringRadius,
      heading: 0,
      currentSpeedKn: 0,
      speedKn: escort.speedKn,
    };
  }),
  encounters: [enemy],
});

const fleet = { v: 1, captainId: captain.id, ships: [captain, ...escorts] };

const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
await page.addInitScript(
  ([shipsJson, worldJson]) => {
    if (window.__seeded) return;
    window.__seeded = true;
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", shipsJson);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, world: worldJson }));
  },
  [JSON.stringify(fleet), JSON.stringify(seaWorld())],
);
await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await page.waitForTimeout(600);

// The helm is hard over for the whole smoke: in defence it must reach the captain as nothing.
for (let i = 0; i < 14; i += 1) await page.keyboard.press("w");

const savedWorld = () =>
  page.evaluate(() => {
    window.dispatchEvent(new Event("beforeunload"));
    const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
    return JSON.parse(game.world);
  });

/** One reading of the sea, in the terms the rules are written in. */
const read = (world) => {
  const ship = world.ship;
  const line = world.escorts ?? [];
  const hostile = (world.encounters ?? []).find((entry) => entry.type === "enemy") ?? null;
  return {
    formation: world.formation,
    captain: { x: ship.x, y: ship.y },
    captainAway: Math.hypot(ship.x, ship.y),
    // S454: "she does not sail" is her SPEED, not her position. A hull that never gets under way can
    // still be nudged a few metres by the collision rule (a prize joining the line pushes her), and
    // that is the sea keeping two hulls apart, not the captain chasing anything.
    captainSpeedKn: Number(ship.currentSpeedKn) || 0,
    hostile: hostile
      ? { x: hostile.x, y: hostile.y, status: hostile.combat?.status ?? null }
      : null,
    escorts: line.map((escort) => ({
      x: escort.x,
      y: escort.y,
      fromCaptain: Math.hypot(escort.x - ship.x, escort.y - ship.y),
      fromHostile: hostile ? Math.hypot(escort.x - hostile.x, escort.y - hostile.y) : null,
    })),
  };
};

/* ------------------------------------------------- 1: the ring, with a captain at rest */

const timeline = [];
const sample = async (ms) => {
  await page.waitForTimeout(ms);
  timeline.push(read(await savedWorld(page)));
};

timeline.push(read(await savedWorld(page)));

// A light hostile dies quickly under three escorts, so the sortie is sampled FAST: the whole point of
// the rule is the reaction, and a 1.5 s sample would miss it entirely.
for (let beat = 0; beat < 40; beat += 1) await sample(400);
// Then the way home, which is slow on purpose: that is what "no teleporting" means.
for (let beat = 0; beat < 30; beat += 1) await sample(1500);

const first = timeline[0];
check(first.formation === "defensa", `the voyage did not store the defence formation, it stored ${first.formation}`);
check(
  first.captainSpeedKn < 1e-6,
  `the captain got under way at ${first.captainSpeedKn.toFixed(2)} kn with the helm hard over: she is the fixed centre`,
);
check(first.captainAway < 30, `the captain left her post by ${first.captainAway.toFixed(0)} m before the fight`);
check(first.escorts.length === escorts.length, `expected ${escorts.length} escorts in the ring, got ${first.escorts.length}`);

// The ring the game actually draws, read back from the escorts once they are home (last reading).
const settled = timeline[timeline.length - 1];
const meanRadius = settled.escorts.reduce((sum, escort) => sum + escort.fromCaptain, 0) / Math.max(1, settled.escorts.length);
check(meanRadius > 100, `the ring collapsed on the captain: mean radius ${meanRadius.toFixed(0)} m`);
for (const [index, escort] of settled.escorts.entries()) {
  check(
    Math.abs(escort.fromCaptain - meanRadius) < meanRadius * 0.3,
    `escort ${index} is off the circle: ${escort.fromCaptain.toFixed(0)} m where the ring is ${meanRadius.toFixed(0)} m`,
  );
}
// A ring is not a line: some escort has to sit AHEAD of her, which navigation never does.
check(
  settled.escorts.some((escort) => escort.x - settled.captain.x > 50),
  `no escort sits ahead of the captain: the stations are a line, not a ring (${settled.escorts.map((e) => (e.x - settled.captain.x).toFixed(0)).join(", ")})`,
);

/* ------------------------------------------------- 2: the sortie */

const fighting = timeline.filter((reading) => reading.hostile?.status === "fighting");
check(fighting.length > 0, "the enemy was never in the fight: the sortie could not be read");
const lastFighting = fighting[fighting.length - 1];
const firstFighting = fighting[0];
// Every escort of the squadron closes on the enemy, not only the one that happened to be near.
const closed = lastFighting.escorts.filter(
  (escort, index) => escort.fromHostile < firstFighting.escorts[index].fromHostile - 10,
).length;
check(
  closed === lastFighting.escorts.length,
  `not every escort went for the enemy: ${firstFighting.escorts
    .map((escort) => escort.fromHostile.toFixed(0))
    .join(", ")} -> ${lastFighting.escorts.map((escort) => escort.fromHostile.toFixed(0)).join(", ")}`,
);
check(
  Math.min(...lastFighting.escorts.map((escort) => escort.fromHostile)) < 250,
  `no escort closed on the enemy: nearest is ${Math.min(
    ...lastFighting.escorts.map((escort) => escort.fromHostile),
  ).toFixed(0)} m away`,
);

/* ------------------------------------------------- 3: the captain never chases */

const sailed = Math.max(...timeline.map((reading) => reading.captainSpeedKn));
check(sailed < 1e-6, `the captain got under way at ${sailed.toFixed(2)} kn: she is the fixed centre`);
// And she does not close on the enemy: a captain who is not sailing has nowhere to chase to.
const chased = Math.max(...timeline.map((reading) => reading.captainAway));
check(chased < 30, `the captain left her post by ${chased.toFixed(0)} m: the reaction is the escorts'`);

/* ------------------------------------------------- 4: the enemy goes down and the ring reforms */

const beaten = timeline.findIndex((reading) => !reading.hostile || reading.hostile.status !== "fighting");
check(beaten > 0, "the escorts never sank the enemy: the way back could not be read");
const after = beaten > 0 ? timeline.slice(beaten) : [];
check(
  after.some((reading) => Math.max(...reading.escorts.map((escort) => escort.fromCaptain)) > meanRadius * 1.2),
  "the escorts were already home the moment the enemy went down: they teleported back",
);
for (const reading of after) {
  check(reading.formation === "defensa", `the formation was lost on the way home: ${reading.formation}`);
}
// No teleport, in either direction: one sample of the sea may not move a hull across the ring.
let previous = beaten > 0 ? timeline[beaten - 1] : null;
for (const reading of after) {
  for (const [index, escort] of reading.escorts.entries()) {
    const was = previous.escorts[index];
    if (!was) continue;
    const moved = Math.hypot(escort.x - was.x, escort.y - was.y);
    check(moved < 400, `escort ${index} jumped ${moved.toFixed(0)} m in one sample: that is not navigation`);
  }
  previous = reading;
}
// And they do come home.
const home = timeline[timeline.length - 1];
for (const [index, escort] of home.escorts.entries()) {
  check(
    Math.abs(escort.fromCaptain - meanRadius) < meanRadius * 0.35,
    `escort ${index} never rejoined the ring: ${escort.fromCaptain.toFixed(0)} m from the captain where the ring is ${meanRadius.toFixed(0)} m`,
  );
}

await page.close();
await browser.close();

const result = {
  errors,
  formation: first.formation,
  meanRadius,
  sailed,
  chased,
  startedGap: firstFighting.escorts.map((escort) => Number(escort.fromHostile.toFixed(0))),
  huntedGap: lastFighting.escorts.map((escort) => Number(escort.fromHostile.toFixed(0))),
  samples: timeline.length,
  awayAfterKill: beaten > 0 ? Math.max(...timeline[beaten].escorts.map((escort) => Number(escort.fromCaptain.toFixed(0)))) : null,
  homeRadius: home.escorts.map((escort) => Number(escort.fromCaptain.toFixed(0))),
  failures,
};
console.log(JSON.stringify(result, null, 2));

if (errors.length) failures.push(`console errors: ${errors.join(" | ")}`);
if (failures.length) {
  console.error(`SMOKE FAILED:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("SMOKE OK: the ring holds, the whole squadron goes for the enemy, and it comes home");
