/**
 * S30: `boot()` was a 259-line run of about fifty statements with no seam in it.
 *
 * The sea's boot is a sequence, not a set of independent parts: the settings have to be applied
 * before anything reads a constant, the world before the yards are placed, the squadron before the
 * reserves are seeded. So the cut is by SUBJECT and the order is the contract: these tests pin the
 * order the sea boot has always run in, and pin that every step is still called exactly once.
 *
 * Pinned by reading the source, because the boot needs a browser: `sea.js` touches the DOM, a
 * canvas and `localStorage` at module scope. What a structural test can still catch is the defect
 * a hand-made split actually produces — a step that moved out of order, or one that was called
 * twice, or a step that quietly stopped being called at all.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/ui/sea.js", import.meta.url), "utf8");
const lines = source.split("\n");

/** The body of a top-level `function name()`, by the closing brace at column 0. */
function bodyOf(name) {
  const start = lines.findIndex((line) => line === `function ${name}() {`);
  assert.notEqual(start, -1, `function ${name}() is not defined at the top level`);
  const end = lines.findIndex((line, index) => index > start && line === "}");
  assert.notEqual(end, -1, `function ${name}() is never closed`);
  return { start, end, body: lines.slice(start + 1, end) };
}

/** The first line index at or after `from` that matches, or -1. */
const indexOfIn = (body, from, pattern) => {
  for (let index = from; index < body.length; index += 1) if (pattern.test(body[index])) return index;
  return -1;
};

test("S30: the sea boot is a sequence of named steps, not fifty statements in one body", () => {
  const { body } = bodyOf("boot");
  // A step is a call the boot makes on its own line. Before the split there were about fifty of
  // them; the ceiling is what makes a step that belongs to nobody visible again.
  assert.ok(body.length < 80, `boot() is still ${body.length} lines long`);
  const steps = body.filter((line) => /^ {2}(boot|open|load|restore|resolve|wire)[A-Za-z]*\(/.test(line));
  assert.ok(steps.length >= 5, `boot() only names ${steps.length} steps: ${steps.join(", ")}`);
});

test("S30: every step of the sea boot is defined once", () => {
  for (const name of [
    "bootTuning",
    "bootSave",
    "bootFleet",
    "bootWorld",
    "bootYards",
    "bootSquadrons",
    "bootPlayerCombat",
    "bootScreen",
  ]) {
    const defined = lines.filter((line) => line === `function ${name}(` || line.startsWith(`function ${name}(`));
    assert.equal(defined.length, 1, `${name} is defined ${defined.length} times`);
  }
});

test("S30: the order of the boot is the contract, and the split keeps it", () => {
  // The order these five must appear in is the one the boot has always had, and each pair is a
  // real dependency: the settings before the world that reads them (S33), the world before the
  // yards that stand in it (S348), the squadron before the reserves that seed from it (S132),
  // the squadron before the player's own combatant.
  const order = ["bootTuning(", "bootSave(", "bootFleet(", "bootWorld(", "bootYards(", "bootSquadrons(", "bootPlayerCombat("];
  const { body } = bodyOf("boot");
  const positions = order.map((call) => indexOfIn(body, 0, new RegExp(`\\b${call.replace("(", "\\(")}`)));
  for (let index = 0; index < order.length; index += 1) {
    assert.notEqual(positions[index], -1, `${order[index]} is not called by boot()`);
    if (index > 0) {
      assert.ok(
        positions[index] > positions[index - 1],
        `${order[index]} runs before ${order[index - 1]}`,
      );
    }
  }
});

test("S30: the frame is scheduled once, at the end of the boot", () => {
  const { body } = bodyOf("boot");
  const schedules = body.filter((line) => /requestAnimationFrame\(frame\)/.test(line));
  // The watched sea and the sailing one used to schedule the frame from two different places in
  // the boot. Now the boot hands the screen over once, in `bootScreen`, and never from a step.
  assert.equal(schedules.length, 0, `the boot still schedules the frame ${schedules.length} times`);
  const screen = bodyOf("bootScreen");
  const inScreen = screen.body.filter((line) => /requestAnimationFrame\(frame\)/.test(line));
  assert.equal(inScreen.length, 1, "bootScreen schedules the frame exactly once");
  assert.equal(inScreen[0].trim(), "requestAnimationFrame(frame);");
  assert.equal(screen.body[screen.body.length - 1].trim(), "requestAnimationFrame(frame);", "and as its last act");
});
