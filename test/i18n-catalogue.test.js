import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { AMMO, COMMODITIES, COUNTRIES, CREW_ROLES, HULLS, PIECES, SHIPYARDS, ZONES } from "../src/data/naval-data.js";
import { familyLabel } from "../src/i18n/terms.js";
import { FISHING_REFUSAL } from "../src/model/fishing.js";
import { FISHING_MISSION } from "../src/model/fishing-mission.js";
import { SEA_PANELS } from "../src/model/sea-panels.js";
import { SETTINGS_FIELDS } from "../src/model/settings.js";
import { SETTINGS_BRANCHES } from "../src/model/settings-branches.js";
import { TRADE_MISSION } from "../src/model/trade-mission.js";
import { compassPoint } from "../src/model/wind.js";
import { COLLECTION, en, es } from "../src/i18n/index.js";
import { LANGUAGES, interpolate } from "../src/i18n/core.js";

const keysOf = (catalogue) => Object.keys(catalogue).sort();
const PLACEHOLDER = /\{(\w+)\}/g;
const placeholdersOf = (value) => [...String(value).matchAll(PLACEHOLDER)].map((m) => m[1]).sort();

/* ---------------------------------------------------------------- S11 completeness */

test("S11: both languages expose exactly the same keys", () => {
  const esKeys = keysOf(es);
  const enKeys = keysOf(en);
  const missingInEn = esKeys.filter((key) => !enKeys.includes(key));
  const missingInEs = enKeys.filter((key) => !esKeys.includes(key));
  assert.deepEqual(missingInEn, [], "keys present in Spanish but missing in English");
  assert.deepEqual(missingInEs, [], "keys present in English but missing in Spanish");
});

test("S11: no translated value is empty", () => {
  for (const language of LANGUAGES) {
    for (const [key, value] of Object.entries(COLLECTION[language])) {
      assert.equal(typeof value, "string", `${language}/${key} is not a string`);
      assert.ok(value.trim().length > 0, `${language}/${key} is empty`);
    }
  }
});

test("S11: every key has the same placeholders in both languages", () => {
  for (const key of keysOf(es)) {
    assert.deepEqual(
      placeholdersOf(en[key]),
      placeholdersOf(es[key]),
      `placeholders differ for ${key}`,
    );
  }
});

/* ---------------------------------------------------------------- S11 dataset coverage */

test("S11: every hull has a name, type, country and note in both languages", () => {
  for (const hull of HULLS) {
    for (const field of ["name", "type", "country", "note"]) {
      const key = `hull.${hull.id}.${field}`;
      for (const language of LANGUAGES) {
        assert.ok(
          Object.prototype.hasOwnProperty.call(COLLECTION[language], key),
          `${language} is missing ${key}`,
        );
      }
    }
  }
});

test("S11: every gun has a name in both languages", () => {
  for (const piece of PIECES) {
    const key = `piece.${piece.id}.name`;
    for (const language of LANGUAGES) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(COLLECTION[language], key),
        `${language} is missing ${key}`,
      );
    }
  }
});

test("S11: every piece note in the data has a translation", () => {
  for (const piece of PIECES.filter((p) => p.note !== undefined)) {
    const key = `piece.${piece.id}.note`;
    for (const language of LANGUAGES) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(COLLECTION[language], key),
        `${language} is missing ${key}`,
      );
    }
  }
});

test("S11: every ammunition, zone and crew role is translated", () => {
  const keys = [
    ...AMMO.map((a) => `ammo.${a.id}.name`),
    // D3/D4: the combat banner says what each round is FOR, resolved by id at runtime.
    ...AMMO.map((a) => `ammo.${a.id}.guide`),
    ...ZONES.flatMap((z) => [`zone.${z.id}.name`, `zone.${z.id}.description`]),
    ...CREW_ROLES.flatMap((c) => [`crew.${c.id}.name`, `crew.${c.id}.description`]),
  ];
  for (const key of keys) {
    for (const language of LANGUAGES) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(COLLECTION[language], key),
        `${language} is missing ${key}`,
      );
    }
  }
});

test("S11: every hull has a default ship name in both languages", () => {
  for (const hull of HULLS) {
    const key = `shipName.${hull.id}`;
    for (const language of LANGUAGES) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(COLLECTION[language], key),
        `${language} is missing ${key}`,
      );
    }
  }
});

/* ---------------------------------------------------------------- S11 catalogue hygiene */

// Enumerate actual inputs, not prefixes: a made-up member of a dynamic family is an orphan.
const dynamicKeys = new Set([
  // src/i18n/terms.js: `${prefix}.${entity.id}.${field}` and `shipName.${hullId}`.
  ...HULLS.flatMap((h) => ["name", "type", "country", "note"].map((f) => `hull.${h.id}.${f}`)),
  ...PIECES.map((p) => `piece.${p.id}.name`),
  ...PIECES.filter((p) => p.note !== undefined).map((p) => `piece.${p.id}.note`),
  ...AMMO.flatMap((a) => [`ammo.${a.id}.name`, `ammo.${a.id}.guide`]), // guide: src/ui/sea.js
  ...ZONES.flatMap((z) => [`zone.${z.id}.name`, `zone.${z.id}.description`]),
  ...CREW_ROLES.flatMap((c) => [`crew.${c.id}.name`, `crew.${c.id}.description`]),
  ...HULLS.map((h) => `shipName.${h.id}`),
  // src/i18n/terms.js: `issue.${issue.code}`; emitted by ship-model.js and shipyard.js.
  ...[
    "mass-exceeded", "no-cargo-room", "deep-draft", "light-load", "crew-below-minimum",
    "too-many-pieces", "too-many-swivels", "under-gunned-crew.one", "under-gunned-crew.many",
    "one-sided-battery.babor", "one-sided-battery.estribor", "rowers-without-galley",
    "no-provisions", "short-provisions", "no-soldiers", "unaffordable",
  ].map((code) => `issue.${code}`),
  // src/i18n/terms.js: `shipyard.family.${slug}`; ask the actual slug builder.
  ...PIECES.map((piece) => {
    let key;
    familyLabel(piece.family, (built) => { key = built; return built; });
    return key;
  }),
  // src/ui/app.js and catalogue-editor.js: `shipyard.country.${id}`.
  ...COUNTRIES.map((id) => `shipyard.country.${id}`),
  // src/ui/sea.js: `commodity.${id}`; src/ui/app.js and shipyard-names.js use nameKey.
  ...COMMODITIES.flatMap((c) => [c.nameKey, `commodity.${c.id}`]),
  ...SHIPYARDS.map((y) => y.nameKey),
  // src/ui/settings-tab.js: `settings.group.${group}` and `settings.panel.${panel.id}`.
  ...SETTINGS_FIELDS.map((field) => `settings.group.${field.group}`),
  ...SETTINGS_BRANCHES.flatMap((branch) => branch.groups.map((group) => `settings.group.${group}`)),
  ...SEA_PANELS.map((panel) => `settings.panel.${panel.id}`),
  // src/model/settings.js: `settings.gunners.${piece.id}`.
  ...PIECES.map((piece) => `settings.gunners.${piece.id}`),
  // src/ui/sea.js: fishing reasons, boarding reasons, sides and compassPoint(direction).
  ...Object.values(FISHING_REFUSAL).map((reason) => `sea.banner.fishingRefused.${reason}`),
  ...["noSoldiers", "outnumbered"].map((reason) => `sea.banner.noBoard.${reason}`),
  ...["babor", "estribor"].map((side) => `sea.sides.${side}`),
  ...Array.from({ length: 8 }, (_, n) => `sea.wind.compass.${compassPoint(n * Math.PI / 4)}`),
  // src/model/trade-lists.js and src/ui/app.js: the two mission phase templates.
  ...Object.values(TRADE_MISSION.phase).map((phase) => `market.mission.phase.${phase}`),
  ...Object.values(FISHING_MISSION.phase).map((phase) => `market.mission.fishingPhase.${phase}`),
]);

// These are referenced only by tests, not by runtime code or markup.
const testOnlyKeys = new Set([
  "app.brand", // this file's S11 language sanity test
  "settings.combat.enemyFiresAtYardHint", // test/enemy-yard-fire.test.js
]);

const root = fileURLToPath(new URL("../", import.meta.url));
function jsFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return jsFiles(path);
    return entry.isFile() && entry.name.endsWith(".js") ? [path] : [];
  });
}

function applicationSources() {
  const dictionaries = new Set([join(root, "src/i18n/en.js"), join(root, "src/i18n/es.js")]);
  const files = [
    ...jsFiles(join(root, "src")).filter((path) => !dictionaries.has(path)),
    ...["index.html", "sea.html", "config.html"].map((name) => join(root, name)),
  ];
  return files.map((path) => readFileSync(path, "utf8"));
}

function orphanKeys(keys, sources = []) {
  return keys.filter((key) => !dynamicKeys.has(key) && !testOnlyKeys.has(key)
    && !sources.some((source) => ['"', "'", "`"].some((quote) => source.includes(`${quote}${key}${quote}`))));
}

test("S29: rejects injected orphans even inside UI and dynamic namespaces", () => {
  assert.deepEqual(orphanKeys([
    "sea.fakeOrphan", "settings.group.fakeOrphan", "settings.group.wind", "sea.wind.compass.N",
  ], []), ["sea.fakeOrphan", "settings.group.fakeOrphan"]);
});

test("S29: counts exact literal and data-i18n references, not key substrings", () => {
  const keys = ["sea.label", "sea.long", "sea.onlyInHtml"];
  const sources = ['t("sea.label"); t("sea.longer")', '<span data-i18n="sea.onlyInHtml"></span>'];
  assert.deepEqual(orphanKeys(keys, sources), ["sea.long"]);
});

test("S11: no catalogue key is orphaned (every key is used by the app or the data)", () => {
  assert.deepEqual(orphanKeys(keysOf(es), applicationSources()), [], "orphan catalogue keys");
});

test("S11: every validation issue code the model can emit has a message", () => {
  // Codes come from ship-model.js and shipyard.js; a new one must bring its text.
  const codes = [
    "mass-exceeded",
    "no-cargo-room",
    "deep-draft",
    "crew-below-minimum",
    "too-many-pieces",
    "under-gunned-crew.one",
    "under-gunned-crew.many",
    "one-sided-battery.babor",
    "one-sided-battery.estribor",
    "rowers-without-galley",
    "no-provisions",
    "short-provisions",
    "no-soldiers",
    "unaffordable",
  ];
  for (const code of codes) {
    const key = `issue.${code}`;
    for (const language of LANGUAGES) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(COLLECTION[language], key),
        `${language} is missing ${key}`,
      );
    }
  }
});

/* ---------------------------------------------------------------- S11 content sanity */

test("S11: English and Spanish actually differ where it matters", () => {
  const differing = ["app.brand", "sea.hull", "shipyard.launch", "zone.costera.name"];
  for (const key of differing) {
    assert.notEqual(es[key], en[key], `${key} was not translated`);
  }
});

test("S11: translated messages interpolate cleanly with real values", () => {
  for (const language of LANGUAGES) {
    const catalogue = COLLECTION[language];
    for (const [key, value] of Object.entries(catalogue)) {
      if (!value.includes("{")) continue;
      const params = Object.fromEntries(placeholdersOf(value).map((name) => [name, "X"]));
      const filled = interpolate(value, params);
      assert.ok(!filled.includes("{"), `${language}/${key} left a placeholder unfilled: ${filled}`);
    }
  }
});
