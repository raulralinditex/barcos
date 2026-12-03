import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for S251-S255: six shipyards, three colours, and a neutral port you can use.
 *
 * The player asked for the map (verbatim): "en modo conquista, vamos a poner 6 astilleros, uno el
 * mio, dos neutrales para poder comerciar y reparar, pero nada mas, y tres enemigos", and for the
 * colours (verbatim): "pongamos los enemigos en rojo, los neutrales azules y los mios verdes".
 *
 * A unit test pins the model. What only the browser answers: does the conquest map really seed six
 * yards, does a neutral port open on screen, and does the chart paint three different colours?
 */

const b = [];
for (const side of ["babor", "estribor"]) b.push({ pieceId: "minion", qty: 8, side, shotsPerPiece: 60, ammoId: "bala-hierro" });
const cap = { ...toRuntimeShip(buildShip({
  hullId: "galeon-pequeno", batteries: b,
  crew: { marino: 40, artillero: 20, soldado: 20 },
  days: 45, cargoKg: 2000, ballastKg: 2000, equipmentKg: 1000, reserveKg: 1000,
}, 12000), { name: "Golden Hind" }), yardId: "puerto-casa" };

const BASE = process.env.BARCOS_BASE ?? "http://localhost:8765";
const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

const seedPage = (page, fleet) => page.addInitScript(([f]) => {
  if (localStorage.getItem("barcos:game:v1")) return;
  localStorage.setItem("barcos:lang:v1", "es");
  localStorage.setItem("barcos:fleet:v1", f);
  // A fresh conquest sea: the mode's own seed builds the map, which is what is being measured.
  localStorage.setItem("barcos:mode:v1", "conquista");
}, [fleet]);

const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
await seedPage(page, JSON.stringify({ v: 1, captainId: cap.id, ships: [cap] }));

await page.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
await page.waitForTimeout(4000);

const seeded = await page.evaluate(() => {
  const g = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
  const w = typeof g?.world === "string" ? JSON.parse(g.world) : g?.world;
  const owners = w?.yards?.owners ?? {};
  const byOwner = {};
  for (const owner of Object.values(owners)) byOwner[owner] = (byOwner[owner] ?? 0) + 1;
  return { total: Object.keys(owners).length, byOwner, owners };
});

check(seeded.total === 6, `S251: a conquest sea must seed six yards, it seeded ${seeded.total}`);
check(seeded.byOwner.player === 1, `S251: one yard must be the player's, ${seeded.byOwner.player} were`);
check(seeded.byOwner.neutral === 2, `S251: two yards must be neutral, ${seeded.byOwner.neutral} were`);
check(seeded.byOwner.enemy === 3, `S251: three yards must be the enemy's, ${seeded.byOwner.enemy} were`);

/* ------------------------------------ the colours: three owners, three different colours */

const colours = await page.evaluate(async () => {
  const mod = await import("/src/model/yard-colour.js");
  return {
    enemy: mod.yardOwnerColour("enemy"),
    neutral: mod.yardOwnerColour("neutral"),
    player: mod.yardOwnerColour("player"),
    unknown: mod.yardOwnerColour(null),
  };
});
check(colours.enemy !== colours.neutral, "S254: an enemy yard and a neutral one must not share a colour");
check(colours.neutral !== colours.player, "S254: a neutral yard and the player's must not share a colour");
check(colours.enemy !== colours.player, "S254: an enemy yard and the player's must not share a colour");
check(colours.unknown !== colours.player, "S254: an unknown owner must not be painted as the player's");

/* ------------------------------- a neutral port opens: the shipyard screen shows her */

const neutralId = Object.keys(seeded.owners).find((id) => seeded.owners[id] === "neutral");
const yard = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
yard.on("pageerror", (e) => errors.push(`shipyard pageerror: ${e.message}`));
await seedPage(yard, JSON.stringify({ v: 1, captainId: cap.id, ships: [cap] }));
await yard.goto(`${BASE}/index.html#astillero:${neutralId}`, { waitUntil: "networkidle" });
await yard.waitForTimeout(2000);
const landed = yard.url();
check(
  landed.includes(`astillero:${neutralId}`) || landed.includes(`flota:${neutralId}`),
  `S252: a neutral port must open on the shipyard screen (landed on ${landed})`,
);
const screen = await yard.evaluate(() => ({
  market: Boolean(document.querySelector('[data-screen-panel="mercado"]')),
  repair: Boolean(document.querySelector("#fort-repair-btn") || document.querySelector(".fleet-repair")),
}));
check(screen.market, "S252: the neutral port must carry her market room");
await yard.close();

await browser.close();

const consoleErrors = errors.filter((text) => !text.includes("favicon.ico") && !text.includes("404 (Not Found)"));
check(consoleErrors.length === 0, `browser errors: ${consoleErrors.join(" | ")}`);

if (failures.length > 0) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exitCode = 1;
} else {
  console.log(`smoke-six-yards: ok (6 yards: ${JSON.stringify(seeded.byOwner)}; three colours; the neutral ${neutralId} opens)`);
}
