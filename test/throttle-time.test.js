import test from "node:test";
import assert from "node:assert/strict";

import { THROTTLE_STEP, THROTTLE_TAPS, TIME_SCALES, throttleOnTap } from "../src/model/sea-hud.js";

/**
 * S183 — the arrows carry the sail and, once there is no sail left to set, the clock.
 *
 * One tap of an arrow either moves the sail by one step or, when the sail is already at
 * that end, moves the time multiplier one notch the same way. Holding a key never changes
 * the clock (S183-E): a repeat is a sail move that stops at the end.
 */

const tap = (direction, over = {}) => throttleOnTap({ direction, ...over });

/* S183-A — a tap below the top sets more sail and leaves the clock alone. */

test("S183-A: a tap of the up arrow sets one step more sail below the top", () => {
  assert.deepEqual(tap("up", { throttle: 0, timeScale: 1 }), { throttle: 0.25, timeScale: 1 });
  assert.deepEqual(tap("up", { throttle: 0.25, timeScale: 1 }), { throttle: 0.5, timeScale: 1 });
  assert.deepEqual(tap("up", { throttle: 0.75, timeScale: 4 }), { throttle: 1, timeScale: 4 });
});

test("S183-A: four taps of the up arrow take the sail from nothing to full", () => {
  let state = { throttle: 0, timeScale: 1 };
  for (let i = 0; i < THROTTLE_TAPS; i += 1) {
    state = tap("up", state);
    assert.equal(state.timeScale, 1, `tap ${i + 1} changed the clock below the top`);
  }
  assert.equal(state.throttle, 1);
});

/* S183-B — at the top, one more tap is one tap of T. */

test("S183-B: at full sail a tap of the up arrow climbs the time multiplier", () => {
  assert.deepEqual(tap("up", { throttle: 1, timeScale: 1 }), { throttle: 1, timeScale: 2 });
  assert.deepEqual(tap("up", { throttle: 1, timeScale: 2 }), { throttle: 1, timeScale: 4 });
  assert.deepEqual(tap("up", { throttle: 1, timeScale: 4 }), { throttle: 1, timeScale: 8 });
});

test("S183-B: at x8 with full sail the up arrow has nowhere to go", () => {
  assert.deepEqual(tap("up", { throttle: 1, timeScale: 8 }), { throttle: 1, timeScale: 8 });
});

/* S183-C — going down, the clock comes off first. */

test("S183-C: above x1 a tap of the down arrow lowers the time multiplier and keeps the sail", () => {
  assert.deepEqual(tap("down", { throttle: 1, timeScale: 8 }), { throttle: 1, timeScale: 4 });
  assert.deepEqual(tap("down", { throttle: 1, timeScale: 4 }), { throttle: 1, timeScale: 2 });
  assert.deepEqual(tap("down", { throttle: 1, timeScale: 2 }), { throttle: 1, timeScale: 1 });
  // The sail is not touched on the way down: she keeps making way while the clock unwinds.
  assert.deepEqual(tap("down", { throttle: 0.5, timeScale: 8 }), { throttle: 0.5, timeScale: 4 });
});

/* S183-D — at x1 the down arrow takes sail off again. */

test("S183-D: at x1 a tap of the down arrow takes one step of sail off", () => {
  assert.deepEqual(tap("down", { throttle: 1, timeScale: 1 }), { throttle: 0.75, timeScale: 1 });
  assert.deepEqual(tap("down", { throttle: 0.5, timeScale: 1 }), { throttle: 0.25, timeScale: 1 });
});

test("S183-D: with no sail and x1 the down arrow has nowhere to go", () => {
  assert.deepEqual(tap("down", { throttle: 0, timeScale: 1 }), { throttle: 0, timeScale: 1 });
});

test("S183-D: the whole ladder down ends at no sail and x1", () => {
  let state = { throttle: 1, timeScale: 8 };
  const seen = [];
  for (let i = 0; i < 3 + THROTTLE_TAPS + 3; i += 1) {
    state = tap("down", state);
    seen.push(`${state.throttle}/${state.timeScale}`);
  }
  assert.deepEqual(seen.slice(0, 3), ["1/4", "1/2", "1/1"], "the clock comes off first");
  assert.equal(state.throttle, 0, "the ladder ends with no sail");
  assert.equal(state.timeScale, 1, "the ladder ends at real time");
});

/* S183-E — a held key is a sail move, never a clock move. */

test("S183-E: a repeat at the top of the sail does not climb the clock", () => {
  assert.deepEqual(tap("up", { throttle: 1, timeScale: 1, repeat: true }), { throttle: 1, timeScale: 1 });
  assert.deepEqual(tap("up", { throttle: 1, timeScale: 4, repeat: true }), { throttle: 1, timeScale: 4 });
});

test("S183-E: a repeat below the top still sets sail", () => {
  assert.deepEqual(tap("up", { throttle: 0.5, timeScale: 1, repeat: true }), { throttle: 0.75, timeScale: 1 });
  assert.deepEqual(tap("down", { throttle: 0.5, timeScale: 1, repeat: true }), { throttle: 0.25, timeScale: 1 });
});

test("S183-E: a repeat above x1 does not unwind the clock either", () => {
  // Held down with full sail: it takes sail off and leaves the clock where it is.
  assert.deepEqual(tap("down", { throttle: 1, timeScale: 8, repeat: true }), { throttle: 0.75, timeScale: 8 });
  assert.deepEqual(tap("down", { throttle: 0, timeScale: 8, repeat: true }), { throttle: 0, timeScale: 8 });
});

/* S183-F — W and S are sail only: they stop at the ends and never touch the clock. */

test("S183-F: W sets sail and stops at full, whatever the clock says", () => {
  assert.deepEqual(tap("up", { throttle: 0.75, timeScale: 1, sailOnly: true }), {
    throttle: 1,
    timeScale: 1,
  });
  assert.deepEqual(tap("up", { throttle: 1, timeScale: 1, sailOnly: true }), {
    throttle: 1,
    timeScale: 1,
  });
  assert.deepEqual(tap("up", { throttle: 1, timeScale: 8, sailOnly: true }), {
    throttle: 1,
    timeScale: 8,
  });
});

test("S183-F: S takes sail off and stops at nothing, whatever the clock says", () => {
  assert.deepEqual(tap("down", { throttle: 0.25, timeScale: 1, sailOnly: true }), {
    throttle: 0,
    timeScale: 1,
  });
  assert.deepEqual(tap("down", { throttle: 0, timeScale: 1, sailOnly: true }), {
    throttle: 0,
    timeScale: 1,
  });
  assert.deepEqual(tap("down", { throttle: 1, timeScale: 8, sailOnly: true }), {
    throttle: 0.75,
    timeScale: 8,
  });
});

/* Broken input: a sail or a clock that is not a number falls back instead of throwing. */

test("S183: broken values fall back to no sail and real time", () => {
  for (const broken of [NaN, undefined, null, "x", -1, Infinity]) {
    const result = tap("up", { throttle: broken, timeScale: broken });
    assert.ok(Number.isFinite(result.throttle), `throttle ${broken} gave ${result.throttle}`);
    assert.ok(result.throttle >= 0 && result.throttle <= 1);
    assert.ok(TIME_SCALES.includes(result.timeScale), `time ${broken} gave ${result.timeScale}`);
  }
});

test("S183: the clock only ever lands on one of the steps T cycles through", () => {
  let state = { throttle: 1, timeScale: 1 };
  for (let i = 0; i < 10; i += 1) {
    state = tap("up", state);
    assert.ok(TIME_SCALES.includes(state.timeScale), `${state.timeScale} is not a step of T`);
  }
  assert.equal(state.timeScale, 8);
});

test("S183: the sail moves in the step the arrows always used", () => {
  assert.equal(THROTTLE_STEP, 0.25);
  assert.equal(THROTTLE_TAPS, 4);
});
