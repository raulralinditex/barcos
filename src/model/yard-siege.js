/**
 * S233: warn the player when one of her shipyards is being fired at.
 *
 * The player's request (verbatim): "cuando nos esten atacando un astillero, necesitamos un
 * mensaje que nos avise".
 *
 * The player's decision (verbatim, settled): the warning fires when an enemy is ACTUALLY FIRING
 * at one of her yards — doing damage — and not merely when an enemy is near or in range. It fires
 * ONCE PER SIEGE, not every frame and not every volley, and the message names the yard. A siege
 * that stops and later resumes may warn again.
 *
 * So there are two questions here, and they are separate on purpose:
 *
 * - `yardUnderAttack` is the rule itself: is this yard, right now, one of the player's with an
 *   enemy's shot landing on her? Proximity is not an attack; a sail in range that has not fired is
 *   a threat, and the enemy-proximity notice already covers that.
 * - `siegeWarning` is the once-per-siege latch, as a transition. A siege is not a frame: a yard's
 *   guns reload for minutes of game time, so "is a shot landing this frame" is false between
 *   volleys and would re-announce the same siege at every broadside. The latch therefore holds
 *   while something is ASSAULTING her (a hostile in the fight, aiming at her) and only says it
 *   out loud the first time a shot actually lands.
 *
 * It never fires for a yard the enemy already holds (that siege is over, and `yardLost` already
 * said so), never for an enemy yard the player is the one firing at, and never for a yard with no
 * fort of her own.
 *
 * Pure and storage-free: same record in, same answer out, and nothing is written. The latch lives
 * in the sea's own state, never in a module global.
 */

import { fortHeldByEnemy, portClosed } from "./fort.js";
import { OWNER, ownerOf } from "./yards.js";

/**
 * Whether this yard is, right now, one of the player's and still standing.
 *
 * A sea with NO map record (`yards` absent) is the shipped mode: it has exactly one yard, her own
 * port, and the fort the sea fights for is that one. So a missing map is read as the player's, and
 * only a map that does not list the yard — or lists her as somebody else's — makes her not hers.
 */
function ownYardStanding({ yards, yardId, fort } = {}) {
  if (!yardId) return false;
  const mapped = yards && typeof yards === "object";
  if (mapped && ownerOf(yards, yardId) !== OWNER.player) return false;
  // A yard the enemy holds is not under attack, she is taken. A yard with no fort has nothing to
  // hit: her own home port is never anybody's target while nobody fires at it.
  if (!fort) return false;
  if (fortHeldByEnemy(fort) || portClosed(fort)) return false;
  return true;
}

/**
 * Whether one yard is, right now, a yard of the player's under enemy fire.
 *
 * `firing` is the fact the sea already knows and this rule cannot derive: an enemy's shot landed
 * on that yard this frame.
 */
export function yardUnderAttack({ yards, yardId, fort, firing } = {}) {
  if (firing !== true) return false;
  return ownYardStanding({ yards, yardId, fort });
}

/** The announced siege as it was stored: a yard id, or nothing. Broken reads as nothing. */
function announcedOf(value) {
  return typeof value === "string" && value !== "" ? value : null;
}

/**
 * The once-per-siege latch, as a transition.
 *
 * `announced` is the yard id whose siege was already announced (or null). `context` is what the
 * rule reads — `yards`, `yardId`, `fort` — plus two facts about this frame:
 *
 * - `siege`: something hostile is assaulting her (in the fight, aiming at her). While this is
 *   false the latch drops, so a siege that ends and a yard that changes hands both leave the next
 *   siege free to be announced again.
 * - `firing`: an enemy's shot landed on her this frame. This is what is announced, once.
 *
 * The answer is `{ yardId, warned }`: `yardId` is the yard to announce THIS frame (or null), and
 * `warned` is the latch the sea keeps for the next one.
 */
export function siegeWarning(announced, context = {}) {
  const warned = announcedOf(announced);
  const { yardId, siege } = context;
  // The siege is over: nothing assaults her any more, or she is not the player's to defend.
  if (siege !== true || !ownYardStanding(context)) return { yardId: null, warned: null };
  // Between two broadsides: the siege stands, and it has already been said.
  if (!yardUnderAttack(context)) return { yardId: null, warned };
  if (warned === yardId) return { yardId: null, warned };
  return { yardId, warned: yardId };
}
