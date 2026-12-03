/**
 * S254: whose yard is this, at a glance.
 *
 * The player asked for it (verbatim): "pongamos los enemigos en rojo, los neutrales azules y los
 * mios verdes". The chart had one colour for every yard and a red one only for a harbour the enemy
 * had taken, so a neutral port and an enemy one looked the same until the player was on top of them.
 *
 * The colours live here and not in the chart because the rule is the map's, not the drawing's: a
 * legend, a list or a future screen asks the same question and must get the same answer.
 *
 * Pure and UI-free.
 */

import { OWNER } from "./yards.js";

/**
 * The colour of one owner.
 *
 * Red for the enemy, blue for a neutral port, green for the player's. An owner that is nobody —
 * `null`, an unknown string, a broken save — answers a grey that is none of the three, because
 * painting an unknown yard as the player's would be the chart lying about what she owns.
 */
export const YARD_COLOURS = Object.freeze({
  [OWNER.enemy]: "#c0392b",
  [OWNER.neutral]: "#2e6fb5",
  [OWNER.player]: "#2e8b57",
  unknown: "#8a8578",
});

/** The colour for an owner, never null: an unknown owner reads as grey. */
export function yardOwnerColour(owner) {
  return YARD_COLOURS[owner] ?? YARD_COLOURS.unknown;
}
