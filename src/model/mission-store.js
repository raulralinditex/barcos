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

import { COMMERCE } from "./commerce.js";
import { normaliseFishingMission, startFishingMission } from "./fishing-mission.js";
import { cancelMission, normaliseMission, planTrade, startMission } from "./trade-mission.js";

/**
 * S447: what kind of mission a record is, or null when it is not a mission at all.
 *
 * A trade mission written before this rule carries no `kind` — it was the only kind there was — so a
 * record with no `kind` that the trade normaliser accepts IS a trade mission. Answering anything else
 * would have turned every voyage in progress into a captain with no orders.
 */
export function missionKindOf(record) {
  if (normaliseFishingMission(record)) return "fishing";
  if (normaliseMission(record)) return "trade";
  return null;
}

/**
 * S447: the one normaliser that accepts BOTH kinds of mission.
 *
 * Every surface that asks "has this captain a mission?" — the Comercio tab's two lists, the quay's
 * mooring rule, the save's repair, the two keys — has to answer for either kind, or a fishing mission
 * would be invisible to all of them and a captain could be given a second one.
 */
export function normaliseAnyMission(record) {
  return normaliseFishingMission(record) ?? normaliseMission(record);
}

/**
 * S444: the budget a mission started with one key carries, read live from the settings.
 *
 * The setting is the only number: a broken or missing value falls back to the shipped one instead of
 * handing `startMission` a NaN, which is the same rule every settings field follows (S33).
 */
export function missionBudgetGold() {
  const value = Number(COMMERCE.missionBudget);
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : 5000;
}

/** What one of the two mission keys decided (S444, S445, S447). */
export const MISSION_KEY = {
  /** No mission in force: the key creates one. */
  create: "create",
  /** A trade mission in force: `m` resumes what the player parked (S396). */
  resume: "resume",
  /** A fishing mission in force: `p` stops the manual fishing (S440). */
  toggleFishing: "toggle-fishing",
  /** Nothing is created, and the screen says why. */
  refuse: "refuse",
  reason: {
    /** S447: she already has a mission of the other kind. */
    busy: "busy",
    /** S444: the purse cannot cover the configured budget. */
    noBudget: "no-budget",
    /** S444: the model found no route worth sailing (S390). */
    noRoute: "no-route",
  },
};

/**
 * What `m` or `p` does, given the captain's mission in force and the world's own answers (S444-S447).
 *
 * The two keys are ONE rule with two payloads, because the decision they make is identical and the
 * spec states it twice in the same words: no mission in force means CREATE, a mission in force means
 * "do what you did before", and a mission of the OTHER kind means refuse (S447: one captain, one
 * mission — two orders fight each other).
 *
 * `mission` is the captain's record, whatever shape it was saved in; `ground` is `canFish`'s answer for
 * the `p` key; `yards`/`markets`/`world` are the sea's, so the route is the model's own (S390).
 */
export function missionKeyPlan({ key, mission = null, gold = 0, yards = null, markets = null, world = null, ground = null } = {}) {
  const kind = missionKindOf(mission);
  if (key === "m") {
    if (kind === "fishing") return { action: MISSION_KEY.refuse, reason: MISSION_KEY.reason.busy, kind };
    if (kind === "trade") return { action: MISSION_KEY.resume, kind, mission };
    const budget = missionBudgetGold();
    if (Math.floor(Number(gold) || 0) < budget) {
      return { action: MISSION_KEY.refuse, reason: MISSION_KEY.reason.noBudget, kind: null, budget };
    }
    const plan = planTrade({ yards, markets, budget, allowedYards: [], world });
    if (!plan) return { action: MISSION_KEY.refuse, reason: MISSION_KEY.reason.noRoute, kind: null, budget };
    // S451: a mission started with the key marks no yard, which means every tradeable one.
    const started = startMission({ gold, budget, allowedYards: [] });
    if (!started) return { action: MISSION_KEY.refuse, reason: MISSION_KEY.reason.noBudget, kind: null, budget };
    return { action: MISSION_KEY.create, kind: "trade", budget, plan, started };
  }
  if (key === "p") {
    if (kind === "trade") return { action: MISSION_KEY.refuse, reason: MISSION_KEY.reason.busy, kind };
    if (kind === "fishing") return { action: MISSION_KEY.toggleFishing, kind, mission };
    // S445: only a hull that fits the shoal is given the mission, and the refusal is the model's code.
    if (!ground || ground.ok !== true) {
      return { action: MISSION_KEY.refuse, reason: ground?.reason ?? "no-place", kind: null };
    }
    return { action: MISSION_KEY.create, kind: "fishing", mission: startFishingMission({ ground }) };
  }
  return { action: MISSION_KEY.refuse, reason: "no-key", kind };
}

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
    const clean = normaliseAnyMission(mission);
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
    if (normaliseAnyMission(mission) === null) continue;
    // S446: a fishing mission owns no purse — her catch is cargo — so `cancelFishingMission` answers
    // zero and this sum needs no second rule for her.
    gold += cancelMission(mission).gold;
  }
  return { missions: {}, gold };
}
