/**
 * S289/S290/S292: a shipyard's quay and its berths.
 *
 * The quay is a fixed disc: two thirds of the mooring ring (S289, chosen by the player: "muelle
 * medio"). It is the obstacle `separateHulls` pushes hulls off (`collision.js`). The berths are the
 * places around the quay where a moored hull is drawn, bow to the quay (S290). More hulls than
 * places go to a second ring, further out (S292).
 *
 * Pure and storage-free: the same yard in, the same berths out. The sea screen draws them and the
 * fleet records who holds which one (S291).
 */

/** The editable block, the same shape every other tuning constant has (S33). */
export const BERTH = {
  /** The quay's share of the mooring ring (S289). */
  quayShare: 2 / 3,
  /** Places per ring: the first ring, then the overflow ring (S292). */
  perRing: [6, 10],
  /** Distance from the yard's centre to each ring, in metres. Both sit outside the quay. */
  ringM: [120, 170],
};

const isPositive = (value) => typeof value === "number" && Number.isFinite(value) && value > 0;

/** The quay's radius in metres, or 0 when the yard has no usable ring. */
export function quayRadiusM(yard) {
  const ring = Number(yard?.mooringM);
  if (!isPositive(ring)) return 0;
  return ring * BERTH.quayShare;
}

/**
 * Every berth of a yard, in order: the first ring, then the second. Each has a stable `index`, the
 * ring it is on (1 or 2), and its absolute position. A yard with no usable ring has none.
 */
export function berthsOf(yard) {
  if (!yard || !isPositive(Number(yard.mooringM))) return [];
  const cx = Number(yard.x) || 0;
  const cy = Number(yard.y) || 0;
  const berths = [];
  let index = 0;
  BERTH.perRing.forEach((count, ringIndex) => {
    const radius = BERTH.ringM[ringIndex];
    // The first berth of every ring faces the yard's bearing north (-y), so the layout is the same
    // on every yard and the drawing does not depend on the catalogue's order.
    for (let slot = 0; slot < count; slot += 1) {
      const angle = -Math.PI / 2 + (2 * Math.PI * slot) / count;
      berths.push({
        index,
        ring: ringIndex + 1,
        angle,
        x: cx + Math.cos(angle) * radius,
        y: cy + Math.sin(angle) * radius,
      });
      index += 1;
    }
  });
  return berths;
}

/**
 * The berth nearest to a point that nobody holds, or null when every berth is taken. `taken` is a
 * set of berth indexes. Ties go to the lower index, so the answer is stable.
 */
export function nearestFreeBerth(berths, taken, point) {
  const held = taken instanceof Set ? taken : new Set(taken ?? []);
  let best = null;
  let bestDistance = Infinity;
  for (const berth of berths ?? []) {
    if (held.has(berth.index)) continue;
    const distance = Math.hypot(berth.x - point.x, berth.y - point.y);
    if (distance < bestDistance) {
      best = berth;
      bestDistance = distance;
    }
  }
  return best;
}
