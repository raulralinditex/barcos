/**
 * S250: one bad frame must not cost the voyage.
 *
 * The player reported (verbatim): "a veces se quedan dibujos de barcos sobre el mar, que no se
 * mueven ni hacen nada". The cause was an exception inside the frame loop: the sea stopped updating
 * and the last frame stayed on screen, frozen, with the sails painted on it. It was the second time
 * this class of bug bit (S235 was the first), so the loop gets a guard instead of another one-off
 * field check: a step that throws is reported once and the sea keeps sailing.
 *
 * The loop lives in `src/ui/sea.js`, which a unit test cannot import — it reaches for `document` and
 * `localStorage` at module scope. So the guard is a small pure helper here, and the sea uses it.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { runGuarded } from "../src/model/guarded-step.js";

test("S250: a step that throws does not take the caller with it", () => {
  const seen = [];
  const result = runGuarded(() => {
    throw new Error("drift.speedKn of undefined");
  }, (error) => seen.push(error.message));

  assert.equal(result.ok, false, "the caller is told the step failed");
  assert.deepEqual(seen, ["drift.speedKn of undefined"], "and the failure is reported once");
});

test("S250: a step that works answers its own value", () => {
  const seen = [];
  const result = runGuarded(() => 42, (error) => seen.push(error));
  assert.equal(result.ok, true);
  assert.equal(result.value, 42);
  assert.deepEqual(seen, [], "nothing is reported when nothing failed");
});

test("S250: a reporter that itself throws is not allowed to escape", () => {
  // The reporter is the last line: if it threw, the guard would have bought nothing.
  const result = runGuarded(
    () => { throw new Error("boom"); },
    () => { throw new Error("the reporter is broken too"); },
  );
  assert.equal(result.ok, false);
});

test("S250: the guard hands back the error, so a caller can decide what to do", () => {
  const result = runGuarded(() => { throw new TypeError("x is not a function"); });
  assert.equal(result.ok, false);
  assert.equal(result.error?.name, "TypeError");
  assert.match(result.error.message, /not a function/);
});
