import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { startingOwnership, mapYards } from "../src/model/modes/conquest.js";
import { serializeWorld } from "../src/model/world.js";

/**
 * Browser smoke for S260/S261: the conquest is won when there is no enemy shipyard AND no enemy
 * sail afloat, and the win is a screen with two ways out.
 *
 * The player asked for it (verbatim): "en modo conquista cuando acabas con todos los astilleros
 * enemigos y barcos enemigos, falta una pantalla de victoria", and chose the two halves together
 * (verbatim): "Al tomar el último astillero y hundir la última vela" and, for the buttons,
 * "Volver al astillero o jugar otra conquista".
 *
 * The claims, through the screen and the saves:
 *   1. a clean map with an enemy sail still in the water is NOT a victory;
 *   2. a clean map and a clean water IS the victory, and the card comes up on its own;
 *   3. "Volver al astillero" lands in the shipyard with the fleet whole and the map kept;
 *   4. "Jugar otra conquista" asks the shipyard for a fresh map, and the restart dialog opens
 *      with the conquest already picked.
 */

const design = buildShip(
  { hullId: "galeon-pequeno", batteries: [], crew: { marino: 25, artillero: 4, soldado: 6 }, days: 45 },
  12000,
);
if (!design?.feasible) throw new Error("smoke setup failed: the ship is not feasible");
const captain = { ...toRuntimeShip(design, { name: "Alfa" }), id: "smoke-captain", yardId: null };

/** A map the player holds entirely: every yard of it is hers. */
const mine = startingOwnership();
for (const yardId of mapYards()) mine.owners[yardId] = "player";

/** The sea as the screen reads it, ready to be written into `barcos:game:v1`. */
function seaWith({ encounters, announced = false }) {
  const world = {
    mode: "conquista",
    seed: 7,
    rngState: 7,
    nextId: 900,
    gold: 0,
    timeS: 0,
    ship: { x: 210, y: 70, heading: 0, currentSpeedKn: 0, speedKn: design.speedKn, id: captain.id },
    escorts: [],
    activeId: captain.id,
    encounters,
    yards: mine,
    order: { throttle: 0, turn: 0 },
    squadrons: [],
    ...(announced ? { victoryAnnounced: true } : {}),
  };
  return JSON.stringify({ gold: 4000, markets: {}, world: serializeWorld(world) });
}

/** One enemy sail, alive and afloat, far enough away that she does not open fire. */
const sail = {
  id: 901,
  type: "enemy",
  x: 2600,
  y: 2400,
  zoneId: "abierto",
  hullId: "patache",
  drift: { heading: 0, speedKn: 2 },
};

const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const browser = await chromium.launch();
try {
  /* --------------------- 1. the map is hers, the water is not: no victory */

  const almost = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  almost.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  almost.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await almost.addInitScript(([captain, record]) => {
    if (sessionStorage.getItem("almost-seeded")) return;
    sessionStorage.setItem("almost-seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, captainId: captain.id, ships: [captain] }));
    localStorage.setItem("barcos:game:v1", record);
  }, [captain, seaWith({ encounters: [sail] })]);
  await almost.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await almost.waitForTimeout(3500);

  const pending = await almost.evaluate(() => ({
    hasCard: Boolean(document.querySelector("#victory-overlay")),
    overlay: document.querySelector("#victory-overlay")?.classList.contains("is-hidden"),
    sails: JSON.parse(JSON.parse(localStorage.getItem("barcos:game:v1"))?.world ?? "null")?.encounters?.length ?? 0,
  }));
  check(pending.hasCard, "S261: the victory card must be in the sea's markup");
  check(pending.overlay === true, "S260: a sail still afloat must not raise the victory card");
  check(pending.sails >= 1, `S260: the fixture must still hold her sail, it holds ${pending.sails}`);

  /* ------------------- 2. the map is hers and the water is clean: the card */

  const won = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  won.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  won.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await won.addInitScript(([captain, record]) => {
    if (sessionStorage.getItem("won-seeded")) return;
    sessionStorage.setItem("won-seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, captainId: captain.id, ships: [captain] }));
    localStorage.setItem("barcos:game:v1", record);
  }, [captain, seaWith({ encounters: [] })]);
  await won.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await won.waitForTimeout(3500);

  const victory = await won.evaluate(() => ({
    hasCard: Boolean(document.querySelector("#victory-overlay")),
    shown: !document.querySelector("#victory-overlay")?.classList.contains("is-hidden"),
    title: document.querySelector("#victory-title")?.textContent?.trim(),
    body: document.querySelector("#victory-body")?.textContent?.trim(),
    again: document.querySelector("#victory-again")?.textContent?.trim(),
  }));
  check(victory.hasCard, "S261: the victory card must be in the sea's markup");
  check(victory.shown, "S260-C: a won conquest must raise the victory card on its own");
  check(victory.title === "¡Conquista ganada!", `S261: the card must be titled, it reads "${victory.title}"`);
  check(/nivel \d+/.test(victory.body ?? ""), `S301-A: the card must name the level it goes back to, it reads "${victory.body}"`);
  check(victory.again === "Jugar otra conquista", `S261-C: the second button must be there, it reads "${victory.again}"`);

  /* ------------------- 3. "Volver al astillero" keeps the fleet and the map */

  await won.click("#victory-back");
  await won.waitForTimeout(1500);
  const back = await won.evaluate(() => ({
    url: location.href,
    fleet: JSON.parse(localStorage.getItem("barcos:fleet:v1") ?? "null"),
    game: JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null"),
  }));
  check(/#flota/.test(back.url), `S261-B: she must land in the shipyard, she is at ${back.url}`);
  check(
    (back.fleet?.ships ?? []).length === 1,
    `S261-B: the fleet must survive the victory, it holds ${(back.fleet?.ships ?? []).length}`,
  );
  check(back.game?.gold === 4000, `S261-B: the purse must survive the victory, it reads ${back.game?.gold}`);
  const keptWorld = back.game?.world ? JSON.parse(back.game.world) : null;
  const keptOwners = keptWorld?.yards?.owners ?? {};
  check(
    Object.values(keptOwners).filter((owner) => owner === "player").length === 1 && keptWorld?.conquestLevel === 2,
    `S299-A: the sea must reset to level 2 with only her home port, it reads level ${keptWorld?.conquestLevel}`,
  );

  /* ------------- 4. "Jugar otra conquista" asks for a fresh map, mode already picked */

  const again = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  again.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  again.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await again.addInitScript(([captain, record]) => {
    if (sessionStorage.getItem("again-seeded")) return;
    sessionStorage.setItem("again-seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, captainId: captain.id, ships: [captain] }));
    localStorage.setItem("barcos:game:v1", record);
  }, [captain, seaWith({ encounters: [] })]);
  await again.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await again.waitForTimeout(3500);
  await again.click("#victory-again");
  await again.waitForTimeout(1500);

  const asked = await again.evaluate(() => ({
    url: location.href,
    dialog: document.querySelector("#erase-dialog")?.open === true,
    picked: document.querySelector('input[name="game-mode"]:checked')?.value ?? null,
  }));
  check(/#reiniciar/.test(asked.url), `S261-C: she must land on the restart room, she is at ${asked.url}`);
  check(asked.dialog, "S261-C: the restart dialog must open by itself");
  check(asked.picked === "conquista", `S261-C: the conquest must be already picked, it is ${asked.picked}`);

  /* -------- 5. the victory is announced once: the next sail out does not raise it again */

  const later = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  later.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  later.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await later.addInitScript(([captain, record]) => {
    if (sessionStorage.getItem("later-seeded")) return;
    sessionStorage.setItem("later-seeded", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, captainId: captain.id, ships: [captain] }));
    localStorage.setItem("barcos:game:v1", record);
  }, [captain, seaWith({ encounters: [], announced: true })]);
  await later.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await later.waitForTimeout(3500);
  const again2 = await later.evaluate(() =>
    document.querySelector("#victory-overlay")?.classList.contains("is-hidden"));
  check(
    again2 === true,
    "S260-C: the victory of a game already announced must not be raised again on the next sail out",
  );

  if (errors.length) failures.push(`console errors: ${errors.join(" | ")}`);
} finally {
  await browser.close();
}

if (failures.length) {
  for (const failure of failures) console.error(`SMOKE FAILED: ${failure}`);
  process.exit(1);
}
console.log("SMOKE OK: S260/S261 the conquest ends on a victory screen with two ways out");
