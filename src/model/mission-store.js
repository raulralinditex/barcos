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

import { normaliseMission } from "./trade-mission.js";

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
