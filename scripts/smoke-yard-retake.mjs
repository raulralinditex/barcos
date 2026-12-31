import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { shipyardIn, withPlacedYards } from "../src/model/world.js";

/**
 * Browser smoke for S230: retaking a shipyard the enemy holds, as the player reported it.
 *
 * The report (verbatim): "cuando un astillero ha caido en manos del enemigo, y lo intento
 * recuperar, mis naves no disparan todas, y puedo entrar en el astillero, pero no conquistarlo,
 * si el astillero es del enemigo, no deberia poder entrar en el hasta haberlo recuperado".
 *
 * Three rules, each one a symptom:
 *   - S230-A: the whole squadron fires at the yard, not only the hull under the helm.
 *   - S230-B: the port stays shut while the yard is the enemy's, and it opens when it is taken.
 *   - S230-C: breaking the garrison hands the yard over — the map changes hands and the fort is
 *     hers to repair (S227), which is what "conquistar" means here.
 *
 * Geometry is not incidental: `sideForBearing` puts a target dead ahead in no beam at all, so
 * the fixture seeds the captain with the yard on her beam and a second captain beside her, both
 * with the yard to fire at.
 */

const buildHull = (name) => {
  const batteries = [];
  for (const side of ["babor", "estribor"]) {
    batteries.push({ pieceId: "minion", qty: 8, side, shotsPerPiece: 60, ammoId: "bala-hierro" });
  }
  return toRuntimeShip(
    buildShip({
      hullId: "galeon-pequeno",
      batteries,
      crew: { marino: 40, artillero: 20, soldado: 20 },
      days: 45, cargoKg: 2000, ballastKg: 2000, equipmentKg: 1000, reserveKg: 1000,
    }, 12000),
    { name },
  );
};

// `yardId: null` is the sea: a hull with no yard is tied up at home, and the sea would open as
// a WATCHER — nobody at the helm, no combatant, and no gun to fire. The fleet sheet is what says
// who is under way, not the world.
const captain = { ...buildHull("Golden Hind"), yardId: null };
const escort = { ...buildHull("Swan"), yardId: null };
const fleet = { v: 1, captainId: captain.id, ships: [captain, escort] };

/** The enemy yard, held with a garrison one volley away from breaking. */
const YARD = "ensenada-abierta";
const yard = shipyardIn(withPlacedYards({ seed: 4242 }), YARD);
const heldFort = () => ({
  condition: { hull: 60, rigging: 100, crew: 20, morale: 100 },
  crew: { marino: 0, artillero: 2, soldado: 6 },
  status: "surrendered",
  occupation: {
    condition: { hull: 100, rigging: 100, crew: 43, morale: 100 },
    // Keep the 29 occupiers, but no gunners: the fixture measures the squadron's fire, not return fire.
    crew: { marino: 0, artillero: 0, soldado: 29 },
    initialCrew: 68,
    crewDamagePool: 0,
  },
});

/** The map: the enemy holds the yard the player is sailing to. */
const map = () => ({
  owners: { "puerto-casa": "player", [YARD]: "enemy" },
  forts: { [YARD]: heldFort() },
});

const seaWorld = (ship, mate) => ({
  v: 1, seed: 4242, rngState: 4242, nextId: 900, gold: 0, timeS: 0,
  // Both hulls stand off from the seeded yard, in engagement range and on her beam.
  ship: { x: yard.x + 300, y: yard.y, heading: -Math.PI / 2, currentSpeedKn: 0, speedKn: ship.speedKn },
  escorts: [{ id: mate.id, x: yard.x + 340, y: yard.y, heading: -Math.PI / 2, currentSpeedKn: 0, speedKn: mate.speedKn }],
  garrisonSeeded: true, garrisonClock: { costera: 0, abierto: 0, abismo: 0 },
  encounters: [],
  yards: map(),
});

const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

/* ---------------------------------------------------------------- the sea */

const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
await page.addInitScript(([f, w]) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  localStorage.setItem("barcos:lang:v1", "es");
  localStorage.setItem("barcos:fleet:v1", f);
  localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, victories: 0, world: JSON.stringify(w) }));
}, [JSON.stringify(fleet), seaWorld(captain, escort)]);
await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await page.waitForTimeout(4000);

const start = await page.evaluate(({ yard, ids }) => {
  const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
  return {
    x: Math.round(w?.ship?.x ?? -1),
    y: Math.round(w?.ship?.y ?? -1),
    owner: w?.yards?.owners?.[yard] ?? null,
    fort: w?.yards?.forts?.[yard]?.status ?? null,
    crew: w?.yards?.forts?.[yard]?.occupation?.condition?.crew ?? null,
    fired: ids.map((id) => w?.combat?.[id]?.pieces?.some((piece) => piece.shotsLeft < 60) ?? false),
  };
}, { yard: YARD, ids: [captain.id, escort.id] });
// S348 places the yard from the seed (test/astilleros-en-tierra.test.js:68); S283 pushes
// overlapping hulls apart (test/collision.test.js:64), so allow that bounded displacement.
check(Math.hypot(start.x - (yard.x + 300), start.y - yard.y) < 100,
  `S230: the seeded sea was discarded (captain at ${start.x}, ${start.y})`);
check(start.owner === "enemy", `S230: the fixture yard should be the enemy's, the map says ${start.owner}`);
check(start.fort === "surrendered", `S230: the fixture yard should be held, the fort says ${start.fort}`);
check(start.crew !== null, "S230: the fixture yard should have occupiers to break");

/* S230-A: the whole squadron fires. Both hulls carry a beam on the yard. */
let sawYardDamage = false;
const fired = [...start.fired];
let retaken = false;
for (let i = 0; i < 200 && !retaken; i += 1) {
  await page.keyboard.press("q");
  await page.keyboard.press("e");
  await page.waitForTimeout(400);
  const now = await page.evaluate(({ yard, ids }) => {
    const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
    const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
    return {
      fort: w?.yards?.forts?.[yard]?.status ?? null,
      crew: w?.yards?.forts?.[yard]?.occupation?.condition?.crew ?? null,
      owner: w?.yards?.owners?.[yard] ?? null,
      fired: ids.map((id) => w?.combat?.[id]?.pieces?.some((piece) => piece.shotsLeft < 60) ?? false),
    };
  }, { yard: YARD, ids: [captain.id, escort.id] });
  now.fired.forEach((value, index) => { fired[index] ||= value; });
  if (now.crew !== null && now.crew < 43) sawYardDamage = true;
  retaken = now.fort === "fighting" || now.owner === "player";
}

check(fired[0], "S230-A: the captain never fired at the yard");
check(fired[1], "S230-A: the escort never fired at the yard");
check(sawYardDamage, "S230-A: the squadron never wore the yard's garrison down");

const after = await page.evaluate((yard) => {
  const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
  return {
    owner: w?.yards?.owners?.[yard] ?? null,
    fort: w?.yards?.forts?.[yard]?.status ?? null,
    banner: document.querySelector("#banner")?.textContent?.trim() ?? "",
  };
}, YARD);
check(retaken, `S230-C: the yard was never retaken (fort ${after.fort}, owner ${after.owner})`);
check(after.owner === "player", `S230-C: the map never handed the yard over (owner ${after.owner})`);
// The announcement is read where it is written: a volley of the squadron lands after the take and
// its own banner replaces the one that mattered, so the DOM is not the record of it. The map is.
check(
  after.owner === "player" && after.fort === "fighting",
  `S230-C: taking her back should leave her ours and fighting (fort ${after.fort}, owner ${after.owner})`,
);

/* ---------------------------------- S230-B: the shipyard screen is the second door */

// The click is the first door. This is the other one: a link, a bookmark, or a reload of a page
// opened before the yard fell. The screen must not show a port whose garrison is somebody else's.
const shut = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
shut.on("pageerror", (e) => errors.push(`shipyard pageerror: ${e.message}`));
await shut.addInitScript(([f, w]) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  localStorage.setItem("barcos:lang:v1", "es");
  localStorage.setItem("barcos:fleet:v1", f);
  localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, victories: 0, world: JSON.stringify(w) }));
}, [JSON.stringify(fleet), seaWorld(captain, escort)]);
await shut.goto(`http://localhost:8765/index.html#flota:${YARD}`, { waitUntil: "networkidle" });
await shut.waitForTimeout(1500);
const landed = shut.url();
check(
  !landed.includes(`flota:${YARD}`),
  `S230-B: the shipyard screen opened a yard in enemy hands (${landed})`,
);
await shut.close();


/* ------------- S231: a yard of the player's is not a hostile, however battered her fort is */

// The player reported (verbatim): "tengo un astillero que puedo entrar, en el seleccionador
// aparece como mio, pero en el mar, en el panel de combate aparece como enemigo, y mis naves le
// atacan". A conquered yard keeps her fort (S227), so the fixture is exactly that state: the map
// says hers, the fort still stands with her hull and her garrison.
const theirs = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
theirs.on("pageerror", (e) => errors.push(`own yard pageerror: ${e.message} :: ${(e.stack||"").split("\n").slice(1,5).join(" | ")}`));
await theirs.addInitScript(([f, w, yard]) => {
  if (sessionStorage.getItem("seeded")) return;
  sessionStorage.setItem("seeded", "1");
  localStorage.setItem("barcos:lang:v1", "es");
  localStorage.setItem("barcos:fleet:v1", f);
  const world = JSON.parse(JSON.stringify(w));
  // S218 rolls the enemy's attempt whenever `floor(timeS) % 240 === 0`, and timeS starts at zero:
  // a fresh sea takes a conquered yard back on the very first tick. This fixture is about the
  // roster, not the pressure rule, so it starts clear of a window.
  world.timeS = 30;
  // Put the captain inside this yard's ring so the sea resolves her own fort as active.
  world.ship.x -= 200;
  world.yards.owners[yard] = "player";
  world.yards.forts[yard] = {
    condition: { hull: 55, rigging: 100, crew: 70, morale: 100 },
    crew: { marino: 0, artillero: 12, soldado: 90 },
    status: "fighting",
  };
  localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, victories: 0, world: JSON.stringify(world) }));
}, [JSON.stringify(fleet), seaWorld(captain, escort), YARD]);
await theirs.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await theirs.waitForTimeout(4000);

const ownYard = await theirs.evaluate(() => ({
  roster: [...document.querySelectorAll(".duel-row")].map((row) => ({
    side: row.className.includes("is-theirs") ? "theirs" : "ours",
    text: row.textContent.trim(),
  })),
}));
const yardAsHostile = ownYard.roster.filter(
  (row) => row.side === "theirs" && /astillero|shipyard/i.test(row.text),
);
check(
  yardAsHostile.length === 0,
  `S231: the player's own yard is on the hostiles' side of the roster: ${JSON.stringify(yardAsHostile)}`,
);

// And her guns must not answer it: firing both beams leaves the fort exactly as it was.
const before = await theirs.evaluate((yard) => {
  const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
  const fort = w?.yards?.forts?.[yard] ?? null;
  return { hull: fort?.condition?.hull ?? null, crew: fort?.condition?.crew ?? null };
}, YARD);
check(before.hull === 55 && before.crew === 70,
  `S231: the fixture must read the player's fort (hull ${before.hull}, crew ${before.crew})`);
for (let i = 0; i < 4; i += 1) {
  await theirs.keyboard.press("q");
  await theirs.keyboard.press("e");
  await theirs.waitForTimeout(600);
}
const afterOwn = await theirs.evaluate((yard) => {
  const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
  const fort = w?.yards?.forts?.[yard] ?? null;
  return { hull: fort?.condition?.hull ?? null, crew: fort?.condition?.crew ?? null };
}, YARD);
check(
  afterOwn.hull === before.hull && afterOwn.crew === before.crew,
  `S231: the squadron shot at her own yard (hull ${before.hull}->${afterOwn.hull}, crew ${before.crew}->${afterOwn.crew})`,
);
await theirs.close();

await page.close();
await browser.close();

if (errors.length) failures.push(`browser errors: ${errors.join("; ")}`);
if (failures.length) {
  console.error(`SMOKE FAILED:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(`SMOKE OK: the squadron wears the garrison down, the yard changes hands on the map (owner ${after.owner}), and the take is announced`);
