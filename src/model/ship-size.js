/**
 * How big a hull is on the water (S186, S371).
 *
 * One measure, one place. The sea draws every sail with it (`src/ui/sea.js`), the collision says
 * which water a hull claims with it (`collision.js`), the formation spaces its stations with it
 * (`formation.js`) and the boarding measures its reach with it (`boarding.js`). It used to live in
 * `sea-hud.js`, which is the screen's own rules — so a model that needed it had to import the
 * screen's module and the dependency pointed the wrong way.
 *
 * The numbers are the ones the screen always used, moved and not changed: the sea is drawn at
 * 0.4 px per metre, and a hull is a drawing that is deliberately oversized so she can be seen.
 * A zabra of 26 m covers 182 m of water on screen. That is why the collision cannot be a circle
 * of her length and why the formation cannot use fixed stations.
 *
 * Pure and storage-free.
 */

/**
 * How big a hull is drawn on the sea (S186).
 *
 * The sea used to size our hulls with `min(1.5, max(0.7, lengthM / 25))`, written out three
 * times, and the enemy was a fixed polygon that ignored her hull: a patache was painted the
 * size of a ship of the line. One rule now, and both sides use it, so the size of a sail says
 * what the hull is worth.
 *
 * Length is the honest measure of size and it is what the player already sees on our ships,
 * so the change is not a new yardstick: it is the old one, moved where the enemy can reach it.
 */
export const SHIP_DRAW = {
  /** The length that is drawn at scale 1, in metres (the old `/ 25`). */
  referenceLengthM: 25,
  /** No hull is drawn smaller than this share of the reference. */
  minScale: 0.7,
  /** Nor bigger: a hull is a hull, not a wall. */
  maxScale: 1.5,
  /** The drawn length of the reference hull, in pixels; every hull scales from it. */
  lengthPx: 70,
  /** The drawn beam of the reference hull, in pixels. */
  beamPx: 26,
};

/** The camera scale of the sea: 1 px on screen is 2.5 m of water (S284). */
export const PX_PER_M = 0.4;

/**
 * The drawing scale of one hull, from her length (S186). A hull whose length cannot be read
 * is drawn at the reference size instead of vanishing or throwing.
 */
export function shipDrawScale(hull) {
  const length = Number(hull?.lengthM);
  if (!Number.isFinite(length) || length <= 0) return 1;
  return Math.min(SHIP_DRAW.maxScale, Math.max(SHIP_DRAW.minScale, length / SHIP_DRAW.referenceLengthM));
}

/** The length and beam, in pixels, one hull is drawn with (S186). */
export function shipDrawSize(hull) {
  const scale = shipDrawScale(hull);
  return { scale, length: SHIP_DRAW.lengthPx * scale, beam: SHIP_DRAW.beamPx * scale };
}

/**
 * The water one hull covers, in metres: the size of her drawing (S370).
 *
 * This is the number the collision and the formation need, and it is not her hull's own length:
 * the drawing is seven times her, on purpose. A hull whose size cannot be read answers `null`, so
 * every caller can decide what a broken record means instead of inheriting a made-up size. The
 * DRAWING still falls back to the reference size (`shipDrawScale`), because an unreadable hull has
 * to appear on screen; but a rule about water may not invent a hull that is not there (S287).
 */
export function hullExtentM(hull) {
  const length = Number(hull?.lengthM);
  if (!Number.isFinite(length) || length <= 0) return null;
  const size = shipDrawSize(hull);
  const lengthM = size.length / PX_PER_M;
  const beamM = size.beam / PX_PER_M;
  if (!Number.isFinite(lengthM) || !Number.isFinite(beamM) || lengthM <= 0 || beamM <= 0) return null;
  return { lengthM, beamM };
}

/** The extent of a hull entry that carries a `hullId`, resolved through a catalogue reader. */
export function hullExtentOf(entry, resolveHull) {
  const own = hullExtentM(entry);
  if (own) return own;
  if (typeof resolveHull !== "function") return null;
  return hullExtentM(resolveHull(entry));
}
