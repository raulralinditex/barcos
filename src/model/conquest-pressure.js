/**
 * S218, S248: how a conquered yard can be lost.
 *
 * The player's first decision (verbatim): "2->son atacables, se pueden recuperar". A conquered port
 * is not a trophy on a shelf: it can be taken back, and while one is the enemy's again the map is
 * not won. That is what makes the map a fight instead of a checklist.
 *
 * That decision used to be implemented as a die: every 240 s of world time, an 18 % chance per yard
 * held by the player, with no enemy anywhere near. The player reported what it felt like (verbatim):
 * "he atacado un astillero, conseguirlo, entrar en el todo bien, he salido con los barcos, y sin
 * haber entrado ningun barco enemigo, se ha vuelto enemigo otra vez". A yard changing hands with
 * nobody in sight is not a fight, it is a coin toss the player cannot answer.
 *
 * He chose the rule that replaces it (verbatim): "Sólo se pierde por asedio real". A yard is lost
 * the way it is taken: an enemy squadron breaks her garrison. That path lives in the sea's assault
 * (`loseYard`, S230-B), which is the same fight the player fights to take one. Time alone does
 * nothing, so this module now only answers what the mode needs to know about a contested map.
 *
 * Pure and storage-free: no seed, no clock, no die.
 */

import { OWNER } from "./yards.js";

/**
 * The window a siege rule would use, kept as the declared shape of the block.
 *
 * Nothing reads it to decide a retake any more: a siege decides, and a siege is a fight, not a
 * period. It stays exported because the settings screen lists this block and a value that vanished
 * would break a save that tuned it (S33), and because a future rule that does want a cadence has a
 * declared home for it instead of inventing a number.
 */
export const PRESSURE = {
  /** Seconds of world time a cadence-based rule would use. */
  everyS: 240,
  /** The chance a die-based rule would use. Zero: the rule is gone. */
  chance: 0,
};

/**
 * The map after the enemy's attempt at `timeS`.
 *
 * It always answers "nothing happened", and that is the rule now: a yard is lost to a siege, and a
 * siege is the sea's own assault. The signature is kept so every caller — the world's step, the
 * tests, a save — keeps compiling, and so the answer to "did the clock take a yard" is one place.
 */
export function enemyPressure(world) {
  const yards = world?.yards;
  if (!yards || typeof yards !== "object") return { yards, taken: null };
  return { yards, taken: null };
}

/** Whether the map still has a yard the player could lose: her home port is never one. */
export function hasContestedYards(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).slice(1).some((yardId) => owners[yardId] === OWNER.player);
}
