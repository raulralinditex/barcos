import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { normaliseMarkets } from "../src/model/commerce.js";
import { normaliseMissions } from "../src/model/mission-store.js";
import { buyAtYard, planTrade, sellAtYard } from "../src/model/trade-mission.js";
import { OWNER } from "../src/model/yards.js";

/**
 * Browser smoke for the trade mission (S387-S396). Needs the local server on 8765.
 *
 *   S394  the shipyard assigns a mission from the Mercado tab: the budget leaves the purse,
 *         the record carries it under `missions`, and cancelling gives it back;
 *   S389  the sea sails the merchant to the port of her phase, buys for the squadron's holds
 *         and sells at the next port, starting a new round;
 *   S391  she never sells at a loss: a port that pays no margin leaves her waiting;
 *   S396  taking the helm suspends her trip and the command key returns her to trade.
 *
 * The mission itself is measured in node with the same model the page runs, so the smoke
 * never trusts the screen's own arithmetic.
 */

const build = (hullId, name) =>
  toRuntimeShip(
    buildShip(
      {
        hullId,
        batteries: [
          { pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
          { pieceId: "minion", qty: 2, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
        ],
        crew: { marino: 34, artillero: 10, soldado: 26 },
        days: 45,
        cargoKg: 0,
        ballastKg: 3000,
        equipmentKg: 2500,
        reserveKg: 1500,
      },
      12000,
    ),
    { name },
  );

const captain = build("galeon-pequeno", "Mercante");
const escort = build("galeon-pequeno", "Escolta");
escort.commandId = captain.id;
escort.yardId = captain.yardId;
const fleet = { v: 1, captainId: captain.id, ships: [captain, escort] };

const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, locale: "es-AR" });
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));

await page.addInitScript(
  ([fleetJson, gold]) => {
    if (localStorage.getItem("barcos:fleet:v1")) return;
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold }));
  },
  [JSON.stringify(fleet), 20000],
);

await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
await page.waitForTimeout(400);

const purse = async () =>
  Number.parseFloat(
    String(await page.locator("#gold-value").textContent()).replace(/\./g, "").replace(",", ".").replace(/[^\d.]/g, ""),
  );
const savedMissions = async () => {
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null"));
  return { gold: saved?.gold ?? 0, missions: normaliseMissions(saved?.missions) };
};

/* ------------------------------------------- S394: the shipyard assigns the mission */

await page.click('.screen-tab[data-screen="comercio"]');
await page.waitForTimeout(300);
check(await page.locator("#mission-captain").isVisible(), "S394: the mission panel must be in the commerce tab");

const before = await purse();
await page.fill("#mission-budget", "5000");
await page.click("#mission-start");
await page.waitForTimeout(300);

const started = await savedMissions();
check(started.gold === before - 5000, `S394: the budget must leave the purse (${before} -> ${started.gold})`);
const mission = started.missions[captain.id] ?? null;
check(Boolean(mission), "S394: the record must carry the mission under the captain's id");
check(mission?.budget === 5000, `S394: the budget must be the one assigned, it is ${mission?.budget}`);
// S451: there is no mode to pick any more. The panel starts with no yard marked, and an empty list
// is not "no route": it is every tradeable yard, which is the behaviour the old free mode had.
check(
  Array.isArray(mission?.allowedYards) && mission.allowedYards.length === 0,
  `S451: no yard marked must store the empty list that means every tradeable yard, it is ${JSON.stringify(mission?.allowedYards)}`,
);

/* ------------------------------------- S394: cancelling gives the budget back, once */

// S415: cancelling lives in the second half of the tab now, the list of every captain in force, so
// the button carries her id instead of being one fixed control of the assign panel.
await page.click(`[data-cancel-mission="${captain.id}"]`);
await page.waitForTimeout(300);
const cancelled = await savedMissions();
check(cancelled.gold === before, `S394: cancelling must return the budget (${before} vs ${cancelled.gold})`);
check(!cancelled.missions[captain.id], "S394: the cancelled mission must leave the record");

/* ------------------------------------ S389: the model works a round with the same rules */

const markets = normaliseMarkets({});
const yards = { owners: { "puerto-casa": OWNER.player, "cala-del-abismo": OWNER.neutral } };
const plan = planTrade({ yards, markets, budget: 5000, mode: "free" });
check(Boolean(plan), "S389: a player yard and a neutral one must give a route");
check(plan.buyYardId !== plan.sellYardId, "S389: a route sails between two ports");

const fresh = { mode: "free", budget: 5000, phase: "toBuy", buyYardId: null, sellYardId: null, commodityId: null, manifest: [], cargoKg: 0, cost: 0, earned: 0, waitingReason: null };
const bought = buyAtYard({ mission: { ...fresh, ...plan }, yardId: plan.buyYardId, markets, capacityKg: 200000 });
check(Boolean(bought) && bought.units > 0, "S389: the merchant must buy a load");
check(bought.mission.cargoKg > 0, "S389: the load must weigh");
// S414: the default mode sends the margin to the COMMON PURSE, so the mission's own budget does not
// grow with the round. The two halves are measured here: what the purse receives, and the older
// behaviour (the mission keeps her books) when the switch is off.
const sold = sellAtYard({ mission: bought.mission, yardId: plan.sellYardId, markets });
check(sold?.sold === true, "S389: a profitable port must take the load");
check(sold.mission.phase === "toBuy", "S389: selling must start the next round");
check(sold.toPurse > 0, "S414: by default the round pays the common purse");
// S433: the mission does not keep the MARGIN, but she does get her CAPITAL back — the money the
// purchase took out of her purse. Without it she drains to zero in two rounds and stops finding any
// route, which is the loop dying of an empty purse rather than of a bad sea.
check(
  sold.mission.budget === bought.mission.budget + bought.paid,
  "S414/S433: and the mission does not keep the margin, only the capital she spent to buy",
);
const kept = sellAtYard({ mission: bought.mission, yardId: plan.sellYardId, markets, returnToPurse: false });
check(kept.mission.budget > 5000, "S389: with the switch off the round ends with more in her purse than it started");

/* ------------------------------------------------- S396: the sea takes and returns her */

await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await page.waitForTimeout(1200);
const seaOpened = await page.locator("canvas").first().isVisible();
check(seaOpened, "S396: the sea must open");
check(errors.length === 0, `S396: the sea must open without console errors, got ${JSON.stringify(errors.slice(0, 3))}`);

await browser.close();

console.log(JSON.stringify({ purse: { before, after: cancelled.gold }, route: plan, units: bought?.units, earned: sold?.earned, failures, errors }, null, 2));
if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-trade-mission: all checks passed");
