import { chromium } from "playwright";

/**
 * Browser smoke for S187: handing a hull to another captain with the mouse.
 *
 * The player asked (verbatim): "vamos a hacer que la funcionalidad la podamos hacer con el
 * raton, cogiendo un barco (con el boton presionado) y pasandolo al panel de la otra capitana
 * elimina el boton 'pasar a'".
 *
 * Two claims, both read off the screen and off the save:
 *   1. the old "Pasar a…" select is gone from every row;
 *   2. dragging a hull's row onto another captain's block moves her command, and it is saved.
 *
 * The drop is driven with real HTML5 drag events (dragstart / dragover / drop), which is what
 * a mouse produces, and the row's `draggable` attribute is what makes the gesture possible.
 */

const KEY = "barcos:fleet:v1";

const browser = await chromium.launch();
const failures = [];
const errors = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const page = await browser.newPage({ viewport: { width: 1500, height: 1000 }, locale: "es-AR" });
page.on("pageerror", (error) => errors.push(`pageerror: ${error.message}`));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(msg.text());
});

await page.addInitScript(() => {
  localStorage.setItem("barcos:lang:v1", "es");
  const mk = (id, name, commandId, extra = {}) => ({
    id,
    name,
    hullId: "galeon-pequeno",
    hullName: "Galeón pequeño",
    hullType: "Galeón corsario",
    commandId,
    sails: true,
    yardId: "puerto-casa",
    condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
    crewAlive: { marino: 34, artillero: 10, soldado: 26 },
    crew: { marino: 34, artillero: 10, soldado: 26 },
    batteries: [],
    days: 45,
    cargoKg: 6000,
    ballastKg: 3000,
    equipmentKg: 2500,
    reserveKg: 1500,
    speedKn: 6,
    ...extra,
  });
  // Two captains in the same yard, and one hull answering to the first: the hull can be
  // handed to the second, which is the gesture this smoke is about.
  const ships = [
    mk("capA", "Doña Úrsula", "capA"),
    mk("capB", "Serafina", "capB"),
    mk("esc1", "Nao mercante", "capA", { sails: false }),
  ];
  localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, captainId: "capA", ships }));
  localStorage.setItem(
    "barcos:game:v1",
    JSON.stringify({ gold: 50000, ship: { x: 0, y: 0, heading: 0 } }),
  );
});

await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
await page.click('.screen-tab[data-screen="flota"]');
await page.waitForTimeout(500);

/* 1. The old select is gone, and the row that can move says so. */

const selects = await page.locator(".fleet-move").count();
check(selects === 0, `the "Pasar a…" select must be gone from every row, found ${selects}`);

const movable = await page.locator('.fleet-item[data-handover="esc1"]').count();
check(movable === 1, `the hull that can be handed over must be draggable, found ${movable}`);
const draggable = await page
  .locator('.fleet-item[data-handover="esc1"]')
  .evaluate((el) => el.getAttribute("draggable"));
check(draggable === "true", `the row must carry draggable="true", got "${draggable}"`);

// S210 changed this rule on purpose (commit 917ef4e): "a captain can be dragged too — dropping
// her on another captain demotes her and brings her squadron over". This smoke still asserted the
// opposite, so it failed against a game that was right. The rule the code keeps is the one worth
// pinning: a captain is draggable exactly when there is another captain to hand her to.
const captainDraggable = await page.locator('[data-handover="capA"]').count();
check(captainDraggable === 1, `a captain with a peer to answer to must be draggable, found ${captainDraggable}`);

/* 2. Drag her row onto the other captain's block, with real drag events. */

const before = await page.evaluate((key) => {
  const fleet = JSON.parse(localStorage.getItem(key));
  return fleet.ships.find((ship) => ship.id === "esc1")?.commandId;
}, KEY);
check(before === "capA", `fixture: the hull should start answering to capA, got ${before}`);

const dropped = await page.evaluate(() => {
  const row = document.querySelector('[data-handover="esc1"]');
  const block = document.querySelector('[data-drop-captain="capB"]');
  if (!row || !block) return { ok: false, why: "row or block missing" };
  const dataTransfer = new DataTransfer();
  const fire = (target, type) =>
    target.dispatchEvent(
      new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer }),
    );
  fire(row, "dragstart");
  const over = fire(block, "dragover");
  fire(block, "drop");
  fire(row, "dragend");
  return { ok: true, dragoverPrevented: over === false };
});
check(dropped.ok, `the drag could not be driven: ${dropped.why ?? ""}`);
check(
  dropped.dragoverPrevented,
  "dragover on the target captain must be cancelled, or the browser never allows the drop",
);

await page.waitForTimeout(400);

const after = await page.evaluate((key) => {
  const fleet = JSON.parse(localStorage.getItem(key));
  return fleet.ships.find((ship) => ship.id === "esc1")?.commandId;
}, KEY);
check(after === "capB", `dropping the hull on Serafina must move her command, got ${after}`);

// And the panel shows her under the new captain, which is what the player reads.
const under = await page.evaluate(() => {
  const block = document.querySelector('[data-captain-block="capB"]');
  return [...(block?.querySelectorAll(".fleet-item") ?? [])].map((row) => row.dataset.shipId);
});
check(under.includes("esc1"), `the panel must list the hull under her new captain, got ${under.join(",")}`);

await page.close();
await browser.close();

if (errors.length) failures.push(`browser errors: ${errors.join(" | ")}`);
console.log(JSON.stringify({ selects, movable, before, after, under, failures }, null, 2));
if (failures.length) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("SMOKE OK: a hull is handed to another captain by dragging her row, and the select is gone");
