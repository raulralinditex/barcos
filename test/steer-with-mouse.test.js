import test from "node:test";
import assert from "node:assert/strict";
import { steerDestination, STEER } from "../src/model/sea-camera.js";

/**
 * S469/S472: the left button steers the captain, and the destination follows the hand.
 *
 * The player's decision (verbatim): "cambiamos el movimiento del mapa al boton derecho y la capitana
 * al izquierdo", which settles the ambiguity the first note left open: the chart's drag (S378) and
 * the new steering gesture are the same physical move, so they cannot be told apart by where the
 * press starts. A button each is the answer that needs no modifier and no mode.
 *
 * What this module owns is the ORDER, not the picture: which world point the pointer names, and
 * whether that point is a place a captain can be sent to. The screen only reads it.
 */

/** A sea whose navigable water is everything inside `radiusM`. */
const sea = { radiusM: 5200 };
const inside = (x, y) => ({ x, y, radiusM: sea.radiusM });

test("S469: the pointer names the world point under it, so the destination follows the hand", () => {
  // Two pointer positions, two destinations: that IS "muevo el lugar de destino con el raton".
  const view = { x: 0, y: 0, scale: 0.4 };
  const size = { width: 1400, height: 900 };
  const first = steerDestination({ pointer: { x: 900, y: 450 }, view, size, sea });
  const second = steerDestination({ pointer: { x: 1100, y: 300 }, view, size, sea });
  assert.ok(first.ok && second.ok, "both pointers name water");
  assert.notDeepEqual(
    { x: first.x, y: first.y },
    { x: second.x, y: second.y },
    "moving the pointer must move the destination",
  );
  // The centre of the screen is the camera point, exactly: the transform the sea already uses.
  const centre = steerDestination({ pointer: { x: 700, y: 450 }, view, size, sea });
  assert.equal(centre.x, 0);
  assert.equal(centre.y, 0);
});

test("S472: a pointer over land is not a destination", () => {
  // The order a click gives is the order this gives: a captain is never sent onto the sand.
  const view = { x: 0, y: 0, scale: 0.4 };
  const size = { width: 1400, height: 900 };
  // Far outside the sea's radius: no water there.
  const offMap = steerDestination({ pointer: { x: 20_000, y: 450 }, view, size, sea });
  assert.equal(offMap.ok, false, "a point outside the sea is not a destination");
  assert.ok(offMap.reason, "and the refusal says why");
});

test("S469: a drag under the threshold is not a steering gesture", () => {
  // The same rule the chart's drag follows (S378): a hand wobbles, and a wobble is a click.
  assert.equal(STEER.thresholdPx > 0, true);
  const press = { px: 100, py: 100 };
  assert.equal(
    steerDestination({ pointer: { x: 101, y: 100 }, view: { x: 0, y: 0, scale: 0.4 }, size: { width: 1400, height: 900 }, sea, press }).steering,
    false,
    "one pixel is a click, not a drag",
  );
  assert.equal(
    steerDestination({ pointer: { x: 160, y: 100 }, view: { x: 0, y: 0, scale: 0.4 }, size: { width: 1400, height: 900 }, sea, press }).steering,
    true,
    "sixty pixels is a hand moving on purpose",
  );
});

test("S471: while steering, the destination marker is not painted", () => {
  // The player's words (verbatim): "cuando muevo la capitana con el raton, no es necesario marcar
  // con una x en un circulo el destino". The pointer already says where it is.
  assert.equal(STEER.markerWhileSteering, false);
});
