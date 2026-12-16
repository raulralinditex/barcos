/**
 * S339-S340: the water has a draft, and the draft decides who comes in.
 *
 * The player's decision (L2b, `odd/tasks/mapa-de-islas.md`): a hull whose draft is deeper than the
 * water does NOT enter. The shallow water is a WALL, not a graze. Her helm may turn, her sails may
 * fill, and she stays where she is — because a hull that slid along the shore and a hull that stopped
 * are two different games, and the one the player chose is the one where the wall is a wall.
 *
 * Two things make this rule cheap, and both are constraints rather than conveniences (S340):
 *
 * 1. **The draft already exists.** `draftM` is computed by `computeBudget` (`ship-model.js`) and
 *    travels in every fleet hull; `draftRefM` is on every catalogue hull. This module reads those
 *    numbers and never invents a second draft.
 * 2. **The geography is a pure question.** `depthAt(terrain, x, y)` answers a signed depth in metres,
 *    so "may I enter?" is one comparison, not a sweep along the hull.
 *
 * The rule is ADDITIVE on purpose: a hull with no draft, a sea with no terrain, and a caller that
 * passes nothing at all all behave exactly as the game did before this rule existed. That is what
 * keeps the solo mode (S345) and every old save on the water.
 */

import { hullById } from "../data/naval-data.js";
import { createTerrain, depthAt } from "./terrain.js";

/**
 * The numbers of the rule. They live here so the physics and the screen read the same source: the
 * water the screen paints as too shallow is the water a hull is refused by (S343).
 */
export const DRAFT = {
  /**
   * How much deeper than her own draft a hull needs the water to be, in metres.
   *
   * Not zero: a hull stopped exactly at her own draft would touch the sand at the first ripple and
   * read as a bug. A small margin is a hull that stops with her keel just clear.
   */
  marginM: 0.3,
  /**
   * The deepest draft in the catalogue, in metres, kept here so a caller can ask the one question the
   * shipyards care about (S341) without walking the catalogue itself. `gran-mercante` draws 5.1.
   */
  deepestM: 5.1,
};

/** The terrain a world carries, built from its seed the first time it is asked (S337). */
const terrains = new WeakMap();

/**
 * The geography of a world, cached.
 *
 * `createTerrain` is cheap but not free, and the rule asks once per hull per tick: at sixty ticks a
 * second with a squadron in the water that is thousands of questions a minute. The cache is keyed by
 * the world object itself, so two worlds of the same seed are two terrains — and a world that changed
 * its seed gets the coast of the seed it has now.
 */
export function terrainFor(world) {
  if (!world || typeof world !== "object") return null;
  const cached = terrains.get(world);
  if (cached) return cached;
  const terrain = createTerrain(world);
  terrains.set(world, terrain);
  return terrain;
}

/**
 * How deep a hull draws, in metres (S340).
 *
 * The fleet's own `draftM` wins, because it is the draft of THAT hull with THAT cargo: a hull loaded
 * to the gunnels draws more than her reference and has to be refused water her sister can enter. When
 * there is no fleet number — an enemy, a prize, a hull restored from an old save — her catalogue's
 * reference draft answers, which is the number the builder starts from.
 *
 * Zero means "this hull declares no draft", and a hull that declares nothing is never refused: that
 * is what keeps an unknown hull behaving exactly as she did before the rule (S340).
 */
export function draftOf(hull) {
  const fleet = Number(hull?.draftM);
  if (Number.isFinite(fleet) && fleet > 0) return fleet;
  return 0;
}

/** The draft of a hull that declares her catalogue id, whether or not she carries a fleet number. */
export function draftForHull(hull) {
  const own = draftOf(hull);
  if (own > 0) return own;
  const reference = Number(hullById(hull?.hullId)?.draftRefM);
  return Number.isFinite(reference) && reference > 0 ? reference : 0;
}

/** The shallowest water a hull of this draft may float in: her draft, plus the margin. */
export function shoreDepthAt(draftM) {
  const draft = Number(draftM);
  if (!Number.isFinite(draft) || draft <= 0) return 0;
  return draft + DRAFT.marginM;
}

/**
 * Would a hull of this draft be on the sand at that point? (S339)
 *
 * One question, asked of the model's geography. `false` for every hull that declares no draft and for
 * every sea with no terrain, so the rule only ever takes water away from a hull that asked for it.
 */
export function runsAgroundAt(terrain, hull, point) {
  const needed = shoreDepthAt(draftForHull(hull));
  if (needed <= 0) return false;
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const depth = depthAt(terrain, x, y);
  // Land is a depth of zero or less, and it is refused by the same comparison: the waterline is just
  // the shallowest water there is.
  return depth < needed;
}

/** Would this hull be on the sand where she floats right now? The same question, about her own place. */
export function wouldRunAground(terrain, hull) {
  return runsAgroundAt(terrain, hull, hull);
}

/**
 * The gate itself: where a hull ends up, given where she was and where she was going (S339).
 *
 * A hull that cannot enter the water ahead keeps her position, her heading and her way through the
 * water: she is stopped by the shore, not turned by it. Keeping `currentSpeedKn` is deliberate — a
 * hull pinned against a shoal is still making way against it, and zeroing her speed would make the
 * shore read as a hand on the brake.
 *
 * The draft is asked of `from`, the hull, and the depth of `to`, the point: the draft belongs to the
 * ship, not to the water. Asking the destination for a draft was the first defect of this rule — a
 * point carries no draft, so the gate answered "afloat" for every destination and let a deep hull
 * sail onto the sand.
 *
 * The water she is ALREADY in is never refused, so a hull that starts aground — an old save, a hull
 * spawned in a shoal — can always move. That is the one case where the wall would otherwise become a
 * trap, and a trap is not a wall.
 */
export function gateByDepth(terrain, from, to) {
  if (!to) return to;
  if (!runsAgroundAt(terrain, from, to)) return to;
  if (runsAgroundAt(terrain, from, from)) return to;
  const x = Number(from?.x);
  const y = Number(from?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return to;
  return { ...to, x, y };
}
