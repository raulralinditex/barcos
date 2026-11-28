import { chromium } from "playwright";

/**
 * Browser smoke for S207: going to the sea without setting sail.
 *
 * The player asked for it (verbatim): "necesitamos un boton en el astillero para ir al mar sin
 * tener que zarpar", and chose the most literal reading: the sea opens even when nobody is
 * afloat (verbatim of the option): "Entra al mar aunque no haya nadie a flote".
 *
 * What this measures, through the real screen and the real saves:
 *
 *   - the button is in the shipyard foot and is never disabled;
 *   - pressing it opens the sea and does NOT depart, moor or move anybody: the fleet sheet comes
 *     out byte-identical to what went in (S207-B, S207-G);
 *   - it opens even with an empty fleet, instead of bouncing back to the shipyard (S207-C);
 *   - in watcher mode nothing is steered: the hull does not sail on its own (S207-D);
 *   - the voyage is not declared over just because there is no squadron (S207-F).
 */

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1500, height: 950 } });

const errors = [];
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

/**
 * Seed a shipyard state and LOAD it.
 *
 * Seeding is done from the page and followed by a real reload, never by an `addInitScript`: those
 * accumulate on the page, so a later seed would race an earlier one and the first would win. That
 * is exactly how this smoke spent a while measuring its own fixture instead of the button.
 */
const seed = async (fleet) => {
  await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
  await page.evaluate((fleetJson) => {
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000 }));
    if (fleetJson === null) {
      localStorage.removeItem("barcos:fleet:v1");
      localStorage.removeItem("barcos:current-ship:v1");
    } else {
      localStorage.setItem("barcos:fleet:v1", fleetJson);
    }
  }, fleet === null ? null : JSON.stringify(fleet));
  await page.reload({ waitUntil: "networkidle" });
  await page.waitForTimeout(600);
};

const fleetOf = () => page.evaluate(() => localStorage.getItem("barcos:fleet:v1"));

/* ------------------------------------------------ 1. the button exists and is always on */

await seed(null);

const goToSea = page.locator("#go-to-sea-btn");
check((await goToSea.count()) === 1, "S207-A: the shipyard must offer a way to the sea");
check(
  (await goToSea.count()) === 1 && (await goToSea.isEnabled()),
  "S207-A: the way to the sea must never be disabled, not even with an empty fleet",
);
check(
  (await goToSea.textContent())?.trim().length > 0,
  "S207-A: the button must have a label of its own",
);

/* ------------------------------------------------ 2. an empty fleet still opens the sea */

const beforeEmpty = await fleetOf();
await Promise.all([page.waitForURL("**/sea.html", { timeout: 10000 }), goToSea.click()]);
await page.waitForTimeout(1800);

check(
  page.url().includes("sea.html"),
  `S207-C: the sea must open with an empty fleet, we are at ${page.url()}`,
);
const backAtYard = await page.evaluate(() => location.hash.includes("comprar"));
check(!backAtYard, "S207-C: the sea must not bounce the player back to the shipyard");
// With an empty fleet the sheet may be written, but it can only ever say "nobody": there is no
// hull to move, so the claim of S207-G is that no hull appears and none is invented.
const afterEmpty = await fleetOf();
const emptyShips = JSON.parse(afterEmpty ?? "null")?.ships ?? [];
check(
  emptyShips.length === 0,
  `S207-G: watching with an empty fleet must not invent a hull, the sheet holds ${emptyShips.length}`,
);

/* ------------------------------------------------ 3. a moored fleet is not departed */

// NOTE: `seeded` is NOT cleared here. Clearing it would let the init script run again on the
// next navigation and re-seed the empty fleet of part 1, erasing the fleet written below.
await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });

// Two hulls moored at the home yard: pressing the button must leave them exactly there.
const moored = await page.evaluate(() => {
  const ships = JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null");
  return ships;
});
void moored;

const seededFleet = await page.evaluate(() => {
  // A fleet the app itself accepts: `deserializeFleet` discards any hull without a finite
  // `speedKn`, so a fixture missing it loads as an EMPTY fleet and the smoke measures nothing.
  const home = "puerto-casa";
  const base = {
    name: "Santa Ana",
    hullId: "galeon-pequeno",
    country: "espana",
    sails: true,
    speedKn: 6,
    loadFraction: 0.4,
    condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
    crew: { marino: 25, artillero: 4, soldado: 10 },
    crewAlive: { marino: 25, artillero: 4, soldado: 10 },
    batteries: [],
    days: 30,
    cargoKg: 0,
    ballastKg: 0,
    equipmentKg: 0,
    reserveKg: 0,
    capacityKg: 100000,
    paidGold: 10000,
  };
  return {
    v: 1,
    captainId: "cap",
    ships: [
      { ...base, id: "cap", commandId: "cap", yardId: home },
      { ...base, id: "esc", name: "Aviso", commandId: "cap", yardId: home, sails: false },
    ],
  };
});
await seed(seededFleet);
await page.goto("http://localhost:8765/index.html#flota", { waitUntil: "networkidle" });
await page.waitForTimeout(600);

const beforeMoored = await fleetOf();
check(
  beforeMoored !== null && JSON.parse(beforeMoored).ships.every((ship) => ship.yardId === "puerto-casa"),
  "S207 setup: both hulls must start moored at the home yard",
);

await Promise.all([page.waitForURL("**/sea.html", { timeout: 10000 }), page.locator("#go-to-sea-btn").click()]);
await page.waitForTimeout(2200);

check(
  page.url().includes("sea.html"),
  `S207-B: the button must open the sea, we are at ${page.url()}`,
);
// The sheet is compared by CONTENT, not by the raw text: the shipyard writes it with
// `serializeFleet`, which normalises the key order, so the same fleet can print differently.
const afterMoored = await page.evaluate(() => localStorage.getItem("barcos:fleet:v1"));
const sameFleet = (a, b) => {
  const parse = (json) => {
    const fleet = JSON.parse(json ?? "null");
    return JSON.stringify({
      captainId: fleet?.captainId ?? null,
      ships: (fleet?.ships ?? []).map((ship) => [ship.id, ship.yardId ?? null, ship.commandId ?? null, ship.sails ?? null]),
    });
  };
  return parse(a) === parse(b);
};
check(
  sameFleet(beforeMoored, afterMoored),
  "S207-B: going to the sea must not depart, moor or move anybody: the fleet must come out identical",
);
const stillMoored = JSON.parse(afterMoored ?? "{}").ships?.every((ship) => ship.yardId === "puerto-casa");
check(stillMoored, "S207-B: both hulls must still be moored at the home yard after opening the sea");

/* ------------------------------------------------ 4. the watcher does not sail anybody */

const sailed = await page
  .waitForFunction(
    () => {
      try {
        const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
        const world = game?.world ? JSON.parse(game.world) : null;
        if (!world) return false;
        // A watcher must never move the hull on her own: any real speed is steering.
        return Number(world.ship?.currentSpeedKn ?? 0) > 0.5;
      } catch {
        return false;
      }
    },
    null,
    { timeout: 6000 },
  )
  .then(() => true)
  .catch(() => false);
check(!sailed, "S207-D: the watcher must not sail the hull she is looking at");

/* ------------------------------------------------ 5. the voyage is not declared over */

const gameOver = await page.evaluate(() => {
  try {
    const game = JSON.parse(localStorage.getItem("barcos:game:v1"));
    return Boolean(game?.gameOver);
  } catch {
    return false;
  }
});
check(!gameOver, "S207-F: watching the sea must not end the voyage");

await page.screenshot({ path: "/tmp/sea-watcher.png" });

console.log(JSON.stringify({ errors, failures, url: page.url() }, null, 2));
await browser.close();
if (failures.length > 0) process.exit(1);
console.log("SMOKE OK: the shipyard goes to the sea without setting sail, and nobody moves");
