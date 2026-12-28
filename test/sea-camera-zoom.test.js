import test from "node:test";
import assert from "node:assert/strict";
import { ZOOM, zoomCamera, zoomScale, worldUnderPointer } from "../src/model/sea-camera.js";

/**
 * S430: the mouse wheel zooms the sea, toward the cursor.
 *
 * The player asked for it (verbatim): "ademas estudiemos como con la rueda del raton poder hacer
 * zoom", and picked the shape (option A): a camera object that carries a `scale`, pure and testable,
 * the same way `dragCamera` carries the pan.
 *
 * The one rule that makes zoom feel right and is easy to get wrong: the water under the cursor must
 * stay under the cursor. Zooming toward the middle of the screen instead makes the map crawl away
 * from where the player is pointing, and every click after that lands somewhere she did not mean.
 *
 * These are pure: no DOM, no canvas. The screen only reads the answer.
 */

/** A screen 1400x900, its centre where the camera point is drawn. */
const VIEW = { width: 1400, height: 900 };
const CENTER = { x: VIEW.width / 2, y: VIEW.height / 2 };

test("S430: the wheel zooms within a clamp, and a broken factor changes nothing", () => {
  assert.equal(zoomScale(1, "in"), Math.min(ZOOM.max, ZOOM.step));
  assert.equal(zoomScale(1, "out"), Math.max(ZOOM.min, 1 / ZOOM.step));
  // The clamp is the rule, not the step: a hundred notches land exactly on the limit.
  let zoomed = 1;
  for (let i = 0; i < 100; i += 1) zoomed = zoomScale(zoomed, "in");
  assert.equal(zoomed, ZOOM.max, "zooming in stops at the maximum");
  for (let i = 0; i < 100; i += 1) zoomed = zoomScale(zoomed, "out");
  assert.equal(zoomed, ZOOM.min, "zooming out stops at the minimum");
  // A scale that is not a number is not a crash: it reads as the default and the notch still applies,
  // so the screen never jumps to NaN and never silently ignores the wheel either.
  assert.equal(zoomScale(Number.NaN, "in"), ZOOM.step);
  assert.equal(zoomScale(undefined, "out"), Math.max(ZOOM.min, 1 / ZOOM.step));
  assert.equal(zoomScale(0, "in"), ZOOM.step, "a zero scale is the default, not a division by zero");
});

test("S430: the water under the cursor stays under the cursor", () => {
  const camera = { x: 1000, y: -500 };
  const scale = 1;
  // A pointer well off-centre, which is where the rule actually bites.
  const pointer = { x: CENTER.x + 300, y: CENTER.y - 200 };
  const before = worldUnderPointer(camera, scale, pointer, VIEW);

  const next = zoomCamera({ camera, scale }, { pointer, view: VIEW, direction: "in" });
  const after = worldUnderPointer(next.camera, next.scale, pointer, VIEW);

  assert.ok(next.scale > scale, "zooming in raises the scale");
  assert.ok(
    Math.abs(after.x - before.x) < 0.001 && Math.abs(after.y - before.y) < 0.001,
    `the point under the cursor must not move: was ${JSON.stringify(before)}, is ${JSON.stringify(after)}`,
  );
});

test("S430: zooming out keeps the cursor anchored too", () => {
  const camera = { x: -200, y: 400 };
  const scale = 1.6;
  const pointer = { x: CENTER.x - 420, y: CENTER.y + 310 };
  const before = worldUnderPointer(camera, scale, pointer, VIEW);

  const next = zoomCamera({ camera, scale }, { pointer, view: VIEW, direction: "out" });
  const after = worldUnderPointer(next.camera, next.scale, pointer, VIEW);

  assert.ok(next.scale < scale, "zooming out lowers the scale");
  assert.ok(
    Math.abs(after.x - before.x) < 0.001 && Math.abs(after.y - before.y) < 0.001,
    `the point under the cursor must not move: was ${JSON.stringify(before)}, is ${JSON.stringify(after)}`,
  );
});

test("S430: a zoom at the rim cannot look off the sea", () => {
  // The camera sits on the edge of the known sea and the player zooms out: without the clamp the
  // view would centre outside the water and the player would stare at empty canvas.
  const radiusM = 5200;
  const camera = { x: radiusM, y: radiusM };
  const next = zoomCamera({ camera, scale: 1 }, { pointer: CENTER, view: VIEW, direction: "out", radiusM });
  assert.ok(Math.abs(next.camera.x) <= radiusM, `the camera stays inside the sea, x is ${next.camera.x}`);
  assert.ok(Math.abs(next.camera.y) <= radiusM, `the camera stays inside the sea, y is ${next.camera.y}`);
});

test("S430: a wheel with no sea behind it does nothing", () => {
  // The screen calls this from a wheel handler, which fires before the world exists on a slow boot.
  // A throw here would reach the frame loop's net and spam the failure banner (S418).
  const camera = { x: 10, y: 20 };
  for (const broken of [
    { camera: null, scale: 1 },
    { camera, scale: 1, pointer: null },
    { camera, scale: Number.NaN },
  ]) {
    const next = zoomCamera(broken, { pointer: CENTER, view: VIEW, direction: "in" });
    assert.ok(next && Number.isFinite(next.scale), "a broken call answers a usable scale instead of throwing");
    assert.ok(next.camera && Number.isFinite(next.camera.x), "and a usable camera");
  }
});
