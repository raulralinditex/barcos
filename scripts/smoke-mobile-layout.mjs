import { chromium } from "playwright";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * T13 of `renovacion-visual.md`: the icons were applied at 1440 px; what was never measured is the
 * narrow layout. This script answers three questions and nothing else:
 *
 *   1. At 390 CSS px (iPhone-ish), no screen grows a horizontal scrollbar.
 *   2. The decorative icons really paint: the `::before` cell has a background and a size, and the
 *      translated label is still the accessible text (the icon must never replace the words).
 *   3. The icon is absent when the classic pack is chosen, exactly as the label read before S239.
 */

const BASE = process.env.BARCOS_BASE ?? "http://localhost:8765";
const b = [];
for (const side of ["babor", "estribor"]) b.push({ pieceId: "minion", qty: 6, side, shotsPerPiece: 60, ammoId: "bala-hierro" });
const cap = { ...toRuntimeShip(buildShip({
  hullId: "galeon-pequeno", batteries: b,
  crew: { marino: 34, artillero: 10, soldado: 26 },
  days: 45, cargoKg: 2000, ballastKg: 2000, equipmentKg: 1000, reserveKg: 1000,
}, 12000), { name: "Golden Hind" }), yardId: "puerto-casa" };

const browser = await chromium.launch();
const failures = [];
const errors = [];
const check = (ok, message) => { if (!ok) failures.push(message); };

const seed = (page, pack) => page.addInitScript(([fleet, pack]) => {
  localStorage.setItem("barcos:lang:v1", "es");
  localStorage.setItem("barcos:fleet:v1", fleet);
  localStorage.setItem("barcos:settings:v1", JSON.stringify({ "visual.pack": pack }));
}, [JSON.stringify({ v: 1, captainId: cap.id, ships: [cap] }), pack]);

async function overflowOf(page) {
  return page.evaluate(() => {
    const de = document.documentElement;
    const offenders = [];
    for (const el of document.querySelectorAll("body *")) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.right > window.innerWidth + 1) {
        offenders.push(`${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${el.className ? `.${String(el.className).split(" ")[0]}` : ""} right=${Math.round(r.right)}`);
      }
    }
    return { scrollWidth: de.scrollWidth, innerWidth: window.innerWidth, offenders: offenders.slice(0, 8) };
  });
}

const ICON_SELECTORS = [
  ['[data-i18n="sea.voyage.supplies"]', "supplies"],
  ['.duel-side-ours .duel-side-title', "crew"],
  ['.wind-title', "wind"],
  ['[data-i18n="sea.port.repair"]', "anchor"],
];

/* ------------------------------------------------------------- illustrated pack, 390 px */

const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "es-AR", deviceScaleFactor: 2 });
page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
await seed(page, 1);
await page.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
await page.waitForTimeout(3500);

const seaOverflow = await overflowOf(page);
check(seaOverflow.scrollWidth <= seaOverflow.innerWidth + 1,
  `T13: the sea at 390px must not scroll sideways (scrollWidth ${seaOverflow.scrollWidth} > ${seaOverflow.innerWidth})`);

const icons = await page.evaluate((selectors) => {
  const out = {};
  for (const [selector, icon] of selectors) {
    const el = document.querySelector(selector);
    if (!el) { out[icon] = { missing: true }; continue; }
    const cs = getComputedStyle(el, "::before");
    out[icon] = {
      hasClass: el.classList.contains("has-visual-icon"),
      text: (el.textContent ?? "").trim(),
      content: cs.content,
      width: cs.width,
      height: cs.height,
      backgroundImage: cs.backgroundImage,
      backgroundPosition: cs.backgroundPosition,
    };
  }
  return out;
}, ICON_SELECTORS);

for (const [selector, icon] of ICON_SELECTORS) {
  const got = icons[icon];
  if (got.missing) { failures.push(`T13: ${selector} is not in the sea HUD`); continue; }
  check(got.hasClass, `T13: ${icon} label never got its visual icon class at 390px`);
  check(got.text.length > 0, `T13: ${icon} lost its accessible text; the icon must be decoration`);
  check(got.width === "12px" && got.height === "12px", `T13: ${icon} icon box is ${got.width}x${got.height}, expected 12x12`);
  check(/icons-ui-atlas\.svg/.test(got.backgroundImage), `T13: ${icon} has no atlas background (${got.backgroundImage})`);
  check(!/^0px 0px$/.test(got.backgroundPosition) || icon === "compass",
    `T13: ${icon} is not offset to its own cell (${got.backgroundPosition})`);
}

/* the pseudo element must not push a label out of its panel at 390 px */
const labelBoxes = await page.evaluate((selectors) => selectors.map(([selector]) => {
  const el = document.querySelector(selector);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const panel = el.closest(".hud");
  const p = panel?.getBoundingClientRect();
  return { selector, right: Math.round(r.right), panelRight: p ? Math.round(p.right) : null };
}), ICON_SELECTORS);
for (const box of labelBoxes.filter(Boolean)) {
  check(box.panelRight === null || box.right <= box.panelRight + 1,
    `T13: ${box.selector} overflows its panel at 390px (${box.right} > ${box.panelRight})`);
}

await page.screenshot({ path: "/tmp/barcos-sea-390.png", fullPage: false });

/* ------------------------------------------------------ the classic pack has no icons */

const classic = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "es-AR" });
classic.on("pageerror", (e) => errors.push(`classic pageerror: ${e.message}`));
await seed(classic, 0);
await classic.goto(`${BASE}/sea.html`, { waitUntil: "networkidle" });
await classic.waitForTimeout(2500);
const classicIcons = await classic.evaluate((selectors) => selectors.map(([selector]) => {
  const el = document.querySelector(selector);
  return el ? { text: (el.textContent ?? "").trim(), hasClass: el.classList.contains("has-visual-icon") } : null;
}), ICON_SELECTORS);
for (const got of classicIcons.filter(Boolean)) {
  check(!got.hasClass, "T13: the classic pack must keep the label text-only, without an icon");
  check(got.text.length > 0, "T13: the classic pack must still read the label");
}

/* ------------------------------------------- the shared sheet did not break the other screens */

for (const path of ["index.html", "config.html"]) {
  const other = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "es-AR" });
  other.on("pageerror", (e) => errors.push(`${path} pageerror: ${e.message}`));
  await seed(other, 1);
  await other.goto(`${BASE}/${path}`, { waitUntil: "networkidle" });
  await other.waitForTimeout(1200);
  const of = await overflowOf(other);
  check(of.scrollWidth <= of.innerWidth + 1,
    `T13: ${path} at 390px scrolls sideways (${of.scrollWidth} > ${of.innerWidth}) ${of.offenders.join(", ")}`);
  await other.screenshot({ path: `/tmp/barcos-${path.replace(".html", "")}-390.png` });
  await other.close();
}

await browser.close();

if (errors.length) failures.push(...errors.map((e) => `console/pageerror: ${e}`));
if (failures.length) {
  console.error(`T13 mobile layout: ${failures.length} failure(s)`);
  for (const f of failures) console.error(`  - ${f}`);
  process.exit(1);
}
console.log("T13 mobile layout: ok — 390px, icons paint with their labels intact, classic pack text-only");
console.log(JSON.stringify({ icons }, null, 2));
