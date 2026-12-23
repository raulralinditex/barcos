/**
 * S378: the chart is dragged with the mouse, and the view stays where it was dropped.
 *
 * The player asked for it (verbatim): "ahora, para movernos por el mapa, tenemos el minimapa,
 * siguiendo a la capitana, vamos a implementar podernos mover con el raton, si clicando en un punto
 * vacio, y manteniendo el boton presionado, movemos el mapa". The decision between the two ways of
 * ending the drag was hers (verbatim): "si arrastrar, el mapa queda donde quede, pero si luego haces
 * un click simple la capitana va donde des el click".
 *
 * So a drag is a LOOK, never an order: it moves the camera and it must never turn into a destination
 * for the hull. A click that did not drag keeps doing what it always did.
 *
 * The pure half lives here so a headless tick can share it; the screen only feeds it a finger.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { DRAG, dragCamera, isDrag, movedFarEnough } from "../src/model/sea-camera.js";

/** A press at a screen point, in the shape the screen hands over. */
const press = (px, py) => ({ px, py, camera: { x: 1000, y: 500 } });

test("S378: a small shake of the hand is a click, not a drag", () => {
  // The threshold exists so a click that wobbles by a pixel still names a destination instead of
  // looking at the sea and dropping the order.
  const start = press(400, 300);
  assert.equal(movedFarEnough(start, { px: 400, py: 300 }), false, "standing still is not a drag");
  assert.equal(movedFarEnough(start, { px: 401, py: 300 }), false, "one pixel is not a drag");
  assert.equal(
    movedFarEnough(start, { px: 400 + DRAG.thresholdPx, py: 300 }),
    true,
    "the threshold itself is the first drag",
  );
});

test("S378: dragging moves the view opposite to the finger, so the chart follows it", () => {
  // Drag the chart to the RIGHT and the sea moves right with the hand: what the eye follows is the
  // water, and the camera slides the other way.
  const start = press(400, 300);
  const moved = dragCamera(start, { px: 500, py: 300 }, 9000);
  assert.ok(moved.camera.x < start.camera.x, `the camera must go left, it went to ${moved.camera.x}`);
  assert.equal(moved.camera.y, start.camera.y, "a horizontal drag does not move the view vertically");
  // The water under the finger at the start is under it now: that is what "the chart follows the
  // hand" means. 100 px of screen at 0.4 px per metre is 250 m of sea.
  assert.ok(
    Math.abs(start.camera.x - moved.camera.x - 250) < 1e-6,
    `100 px at 0.4 px per metre is 250 m of sea, got ${start.camera.x - moved.camera.x}`,
  );
});

test("S378: the drag is clamped to the sea, so the hand cannot throw the view off the chart", () => {
  const start = press(400, 300);
  const far = dragCamera(start, { px: 400, py: 400 }, 1000);
  assert.ok(Math.abs(far.camera.x) <= 1000 && Math.abs(far.camera.y) <= 1000, "the camera stays on the sea");
});

test("S378: a drag is still in progress while the button is down", () => {
  // The screen asks this to know whether the mouseup that follows is the end of a look or a click.
  assert.equal(isDrag({ press: { px: 0, py: 0 }, at: { px: 30, py: 0 } }), true);
  assert.equal(isDrag({ press: { px: 0, py: 0 }, at: { px: 2, py: 0 } }), false);
  assert.equal(isDrag(null), false);
  assert.equal(isDrag({}), false);
});
