import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createWorld, updateWorld } from "../src/model/world.js";
import { byLevel } from "../src/model/modes/by-level.js";

const source = (name) => readFileSync(new URL(`../src/model/modes/${name}`, import.meta.url), "utf8");

test("S30: a mode does not import the world that imports the modes", () => {
  for (const name of ["by-level.js", "conquest.js", "index.js"]) {
    const imports = source(name).split("\n").filter((line) => /^import\b|^\} from\b/.test(line));
    assert.equal(imports.some((line) => /\.\.\/world\.js/.test(line)), false, `${name} imports world.js`);
  }
});

test("S30: the by-level mode seeds and advances through the seeder it is handed", () => {
  const calls = [];
  const seeder = (world, level) => { calls.push(level); return { ...world, seededAt: level }; };
  assert.equal(byLevel.seed({ level: 3 }, seeder).seededAt, 1);
  const done = { level: 1, levelVictories: 9999 };
  assert.equal(byLevel.advance(done, seeder).seededAt, 2);
  assert.equal(byLevel.advance({ level: 1, levelVictories: 0 }, seeder), null);
  assert.deepEqual(calls, [1, 2]);
});

test("S30: a fresh world still opens at level 1 through the world's own seeder", () => {
  const ship = { id: "c1", name: "c1", commandId: "c1", speedKn: 5, yardId: null };
  const world = createWorld(7, ship, 0, { ships: [ship], captainId: "c1" });
  assert.ok(world.encounters.some((entry) => entry.type === "enemy"));
  assert.doesNotThrow(() => updateWorld(world, {}, 0.1));
});
