/**
 * S152: the panels of the sea are floating — dragged by their handle, folded by one click,
 * remembered, and never left out of reach.
 *
 * The player asked for it (verbatim): "haz los paneles que se ven en el mar flotantes", and
 * chose both behaviours (verbatim): "Las dos: arrastrables y plegables".
 *
 * This smoke is the only place the three rules are measured against a real browser: the model
 * tests pin the arithmetic, this pins that the screen actually listens. S273 gets its own case:
 * a folded panel must keep saying the same thing it said unfolded.
 */

import { chromium } from "playwright";

const BASE = "http://localhost:8765";
const LAYOUT_KEY = "barcos:sea-layout:v1";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 800 }, locale: "es-AR" });

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? "ok" : "FAIL"} — ${message}`);
};

const errors = [];
page.on("pageerror", (error) => errors.push(error.message));

// A fresh sea for the first load only: the reload case below must find what the first load
// left in `localStorage`, so this must not run again on every navigation.
await page.addInitScript(() => {
  if (sessionStorage.getItem("barcos:smoke-fresh") === "1") return;
  sessionStorage.setItem("barcos:smoke-fresh", "1");
  localStorage.clear();
  localStorage.setItem("barcos:lang:v1", "es");
});
await page.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
await page.waitForTimeout(1200);

/** The seven panels are the seven the feature names, and the badges are not among them. */
const panels = await page.evaluate(() =>
  [...document.querySelectorAll("[data-panel]")].map((element) => element.dataset.panel),
);
check(
  ["ship", "voyage", "duel", "port", "wind", "actions", "minimap"].every((id) => panels.includes(id)),
  `the sea must declare her seven floating panels, found: ${panels.join(", ")}`,
);

/** Every panel carries a handle, and a fold button to press. */
const chrome = await page.evaluate(() =>
  [...document.querySelectorAll("[data-panel]")].map((element) => ({
    id: element.dataset.panel,
    handle: element.querySelector("[data-panel-handle]") !== null,
    fold: element.querySelector("[data-panel-fold]") !== null,
  })),
);
check(chrome.every((panel) => panel.handle), "every panel needs a drag handle");
check(chrome.every((panel) => panel.fold), "every panel needs a fold button");

/** S268: dragging the handle moves the panel and remembers where it was left. */
const ship = page.locator('[data-panel="ship"]');
const before = await ship.boundingBox();
const handle = await page.locator('[data-panel="ship"] [data-panel-handle]').boundingBox();
await page.mouse.move(handle.x + 40, handle.y + 6);
await page.mouse.down();
await page.mouse.move(handle.x + 40 + 260, handle.y + 6 + 180, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(250);
const after = await ship.boundingBox();
check(
  Math.abs(after.x - before.x) > 200 && Math.abs(after.y - before.y) > 120,
  `dragging the handle must move the panel: ${JSON.stringify(before)} -> ${JSON.stringify(after)}`,
);
const saved = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null"), LAYOUT_KEY);
check(saved?.ship?.x !== undefined, "the panel position must be saved after the drag");

/** S269: the fold button hides the body, keeps the title, and the state is remembered. */
const voyage = page.locator('[data-panel="voyage"]');
await voyage.locator("[data-panel-fold]").click();
await page.waitForTimeout(200);
check(await voyage.evaluate((element) => element.classList.contains("is-folded")), "a click must fold the panel");
check(
  !(await page.locator("#voyage-days").isVisible()),
  "a folded panel must hide its body",
);
check(
  await voyage.locator("[data-panel-handle]").isVisible(),
  "a folded panel must keep its title in sight",
);

/** S273: folding never changes what the panel says. The signature is every readout the voyage
 * panel prints, so a zero-valued one is compared like any other instead of being skipped. */
const voyageSay = () =>
  page.evaluate(() => {
    const panel = document.querySelector('[data-panel="voyage"]');
    return {
      title: panel.querySelector("[data-panel-handle]")?.textContent?.trim() ?? "",
      readouts: [...panel.querySelectorAll("dd")].map((dd) => dd.textContent.trim()),
    };
  });
const foldedSay = await voyageSay();
await voyage.locator("[data-panel-fold]").click();
await page.waitForTimeout(200);
const openSay = await voyageSay();
check(
  JSON.stringify(foldedSay) === JSON.stringify(openSay) &&
    openSay.readouts.length > 0 &&
    openSay.title.length > 0,
  `folding must not touch what the panel says: ${JSON.stringify(foldedSay)} vs ${JSON.stringify(openSay)}`,
);

/** S270: a reload brings both the position and the fold back. */
await voyage.locator("[data-panel-fold]").click();
await page.waitForTimeout(200);
await page.reload({ waitUntil: "networkidle" });
await page.waitForTimeout(1000);
const restored = await page.locator('[data-panel="ship"]').boundingBox();
check(
  Math.abs(restored.x - after.x) < 6 && Math.abs(restored.y - after.y) < 6,
  `a reload must put the panel back where it was left: ${JSON.stringify(after)} -> ${JSON.stringify(restored)}`,
);
check(
  await page.locator('[data-panel="voyage"]').evaluate((element) => element.classList.contains("is-folded")),
  "a reload must remember that a panel was folded",
);

/** S272: one button puts everything back, unfolded. */
await page.locator("#panel-reset").click();
await page.waitForTimeout(300);
const reset = await page.evaluate((key) => ({
  layout: localStorage.getItem(key),
  folded: document.querySelectorAll(".is-folded").length,
}), LAYOUT_KEY);
check(reset.folded === 0, "ordering the panels must unfold every one of them");
check(
  reset.layout === null || reset.layout === "{}",
  `ordering the panels must forget the saved layout, found: ${reset.layout}`,
);
const back = await page.locator('[data-panel="ship"]').boundingBox();
check(
  Math.abs(back.x - before.x) < 6 && Math.abs(back.y - before.y) < 6,
  `ordering must return the panel to its corner: ${JSON.stringify(before)} -> ${JSON.stringify(back)}`,
);

/** S271: the minimap is a panel too, and it is still a 170 px chart. */
const chart = await page.evaluate(() => {
  const canvas = document.querySelector("#minimap");
  const rect = canvas.getBoundingClientRect();
  return { width: Math.round(rect.width), height: Math.round(rect.height), panel: canvas.closest("[data-panel]")?.dataset.panel ?? null };
});
check(chart.panel === "minimap", "the chart must live inside the minimap panel");
check(chart.width === 170 && chart.height === 170, `the chart must stay 170 px: ${JSON.stringify(chart)}`);

check(errors.length === 0, `the sea must raise no page errors, got: ${errors.join(" | ")}`);

await browser.close();

if (failures.length) {
  console.error(`\nSMOKE FAILED (${failures.length}):\n- ${failures.join("\n- ")}`);
  process.exit(1);
}
console.log("\nSMOKE OK: the panels float, fold, are remembered and come back");
