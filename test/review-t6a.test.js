import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import * as physics from "../src/model/hull-physics.js";
import * as world from "../src/model/world.js";
import { SETTINGS_BLOCKS } from "../src/model/settings.js";

test("S30: hull physics stays below the world and combat orchestration", () => {
  const source = readFileSync(new URL("../src/model/hull-physics.js", import.meta.url), "utf8");
  const imports = [...source.matchAll(/\b(?:import|export)\s+(?:[^;'\"`]*?\s+from\s*)?[\"']\.\/([^\"']+)[\"']/gs)]
    .map((match) => match[1]);
  for (const module of ["world.js", "formation.js", "orders.js", "yards.js", "fort.js", "combat.js"]) {
    assert.ok(!imports.includes(module), `hull physics must not depend on ${module}`);
  }
});

test("S30: the old world exports and settings use the same live physics bindings", () => {
  for (const name of ["WORLD", "KN_TO_MS", "GARRISON_LOITER_M", "stepHull", "stepShip", "riggingSpeedFactor"]) {
    assert.equal(world[name], physics[name], name);
  }
  assert.equal(SETTINGS_BLOCKS.world, world.WORLD);
});
