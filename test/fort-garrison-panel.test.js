/**
 * The yard's garrison panel (S242): the player asked for the yard's crew to be buyable
 * "como en un barco, si tubiera un panel como el de aparejos, pero para el astillero"
 * (verbatim). So the yard's own room carries, beside Reparar and Comprar cañón, one row
 * per role the yard can hire, in the shape of the Aparejo crew list.
 *
 * The panel is DOM and wiring, and the model already answers the figures
 * (`fort-garrison.test.js`). What this file pins is the three things that can silently
 * go wrong in the screen: the list lives in the YARD's room, it is built from the model's
 * role list rather than a second copy, and a purchase is written back to the fort it read.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import {
  FORT_GARRISON,
  FORT_GARRISON_ROLES,
  buyFortCrew,
  createFortCombatant,
  fortCrewHeadroom,
  fortGarrison,
} from "../src/model/fort.js";
import { es } from "../src/i18n/es.js";
import { en } from "../src/i18n/en.js";
import { interpolate } from "../src/i18n/core.js";

const source = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const html = source("../index.html");
const app = source("../src/ui/app.js");
const records = source("../src/model/records.js");

/** The yard's own room, from her panel to the slot the builder panels hide in. */
const fortRoom = () => {
  const start = html.indexOf('id="fort-panel"');
  const end = html.indexOf('id="astillero-builder-slot"');
  return start >= 0 && end > start ? html.slice(start, end) : "";
};

/* ---------------------------------------------------------------- S1: the panel and its room */

test("garrison panel: the list is in the yard's room, beside her two actions", () => {
  const room = fortRoom();
  assert.ok(room, "the yard's room (#fort-panel) must still exist");
  assert.match(room, /id="fort-garrison-list"/, "the garrison list must live in #fort-panel");
  assert.match(room, /id="fort-repair-btn"/, "Reparar must still be in the room");
  assert.match(room, /id="fort-gun-btn"/, "Comprar cañón must still be in the room");
});

test("garrison panel: the rows come from the model's role list, not a second copy", () => {
  assert.match(
    app,
    /FORT_GARRISON_ROLES\.(map|forEach)|for \(const role of FORT_GARRISON_ROLES\)/,
    "renderFort must build one row per role of FORT_GARRISON_ROLES",
  );
  assert.match(app, /fortGarrison\(/, "the row must read what the yard has from fortGarrison");
  assert.match(
    app,
    /fortCrewHeadroom\(/,
    "the row must read the room under the cap from fortCrewHeadroom",
  );
});

test("garrison panel: a taken yard, or a full cap, offers nothing to buy", () => {
  // The rule the screen reads: `taken` is already computed in renderFort, and the model
  // answers the room. Both gates have to be on the row's own controls.
  assert.match(
    app,
    /const closed = taken \|\| !fort \|\| row\.room <= 0;/,
    "the row must be closed on a taken yard, without a fort, or at the cap",
  );
  assert.match(app, /input\.disabled = closed;/, "the quantity input must obey that rule");
  assert.match(app, /button\.disabled = closed;/, "the buy button must obey that rule");
});

/* ------------------------------------------------- S4: the purchase is written where it was read */

test("garrison panel: the purchase goes through buyFortCrew with the purse", () => {
  assert.match(
    app,
    /buyFortCrew\(current, [\w.]+, qty, state\.gold\)/,
    "the handler must hire through the model with the live purse",
  );
});

test("garrison panel: the fort that was bought from is the fort written back", () => {
  // S242's trap: a fort read out of the map and never written to it is exactly the bug
  // `syncActiveFort` exists to fix. The handler reads the yard's fort and writes THAT
  // object's crew back, through the helper that knows which record holds it.
  assert.match(
    app,
    /writeViewedFort\(\{ crew: \{ \.\.\.result\.fort\.crew \}, initialCrew: result\.fort\.initialCrew \}\)/,
    "the handler must write the crew of the fort it bought from",
  );
  assert.match(
    app,
    /function writeViewedFort\(/,
    "the write-back must know whether the yard's fort lives in the map",
  );
  // S426: the yard's fort in the map is written through `withFort`, the one rule for it. This used
  // to pin WHERE that call lived (inside app.js); the refactor that made one module the owner of the
  // shared records moved the call to `records.js`, and an assertion about a location breaks every
  // time a function moves house without saying anything about the rule. What the rule needs is that
  // the owner calls `withFort`, and that no screen writes a yard's fort by hand.
  assert.match(records, /import \{[^}]*withFort[^}]*\} from "\.\/yards\.js"/, "the owner must reach the one rule for a yard's fort");
  assert.match(records, /withFort\(world\.yards/, "a yard's fort in the map is written through withFort");
  assert.doesNotMatch(app, /world\.yards\.forts\s*\[[^\]]*\]\s*=/, "no screen may write a yard's fort by hand");
});

/* ---------------------------------------------------------------- the row's figures, from the model */

test("garrison panel: a row's figures are the model's, at the price of hiring", () => {
  const yard = createFortCombatant();
  const have = fortGarrison(yard);
  for (const role of FORT_GARRISON_ROLES) {
    const cap = have[role] + fortCrewHeadroom(yard, role);
    assert.equal(cap, role === "artillero" ? FORT_GARRISON.maxGunners : FORT_GARRISON.maxSoldiers);
    assert.equal(have[role], role === "artillero" ? 12 : 200);
  }
  // What a row promises: hiring inside the room raises the count by what was hired.
  const battered = { ...createFortCombatant(), crew: { marino: 0, artillero: 9, soldado: 133 } };
  const result = buyFortCrew(battered, "soldado", 5, 10_000);
  assert.equal(result.applied, true);
  assert.equal(fortGarrison(result.fort).soldado, 138);
  // And a row whose room is gone offers nothing: the model answers zero, not a guess.
  assert.equal(fortCrewHeadroom(createFortCombatant(), "soldado"), 0);
});

/* ---------------------------------------------------------------- preserve: her two old actions */

test("garrison panel: the yard's old actions still write the fort they read", () => {
  // The panel shares `renderFort` and the fort's record with Reparar and Comprar cañón, and all
  // three must read and write the SAME fort (S334).
  //
  // The old pattern was `writeFortSave({ condition: ... })`, which writes the single fort of the
  // shipped mode. In the conquest mode a yard's fort lives in the map, so that write went nowhere
  // and the repair did nothing at all — the bars never moved and no gold was taken. The route is
  // `readViewedFort`/`writeViewedFort` now, which is the one `renderFort` already used.
  assert.match(app, /const fort = readViewedFort\(\)/, "the repair reads the fort the panel shows");
  assert.match(app, /writeViewedFort\(\{ condition: \{ \.\.\.result\.fort\.condition \} \}\)/);
  assert.match(
    app,
    /els\.fortGunBtn\.disabled = taken \|\| headroom <= 0 \|\| state\.gold < fortGunCost\(\)/,
    "the gun button keeps its own gate",
  );
});

test("garrison panel: every word of the panel exists in Spanish and in English", () => {
  const keys = [
    "shipyard.fort.garrison",
    "shipyard.fort.garrisonTotal",
    "shipyard.fort.garrisonHave",
    "shipyard.fort.garrisonHire",
    "shipyard.fort.garrisonCapped",
    "shipyard.fort.hire",
    "shipyard.fort.crewBought",
  ];
  for (const [language, catalogue] of [["es", es], ["en", en]]) {
    for (const key of keys) {
      const value = catalogue[key];
      assert.equal(typeof value, "string", `${language} is missing ${key}`);
      assert.ok(value.trim().length > 0, `${language}/${key} is empty`);
    }
  }
});

test("garrison panel: the notice says who was hired, how many and for how much", () => {
  const esText = interpolate(es["shipyard.fort.crewBought"], { role: "Soldado", count: 5, gold: "175" });
  assert.match(esText, /5/);
  assert.match(esText, /Soldado/);
  assert.match(esText, /175/);
  const enText = interpolate(en["shipyard.fort.crewBought"], { role: "Soldier", count: 5, gold: "175" });
  assert.match(enText, /5/);
  assert.match(enText, /Soldier/);
  assert.match(enText, /175/);
});
