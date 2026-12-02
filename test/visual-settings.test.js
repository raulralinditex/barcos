/**
 * The graphics pack selector (S240).
 *
 * The player asked for it (verbatim): "en design hemos implementado otros graficos para el
 * juego, teniendo ahora dos, pon en configuracion un selector para poder elegir uno u otro",
 * and named where the two live: "tenemos en esta rama uno y en la rama develop otro". So the
 * two packs are the illustrated vector art this branch carries (`assets/visual-v1/`) and the
 * procedural Canvas drawing `develop` shipped. Both drawing paths already live side by side
 * here, which is why choosing one is a setting and not a merge.
 *
 * What is pinned: the field exists and is drawn as a selector, the stored value stays the
 * number the model reads, the choice survives a reload, and the art is only drawn when the
 * illustrated pack is in force — with the procedural fallback untouched when it is not.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  SETTINGS_FIELDS,
  applySettings,
  currentSettings,
  fieldId,
  normaliseSettings,
  resetSettings,
} from "../src/model/settings.js";
import { SETTINGS_BLOCKS } from "../src/model/settings.js";
import { VISUAL, assetsVisible, packOf } from "../src/model/visual-settings.js";
import { ASSET_PATHS, visualImage } from "../src/ui/visual-assets.js";

const packField = () => SETTINGS_FIELDS.find((field) => fieldId(field) === "visual.pack");

test("S240: the settings screen offers a selector between the two graphics packs", () => {
  const field = packField();
  assert.ok(field, "the settings must carry a visual.pack field");
  assert.equal(field.group, "visual");
  // A selector, not a check: there are two named packs, not a yes/no.
  assert.equal(field.control, "select");
  assert.deepEqual(field.options.map((option) => option.value), [0, 1]);
  for (const option of field.options) {
    assert.match(option.label, /^settings\.visual\.[a-z]+$/, `«${option.label}» is not an i18n key`);
  }
  // The shipped choice is the illustrated pack this branch draws.
  assert.equal(normaliseSettings({})["visual.pack"], 1);
  assert.equal(VISUAL.pack, 1);
});

test("S240: the classic pack draws no vector art, the illustrated one draws it", () => {
  for (const key of Object.keys(ASSET_PATHS)) {
    assert.equal(assetsVisible(0, key), false, `${key} must not be drawn by the classic pack`);
    assert.equal(assetsVisible(1, key), true, `${key} must be drawn by the illustrated pack`);
  }
  // An atlas nobody declared is never drawn, whatever the pack says.
  assert.equal(assetsVisible(1, "no-such-atlas"), false);
});

test("S240: the stored value is still the number the model reads, and it survives a reload", () => {
  const stored = normaliseSettings({ "visual.pack": 0 });
  assert.equal(stored["visual.pack"], 0);
  // A blob written before this field existed opens with the shipped pack, not with NaN.
  assert.equal(normaliseSettings({ "wind.maxSpeedBonus": 0.4 })["visual.pack"], 1);
  // Junk falls back to the shipped value like every other field.
  assert.equal(normaliseSettings({ "visual.pack": "ilustrado" })["visual.pack"], 1);
  assert.equal(normaliseSettings({ "visual.pack": 7 })["visual.pack"], 1);
});

test("S240: applying the setting writes the live pack the renderer reads", () => {
  try {
    applySettings({ "visual.pack": 0 });
    assert.equal(VISUAL.pack, 0);
    assert.equal(packOf(0), "classic");
    assert.equal(currentSettings()["visual.pack"], 0);
    applySettings({ "visual.pack": 1 });
    assert.equal(VISUAL.pack, 1);
    assert.equal(packOf(1), "illustrated");
  } finally {
    resetSettings();
  }
  assert.equal(VISUAL.pack, 1, "reset puts the shipped pack back");
});

test("S240: a pack whose art has not decoded draws nothing, so the procedural fallback stands", () => {
  // No image has decoded in this environment, which is the same state the sea is in while the
  // SVGs load and after they are blocked: the drawing helpers answer "not mine" and the
  // existing procedural art keeps the frame alive.
  for (const key of Object.keys(ASSET_PATHS)) {
    assert.equal(visualImage(key), null, `${key} must not claim a decoded image here`);
  }
  // The block that holds the pack is registered, or the field would silently never apply.
  assert.equal(SETTINGS_BLOCKS.visual, VISUAL);
});
