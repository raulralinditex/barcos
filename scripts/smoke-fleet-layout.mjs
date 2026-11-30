import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * Browser smoke for the fleet panel's layout (player report, verbatim):
 * "en el panel de flota los botones 'capitana' y 'pasar a' ocupan mucho saliendose de la
 * superficie visible del panel".
 *
 * The rows of "TU FLOTA" put the "Capitana" button and the "Pasar a…" select on the same
 * line as the ship name. The name column could wrap, the controls could not give way, so the
 * controls ran past the right edge of the panel and the list gained a horizontal scrollbar.
 *
 * S187/S188: the "Pasar a…" select is gone (handing a hull over is a drag now) and the row
 * shows only the hull's name, so the controls left to measure are the "Capitana" button and
 * the sail check. The claims, measured through the screen, for every one of them inside
 * `#fleet-list`:
 *   1. the control's box lies inside the list's visible box (1 px tolerance);
 *   2. the list has no horizontal overflow (`scrollWidth <= clientWidth`).
 *
 * Run with a viewport width as the first argument: `node scripts/smoke-fleet-layout.mjs 1200`.
 * The panel is narrow in the player's screenshot, so the width matters.
 */

const width = Number(process.argv[2] ?? 1500);

/* Crew sizes that make each hull feasible: a galeón de guerra needs a bigger complement
   than a galeón pequeño, and buildShip refuses a design that cannot sail. */
const CREW = {
  "galeon-pequeno": { marino: 30, artillero: 4, soldado: 6 },
  "galeon-guerra": { marino: 70, artillero: 24, soldado: 40 },
  "nao-armada": { marino: 30, artillero: 4, soldado: 6 },
};

const design = (hullId) => {
  const built = buildShip(
    { hullId, batteries: [], crew: CREW[hullId] ?? { marino: 30, artillero: 4, soldado: 6 }, days: 45 },
    12000,
  );
  if (!built?.feasible) throw new Error(`smoke setup failed: ${hullId} is not feasible`);
  return built;
};

const base = (name, id, hullId, over = {}) => ({
  ...toRuntimeShip(design(hullId), { name }),
  id,
  commandId: id,
  ...over,
});

/* Two captains in the same yard (so the list groups by command and a non-leading captain
   still shows "Capitana"), plus hulls with long names and long hull types, one of them
   handable over so the "Pasar a…" select is there too. */
const hulls = [
  base("Doña Úrsula de la Vega", "capA", "galeon-pequeno", { yardId: "puerto-casa" }),
  base("Capitana Serafina del Sur", "capB", "galeon-guerra", { yardId: "puerto-casa" }),
  base("Nao mercante armada", "esc1", "nao-armada", {
    yardId: "puerto-casa",
    commandId: "capA",
    sails: false,
  }),
  base("Galeón de guerra", "esc2", "galeon-guerra", {
    yardId: "puerto-casa",
    commandId: "capB",
    sails: false,
  }),
];

const errors = [];
const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
};

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width, height: 1000 }, locale: "es-AR" });
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
  await page.addInitScript(([hulls]) => {
    if (sessionStorage.getItem("fleet-layout-seed")) return;
    sessionStorage.setItem("fleet-layout-seed", "1");
    localStorage.setItem("barcos:lang:v1", "es");
    localStorage.setItem(
      "barcos:fleet:v1",
      JSON.stringify({ v: 1, captainId: hulls[0].id, ships: hulls }),
    );
    localStorage.setItem(
      "barcos:game:v1",
      JSON.stringify({ gold: 50000, ship: { x: 0, y: 0, heading: 0 } }),
    );
  }, [hulls]);
  await page.goto("http://localhost:8765/index.html", { waitUntil: "networkidle" });
  await page.click('.screen-tab[data-screen="flota"]');
  await page.waitForTimeout(400);

  const measured = await page.evaluate(() => {
    const list = document.querySelector("#fleet-list");
    if (!list) return { missing: true };
    const listBox = list.getBoundingClientRect();
    const visible = {
      left: listBox.left + list.clientLeft,
      right: listBox.left + list.clientLeft + list.clientWidth,
    };
    const controls = [...list.querySelectorAll(".fleet-captain-button, .fleet-check")].map(
      (node) => {
        const box = node.getBoundingClientRect();
        return {
          cls: node.className,
          text: (node.textContent || "").trim(),
          left: box.left,
          right: box.right,
          width: box.width,
        };
      },
    );
    // S188: the name is what the row shows, so it must be readable and not collapsed.
    const nameBox = list.querySelector(".fleet-name")?.getBoundingClientRect();
    return {
      listWidth: list.clientWidth,
      scrollWidth: list.scrollWidth,
      visible,
      controls,
      nameWidth: nameBox ? Math.round(nameBox.width) : 0,
    };
  });

  if (measured.missing) {
    failures.push("the fleet list #fleet-list was not found");
  } else {
    check(
      measured.controls.some((c) => c.cls.includes("fleet-captain-button")),
      "fixture: no .fleet-captain-button was rendered — the reproduction is wrong",
    );
    check(
      measured.controls.some((c) => c.cls.includes("fleet-check")),
      "fixture: no .fleet-check was rendered — the reproduction is wrong",
    );
    // S188: the name is what the row shows, and it must be readable, not collapsed to 0 px.
    check(
      measured.nameWidth >= 40,
      `the hull's name collapsed to ${measured.nameWidth} px — the row must show it`,
    );
    for (const control of measured.controls) {
      const overflowsRight = control.right > measured.visible.right + 1;
      const overflowsLeft = control.left < measured.visible.left - 1;
      check(
        !overflowsRight && !overflowsLeft,
        `${control.cls} "${control.text}" runs past the fleet panel: box ${Math.round(
          control.left,
        )}..${Math.round(control.right)} px, panel ${Math.round(measured.visible.left)}..${Math.round(
          measured.visible.right,
        )} px (width ${width})`,
      );
    }
    check(
      measured.scrollWidth <= measured.listWidth,
      `#fleet-list has a horizontal scrollbar: scrollWidth ${measured.scrollWidth} > clientWidth ${measured.listWidth} (width ${width})`,
    );
  }

  if (errors.length) failures.push(`console errors: ${errors.join(" | ")}`);
  await page.close();
} finally {
  await browser.close();
}

if (failures.length) {
  console.error(`SMOKE FAILED:\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log(
  `SMOKE OK: the fleet row's controls stay inside the panel, the name is readable and the list does not scroll sideways (width ${width})`,
);
