import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

const YARD = "ensenada-abierta";
const mk = (name, soldiers) => {
  const b = [];
  for (const side of ["babor", "estribor"]) b.push({ pieceId: "minion", qty: 8, side, shotsPerPiece: 60, ammoId: "bala-hierro" });
  return toRuntimeShip(buildShip({
    hullId: "galeon-pequeno", batteries: b,
    crew: { marino: 40, artillero: 20, soldado: soldiers },
    days: 45, cargoKg: 2000, ballastKg: 2000, equipmentKg: 1000, reserveKg: 1000,
  }, 12000), { name });
};

const cap = { ...mk("Golden Hind", 5), yardId: null };
const esc = { ...mk("Swan", 20), yardId: null };
const esc2 = { ...mk("Dolphin", 20), yardId: null };

/**
 * Browser smoke for S247: the boarding party is the squadron, not only the captain.
 *
 * The player reported (verbatim): "cuando abordas un astillero la se suman todos los soldados de
 * toda la flota, no solo la de la capitana". He read it as a bug and it was one the other way
 * round — only the captain counted — and he chose the rule: the squadron boards together.
 *
 * The fixture is the case that used to be refused: a captain with five soldiers, two escorts with
 * twenty each, against a yard holding forty men. Ten was not a party; forty-five is.
 */
const world = {
  v: 1, seed: 4242, rngState: 4242, nextId: 900, gold: 5000, timeS: 30,
  ship: { x: 2650, y: 0, heading: -Math.PI / 2, currentSpeedKn: 0, speedKn: cap.speedKn },
  escorts: [
    { id: esc.id, x: 2610, y: 0, heading: -Math.PI / 2, currentSpeedKn: 0, speedKn: esc.speedKn },
    { id: esc2.id, x: 2570, y: 0, heading: -Math.PI / 2, currentSpeedKn: 0, speedKn: esc2.speedKn },
  ],
  encounters: [],
  yards: {
    owners: { "puerto-casa": "player", [YARD]: "enemy" },
    forts: { [YARD]: { condition: { hull: 60, rigging: 100, crew: 20, morale: 100 }, crew: { marino: 0, artillero: 2, soldado: 40 }, initialCrew: 42, pieces: [], status: "surrendered" } },
  },
};

const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
await page.addInitScript(([f, w]) => {
  if (localStorage.getItem("barcos:game:v1")) return;
  localStorage.setItem("barcos:lang:v1", "es");
  localStorage.setItem("barcos:fleet:v1", f);
  localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, victories: 0, world: JSON.stringify(w) }));
}, [JSON.stringify({ v: 1, captainId: cap.id, ships: [cap, esc, esc2] }), world]);

await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
await page.waitForTimeout(4000);
const read = () => page.evaluate((y) => {
  const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
  return { owner: w.yards.owners[y], banner: document.querySelector("#banner")?.textContent?.trim() ?? "" };
}, YARD);
const before = await read();
check(before.owner === "enemy", `S247: the fixture yard must be the enemy's (owner ${before.owner})`);

await page.keyboard.press("b");
await page.waitForTimeout(1500);
const after = await read();
check(
  after.owner === "player",
  `S247: five soldiers plus two escorts of twenty must take a forty-man yard (owner ${after.owner}, banner "${after.banner}")`,
);

await browser.close();

if (failures.length > 0) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("smoke-fort-party: ok (the boarding party is the squadron: 5 + 20 + 20 takes a 40-man yard)");
}
