/**
 * Where the sea screen is looking (S166).
 *
 * The player asked for it (verbatim): "en el mar, tenemos un panel redondo con una miniatura
 * de todo el mapa, cuando en ese panel cliqueas un punto, mostrar esa parte del mapa en
 * pantalla". So the camera stops being welded to the captain: a click on the chart looks at
 * that piece of sea, and the helm keeps steering the same hull from wherever it is.
 *
 * The distinction matters: the CAPTAIN is where the voyage is, the CAMERA is where the player
 * is looking. Looking somewhere else must never move the hull, spend her supply or change her
 * course. This module keeps that rule pure and testable; the screen only reads it.
 */

/**
 * The point the sea should be drawn around.
 *
 * `camera` is null while the view follows the captain, which is the default and the only
 * state a save ever needs to record: a player who reloads looks at her ship.
 */
export function cameraFor({ ship, camera } = {}) {
  const hull = { x: Number(ship?.x), y: Number(ship?.y) };
  const safeShip = {
    x: Number.isFinite(hull.x) ? hull.x : 0,
    y: Number.isFinite(hull.y) ? hull.y : 0,
  };
  if (!isPoint(camera)) return safeShip;
  return { x: camera.x, y: camera.y };
}

/** Whether the view is still following the captain (no camera picked). */
export function isFollowingCaptain({ camera } = {}) {
  return !isPoint(camera);
}

/**
 * A camera clamped to the known sea, so a click near the rim of the chart cannot leave the
 * player looking at empty canvas with nothing on it.
 */
export function clampCamera(camera, radiusM) {
  const radius = Number(radiusM);
  if (!isPoint(camera) || !Number.isFinite(radius) || radius <= 0) return { x: 0, y: 0 };
  return {
    x: Math.max(-radius, Math.min(radius, camera.x)),
    y: Math.max(-radius, Math.min(radius, camera.y)),
  };
}

/**
 * Dragging the chart with the mouse (S378).
 *
 * The player asked for it (verbatim): "ahora, para movernos por el mapa, tenemos el minimapa,
 * siguiendo a la capitana, vamos a implementar podernos mover con el raton, si clicando en un punto
 * vacio, y manteniendo el boton presionado, movemos el mapa". The decision between the two ways of
 * ending the drag was hers too (verbatim): "si arrastrar, el mapa queda donde quede, pero si luego
 * haces un click simple la capitana va donde des el click".
 *
 * Two rules keep it honest: a drag is a LOOK and never an order (so the mouseup after a real drag
 * must not name a destination), and the view follows the hand, which means the camera slides against
 * the finger because the water is what the eye is following.
 */
export const DRAG = {
  /**
   * How far the pointer may travel before a click becomes a drag, in screen pixels.
   *
   * Three is the point where a hand has moved on purpose: every mouse wobbles by a pixel or two
   * during a click, and a destination the player meant to give must not be swallowed by that.
   */
  thresholdPx: 3,
};

/** The camera pixel scale of the sea: 1 px of screen is 2.5 m of water. */
const PX_PER_M = 0.4;

/** Whether a press and the pointer's current place add up to a drag (S378). */
export function movedFarEnough(press, at) {
  const fromX = Number(press?.px);
  const fromY = Number(press?.py);
  const toX = Number(at?.px);
  const toY = Number(at?.py);
  if (![fromX, fromY, toX, toY].every(Number.isFinite)) return false;
  return Math.hypot(toX - fromX, toY - fromY) >= DRAG.thresholdPx;
}

/** Whether the gesture under way is a drag, from a press and where the pointer is now (S378). */
export function isDrag(gesture) {
  // A caller with nothing in its hand is not dragging. A null is what the screen holds before the
  // first press, so destructuring it blindly threw on every frame.
  if (!gesture || typeof gesture !== "object") return false;
  const { press, at } = gesture;
  if (!press || !at) return false;
  return movedFarEnough(press, at);
}

/**
 * The camera after dragging from the press to `at` (S378).
 *
 * The chart follows the hand: a finger moving right walks the water right, so the camera goes left.
 * `radiusM` clamps the result to the known sea, because a drag off the edge of the chart would
 * otherwise leave the player looking at empty canvas.
 */
export function dragCamera(press, at, radiusM) {
  const start = isPoint(press?.camera) ? press.camera : { x: 0, y: 0 };
  const fromX = Number(press?.px);
  const fromY = Number(press?.py);
  const toX = Number(at?.px);
  const toY = Number(at?.py);
  if (![fromX, fromY, toX, toY].every(Number.isFinite)) return { camera: { x: start.x, y: start.y } };
  const shiftX = (toX - fromX) / PX_PER_M;
  const shiftY = (toY - fromY) / PX_PER_M;
  return { camera: clampCamera({ x: start.x - shiftX, y: start.y - shiftY }, radiusM) };
}

/** A camera value as a real point, or null. */
function isPoint(value) {
  if (!value || typeof value !== "object") return false;
  return Number.isFinite(Number(value.x)) && Number.isFinite(Number(value.y));
}

/**
 * Zooming the sea with the mouse wheel (S430).
 *
 * The player asked for it (verbatim): "ademas estudiemos como con la rueda del raton poder hacer
 * zoom", and picked the shape: the camera carries a `scale`, exactly as it already carries the pan.
 *
 * The rule that makes zoom feel right is one sentence: the water under the cursor stays under the
 * cursor. Zooming toward the centre of the screen instead makes the sea crawl away from where the
 * player is pointing, and every click after that lands somewhere she did not mean — which, in a game
 * where a click is a destination, is the difference between steering and fighting the camera.
 */
export const ZOOM = {
  /**
   * How far out the player may pull: 0.25, which is a quarter of the shipped scale, so the player
   * can pull back to see a wide stretch of sea. It must sit BELOW the default (0.4): a floor above
   * it turns "zoom out" into "zoom in", which is exactly what the first smoke run measured.
   */
  min: 0.25,
  /** How far in: 0.4 m per pixel, so a hull reads at better than twice her default size. */
  max: 2.5,
  /** One wheel notch. Small enough that a single notch is a nudge and not a jump. */
  step: 1.15,
};

/** The scale after one wheel notch, clamped. `direction` is "in" or "out"; anything else is a no-op. */
export function zoomScale(scale, direction) {
  const current = Number.isFinite(Number(scale)) && Number(scale) > 0 ? Number(scale) : 1;
  if (direction !== "in" && direction !== "out") return current;
  const next = direction === "in" ? current * ZOOM.step : current / ZOOM.step;
  return Math.max(ZOOM.min, Math.min(ZOOM.max, next));
}

/**
 * The point of the sea drawn under a pointer, in metres.
 *
 * The inverse of the screen transform the sea already applies: the camera point is drawn at the
 * centre of the canvas, and one metre is `scale` pixels.
 */
export function worldUnderPointer(camera, scale, pointer, view) {
  const at = isPoint(camera) ? camera : { x: 0, y: 0 };
  const px = Number.isFinite(Number(pointer?.x)) ? Number(pointer.x) : 0;
  const py = Number.isFinite(Number(pointer?.y)) ? Number(pointer.y) : 0;
  const width = Number.isFinite(Number(view?.width)) ? Number(view.width) : 0;
  const height = Number.isFinite(Number(view?.height)) ? Number(view.height) : 0;
  const factor = Number.isFinite(Number(scale)) && Number(scale) > 0 ? Number(scale) : 1;
  return {
    x: at.x + (px - width / 2) / factor,
    y: at.y + (py - height / 2) / factor,
  };
}

/**
 * The camera after one wheel notch, keeping the water under the cursor where it is.
 *
 * The maths is one line once written down: take the point under the cursor at the old scale, then
 * move the camera so that the SAME point lands under the cursor at the new scale.
 *
 * A broken call answers a usable camera and scale instead of throwing: this runs from a wheel
 * handler, which fires before the world exists on a slow boot, and a throw there would reach the
 * frame loop's net and fill the screen with failure banners (S418).
 */
export function zoomCamera({ camera, scale } = {}, { pointer, view, direction, radiusM = null } = {}) {
  const at = isPoint(camera) ? { x: camera.x, y: camera.y } : { x: 0, y: 0 };
  const current = Number.isFinite(Number(scale)) && Number(scale) > 


0 ? Number(scale) : 1;
  const next = zoomScale(current, direction);
  // Nothing moved: the cursor is already anchored, and re-running the maths would only introduce
  // rounding drift at the clamp.
  if (next === current) return { camera: at, scale: current };
  const anchor = worldUnderPointer(at, current, pointer, view);
  const width = Number.isFinite(Number(view?.width)) ? Number(view.width) : 0;
  const height = Number.isFinite(Number(view?.height)) ? Number(view.height) : 0;
  const px = Number.isFinite(Number(pointer?.x)) ? Number(pointer.x) : width / 2;
  const py = Number.isFinite(Number(pointer?.y)) ? Number(pointer.y) : height / 2;
  const moved = {
    x: anchor.x - (px - width / 2) / next,
    y: anchor.y - (py - height / 2) / next,
  };
  // The clamp is applied AFTER the anchor, so zooming out at the rim cannot park the view off the
  // water; it also re-clamps a camera that a previous drag left on the edge.
  const clamped = radiusM === null || radiusM === undefined ? moved : clampCamera(moved, radiusM);
  return { camera: clamped, scale: next };
}

/**
 * Steering the captain with the mouse (S469).
 *
 * The player asked for it (verbatim): "si cliqueo y dejo el boton apretado, muevo el lugar de destino
 * de la capitana, con lo que puede dirigir a la capitana con el raton, en vez de con las teclas", and
 * then settled the ambiguity the note left open (verbatim): "cambiamos el movimiento del mapa al
 * boton derecho y la capitana al izquierdo".
 *
 * That decision is what makes this simple: the chart's drag (S378) and this gesture are the same
 * physical move, so they cannot be told apart by where the press starts. A button each needs no
 * modifier and no mode, and the player never has to remember which one she is in.
 *
 * This module owns the ORDER, not the picture: which world point the pointer names, and whether that
 * point is a place a captain can be sent to. The screen reads it and paints nothing extra while she
 * steers — the pointer already says where the destination is.
 */
export const STEER = {
  /** How far the pointer must travel before a press becomes a steering gesture, in pixels. */
  thresholdPx: 3,
  /** The destination marker is not painted while the hand is steering (S471). */
  markerWhileSteering: false,
};

/**
 * Where a pointer names, as a destination a captain can be given, or why not.
 *
 * `view` is the camera (`{x, y, scale}`), `size` the canvas, `sea` the water (`{radiusM}`), and
 * `press` the gesture's start when there is one — the same rule `dragCamera` follows: a hand wobbles
 * by a pixel or two, and a wobble is a click, not a drag.
 */
export function steerDestination({ pointer, view, size, sea, press = null } = {}) {
  const width = Number(size?.width);
  const height = Number(size?.height);
  const scale = Number(view?.scale);
  if (![width, height, scale].every(Number.isFinite) || scale <= 0) return { ok: false, reason: "no-view", steering: false };
  const world = worldUnderPointer(view, scale, pointer, { width, height });
  // Whether the hand is steering: the same threshold the chart's drag uses, so a click stays a click.
  const steering = press
    ? movedFarEnough(press, { px: pointer?.x, py: pointer?.y })
    : false;
  const radius = Number(sea?.radiusM);
  if (Number.isFinite(radius) && radius > 0 && Math.hypot(world.x, world.y) > radius) {
    return { ok: false, reason: "off-map", x: world.x, y: world.y, steering };
  }
  return { ok: true, x: world.x, y: world.y, steering };
}
