import { chromium } from "playwright";

import { COMMERCE } from "../src/model/commerce.js";
import { START } from "../src/data/naval-data.js";
import { FISHING, canFish, fishableGrounds } from "../src/model/fishing.js";
import { FISHING_MISSION, nearestFishingBuyer } from "../src/model/fishing-mission.js";
import { missionKindOf } from "../src/model/mission-store.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createTerrain } from "../src/model/terrain.js";
import { createWorld, serializeWorld } from "../src/model/world.js";

/**
 * Browser smoke for S444/S445/S447: las misiones con una tecla. Needs the local server on 8765.
 *
 * What it measures, on the real screen and against the same model the page runs:
 *
 *   1. `m` with no mission in force CREATES a trade mission with `COMMERCE.missionBudget` and the
 *      route `planTrade` picks — the purse drops by exactly that budget, not by the whole purse
 *      (S444);
 *   2. `m` again RESUMES instead of creating a second one, and `p` on the same captain is refused:
 *      one captain, one mission (S444/S447);
 *   3. `p` with no mission in force, on a ground her hull fits, CREATES a fishing mission on that
 *      ground (S445);
 *   4. the fishing mission survives a reload and appears in the Comercio tab's in-force list (S446);
 *   5. from the tab, that fishing mission blocks a second one — the captain is not offered for
 *      assignment (S447) — and cancelling it from the tab frees her again (S415/S446).
 *
 * The fixture is a real seed and a real ground found by measuring the sea, so no coordinate here is
 * written by hand. Each phase gets its own tab, seeded once, because the sea autosaves every three
 * seconds and a live sea would overwrite a fixture written under it.
 */

const SEED = 4;
const HULL_ID = "barca-costera";
const PURSE = 30000;

/** A real hull from the builder, with the load a fresh voyage starts with. */
const design = buildShip(
  {
    hullId: HULL_ID,
    batteries: [],
    crew: { marino: 20, artillero: 2, soldado: 6 },
    days: 20,
    cargoKg: 0,
    ballastKg: 0,
    equipmentKg: 0,
    reserveKg: 0,
  },
  1_000_000,
);
if (!design?.feasible) throw new Error("smoke setup failed: the fishing hull no longer builds");
const captain = { ...toRuntimeShip(design, { name: "Pescadora" }), id: "capKeys", commandId: "capKeys", yardId: null };
const fleet = { v: 1, captainId: captain.id, ships: [captain] };

/* ------------------------------------------------- the ground, measured in the model */

const terrain = createTerrain({ seed: SEED });
const grounds = fishableGrounds(terrain);
if (grounds.length === 0) throw new Error(`smoke setup failed: seed ${SEED} marks no caladero`);
const ground = grounds.reduce((best, entry) => (entry.widthM > best.widthM ? entry : best), grounds[0]);

/** The world the sea opens on: the captain ON the ground, so `p` has a caladero to work. */
const world = createWorld(SEED, { ...captain, x: ground.x, y: ground.y }, 0, fleet, "batalla-nivel");
world.encounters = [];
world.ship = { ...world.ship, x: ground.x, y: ground.y, heading: ground.angle, currentSpeedKn: 0 };
const seedWorld = serializeWorld(world);

/** The model's verdict for the captain on that ground: the key must agree with it. */
const verdict = canFish({
  world: { seed: SEED },
  hull: { ...captain, x: ground.x, y: ground.y },
  hold: { manifest: [], cargoKg: 0 },
});
if (!verdict.ok) throw new Error(`smoke setup failed: the marked ground is not fishable (${verdict.reason})`);

/** The port that buys the catch on this sea: the loop has to have somewhere to sell. */
const buyer = nearestFishingBuyer({ yards: world.yards, point: ground, world, shipyards: world.shipyards });

/* ---------------------------------------------------------------- the browser */

const browser = await chromium.launch();
const failures = [];
const errors = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

/**
 * A tab with a sea of its own, seeded once.
 *
 * `sessionStorage` is per tab, so the guard keeps the fixture from being rewritten by the reloads
 * inside one phase, while a second call opens a genuinely fresh voyage.
 */
async function openSea() {
  const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, locale: "es-AR" });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await page.addInitScript(
    ([fleetJson, gameJson]) => {
      if (sessionStorage.getItem("s444-seeded")) return;
      sessionStorage.setItem("s444-seeded", "1");
      localStorage.setItem("barcos:lang:v1", "es");
      localStorage.setItem("barcos:fleet:v1", fleetJson);
      localStorage.setItem("barcos:game:v1", gameJson);
    },
    [JSON.stringify(fleet), JSON.stringify({ gold: PURSE, world: seedWorld })],
  );
  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(1500);
  return page;
}

/** The saved record, read from the autosave: the purse and the missions the sea wrote. */
const saved = async (page) => {
  const record = await page.evaluate(() => JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null"));
  const missions = record?.missions && typeof record.missions === "object" ? record.missions : {};
  return { gold: record?.gold ?? null, missions };
};

try {
  /* ------------------- 1. S444: `m` creates a trade mission with the configured budget */

  const tradePage = await openSea();
  check(errors.length === 0, `the sea must open without console errors, got ${JSON.stringify(errors.slice(0, 3))}`);

  await tradePage.keyboard.press("m");
  await tradePage.waitForTimeout(4200);
  const created = await saved(tradePage);
  const tradeMission = created.missions?.[captain.id] ?? null;
  check(Boolean(tradeMission), `S444: m must create a mission, the record has ${JSON.stringify(Object.keys(created.missions ?? {}))}`);
  check(
    missionKindOf(tradeMission) === "trade",
    `S444: the mission the key creates is a trade mission, got ${missionKindOf(tradeMission)}`,
  );
  check(
    tradeMission?.budget === COMMERCE.missionBudget,
    `S444: the budget must be the configured one (${COMMERCE.missionBudget}), got ${tradeMission?.budget}`,
  );
  check(
    created.gold === PURSE - COMMERCE.missionBudget,
    `S444: the budget must leave the purse (${created.gold} vs ${PURSE - COMMERCE.missionBudget})`,
  );
  check(
    tradeMission?.mode === "free",
    `S444: the route must be the model's own (free), got ${tradeMission?.mode}`,
  );

  /* ------------------- 2. S444/S447: m resumes, and p is refused while she is trading */

  await tradePage.keyboard.press("m");
  await tradePage.waitForTimeout(3600);
  const again = await saved(tradePage);
  check(
    again.gold === created.gold,
    `S444: a second m must not create a second mission (purse ${again.gold} vs ${created.gold})`,
  );
  check(
    Object.keys(again.missions ?? {}).length === 1,
    `S444: still one mission, the record has ${JSON.stringify(Object.keys(again.missions ?? {}))}`,
  );

  await tradePage.keyboard.press("p");
  await tradePage.waitForTimeout(3600);
  const afterP = await saved(tradePage);
  check(
    missionKindOf(afterP.missions?.[captain.id]) === "trade",
    `S447: p must not replace her trade mission, got ${missionKindOf(afterP.missions?.[captain.id])}`,
  );
  check(errors.length === 0, `S444: the trade keys must not raise, got ${JSON.stringify(errors.slice(0, 3))}`);
  await tradePage.close();

  /* ------------------- 3. S445: with no mission, p creates a fishing mission on the ground */

  const fishPage = await openSea();
  const beforeFishing = await saved(fishPage);
  check(
    !beforeFishing.missions?.[captain.id],
    `a fresh voyage opens with no mission, the record has ${JSON.stringify(Object.keys(beforeFishing.missions ?? {}))}`,
  );

  await fishPage.keyboard.press("p");
  await fishPage.waitForTimeout(4200);
  const fishing = await saved(fishPage);
  const fishMission = fishing.missions?.[captain.id] ?? null;
  check(Boolean(fishMission), `S445: p must create a fishing mission, the record has ${JSON.stringify(Object.keys(fishing.missions ?? {}))}`);
  check(
    missionKindOf(fishMission) === "fishing",
    `S445: the mission the key creates is a fishing mission, got ${missionKindOf(fishMission)}`,
  );
  check(
    fishMission?.phase === FISHING_MISSION.phase.fishing || fishMission?.phase === FISHING_MISSION.phase.toGround,
    `S445: the mission starts its loop on the ground, got ${fishMission?.phase}`,
  );
  check(
    Boolean(fishMission?.ground) && Math.hypot(fishMission.ground.x - ground.x, fishMission.ground.y - ground.y) < 400,
    `S445: the mission must work the ground she was on (${JSON.stringify(fishMission?.ground)} vs ${JSON.stringify({ x: ground.x, y: ground.y })})`,
  );
  check(
    (await saved(fishPage)).gold === PURSE,
    "S445: a fishing mission owns no purse, so the purse must not move",
  );

  /* ------------------- 4. S446: it survives a reload and lists in the Comercio tab */

  await fishPage.goto("http://localhost:8765/index.html#comercio", { waitUntil: "networkidle" });
  await fishPage.waitForTimeout(1200);
  const reloaded = await saved(fishPage);
  check(
    missionKindOf(reloaded.missions?.[captain.id]) === "fishing",
    `S446: the fishing mission must survive the reload, the record has ${JSON.stringify(Object.keys(reloaded.missions ?? {}))}`,
  );
  const listed = await fishPage
    .locator("#mission-active [data-cancel-mission]")
    .evaluateAll((nodes) => nodes.map((node) => node.dataset.cancelMission));
  check(
    listed.includes(captain.id),
    `S446: the fishing mission must be listed in force, the list is ${JSON.stringify(listed)}`,
  );
  if (listed.includes(captain.id)) {
    const rowText = await fishPage
      .locator(`#mission-active [data-cancel-mission="${captain.id}"]`)
      .evaluate((node) => node.parentElement?.textContent ?? "");
    check(
      /pesca|caladero/i.test(rowText),
      `S446: the row must read as a fishing mission, it says «${rowText.slice(0, 120)}»`,
    );
  }

  /* ------------------- 5. S447: it blocks a second mission, and cancelling frees her */

  const offered = await fishPage.locator("#mission-captain option").evaluateAll((nodes) => nodes.map((node) => node.value));
  check(
    !offered.includes(captain.id),
    `S447: a captain with a fishing mission must not be offered another, the list is ${JSON.stringify(offered)}`,
  );

  await fishPage.locator(`#mission-active [data-cancel-mission="${captain.id}"]`).click();
  await fishPage.waitForTimeout(1200);
  const afterCancel = await saved(fishPage);
  check(
    !afterCancel.missions?.[captain.id],
    `S446: cancelling from the tab must end it, the record has ${JSON.stringify(Object.keys(afterCancel.missions ?? {}))}`,
  );
  check(
    afterCancel.gold === PURSE,
    `S446: a fishing mission returns no purse on cancel (${afterCancel.gold} vs ${PURSE})`,
  );
  const offeredAfter = await fishPage.locator("#mission-captain option").evaluateAll((nodes) => nodes.map((node) => node.value));
  check(
    offeredAfter.includes(captain.id) || offeredAfter.length === 0,
    `S415: a freed captain is assignable again, the list is ${JSON.stringify(offeredAfter)}`,
  );
  await fishPage.close();

  check(errors.length === 0, `the two keys must not raise, got ${JSON.stringify(errors.slice(0, 3))}`);
} finally {
  await browser.close();
}

console.log(
  JSON.stringify(
    {
      seed: SEED,
      ground: { x: Math.round(ground.x), y: Math.round(ground.y), widthM: Math.round(ground.widthM) },
      budget: COMMERCE.missionBudget,
      purse: PURSE,
      shippedPurse: START.gold,
      catchGood: FISHING.commodityId,
      buyer,
      failures,
      errors: errors.slice(0, 5),
    },
    null,
    2,
  ),
);
if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-mission-keys: all checks passed");
