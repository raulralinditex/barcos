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
