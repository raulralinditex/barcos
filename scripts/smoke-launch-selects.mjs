import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * S467: a hull launched at a yard leaves a captain selected, so the player can sail.
 *
 * The player's rule (verbatim): "cuando se crea un barco y hay una capitana, se asigna a esa y si no
 * la hay se hace ella capitana, en los dos casos queda una capitana seleccionada para poder zarpar".
 *
 * The first two halves are the model's and already hold (`addCaptain`): with a captain at the yard
 * the new hull is hers, and with none she takes the command. The third is the screen's, and it was
 * missing: after a launch nothing was selected and the sail button was dead (S461 disables it
 * without a pick), so the player had to go and click a row before she could put to sea.
 *
 * Both cases are measured through the real screen.
 */

const design = buildShip(
  {
    hullId: "galeon-pequeno",
    batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
    crew: { marino: 34, artillero: 10, soldado: 26 },
    days: 45,
    cargoKg: 0,
    ballastKg: 3_000,
    equipmentKg: 2_500,
    reserveKg: 1_500,
  },
  12_000,
);
const YARD = "ensenada-abierta";
const hull = (id, name, fields = {}) => ({ ...toRuntimeShip(design, { name }), id, commandId: id, ...fields });

const browser = await chromium.launch();
const failures = [];
const errors = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

/** Launch a hull at YARD with the given fleet, and report what the screen left selected. */
const launch = async (fleet) => {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await page.addInitScript(
    ([fleetJson]) => {
      if (sessionStorage.getItem("s467")) return;
      sessionStorage.setItem("s467", "1");
      localStorage.setItem("barcos:lang:v1", "es");
      localStorage.setItem("barcos:fleet:v1", fleetJson);
      localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 200_000 }));
    },
    [JSON.stringify(fleet)],
  );
  await page.goto(`http://localhost:8765/index.html#comprar:${YARD}`, { waitUntil: "networkidle" });
  await page.waitForTimeout(800);
  await page.locator(".hull-card").first().click();
  await page.waitForTimeout(300);
  await page.locator("#launch-btn").click();
  await page.waitForTimeout(900);
  // S467: the pick the player can SAIL is not the refit highlight. `refitId` is the editor's
  // switch and putting it on would turn every hull card into "Save refit" (S129), so the two are
  // separate variables now and the observable is the button, not the row's class.
  const sailDead = await page.locator("#set-sail-btn").isDisabled();
  const selected = sailDead ? [] : [await page.evaluate(() => window.__sailingCaptain ?? "unknown")];
  const sheet = await page.evaluate(() => JSON.parse(localStorage.getItem("barcos:fleet:v1")));
  await page.close();
  return { selected, sailDead, sheet };
};

try {
  /* ------------- 1. a yard that already has a captain: the new hull is hers */

  const withCaptain = await launch({
    v: 1,
    captainId: "capA",
    ships: [hull("capA", "Capitana", { yardId: YARD })],
  });
  const her = withCaptain.sheet.ships.find((ship) => ship.id === "capA");
  check(Boolean(her), "setup: the captain of the yard must still be in the fleet");
  check(
    withCaptain.selected.length === 1,
    `S467: after a launch ONE captain must be selected, the screen left ${JSON.stringify(withCaptain.selected)}`,
  );
  check(withCaptain.selected[0] === "capA", `S467: and it must be the yard's captain, it is ${withCaptain.selected[0]}`);
  check(!withCaptain.sailDead, "S467: the sail button must be usable right after the purchase");

  /* ------------- 2. a yard with nobody commanding it: the new hull commands herself */

  const without = await launch({
    v: 1,
    captainId: "capA",
    ships: [hull("capA", "Navegante", { yardId: null })],
  });
  const commanders = without.sheet.ships.filter((ship) => ship.commandId === ship.id);
  const here = commanders.filter((ship) => ship.yardId === YARD);
  check(here.length === 1, `S467: the hull bought here must command the yard, commanders at it: ${JSON.stringify(here.map((s) => s.id))}`);
  check(
    without.selected.length === 1 && without.selected[0] === here[0]?.id,
    `S467: and she must be the selected one, the screen left ${JSON.stringify(without.selected)}`,
  );
  check(!without.sailDead, "S467: and the sail button must be usable");

  check(errors.length === 0, `the purchases must not raise, got ${JSON.stringify(errors.slice(0, 3))}`);
  console.log(JSON.stringify({ withCaptain: withCaptain.selected, without: without.selected, failures, errors: errors.slice(0, 3) }, null, 2));
} finally {
  await browser.close();
}

if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-launch-selects: all checks passed");
