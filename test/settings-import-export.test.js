/**
 * S386: a configuration travels as a file, out and back in.
 *
 * The player asked for it (verbatim): "tambien vamos a crear la funcionalidad de import/export
 * configuration".
 *
 * The rule that makes this safe: an imported file is a HINT, never a command. A configuration is
 * numbers a hand can edit and a file can corrupt, so every value goes through the same normaliser the
 * stored settings already use, and an unknown key is dropped instead of being written. Nothing here
 * can break a game, and nothing here can invent a setting the game does not have.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { SETTINGS_DEFAULTS, SETTINGS_FIELDS, fieldId, normaliseSettings } from "../src/model/settings.js";
import { SETTINGS_EXPORT_FORMAT, exportSettings, importSettings } from "../src/model/settings-io.js";
import { LAYOUT_KEY, SEA_PANELS, hidePanel } from "../src/model/sea-panels.js";

test("S386: what is exported is a readable, versioned document", () => {
  const text = exportSettings({ settings: normaliseSettings({}), layout: {} });
  const doc = JSON.parse(text);
  assert.equal(doc.format, SETTINGS_EXPORT_FORMAT, "the file says what it is");
  assert.equal(typeof doc.version, "number", "and which version of it");
  assert.equal(typeof doc.settings, "object", "the tuning travels here");
  assert.equal(typeof doc.layout, "object", "and which panels the sea shows");
  // Every shipped field is in the file, so a config can be moved between machines whole.
  for (const field of SETTINGS_FIELDS) {
    assert.equal(doc.settings[fieldId(field)], SETTINGS_DEFAULTS[fieldId(field)], `${fieldId(field)} travels`);
  }
});

test("S386: a configuration comes back exactly as it went out", () => {
  const settings = normaliseSettings({ "commerce.sunkCargoShare": 0.5, "collision.factor": 2 });
  const layout = hidePanel({}, "minimap", true);
  const back = importSettings(exportSettings({ settings, layout }));
  assert.equal(back.settings["commerce.sunkCargoShare"], 0.5, "a value the player chose survives the trip");
  assert.equal(back.settings["collision.factor"], 2);
  assert.equal(back.layout.minimap.hidden, true, "and so does a hidden panel");
});

test("S386: a hand-edited file is clamped, not trusted", () => {
  // The same rule the stored settings already follow: a value outside its range is brought back
  // inside it, and a value that is not a number falls to the shipped one.
  const text = JSON.stringify({
    format: SETTINGS_EXPORT_FORMAT,
    version: 1,
    settings: { "commerce.sunkCargoShare": 99, "collision.factor": "mucho", "no.existe": 7 },
    layout: { minimap: { hidden: true }, "no-existe": { hidden: true } },
  });
  const back = importSettings(text);
  assert.equal(back.settings["commerce.sunkCargoShare"], 1, "a share above one is the whole hold");
  assert.equal(back.settings["collision.factor"], SETTINGS_DEFAULTS["collision.factor"], "text is not a number");
  assert.equal(back.settings["no.existe"], undefined, "an invented setting is dropped");
  assert.deepEqual(Object.keys(back.layout), ["minimap"], "and so is an invented panel");
});

test("S386: a file that is not a configuration is refused, and says nothing", () => {
  // A refused import must leave the game as it was, so the answer is null and the caller keeps
  // whatever it had. This is the difference between "no config" and "an empty config".
  for (const bad of ["not json", "", "{}", JSON.stringify({ format: "otra-cosa", version: 1 }), null, undefined]) {
    assert.equal(importSettings(bad), null, `${String(bad).slice(0, 20)} is not a configuration`);
  }
});

test("S386: a file from a future version is refused instead of half-read", () => {
  // Reading a newer file with older rules would silently drop whatever it added, which is worse
  // than saying no: the player would think the import worked.
  const future = JSON.stringify({ format: SETTINGS_EXPORT_FORMAT, version: 99, settings: {}, layout: {} });
  assert.equal(importSettings(future), null);
});

test("S386: the exported layout names only real panels, and the key it writes is the sea's", () => {
  const text = exportSettings({ settings: normaliseSettings({}), layout: hidePanel({}, "wind", true) });
  const doc = JSON.parse(text);
  for (const id of Object.keys(doc.layout)) {
    assert.ok(SEA_PANELS.some((panel) => panel.id === id), `${id} is a panel of the sea`);
  }
  assert.equal(typeof LAYOUT_KEY, "string", "the sea reads her layout from her own record");
});
