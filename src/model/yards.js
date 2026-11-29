/**
 * S216: the map's shipyards, each with an owner and a garrison.
 *
 * The conquest mode needs what the game only had once: a fort per shipyard. Until now
 * `state.fortCombat` was ONE fort — the home port's — and everything about taking a port was
 * written against that single object.
 *
 * This module owns the record, and nothing else: which yards the map has, who holds each one,
 * and the fort that defends it. The screens keep working with one "active" fort, resolved from
 * here, so the fifty call sites that already read a fort keep reading one.
 *
 * Pure and storage-free: same record in, same answers out.
 */

import { SHIPYARDS, shipyardById } from "../data/naval-data.js";
import { createFortCombatant, fortCaptured, fortDestroyed, fortHeldByEnemy, fortRecovered } from "./fort.js";

/** The owner a yard has when nobody took it: the enemy holds everything but the player's port. */
export const OWNER = { player: "player", enemy: "enemy", neutral: "neutral" };

/** The yards a map holds: the first `count` of the catalogue, in order. */
export function yardsOfMap(count = 3) {
  const wanted = Math.max(1, Math.floor(Number(count) || 3));
  return SHIPYARDS.slice(0, Math.min(wanted, SHIPYARDS.length)).map((yard) => yard.id);
}

/**
 * A fresh record for a map of `count` yards: the first one is the player's, the rest the
 * enemy's. `forts` starts empty — a fort is built when the yard is first needed, so a record
 * written before this rule still opens.
 */
export function createYards(count = 3, { neutralEvery = 0 } = {}) {
  const ids = yardsOfMap(count);
  return {
    owners: Object.fromEntries(ids.map((yardId, index) => [yardId, startingOwnerOf(index, neutralEvery)])),
    forts: {},
  };
}

/**
 * Who holds the yard at position `index` on a fresh map (S221).
 *
 * The player's port is the first. After it the map alternates: every `neutralEvery`-th yard is
 * neutral, the rest are the enemy's. The player asked for a map of "astilleros enemigos o
 * neutrales" (verbatim), and this is the cheapest reading that keeps both: a neutral yard is a
 * port that does not want a fight, so it costs less to take than an enemy one — which gives the
 * map two rhythms instead of a row of identical sieges.
 *
 * A map of two yards gets one enemy; a map of three gets one enemy and one neutral, so every
 * map the catalogue allows has both kinds.
 */
function startingOwnerOf(index, neutralEvery) {
  if (index === 0) return OWNER.player;
  // S225-A: the player's decision (verbatim): "por defecto solo esta el astillero mio y los demas
  // son enemigos". The map no longer sows a neutral yard: everything that is not hers is the
  // enemy's. `neutralEvery` stays as a parameter so a future mode can ask for one, and passing 0
  // turns it off — which is what the default does.
  const every = Math.floor(Number(neutralEvery));
  if (!Number.isFinite(every) || every < 2) return OWNER.enemy;
  return index % every === 0 ? OWNER.neutral : OWNER.enemy;
}

/** The owner of one yard, or null when the yard is not on this map. */
export function ownerOf(yards, yardId) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  const owner = owners[yardId];
  return owner === OWNER.player || owner === OWNER.enemy || owner === OWNER.neutral ? owner : null;
}

/** The yards the player owns, in map order. */
export function playerYards(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).filter((yardId) => owners[yardId] === OWNER.player);
}

/** The yards somebody else holds. */
export function enemyYards(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).filter((yardId) => owners[yardId] !== OWNER.player);
}

/**
 * Whether the map is won: every yard on it is the player's. An empty record is not a victory,
 * it is a save this rule has not seeded yet.
 */
export function mapWon(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  const ids = Object.keys(owners);
  if (ids.length === 0) return false;
  return ids.every((yardId) => owners[yardId] === OWNER.player);
}

/**
 * The fort of one yard, built on first use (S216).
 *
 * A yard the player owns has no garrison to break: her fort is the player's own and reads as
 * recovered. A yard held by somebody else gets a real fort, which is what there is to batter.
 * The record is returned unchanged when the fort already exists, so a damaged one is never
 * healed by asking for it again.
 */
export function fortOf(yards, yardId, { victories = 0 } = {}) {
  if (!shipyardById(yardId)) return null;
  const forts = yards?.forts && typeof yards.forts === "object" ? yards.forts : {};
  const existing = forts[yardId];
  if (existing && typeof existing === "object") return existing;
  const owner = ownerOf(yards, yardId);
  // S227: a port the player TOOK keeps her battered fort, and it is hers to repair. A port she
  // started with has none: there was nothing to batter.
  if (owner === OWNER.player) return existing ?? null;
  if (owner === null) return null;
  // S221: a neutral yard keeps a thinner garrison — it is a port that would rather trade than
  // fight, and taking it should cost less than breaking an enemy one.
  const toughness = owner === OWNER.neutral ? NEUTRAL_TOUGHNESS : 1;
  return createFortCombatant({ victories, toughness });
}

/** How much weaker a neutral garrison is than an enemy one (S221). */
export const NEUTRAL_TOUGHNESS = 0.55;

/** Whether a yard would rather be taken than fought (S221). */
export function yardIsNeutral(yards, yardId) {
  return ownerOf(yards, yardId) === OWNER.neutral;
}

/** The same record with a fort written for one yard. Returns the record untouched if nothing changes. */
export function withFort(yards, yardId, fort) {
  if (!shipyardById(yardId)) return yards;
  const base = yards && typeof yards === "object" ? yards : createYards();
  const forts = base.forts && typeof base.forts === "object" ? base.forts : {};
  return { ...base, forts: { ...forts, [yardId]: fort } };
}

/**
 * Hand one yard to the player (S215-A): the map record, and her fort becomes nobody's to break.
 * A yard already hers comes back unchanged, so this is safe to call on every tick.
 */
export function conquerYard(yards, yardId) {
  if (!shipyardById(yardId)) return yards;
  const base = yards && typeof yards === "object" ? yards : createYards();
  const owners = base.owners && typeof base.owners === "object" ? base.owners : {};
  if (owners[yardId] === OWNER.player) return base;
  const forts = base.forts && typeof base.forts === "object" ? base.forts : {};
  const fort = forts[yardId] ?? null;
  // S227: the yard is taken BROKEN. The player's decision (verbatim): "cuando se rinde, y
  // entramos, nosotros tenemos que repararlo y comprar cañones". The fort she battered survives
  // as hers, with the hull and the guns the fight left her: repairing it and arming it is her
  // bill. Dropping the record — what this used to do — handed her a port as good as new, and
  // made taking one free.
  const taken = fort ? { ...fort, status: "fighting", occupation: undefined } : null;
  return {
    ...base,
    owners: { ...owners, [yardId]: OWNER.player },
    forts: taken ? { ...forts, [yardId]: taken } : forts,
  };
}

/** The fort of a yard the player owns, which is the one she has to put back in order (S227). */
export function playerFortOf(yards, yardId) {
  if (ownerOf(yards, yardId) !== OWNER.player) return null;
  const forts = yards?.forts && typeof yards.forts === "object" ? yards.forts : {};
  const fort = forts[yardId];
  return fort && typeof fort === "object" ? fort : null;
}

/**
 * Take one yard back to the enemy (S215-C). The player's decision (verbatim): "2->son
 * atacables, se pueden recuperar". The fort is dropped so the yard is defended again from a
 * whole garrison: a retaken port that came back half-ruined would be retaken for free.
 */
export function loseYard(yards, yardId) {
  if (!shipyardById(yardId)) return yards;
  const base = yards && typeof yards === "object" ? yards : createYards();
  const owners = base.owners && typeof base.owners === "object" ? base.owners : {};
  if (owners[yardId] === OWNER.enemy) return base;
  const forts = base.forts && typeof base.forts === "object" ? base.forts : {};
  const { [yardId]: _lost, ...rest } = forts;
  return { ...base, owners: { ...owners, [yardId]: OWNER.enemy }, forts: rest };
}

/**
 * Whether a fort of this record has just fallen, and the yard it defends.
 *
 * A fort that struck or was destroyed is the moment the yard changes hands: this answers which
 * yard, or null. It reads the fort's own status, so a yard whose garrison is still fighting
 * answers nothing.
 */
export function fallenYard(yards) {
  const forts = yards?.forts && typeof yards.forts === "object" ? yards.forts : {};
  for (const [yardId, fort] of Object.entries(forts)) {
    if (!fort) continue;
    if (ownerOf(yards, yardId) === OWNER.player) continue;
    if (fortCaptured(fort) || fortDestroyed(fort)) return yardId;
  }
  return null;
}

/** How many yards of the map are the player's, out of how many the map holds. */
export function mapProgress(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  const total = Object.keys(owners).length;
  return { done: playerYards(yards).length, target: total };
}

/** Whether a yard can be used as a port: repairs, purchases and sailing out (S215-A). */
export function yardIsUsable(yards, yardId) {
  return ownerOf(yards, yardId) === OWNER.player;
}
