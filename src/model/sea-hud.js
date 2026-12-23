/**
 * Sea-screen rules that are not drawing: how long a ship's bars are (S59) and when the
 * fast-forward gives way to combat (S43). Pure, so they are testable without a browser;
 * `ui/sea.js` only applies them.
 */

/**
 * The steps of sail one tap of an arrow (or of W/S) sets, and the steps of the clock T
 * cycles through (S183, S31). Four steps of sail and four steps of time, so the two
 * ladders are the same length and the arrows can climb both without a special case.
 */
export const THROTTLE_STEP = 0.25;
export const THROTTLE_TAPS = Math.round(1 / THROTTLE_STEP);
export const TIME_SCALES = [1, 2, 4, 8];

/** A sail or clock reading that is not a number falls back instead of throwing (S183). */
const sailOf = (value) => {
  const sail = Number(value);
  return Number.isFinite(sail) ? Math.min(1, Math.max(0, sail)) : 0;
};
const clockOf = (value) => {
  const scale = Number(value);
  return TIME_SCALES.includes(scale) ? scale : 1;
};

/**
 * What one tap of an arrow does (S183). The arrows carry two ladders: sail first, and the
 * clock once the sail has no more room in that direction.
 *
 * - Up: below full sail, one more step of sail; at full sail, one notch more time.
 * - Down: above x1, one notch less time; at x1, one step less sail.
 *
 * `sailOnly` is the W/S case (S183-F): those keys stop at the end of the sail and never
 * touch the clock. `repeat` is a held key (S183-E): a held key sets sail but never moves
 * the clock, so leaning on the up arrow cannot run the game up to x8 by accident.
 *
 * Returns the sail and the clock to use; the caller redraws and, when the clock moved,
 * shows the same notice T shows.
 */
export function throttleOnTap({ direction, throttle, timeScale, sailOnly = false, repeat = false } = {}) {
  const sail = sailOf(throttle);
  const scale = clockOf(timeScale);
  const up = direction === "up";
  const down = direction === "down";
  if (!up && !down) return { throttle: sail, timeScale: scale };

  const atSailEnd = up ? sail >= 1 : sail <= 0;
  if (!atSailEnd) {
    // Up sets sail before it touches the clock; down unwinds the clock first, so the sail
    // only gives way once the game is back in real time (S183-A, S183-C).
    if (down && scale > TIME_SCALES[0] && !sailOnly && !repeat) {
      return { throttle: sail, timeScale: TIME_SCALES[TIME_SCALES.indexOf(scale) - 1] };
    }
    const next = up ? Math.min(1, sail + THROTTLE_STEP) : Math.max(0, sail - THROTTLE_STEP);
    return { throttle: next, timeScale: scale };
  }
  if (sailOnly || repeat) return { throttle: sail, timeScale: scale };

  const index = TIME_SCALES.indexOf(scale);
  const nextIndex = up ? index + 1 : index - 1;
  if (nextIndex < 0 || nextIndex >= TIME_SCALES.length) return { throttle: sail, timeScale: scale };
  return { throttle: sail, timeScale: TIME_SCALES[nextIndex] };
}

/**
 * S371: how big a hull is drawn, and the camera scale, moved to `ship-size.js`.
 *
 * They used to live here, which is the screen's own rules module. The collision, the formation and
 * the boarding all need the same measure, and a model importing `sea-hud.js` is a model depending
 * on the screen. They are re-exported so every caller that already reads them here keeps working.
 */
export { PX_PER_M, SHIP_DRAW, hullExtentM, hullExtentOf, shipDrawScale, shipDrawSize } from "./ship-size.js";

export const BAR_SCALE = {
  /**
   * The shortest a condition bar gets, as a share of the longest. There is no floor:
   * the compressed scale below already leaves the lightest hull readable, and a floor
   * would only hide how much less punishment that hull takes (S59).
   */
  minShare: 0,
};

/**
 * How long one ship's condition bars are, as a share of the longest bar on screen: the
 * square root of the hull's endurance against the toughest hull in view (S59).
 *
 * The endurance is `hullToughness`, the same number `applyDamage` divides hull damage
 * by, so the length finally says what the hull actually takes. The square root is what
 * keeps the range legible: endurance spans 30x across the catalogue, and a linear bar
 * would draw a coastal boat as a 4 px stub next to a ship of the line.
 *
 * A ship alone on screen, or a broken value, gets a bar inside the limits instead of
 * throwing or vanishing.
 */
export function hullBarShare(toughness, referenceToughness) {
  const own = Number(toughness);
  const reference = Number(referenceToughness);
  if (!Number.isFinite(own) || own <= 0) return 1;
  if (!Number.isFinite(reference) || reference <= 0) return 1;
  const share = Math.sqrt(own) / Math.sqrt(reference);
  return Math.min(1, Math.max(BAR_SCALE.minShare, share));
}

/**
 * The fast-forward goes back to x1 the moment an enemy engages (S43). It acts on the
 * edge, from "nobody engaged" to "somebody engaged", so it fires once per engagement:
 * the player can still press T again in the middle of the fight.
 *
 * Returns the time scale to use and whether it was dropped (the caller shows the notice).
 */
export function timeScaleOnEngage(timeScale, wasEngaged, isEngaged) {
  const scale = Number.isFinite(Number(timeScale)) && Number(timeScale) >= 1 ? Number(timeScale) : 1;
  if (!wasEngaged && isEngaged && scale > 1) return { timeScale: 1, dropped: true };
  return { timeScale: scale, dropped: false };
}

/**
 * Whether an escort has an enemy inside gunshot (S54). The fleet's bars pile up when
 * the formation is tight, so an escort only shows hers when she is in the fight: some
 * hostile lies within the engage radius of her own position. A broken position or a
 * broken radius never counts as a fight.
 */
export function hasEnemyInGunshot(escort, enemies, radius) {
  const range = Number(radius);
  const x = Number(escort?.x);
  const y = Number(escort?.y);
  if (!Number.isFinite(range) || range <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  for (const enemy of enemies ?? []) {
    const ex = Number(enemy?.x);
    const ey = Number(enemy?.y);
    if (!Number.isFinite(ex) || !Number.isFinite(ey)) continue;
    if (Math.hypot(ex - x, ey - y) <= range) return true;
  }
  return false;
}

