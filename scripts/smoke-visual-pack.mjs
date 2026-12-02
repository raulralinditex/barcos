import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for the graphics pack selector (S240).
 *
 * The player asked for it (verbatim): "en design hemos implementado otros graficos para el
 * juego, teniendo ahora dos, pon en configuracion un selector para poder elegir uno u otro".
 * What has to be true, and neither is cosmetic:
 *
 *   1. The settings screen offers the selector, with both packs named and translated.
 *   2. Choosing the classic pack really turns the vector art off in the sea, and choosing the
 *      illustrated one really turns it back on. A selector that saves a number but paints the
 *      same frame either way would pass a storage test and fail the player.
 *   3. The classic pack draws a complete sea, not an empty one: the procedural art is the
 *      fallback and must still be there.
 */

const runtime = toRuntimeShip(
  buildShip(
    {
      hullId: "galeon-pequeno",
      batteries: [
        { pieceId: "minion", qty: 3, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
        { pieceId: "minion", qty: 3, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
      ],
      crew: { marino: 34, artillero: 10, soldado: 26 },
      days: 45,
      cargoKg: 6_000,
      ballastKg: 3_000,
      equipmentKg: 2_500,
      reserveKg: 1_500,
    },
    12000,
  ),
  { name: "Golden Hind" },
);

const world = {
  v: 1,
  seed: 2,
  rngState: 2,
  nextId: 900,
  gold: 5000,
  timeS: 0,
  ship: { x: 0, y: 0, heading: 0, currentSpeedKn: 0, speedKn: runtime.speedKn },
  encounters: [],
};

const browser = await chromium.launch();
const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const attach = (page) => {
  page.on("console", (msg) => {
    // The game ships no favicon, so every page logs one 404. It is pre-existing and unrelated to
    // what this smoke checks, so it is not a failure here; anything else is. The message text
    // names no URL, so the location is what tells the favicon apart from a real failure.
    if (msg.type() !== "error") return;
    const where = msg.location()?.url ?? "";
    if (/favicon/.test(where)) return;
    errors.push(`${msg.text()} (${where})`);
  });
  page.on("response", (response) => {
    if (response.status() >= 400 && !/favicon/i.test(response.url())) {
      errors.push(`HTTP ${response.status()} ${response.url()}`);
    }
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
};

/* ---------------------------------------------------------------- the screen */

const screen = await browser.newPage({ viewport: { width: 1400, height: 1100 }, locale: "es-AR" });
attach(screen);
await screen.goto("http://localhost:8765/config.html", { waitUntil: "networkidle" });
await screen.waitForTimeout(400);

// The block is in the sea branch, where the sea is painted.
await screen.click('[data-branch-pick="sea"]');
await screen.waitForTimeout(150);

const selector = screen.locator("#field-visual\\.pack");
check((await selector.count()) === 1, "the settings must carry the graphics pack selector");
check((await selector.evaluate((node) => node.tagName)) === "SELECT", "the graphics pack must be a real selector, not a number box");
const options = await selector.locator("option").allTextContents();
check(options.length === 2, `the selector must offer two packs, got ${JSON.stringify(options)}`);
check(
  !options.some((label) => /^settings\./.test(label)),
  `a raw i18n key reached the player: ${JSON.stringify(options)}`,
);
check(
  options.some((label) => /Ilustrado/i.test(label)) && options.some((label) => /Clásico/i.test(label)),
  `the two packs must be named in Spanish, got ${JSON.stringify(options)}`,
);
check(
  (await screen.locator('label[for="field-visual\\.pack"]').textContent()).length > 0,
  "the selector must have a label",
);
// The shipped choice is the illustrated pack this branch draws.
check((await selector.inputValue()) === "1", `the illustrated pack must ship on, got "${await selector.inputValue()}"`);

// English names them too.
await screen.selectOption("#lang-select", "en");
await screen.waitForTimeout(300);
const english = await selector.locator("option").allTextContents();
check(
  english.some((label) => /Illustrated/i.test(label)) && english.some((label) => /Classic/i.test(label)),
  `the packs are not translated: ${JSON.stringify(english)}`,
);
await screen.selectOption("#lang-select", "es");
await screen.waitForTimeout(300);

// Choosing the classic pack saves the number the model reads.
await selector.selectOption("0");
await screen.click("#settings-apply");
await screen.waitForTimeout(250);
const stored = JSON.parse(await screen.evaluate(() => localStorage.getItem("barcos:settings:v1")));
check(stored["visual.pack"] === 0, `the classic pack must be stored as 0, got ${JSON.stringify(stored["visual.pack"])}`);
await screen.close();

/* ---------------------------------------------------------------- the sea obeys it */

/**
 * Open the sea with one stored pack and report what the drawing helpers actually did.
 *
 * The question is asked of the runtime itself: how many of the illustrated atlases answer
 * "I have pixels to draw". With the classic pack that count must be zero, which is exactly the
 * state every drawing site already treats as "draw the procedural art instead".
 */
async function sea(pack) {
  const page = await browser.newPage({ viewport: { width: 1300, height: 900 }, locale: "es-AR" });
  attach(page);
  await page.addInitScript(
    ([shipJson, worldJson, packValue]) => {
      localStorage.setItem("barcos:lang:v1", "es");
      const ship = JSON.parse(shipJson);
      localStorage.setItem("barcos:fleet:v1", JSON.stringify({ v: 1, ships: [ship], captainId: ship.id }));
      localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, world: worldJson }));
      localStorage.setItem("barcos:settings:v1", JSON.stringify({ "visual.pack": packValue }));
    },
    [JSON.stringify(runtime), JSON.stringify(world), pack],
  );
  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(1200);

  const probe = await page.evaluate(async () => {
    const { ASSET_PATHS, visualImage, applyVisualIcon } = await import("/src/ui/visual-assets.js");
    const drawn = Object.keys(ASSET_PATHS).filter((key) => visualImage(key) !== null);
    // The HUD icons go through their own path, so ask them the same question.
    const label = document.querySelector('[data-i18n="sea.hull"]');
    const iconPainted = applyVisualIcon(label, "hull");
    // The frame loop must still be alive and the canvas still painted.
    const canvas = document.querySelector("#sea-canvas") ?? document.querySelector("canvas");
    const ctx = canvas?.getContext("2d");
    let painted = false;
    if (ctx && canvas.width > 0) {
      const data = ctx.getImageData(0, 0, canvas.width, Math.min(120, canvas.height)).data;
      painted = data.some((value) => value !== 0);
    }
    return { drawn, iconPainted, painted, canvases: document.querySelectorAll("canvas").length };
  });
  await page.close();
  return probe;
}

const illustrated = await sea(1);
check(illustrated.drawn.length === 6, `the illustrated pack must draw all six atlases, drew ${JSON.stringify(illustrated.drawn)}`);
check(illustrated.iconPainted === true, "the illustrated pack must paint the HUD icons");
check(illustrated.painted === true, "the sea must still be painted with the illustrated pack");

const classic = await sea(0);
check(classic.drawn.length === 0, `the classic pack must draw no vector art, drew ${JSON.stringify(classic.drawn)}`);
check(classic.iconPainted === false, "the classic pack must leave the HUD labels text-only");
check(classic.painted === true, "the classic pack must still paint the procedural sea, not an empty frame");
check(classic.canvases > 0, "the sea canvases must still be mounted");

// The two packs must not paint the same thing, or the selector is decoration.
check(
  illustrated.drawn.length !== classic.drawn.length,
  "both packs drew the same atlases, so the selector changes nothing",
);

await browser.close();

if (failures.length || errors.length) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  for (const error of errors) console.error(`console: ${error}`);
  process.exit(1);
}
console.log("smoke-visual-pack: ok");
