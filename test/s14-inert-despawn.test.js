import test from "node:test";
import assert from "node:assert/strict";
import { SETTINGS_FIELDS, normaliseSettings } from "../src/model/settings.js";
import { WORLD } from "../src/model/hull-physics.js";

const INERT = ["despawnRadiusM", "disengagedDespawnRadiusM"];

test("S14: the despawn radii are not offered as tuning, because nothing reads them", () => {
  for (const name of INERT) {
    assert.equal(SETTINGS_FIELDS.some((entry) => entry.key === name), false, `${name} is still on the settings screen`);
    assert.equal(name in WORLD, false, `${name} is still a world constant`);
  }
});

test("S14: a save that still carries the two radii loads and ignores them", () => {
  const settings = normaliseSettings({ world: { despawnRadiusM: 900, disengagedDespawnRadiusM: 4000, spawnRadiusM: 2000 } });
  const flat = JSON.stringify(settings);
  for (const name of INERT) assert.equal(flat.includes(name), false, `${name} survived normalisation`);
});
