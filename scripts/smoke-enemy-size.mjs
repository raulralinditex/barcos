import { chromium } from "playwright";

/**
 * Browser smoke for S186: the enemy's hull is drawn to her own size.
 *
 * The player asked (verbatim): "vamos a hacer que los barcos enemigos, el tamaño del dibujo
 * que sale en el mar, sea relativamente proporcional al valor de combate, como pasa en los
 * barcos nuestros".
 *
 * The proof is measured, not eyeballed: the sea paints the enemy in `#20242c` (a near-black
 * the water never uses), so the smoke counts the pixels of that exact colour and compares a
 * tiny hull with a huge one in the same scenario. A fixed polygon paints both the same, which
 * is what this smoke exists to catch.
 */

/** Every enemy hull is measured alone, so no other ship can share the colour. */
async function enemyInk(hullId) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1400, height: 900 }, locale: "es-AR" });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (msg) => {
      if (msg.type() === "error") errors.push(msg.text());
    });

    await page.addInitScript(
      ([hull]) => {
        localStorage.setItem("barcos:lang:v1", "es");
        const captain = {
          id: "cap",
          name: "Capitana",
          hullId: "galeon-pequeno",
          hullName: "Galeón pequeño",
          sails: true,
          yardId: null,
          condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
          crewAlive: { marino: 34, artillero: 10, soldado: 26 },
          crew: { marino: 34, artillero: 10, soldado: 26 },
          batteries: [
            { pieceId: "minion", qty: 1, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
            { pieceId: "minion", qty: 1, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
          ],
          days: 45,
          cargoKg: 6000,
          ballastKg: 3000,
          equipmentKg: 2500,
          reserveKg: 1500,
          speedKn: 6,
        };
        localStorage.setItem(
          "barcos:fleet:v1",
          JSON.stringify({ v: 1, captainId: captain.id, ships: [captain] }),
        );
        // The enemy sits well clear of the captain, so the two drawings never overlap and
        // the colour count is hers alone. She is far enough that no fight starts.
        const world = {
          v: 1,
          seed: 5,
          rngState: 5,
          nextId: 900,
          gold: 0,
          timeS: 0,
          level: 1,
          ship: { x: 0, y: 0, heading: 0, currentSpeedKn: 0, speedKn: captain.speedKn },
          encounters: [
            {
              id: 901,
              type: "enemy",
              hullId: hull,
              x: 600,
              y: 0,
              heading: 0,
              currentSpeedKn: 0,
              drift: { heading: 0, speedKn: 0 },
            },
          ],
        };
        localStorage.setItem("barcos:game:v1", JSON.stringify({ gold: 5000, world: JSON.stringify(world) }));
      },
      [hullId],
    );

    await page.goto("http://localhost:8765/sea.html", { waitUntil: "networkidle" });
    await page.waitForTimeout(1200);

    const ink = await page.evaluate(() => {
      const canvas = document.querySelector("#sea-canvas");
      const { width, height } = canvas;
      const data = canvas.getContext("2d").getImageData(0, 0, width, height).data;
      let count = 0;
      // The enemy's fill is #20242c; the sea, the hulls and the wake never land on it.
      for (let i = 0; i < data.length; i += 4) {
        if (
          Math.abs(data[i] - 0x20) <= 4 &&
          Math.abs(data[i + 1] - 0x24) <= 4 &&
          Math.abs(data[i + 2] - 0x2c) <= 4
        ) {
          count += 1;
        }
      }
      return count;
    });

    await page.close();
    return { ink, errors };
  } finally {
    await browser.close();
  }
}

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const tiny = await enemyInk("barca-costera");
const huge = await enemyInk("gran-buque-real");
const mid = await enemyInk("zabra");

for (const [name, result] of [["barca-costera", tiny], ["gran-buque-real", huge], ["zabra", mid]]) {
  check(result.errors.length === 0, `${name}: browser errors: ${result.errors.join(" | ")}`);
  check(result.ink > 0, `${name}: the enemy was not painted at all (${result.ink} px of her fill)`);
}

// A coastal boat is 12 m and a ship of the line 55 m: at least twice the ink, not a few
// stray pixels. The threshold is calibrated against the measured values printed below.
check(
  huge.ink > tiny.ink * 2,
  `the ship of the line must be drawn clearly bigger than the coastal boat: ` +
    `gran-buque-real ${huge.ink} px vs barca-costera ${tiny.ink} px`,
);
check(
  mid.ink > tiny.ink && huge.ink > mid.ink,
  `the three hulls must be drawn in order of size: barca-costera ${tiny.ink}, ` +
    `zabra ${mid.ink}, gran-buque-real ${huge.ink}`,
);

console.log(JSON.stringify({ tiny: tiny.ink, mid: mid.ink, huge: huge.ink, failures }, null, 2));
if (failures.length) {
  console.error("SMOKE FAILED:");
  for (const failure of failures) console.error(`- ${failure}`);
  process.exit(1);
}
console.log("SMOKE OK: the enemy's drawing grows with her hull, like our own ships");
