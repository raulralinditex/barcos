import { chromium } from "playwright";

/**
 * Browser smoke for S266: the sea says out loud how many enemy sails she is holding.
 *
 * The player reported it (verbatim): "si yo tengo en conffiguracion 3 astilleros enemigos y 5
 * barcos por astillero mas 8 barcos independientes, cuando empiezo la partida de conquista deberia
 * haber 23 barcos enemigos en el mar, pero tengo muchos menos". Measured, the 23 were all there: the
 * fleet was not missing, most of it was simply out of frame. The census is what lets her check.
 *
 * The claims:
 *   1. a conquest sea shows the row, and the number is the whole sea;
 *   2. the tooltip says where the sails are, zone by zone;
 *   3. a mode with no victory of her own does not show the row at all.
 */

const settings = {
  "conquest.yards": 6,
  "conquest.neutralYards": 2,
  "conquest.ships": 5,
  "conquest.delayS": 90,
  "conquest.corsairs": 8,
};

const failures = [];
const errors = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

const browser = await chromium.launch();

async function open(mode, tag) {
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
  page.on("console", (msg) => { if (msg.type() === "error") errors.push(msg.text()); });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await page.addInitScript(([settings, mode, tag]) => {
    if (sessionStorage.getItem(`census-${tag}`)) return;
    sessionStorage.setItem(`census-${tag}`, "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem("barcos:mode:v1", mode);
    localStorage.setItem("barcos:settings:v1", JSON.stringify(settings));
  }, [settings, mode, tag]);
  await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
  await page.waitForTimeout(3000);
  return page;
}

/** What the screen says, and what the save actually holds, in the same instant. */
const read = (page) =>
  page.evaluate(() => {
    window.dispatchEvent(new Event("beforeunload"));
    const game = JSON.parse(localStorage.getItem("barcos:game:v1") ?? "null");
    const world = game?.world ? JSON.parse(game.world) : null;
    const enemies = (world?.encounters ?? []).filter((e) => e.type === "enemy");
    const row = document.querySelector("#hud-census-row");
    return {
      mode: world?.mode ?? null,
      rowHidden: row?.classList.contains("is-hidden") ?? null,
      label: row?.querySelector("dt")?.textContent?.trim() ?? null,
      value: document.querySelector("#hud-census")?.textContent?.trim() ?? null,
      title: document.querySelector("#hud-census")?.title ?? null,
      inSave: enemies.length,
    };
  });

try {
  /* ------------------------- 1 and 2: the conquest census */

  const page = await open("conquista", "conquest");
  const census = await read(page);
  check(census.mode === "conquista", `S266: the sea must be a conquest, it is ${census.mode}`);
  check(census.rowHidden === false, "S266: a conquest must show the census row");
  check(census.label === "Velas enemigas", `S266: the row must be labelled, it reads "${census.label}"`);
  check(
    census.value === `${census.inSave} a flote`,
    `S266: the census must count the whole sea, it reads "${census.value}" against ${census.inSave} sails`,
  );
  check(
    census.inSave === 23,
    `S266: the fixture is 3 yards x 5 ships + 8 loose = 23, the sea holds ${census.inSave}`,
  );
  check(
    /Aguas costeras \d+/i.test(census.title ?? "") && /Mar abierto \d+/i.test(census.title ?? "") && /abismo \d+/i.test(census.title ?? ""),
    `S266: the tooltip must say where the sails are, it reads "${census.title}"`,
  );
  await page.close();

  /* ------------- 3: a mode with no victory of her own shows no census */

  const coast = await open("batalla-por-nivel", "coast");
  const hidden = await read(coast);
  check(hidden.mode === "batalla-por-nivel", `S266: the sea must be the coast, it is ${hidden.mode}`);
  check(
    hidden.rowHidden === true,
    "S266: the coast is played by levels, so it must not show a census of hostiles",
  );
  await coast.close();

  if (errors.length) failures.push(`console errors: ${errors.join(" | ")}`);
} finally {
  await browser.close();
}

if (failures.length) {
  for (const failure of failures) console.error(`SMOKE FAILED: ${failure}`);
  process.exit(1);
}
console.log("SMOKE OK: S266 the conquest tells the player how many enemy sails she is holding");
