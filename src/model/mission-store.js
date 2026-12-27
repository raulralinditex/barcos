/**
 * S395: the trade missions a sea carries, one per captain.
 *
 * A mission belongs to the squadron that was given her (S387), so the captain's id is the key:
 * the captain is the only hull of a squadron whose id the fleet keeps across a reload, and an
 * escort that changes captain takes no mission with her.
 *
 * The store is a plain object so the sea save can carry it as one field, and a save written
 * before this rule has none — which opens with every squadron free, exactly as it did.
 */

import { cancelMission, normaliseMission } from "./trade-mission.js";

/** The mission of one captain, or null when she has none. */
export function missionOf(store, captainId) {
  if (!store || typeof store !== "object" || typeof captainId !== "string") return null;
  const mission = store[captainId];
  return mission && typeof mission === "object" ? mission : null;
}

/** The same store with one captain's mission set, or cleared when the mission is null (S388). */
export function withMission(store, captainId, mission) {
  const base = store && typeof store === "object" && !Array.isArray(store) ? store : {};
  if (typeof captainId !== "string" || !captainId) return { ...base };
  if (!mission) {
    const { [captainId]: _dropped, ...rest } = base;
    return rest;
  }
  return { ...base, [captainId]: mission };
}

/** The store as the sea save writes it: a plain object of missions by captain. */
export function serializeMissions(store) {
  const base = store && typeof store === "object" && !Array.isArray(store) ? store : {};
  const out = {};
  for (const [captainId, mission] of Object.entries(base)) {
    if (typeof captainId !== "string" || !captainId) continue;
    if (!mission || typeof mission !== "object") continue;
    out[captainId] = mission;
  }
  return out;
}

/**
 * A saved store, repaired (S395). Every mission is put through `normaliseMission`, and the ones
 * that cannot be trusted are dropped whole instead of being half-restored into a purse that
 * never existed.
 */
export function normaliseMissions(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return {};
  const out = {};
  for (const [captainId, mission] of Object.entries(record)) {
    if (typeof captainId !== "string" || !captainId) continue;
    const clean = normaliseMission(mission);
    if (clean) out[captainId] = clean;
  }
  return out;
}

/**
 * What a voyage hands over to the next one (S417): no mission, and the money back.
 *
 * The player reported it (verbatim): "cuando se consigue hundir todos los enemigos y se vuelve al
 * astillero, cambiando el mapa, todas las capitanas con misiones se cancelan y devuelven el dinero".
 * Winning a level builds the next sea and writes the whole record, missions included (S395), and
 * nothing on that path cleared them: the finished voyage's missions landed in the record of the
 * level just born, so the player found missions for captains of a voyage that no longer existed.
 *
 * The player chose what should happen instead (verbatim of the option): "Terminan y devuelven
 * dinero". A mission belongs to the VOYAGE that was given it, so a voyage that ends closes them, and
 * the budget goes back to the common purse exactly as a cancellation does (S388) — the player does
 * not lose the money, she just has to give the mission again on the new map.
 *
 * A function and not an inline block because the rule needs a name and a test: "what happens to the
 * missions when the level changes" is a question about ownership, and the answer has two halves.
 */
export function missionsForNextVoyage(store) {
  const base = store && typeof store === "object" && !Array.isArray(store) ? store : {};
  let gold = 0;
  for (const captainId of Object.keys(base)) {
    const mission = missionOf(base, captainId);
    // A record that cannot be read is not a mission, and it has nothing to give back.
    if (normaliseMission(mission) === null) continue;
    gold += cancelMission(mission).gold;
  }
  return { missions: {}, gold };
}
