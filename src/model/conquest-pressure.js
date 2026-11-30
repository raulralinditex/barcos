/**
 * S218: the enemy takes a conquered yard back.
 *
 * The player's decision (verbatim): "2->son atacables, se pueden recuperar". A conquered port is
 * not a trophy on a shelf: the enemy tries to retake it, and while one is theirs again the map is
 * not won. That is what makes the map a fight instead of a checklist.
 *
 * The rule is a die rolled on the world's own clock, not a scripted event, so it is testable with
 * a seed and a time and nothing else. It is deliberately slow: a yard that changed hands every
 * minute would make the map unreadable, and the player would never see a conquest settle.
 *
 * Pure and storage-free: same seed, same time, same answer.
 */

import { OWNER, enemyYards, loseYard, ownerOf } from "./yards.js";

export const PRESSURE = {
  /** Seconds of world time between two attempts, per yard held by the player. */
  everyS: 240,
  /** How likely one attempt is to succeed, 0..1. */
  chance: 0.18,
};

/** A deterministic 0..1 from three numbers, so the same tick always rolls the same die. */
function roll(seed, timeS, yardIndex) {
  let t = (Math.floor(seed) ^ Math.floor(timeS * 1000) ^ (yardIndex * 2654435761)) >>> 0;
  t += 0x6d2b79f5;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * The map after the enemy's attempt at `timeS`, and the yard it took back, or null.
 *
 * Only a yard the PLAYER holds can be taken back: one that is already the enemy's has nothing to
 * retake. The first yard of the map is never taken — that is her home port, and losing it would
 * end the game on a die roll.
 */
export function enemyPressure(world, { chance = PRESSURE.chance, everyS = PRESSURE.everyS } = {}) {
  const yards = world?.yards;
  if (!yards) return { yards, taken: null };
  const timeS = Number(world?.timeS);
  if (!Number.isFinite(timeS) || timeS <= 0) return { yards, taken: null };
  const step = Math.max(1, Math.floor(Number(everyS) || PRESSURE.everyS));
  // One attempt per window of time, so a fast-forward does not roll a hundred dice a second.
  if (Math.floor(timeS) % step !== 0) return { yards, taken: null };
  const mine = Object.keys(yards.owners ?? {}).filter(
    (yardId, index) => index > 0 && ownerOf(yards, yardId) === OWNER.player,
  );
  if (mine.length === 0) return { yards, taken: null };
  for (const [index, yardId] of mine.entries()) {
    if (roll(world?.seed ?? 0, timeS, index) < Math.max(0, Math.min(1, Number(chance) || 0))) {
      return { yards: loseYard(yards, yardId), taken: yardId };
    }
  }
  return { yards, taken: null };
}

/** Whether the map still has a yard the player could lose: her home port is never one. */
export function hasContestedYards(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).slice(1).some((yardId) => owners[yardId] === OWNER.player);
}

export { enemyYards };
