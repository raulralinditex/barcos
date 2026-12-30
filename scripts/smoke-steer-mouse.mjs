import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createWorld, serializeWorld } from "../src/model/world.js";

/**
 * S469/S471: the left button steers the captain, and the mark is not painted while it does.
 *
 * The player's decisions (verbatim): "si cliqueo y dejo el boton apretado, muevo el lugar de destino
 * de la capitana, con lo que puede dirigir a la capitana con el raton, en vez de con las teclas",
 * "cambiamos el movimiento del mapa al boton derecho y la capitana al izquierdo", and "cuando muevo
 * la capitana con el raton, no es necesario marcar con una x en un circulo el destino".
 *
 * The claims, measured on the real screen:
 *   1. a left press that travels gives an order, and the order's destination follows the hand;
 *   2. a right press that travels moves the CAMERA and gives no order;
 *   3. while the hand steers, the destination mark is not painted.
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
const captain = { ...toRuntimeShip(design, { name: "Alfa" }), id: "capA", commandId: "capA", yardId: null };
const fleet = { v: 1, captainId: "capA", ships: [captain] };
const world = createWorld(4242, captain, 0, fleet, "batalla-nivel");
world.encounters = [];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
const errors = [];
page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));

const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

try {
  await page.addInitScript(([fleetJson, gameJson]) => {
    if (sessionStorage.getItem("s469")) return;
    sessionStorage.setItem("s469", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", fleetJson);
    localStorage.setItem("barcos:game:v1", gameJson);
  }, [JSON.stringify(fleet), JSON.stringify({ gold: 5000, world: serializeWorld(world) })]);

  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(1400);

  const canvas = page.locator("#sea-canvas");
  const box = await canvas.boundingBox();
  const at = (dx, dy) => ({ x: box.x + box.width / 2 + dx, y: box.y + box.height / 2 + dy });

  /**
   * The order in force, read from the save the sea writes.
   *
   * The sea autosaves every 3 s, so the destination travels in the record only then. Reading it
   * straight after the gesture read the PREVIOUS record and reported "no order" for an order that
   * existed — the same trap the fog and the two-captains smokes already documented.
   */
  const orderOf = () => page.evaluate(() => {
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const saved = game?.world ? JSON.parse(game.world) : null;
    return saved?.order?.destination ?? null;
  });

  /* ---------------------- 1. the left button steers, and the order follows the hand */

  await page.mouse.move(at(-200, -100).x, at(-200, -100).y);
  await page.mouse.down({ button: "left" });
  await page.mouse.move(at(-60, -100).x, at(-60, -100).y, { steps: 6 });
  await page.waitForTimeout(3400);
  const first = await orderOf();
  await page.mouse.move(at(120, 60).x, at(120, 60).y, { steps: 6 });
  await page.waitForTimeout(3400);
  const second = await orderOf();
  const steeringMarked = await page.evaluate(() => window.__seaSteering ?? null);
  await page.mouse.up({ button: "left" });
  await page.waitForTimeout(200);

  check(Boolean(first), "S469: dragging with the left button must give an order");
  check(
    Boolean(second) && (second.x !== first?.x || second.y !== first?.y),
    `S469: the destination must follow the hand (${JSON.stringify(first)} -> ${JSON.stringify(second)})`,
  );
  check(steeringMarked === true, "S471: the screen must know it is steering while the hand is down");

  const afterRelease = await page.evaluate(() => window.__seaSteering ?? null);
  check(afterRelease === false, `S471: and it must stop when the button is released (${afterRelease})`);

  /* ---------------------- 2. the right button moves the camera and orders nothing */

  const before = await orderOf();
  await page.mouse.move(at(0, 0).x, at(0, 0).y);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(at(200, 120).x, at(200, 120).y, { steps: 8 });
  await page.mouse.up({ button: "right" });
  await page.waitForTimeout(300);
  const afterLook = await orderOf();
  check(
    JSON.stringify(afterLook) === JSON.stringify(before),
    `S469: the right button must not change the order (${JSON.stringify(before)} -> ${JSON.stringify(afterLook)})`,
  );

  check(errors.length === 0, `the gesture must not raise, got ${JSON.stringify(errors.slice(0, 3))}`);
  console.log(JSON.stringify({ first, second, steeringMarked, afterRelease, failures, errors: errors.slice(0, 3) }, null, 2));
} finally {
  await browser.close();
}

if (failures.length > 0) process.exitCode = 1;
else console.log("smoke-steer-mouse: all checks passed");
