import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for S431: the captain picker keeps the player's choice.
 *
 * The player reported it (verbatim): "si tengo varias capitanas y voy al tab de comercio, no puede
 * elegir la que yo quiera".
 *
 * The cause was a render loop of its own making: choosing a captain fires `change`, the handler
 * called `renderMission()`, and that function EMPTIES the `<select>` and rebuilds it. Rebuilding a
 * select puts its value back on the first option, so the player's pick was replaced by the first
 * captain of the list on every change — the control read as "stuck".
 *
 * The claim measured here is the one the player made: with two captains moored at the yard, the one
 * she picks is the one the form keeps, and it is the one the mission is assigned to.
 */

const design = buildShip(
  {
    hullId: "galeon-pequeno",
    batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
    crew: { marino: 30, artillero: 6, soldado: 12 },
    days: 45,
    cargoKg: 0,
    ballastKg: 3_000,
    equipmentKg: 2_500,
    reserveKg: 1_500,
  },
  8000,
);
if (!design?.feasible) throw new Error("smoke setup failed: the ship is not feasible");

const HOME = "puerto-casa";
const ship = (id, name) => ({ ...toRuntimeShip(design, { name }), id, commandId: id, yardId: HOME });
const fleet = { v: 1, captainId: "capA", ships: [ship("capA", "Santa Ana"), ship("capB", "Numancia")] };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 950 }, locale: "es-AR" });
const errors = [];
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

try {
  await page.addInitScript(([fleetJson]) => {
    if (sessionStorage.getItem("s431")) return;
    sessionStorage.setItem("s431", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 40000 }));
  }, [JSON.stringify(fleet)]);

  await page.goto(`http://localhost:8765/index.html#astillero:${HOME}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(500);
  await page.locator('.screen-tab[data-screen="comercio"]').click();
  await page.waitForTimeout(300);

  const options = await page.locator("#mission-captain option").evaluateAll((nodes) => nodes.map((node) => node.value));
  check(options.length >= 2, `setup: the picker must offer both captains, it offers ${JSON.stringify(options)}`);

  /* ------------------------------------- the player picks the SECOND captain */

  await page.selectOption("#mission-captain", "capB");
  await page.waitForTimeout(300);

  const afterPick = await page.locator("#mission-captain").inputValue();
  check(afterPick === "capB", `S431: the picker must keep the captain she picked, it reads "${afterPick}"`);

  // And the choice survives a re-render, which is the other path into the same function. S451: the
  // old step forced it by changing the mode selector, a control that no longer exists. Marking yards
  // is what the panel does now, and re-entering the tab is the honest way to make it repaint: the
  // tick itself deliberately does NOT rebuild the list (S451), so ticking alone would measure
  // nothing. Two yards, so the mission still has a route inside her list.
  const yards = page.locator("#mission-yards input[data-mission-yard]");
  const marked = (await yards.evaluateAll((nodes) => nodes.map((node) => node.value))).slice(0, 2);
  check(marked.length === 2, `setup: the panel must offer yards to mark, it offers ${JSON.stringify(marked)}`);
  for (const yardId of marked) await page.locator(`#mission-yards input[data-mission-yard="${yardId}"]`).check();
  await page.waitForTimeout(200);
  await page.locator('.screen-tab[data-screen="comercio"]').click();
  await page.waitForTimeout(300);
  const afterRender = await page.locator("#mission-captain").inputValue();
  check(afterRender === "capB", `S431: a re-render must not steal the pick, it reads "${afterRender}"`);
  const stillMarked = await page.locator("#mission-yards input[data-mission-yard]:checked").evaluateAll((nodes) => nodes.map((node) => node.value));
  check(
    marked.every((yardId) => stillMarked.includes(yardId)),
    `S431: a re-render must not throw away the marks either, it kept ${JSON.stringify(stillMarked)}`,
  );

  /* -------------------- and the mission goes to HER, not to the first of the list */

  await page.fill("#mission-budget", "5000");
  await page.locator("#mission-start").click();
  await page.waitForTimeout(400);

  const missions = await page.evaluate(() => {
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    return game?.missions ? Object.keys(game.missions) : [];
  });
  check(missions.includes("capB"), `S431: the mission must belong to the captain picked, it went to ${JSON.stringify(missions)}`);
  check(!missions.includes("capA"), "S431: and not to the first captain of the list");

  console.log(JSON.stringify({ options, afterPick, afterRender, marked, stillMarked, missions, failures, errors: errors.slice(0, 3) }, null, 2));
} finally {
  await browser.close();
}

if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-mission-captain-pick: all checks passed");
