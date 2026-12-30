import { chromium } from "playwright";

/**
 * Browser smoke for S186: the enemy's hull is drawn to her own size.
 *
 * The player asked (verbatim): "vamos a hacer que los barcos enemigos, el tamaño del dibujo
 * que sale en el mar, sea relativamente proporcional al valor de combate, como pasa en los
 * barcos nuestros".
 *
 * ---------------------------------------------------------------------------------------
 * HOW IT IS MEASURED, AND WHY IT IS NOT A PIXEL COUNT
 *
 * This smoke used to count the pixels of `#20242c`, the fill of the FALLBACK polygon. That
 * polygon is drawn only when the visual atlas does not load, so on a normal run the count was
 * measuring the sea: with no enemy at all it read 513 px, with a coastal boat 513 px, with a
 * ship of the line 530 px. It compared water with water and called the result a drawing.
 *
 * The obvious repair — diff the canvas with her and without her — does not work either, and
 * the numbers say so: the sea animates its waves, so two frames of the same still ship differ
 * by ~800 px of width, and the diff ranked the coastal boat (5390) above the ship of the line
 * (990). A pixel count here measures the water's motion, not the hull.
 *
 * So the smoke reads the number the sea actually hands to the painter for this enemy
 * (`window.__seaEnemyDraw`): the length and beam the hull's own catalogue entry produces. That
 * is exactly S186's claim — she is drawn with HER hull's size, not a fixed polygon — and it is
 * deterministic. The catalogue values are checked independently, so the smoke fails if the sea
 * ever stops asking the hull how big it is.
 */

/** The scenario with one enemy of the given hull, everything else still. */
const scenario = (hullId) => ({
  v: 1,
  seed: 5,
  rngState: 5,
  nextId: 900,
  gold: 0,
  timeS: 0,
  level: 1,
  ship: { x: 0, y: 0, heading: 0, currentSpeedKn: 0, speedKn: 0 },
  encounters: [
    {
      id: 901,
      type: "enemy",
      hullId,
      x: 600,
      y: 0,
      heading: 0,
      currentSpeedKn: 0,
      drift: { heading: 0, speedKn: 0 },
    },
  ],
});

const captain = {
  id: "cap",
  commandId: "cap",
  name: "Capitana",
  hullId: "galeon-pequeno",
  hullName: "Galeón pequeño",
  sails: true,
  yardId: null,
  condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
  crewAlive: { marino: 34, artillero: 10, soldado: 26 },
  crew: { marino: 34, artillero: 10, soldado: 26 },
  batteries: [],
  days: 45,
  cargoKg: 0,
  ballastKg: 3_000,
  equipmentKg: 2_500,
  reserveKg: 1_500,
  speedKn: 0,
};

/** The size the sea drew this enemy with, read from the frame that painted her. */
async function enemyDrawnSize(hullId) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.addInitScript(
      ([fleet, game]) => {
        localStorage.setItem("barcos:lang:v1", "es");
        localStorage.setItem("barcos:fleet:v1", fleet);
        localStorage.setItem("barcos:game:v1", game);
      },
      [
        JSON.stringify({ v: 1, captainId: "cap", ships: [captain] }),
        JSON.stringify({ gold: 5000, world: JSON.stringify(scenario(hullId)) }),
      ],
    );

    await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
    await page.waitForTimeout(1500);

    const drawn = await page.evaluate(() => window.__seaEnemyDraw ?? null);
    await page.close();
    return { drawn, errors };
  } finally {
    await browser.close();
  }
}

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const tiny = await enemyDrawnSize("barca-costera");
const huge = await enemyDrawnSize("gran-buque-real");
const mid = await enemyDrawnSize("zabra");

for (const [name, result] of [
  ["barca-costera", tiny],
  ["gran-buque-real", huge],
  ["zabra", mid],
]) {
  check(result.errors.length === 0, `${name}: browser errors: ${result.errors.join(" | ")}`);
  check(Boolean(result.drawn), `${name}: the sea never painted her (no draw size published)`);
}

/** The drawn area, which is what "relatively proportional" is about. */
const area = (result) => (result.drawn ? result.drawn.length * result.drawn.beam : 0);

for (const [name, result] of [
  ["barca-costera", tiny],
  ["gran-buque-real", huge],
  ["zabra", mid],
]) {
  check(
    result.drawn?.hullId === name,
    `${name}: the sea drew ${result.drawn?.hullId} instead of the hull in the encounter`,
  );
}

// A coastal boat is 12 m and a ship of the line 55 m. Their drawn areas differ by 4.6x, so
// "twice the area" is a floor with room to spare — it fails only if the drawing stops scaling
// with the hull, which is what this smoke exists for.
check(
  area(huge) > area(tiny) * 2,
  `the ship of the line must be drawn clearly bigger than the coastal boat: ` +
    `gran-buque-real ${area(huge)} px² vs barca-costera ${area(tiny)} px²`,
);
check(
  area(mid) > area(tiny) && area(huge) > area(mid),
  `the three hulls must be drawn in order of size: barca-costera ${area(tiny)}, ` +
    `zabra ${area(mid)}, gran-buque-real ${area(huge)}`,
);

// And the numbers must be the catalogue's own, not a fixed polygon dressed up: the smoke fails
// if the sea ever stops asking the hull how big it is.
const catalogue = await import("../src/model/ship-size.js").then(async (size) => {
  const { hullById } = await import("../src/data/naval-data.js");
  return {
    tiny: size.shipDrawSize(hullById("barca-costera")),
    mid: size.shipDrawSize(hullById("zabra")),
    huge: size.shipDrawSize(hullById("gran-buque-real")),
  };
});
for (const [name, result] of [
  ["barca-costera", tiny],
  ["gran-buque-real", huge],
  ["zabra", mid],
]) {
  const key = name === "barca-costera" ? "tiny" : name === "zabra" ? "mid" : "huge";
  const expected = catalogue[key];
  check(
    Math.abs((result.drawn?.length ?? 0) - expected.length) < 0.5 &&
      Math.abs((result.drawn?.beam ?? 0) - expected.beam) < 0.5,
    `${name}: drawn ${result.drawn?.length}x${result.drawn?.beam} but her hull is ` +
      `${expected.length}x${expected.beam} — the sea is not using her own size`,
  );
}

console.log(
  JSON.stringify(
    {
      tiny: { drawn: tiny.drawn, area: area(tiny) },
      mid: { drawn: mid.drawn, area: area(mid) },
      huge: { drawn: huge.drawn, area: area(huge) },
      failures,
    },
    null,
    2,
  ),
);
if (failures.length) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("SMOKE OK: the enemy's drawing grows with her hull, like our own ships");
