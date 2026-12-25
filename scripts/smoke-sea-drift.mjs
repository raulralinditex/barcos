import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
const b=[]; for (const side of ["babor","estribor"]) b.push({ pieceId:"minion", qty:8, side, shotsPerPiece:60, ammoId:"bala-hierro" });
const cap = {...toRuntimeShip(buildShip({hullId:"galeon-pequeno",batteries:b,crew:{marino:40,artillero:20,soldado:20},days:45,cargoKg:2000,ballastKg:2000,equipmentKg:1000,reserveKg:1000},12000),{name:"Golden Hind"}),yardId:null};
// An enemy that was engaged, gave up the chase, and came back from a save with NO drift record.
//
// S404: the fixture's POSITION was wrong, not its state. It used to put her at (300,80), which is
// 90 m from the captain — well inside `COMBAT.engageRadiusM` (620 m, src/model/combat.js:29). A sail
// that close is not a sail that gave up the chase: the screen builds her combatant on boot
// (`ensureEnemyCombat`, src/ui/sea.js), she is `fighting` inside the first second, and in this sea
// the player's own broadside sinks her — measured, she came back as a `wreck` at (300,108) and the
// save had no enemy left to ask about. That is a state the game can never produce, because
// `wasEngaged` is only ever written by the disengage rule in `updateWorld`
// (src/model/world.js:1216), and that rule only runs when she is BEYOND `WORLD.disengageRadiusM`
// (4600 m). So the fixture is placed where the rule can actually have left her: outside 4600 m,
// still `wasEngaged`, still carrying no `drift`. Every assertion below is kept.
const world = { v:1, seed:4242, rngState:4242, nextId:900, gold:0, timeS:30,
  ship:{x:210,y:70,heading:0,currentSpeedKn:0,speedKn:cap.speedKn}, escorts:[],
  encounters:[{ id:7, type:"enemy", zoneId:"abismo", hullId:"galeon-pequeno", x:4900, y:0, heading:Math.PI, engaged:false, wasEngaged:true }],
  yards:null };
/**
 * Browser smoke for S249: a sail that gave up the chase does not freeze the sea.
 *
 * The player reported (verbatim): "a veces se quedan dibujos de barcos sobre el mar, que no se
 * mueven ni hacen nada". A saved enemy can carry `wasEngaged` and no `drift`, and the drift step
 * read `encounter.drift.speedKn` with no guard: the first tick threw, the frame loop died, and the
 * sea kept its last frame with the sails painted on it, frozen.
 *
 * The fixture is that save. What must be true: the sea does not throw, the enemy comes back with a
 * drift, and she actually moves.
 */
const browser = await chromium.launch();
const page = await browser.newPage({ locale:"es-AR" });
const errs = [];
page.on("pageerror", (e) => errs.push(e.message));
await page.addInitScript(([f,w])=>{ if(localStorage.getItem("barcos:game:v1"))return;
 localStorage.setItem("barcos:lang:v1","es"); localStorage.setItem("barcos:fleet:v1",f);
 localStorage.setItem("barcos:game:v1",JSON.stringify({gold:5000,victories:0,world:JSON.stringify(w)}));},
 [JSON.stringify({v:1,captainId:cap.id,ships:[cap]}), world]);
await page.goto("http://localhost:8765/sea.html",{waitUntil:"networkidle"});
await page.waitForTimeout(5000);
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };
const before = await page.evaluate(() => {
  const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
  const e = w.encounters.find((x) => x.type === "enemy");
  return { x: Math.round(e?.x), y: Math.round(e?.y), drift: e?.drift ?? null, shipX: Math.round(w.ship.x) };
});
await page.waitForTimeout(8000);
const after = await page.evaluate(() => {
  const g = JSON.parse(localStorage.getItem("barcos:game:v1"));
  const w = typeof g.world === "string" ? JSON.parse(g.world) : g.world;
  const e = w.encounters.find((x) => x.type === "enemy");
  return { x: Math.round(e?.x), y: Math.round(e?.y), drift: e?.drift ?? null, shipX: Math.round(w.ship.x) };
});
check(errs.length === 0, `S249: the sea threw and the frame loop died: ${errs.slice(0, 2).join(" | ")}`);
check(before.drift !== null, "S249: the enemy must come back with a drift record");
check(
  before.x !== after.x || before.y !== after.y,
  `S249: a sail that gave up the chase must still drift (stuck at ${before.x},${before.y})`,
);
await browser.close();

if (failures.length > 0) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log("smoke-sea-drift: ok (a disengaged sail comes back sailing, and the sea keeps running)");
}
