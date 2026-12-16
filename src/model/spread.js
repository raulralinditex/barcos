/**
 * S306-S308: the two dice the sea rolls, and the one that must not be rolled.
 *
 * These two lived in `world.js` until the terrain needed `spreadRng` to grow a coast. `world.js`
 * imports the terrain (to refuse a hull the shallow water), so the terrain could not import it back:
 * a cycle. The dice have no dependency of their own, so they move here and both modules ask them —
 * one definition, two callers, no loop.
 *
 * The distinction between them is the whole point of S308:
 *
 * - `mulberry32` / `advanceRng` draw from the world's CURSOR. The combat's dice and the sea's spawns
 *   share it, so a draw spent anywhere moves which shot hits.
 * - `spreadRng` derives a fraction from the seed and a salt and spends NOTHING. It exists for
 *   decoration: a splash, a spark, the shape of a coast. A map that drew from the cursor would move
 *   the guns, and a world would stop being reproducible.
 */

/** Deterministic RNG: same state in, same value and next state out. */
export function mulberry32(state) {
  let t = (state + 0x6d2b79f5) | 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return { value: ((t ^ (t >>> 14)) >>> 0) / 4294967296, state: t };
}

/**
 * One draw from the world's cursor, with the cursor it leaves behind (S306).
 *
 * This is `mulberry32` with the two-step dance (`const r = mulberry32(state); state = r.state`)
 * turned into one call, because that dance is what every caller in the repo was writing by hand.
 * The combat's dice and the sea's spawns are the same sequence out of one cursor: if they ever
 * disagreed, the sea would spend the draws the fight was counting on.
 */
export function advanceRng(state) {
  return mulberry32(state);
}

/**
 * A fraction that depends on the world's seed and on `salt`, WITHOUT spending a draw (S308).
 *
 * For decoration only: the splash of a missed shot, a spark, the place a wreck drifts to on screen,
 * the shape of an island's shore. Those must not come out of the world's cursor, because a draw
 * spent on a splash would change which shots hit — the fight would depend on how many shots missed
 * before it, which is exactly the kind of coupling that makes a combat unreproducible.
 *
 * Deterministic from the seed and the salt alone, so the same shot splashes in the same place on
 * every client that has the same sea.
 */
export function spreadRng(world, salt = 0) {
  const seed = Number(world?.seed);
  const base = Number.isFinite(seed) ? seed >>> 0 : 0;
  const saltValue = Number.isFinite(Number(salt)) ? Math.floor(Number(salt)) >>> 0 : 0;
  // Mix the two so that consecutive salts do not give consecutive fractions: a shot whose splash
  // marches in a neat row across the water reads as a bug, not as spray.
  const mixed = Math.imul(base ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(saltValue + 0x165667b1, 0xc2b2ae35);
  return mulberry32(mixed >>> 0).value;
}
