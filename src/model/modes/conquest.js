/**
 * S214: "conquista", a mode about the map instead of the level.
 *
 * The player asked for it (verbatim): "vamos a crear otro modo de juego, conqusta, yo parto con
 * un astillero y existen otros astilleros enemigos o neutrales, tengo que conquistarlos todos
 * para vencer la partida". Her decisions (verbatim): "B, 1-> tres en total por defecto, pero
 * configurable, 2->son atacables, se pueden recuperar".
 *
 * A mode answers five questions and owns no state (see `./index.js`). This one keeps its own
 * answer to all of them: the map is the goal, so the sea holds no quota and no level.
 *
 * The ownership itself is NOT here: it is a fact about the world (`world.yards`), so the screen,
 * the save and the rules all read the same record. This file only says what the mode does with
 * it — how many hostiles the water carries, what a fresh sea opens with, when the player has
 * won, and how far along she is.
 */

import { SHIPYARDS } from "../../data/naval-data.js";
import { normaliseLevel } from "../levels.js";

/** The owners a yard can have. Kept here so the mode does not import the map record. */
const PLAYER = "player";
const ENEMY = "enemy";
const NEUTRAL = "neutral";

export const id = "conquista";
export const labelKey = "mode.conquest.name";
export const descriptionKey = "mode.conquest.description";

/** The mode's own settings, read by the seed and by the screen. */
export const CONQUEST = {
  /**
   * How many shipyards the map holds (S214-C). The player's decision (verbatim): "1-> tres en
   * total por defecto, pero configurable". Three is the shipped default because the catalogue
   * already has three; a bigger map takes the first N of them.
   *
   * S220: this is the editable block, the same shape every other tuning constant has, so the
   * settings screen can move it without the mode knowing about screens.
   *
   * S251: six. The player asked for it (verbatim): "en modo conquista, vamos a poner 6 astilleros,
   * uno el mio, dos neutrales para poder comerciar y reparar, pero nada mas, y tres enemigos".
   */
  yards: 6,
  /**
   * S251: how many of those are neutral ports — places to trade and repair that nobody has to
   * fight for. The player's decision (verbatim): "dos neutrales para poder comerciar y reparar,
   * pero nada mas".
   */
  neutralYards: 2,
  /**
   * How many of those the player starts owning. One: she begins with her own port, and the rest
   * of the map is somebody else's business (S214-B).
   */
  startingYards: 1,
  /** Hostiles a zone of water carries. The map is the goal, not the fight, so this stays low. */
  enemiesPerZone: 3,
  /**
   * S222-B: how many sails one enemy shipyard keeps in her water, and how long she takes to
   * replace a lost one. Both are settings; these are the shipped values, and they live here so
   * the mode never needs the garrison module to answer with a default.
   */
  garrisonShips: 3,
  garrisonDelayS: 90,
  /** S224-C: how many loose sails a conquest sea carries. */
  corsairs: 4,
  /**
   * S297-A/B/C: what every level past the first adds to the map — one enemy shipyard, one sail per
   * enemy yard and one loose sail. Zero is a legal value: with all three at zero the difficulty is
   * switched off and every level is the first one (S297-D).
   */
  levelYards: 1,
  levelShips: 1,
  levelCorsairs: 1,
};

/** A whole number at least `floor`, or the fallback when the value is not a number at all. */
function whole(value, fallback, floor = 0) {
  const numeric = typeof value === "number" ? value : Number(value);
  if (value === null || value === undefined || typeof value === "boolean" || !Number.isFinite(numeric)) {
    return fallback;
  }
  return Math.max(floor, Math.floor(numeric));
}

/**
 * The settings a plan is read from: what the caller passed, or the mode's own defaults (S220).
 *
 * The plan is pure, so it never reads the live block on her own: `seed` and the garrison pass it in,
 * which is what keeps one answer for a level and no hidden state behind a pure function.
 */
function planSettings(settings) {
  if (settings && typeof settings === "object") return settings;
  return CONQUEST;
}

/**
 * The difficulty of one conquest level, as one pure answer (S296-B): how many shipyards the map
 * holds, how many of them are neutral, how many sails each enemy yard keeps in her water and how
 * many loose sails the sea carries.
 *
 * The player asked for it (verbatim): "esa dificultad sera configurable en incremento de astilleros
 * enemigos, incremento de buques enemigos por astilleros y incremento de barcos independientes". So
 * every level past the first adds `levelYards`, `levelShips` and `levelCorsairs` (S297-A/B/C), and
 * with the three at zero the climb is off (S297-D).
 *
 * The map stops at the catalogue (S298-B): a level cannot hold a shipyard that does not exist, so
 * `yards` is capped by `SHIPYARDS.length` — six today, twelve when the catalogue grows. The sails
 * per yard and the loose sails have no such ceiling and keep climbing.
 */
export function conquestPlan(level = 1, settings = null) {
  const base = planSettings(settings);
  const steps = normaliseLevel(level) - 1;
  const baseYards = whole(base?.yards, CONQUEST.yards, 1);
  const perLevelYards = whole(base?.levelYards, CONQUEST.levelYards, 0);
  const yards = Math.min(SHIPYARDS.length, Math.max(1, baseYards + steps * perLevelYards));
  // S251: the player's own port first, the neutral ports right after it, the enemy's the rest. The
  // neutral ports do not grow with the level: every new yard the level adds is the enemy's.
  const neutralYards = Math.min(whole(base?.neutralYards, CONQUEST.neutralYards, 0), Math.max(0, yards - 1));
  const enemyYards = Math.max(0, yards - 1 - neutralYards);
  const baseShips = whole(base?.ships ?? base?.garrisonShips, CONQUEST.garrisonShips, 0);
  const perLevelShips = whole(base?.levelShips, CONQUEST.levelShips, 0);
  const baseCorsairs = whole(base?.corsairs, CONQUEST.corsairs, 0);
  const perLevelCorsairs = whole(base?.levelCorsairs, CONQUEST.levelCorsairs, 0);
  return {
    yards,
    neutralYards,
    enemyYards,
    shipsPerYard: Math.max(0, baseShips + steps * perLevelShips),
    corsairs: Math.max(0, baseCorsairs + steps * perLevelCorsairs),
  };
}

/** Whether a record is a plan and not a settings block: a plan says how many yards are the enemy's. */
function isPlan(value) {
  return Boolean(value) && typeof value === "object" && Number.isFinite(Number(value.enemyYards));
}

/**
 * The shipyards this mode's map uses, in catalogue order: the first `yards` of them.
 *
 * S296-B: an explicit number (or an explicit block) is the answer, so a plan the caller computed
 * reaches the map. Only a caller that names nothing reads the live settings block — the defect this
 * replaces was the live block winning over the argument, which made a plan have no effect at all.
 */
export function mapYards(settings = null) {
  const explicit = typeof settings === "number"
    ? settings
    : settings && typeof settings === "object"
      ? settings.yards
      : null;
  const count = explicit === null || explicit === undefined
    ? whole(settingsBlock("conquest")?.yards, CONQUEST.yards, 1)
    : whole(explicit, CONQUEST.yards, 1);
  return SHIPYARDS.slice(0, Math.min(count, SHIPYARDS.length)).map((yard) => yard.id);
}

/**
 * The editable block for a group, or null (S220).
 *
 * `settings.js` cannot be imported at the top of this file without a cycle, so the screen hands
 * it over once at boot. Until then the mode answers with its own defaults, which are the same
 * numbers.
 */
let blockLookup = null;

/** Hand the mode the way to read a live settings block. Called once, by the screen. */
export function bindSettingsBlocks(lookup) {
  blockLookup = typeof lookup === "function" ? lookup : null;
}

function settingsBlock(group) {
  if (!blockLookup) return null;
  try {
    return blockLookup(group) ?? null;
  } catch {
    return null;
  }
}

/**
 * The ownership record a fresh conquest opens with: the first yard is the player's, the rest
 * are held by the enemy. Pure, so the seed and a test ask the same question.
 */
export function startingOwnership(plan = null) {
  // S296-B: a plan is the answer; a settings block (or nothing) is read as level 1 with those
  // settings, which is what every caller written before levels existed passes.
  const resolved = isPlan(plan) ? plan : conquestPlan(1, plan);
  const ids = mapYards(resolved.yards);
  const mine = Math.max(1, Math.floor(Number(CONQUEST.startingYards) || 1));
  // The same shape the map record owns (`yards.js`): who holds each yard, and the forts that
  // defend them. The first version wrote a flat `{id: owner}` and every rule that reads the map
  // answered nothing.
  // S225-A said every yard past hers is the enemy's, with no neutral among them. S251 puts the
  // neutral ports back, because they are the only place the player can trade and repair without
  // owning a yard there: the player asked for them by name (verbatim): "dos neutrales para poder
  // comerciar y reparar, pero nada mas". They sit right after hers, so the enemy's yards are the
  // outer ones — the far water is the fight, the near water is the market.
  const neutral = Math.max(0, Math.floor(Number(resolved.neutralYards) || 0));
  const owners = Object.fromEntries(
    ids.map((yardId, index) => {
      if (index < mine) return [yardId, PLAYER];
      if (index < mine + neutral) return [yardId, NEUTRAL];
      return [yardId, ENEMY];
    }),
  );
  return {
    owners,
    // S358: the map remembers whose each place was when she was drawn, so a yard the player takes
    // keeps selling the country it sold as the enemy's. A frozen copy, never written again.
    founding: { ...owners },
    forts: {},
  };
}

/** The yards the player owns, in map order. */
export function ownedByPlayer(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).filter((yardId) => owners[yardId] === PLAYER);
}

/** The yards still held by somebody else. */
export function heldByEnemy(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).filter((yardId) => owners[yardId] !== PLAYER);
}

/**
 * Whether the player has won the map (S215-B): no yard is the enemy's any more.
 *
 * S277: a neutral port is not an objective, and this rule used to demand every yard. S253 had
 * already fixed `progress` for exactly that reason — "with two neutral ports the player can never
 * win, because a neutral is never hers" — and left this one behind, so the two answers disagreed:
 * the HUD read 4 of 4 while the victory stayed false. The player reported the consequence with the
 * map cleared (verbatim): "he acabado con todos los astilleros y barcos enemigos, pero la partida
 * no acaba".
 *
 * So the map is hers when the ENEMY holds nothing: a neutral port she never attacked is not a
 * loose end, and an enemy yard she left standing is not a victory.
 *
 * An empty record is still not a victory — it is a save the mode has not seeded yet.
 */
export function conquestWon(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  const ids = Object.keys(owners);
  if (ids.length === 0) return false;
  return ids.every((yardId) => owners[yardId] !== ENEMY);
}

/**
 * How many enemy sails of a world are still under way (S260-B).
 *
 * A sail the player has not engaged carries no live combat yet — the sea builds it on the first
 * volley — so she counts as afloat too. Reading "no combat" as "not fighting, so not there" would
 * have called a victory with the enemy fleet untouched.
 *
 * Only the water is read: a wreck and a treasure are the sea's, not the enemy's, and a hull that
 * struck her colours or went to the bottom is already out of the fight.
 */
export function sailsAfloat(world) {
  const encounters = Array.isArray(world?.encounters) ? world.encounters : [];
  return encounters.filter((encounter) => {
    if (!encounter || typeof encounter !== "object") return false;
    if (encounter.type !== "enemy") return false;
    const status = encounter.combat?.status;
    return status !== "sunk" && status !== "surrendered";
  }).length;
}

/**
 * Whether the conquest is won (S260): no enemy shipyard, and no enemy sail afloat.
 *
 * The player asked for the screen (verbatim): "en modo conquista cuando acabas con todos los
 * astilleros enemigos y barcos enemigos, falta una pantalla de victoria", and chose the two halves
 * together (verbatim): "Al tomar el último astillero y hundir la última vela". Each half alone is
 * not a victory: a map with no enemy yard but her sails still hunting is not won, and a clean
 * water with one yard still hers is not either.
 *
 * A record with no map is not a victory, which is the same answer `conquestWon` gives: it is a save
 * this rule has not seeded yet.
 */
export function conquestDecided(world) {
  if (!conquestWon(world?.yards)) return false;
  return sailsAfloat(world) === 0;
}

/** How many hostiles one zone of water holds in this mode, with no yard to ask (S222). */
export function enemiesPerZoneCap() {
  return Math.max(1, Math.floor(Number(CONQUEST.enemiesPerZone) || 3));
}

/**
 * What one zone holds, answered by the shipyards that own her water (S222).
 *
 * This is the mode's own rule, so `updateWorld` does not learn anything about garrisons: it asks
 * the mode, and the mode asks the map. A zone with no enemy yard answers zero, which is what
 * makes a conquered port worth taking — her water empties and stays empty.
 *
 * `sinceLast` is the zone's clock, kept by the world; the mode only says whether that clock has
 * run long enough.
 */
export function zoneGarrisonOf(world, zoneId, { afloat = 0, sinceLast = 0 } = {}) {
  // S222: the garrison module is imported HERE, not at the top. `modes/index.js` imports this
  // file, and a top-level import would make the two wait for each other: the garrison pulls the
  // map record, which pulls the fort rules, and the registry would be half-built by then.
  const module = garrisonModule();
  // Without the module — a test that only imported the mode, or a screen that has not booted —
  // the answer is the flat cap: a zone of the mode's own size, which is what the mode did before
  // the garrisons existed. It never throws and never invents a producer.
  if (!module) {
    const settings = garrisonSettings(world);
    const cap = Math.max(0, Math.floor(Number(settings.ships) || 0));
    const room = Math.max(0, cap - Math.max(0, Math.floor(Number(afloat) || 0)));
    return { cap, room, maySpawn: room > 0 && Number(sinceLast) >= settings.delayS, producers: [] };
  }
  return module.zoneGarrison(world?.yards, zoneId, {
    afloat,
    sinceLast,
    settings: garrisonSettings(world),
  });
}

/**
 * The zones a fresh conquest sea fills on her first frame (S258).
 *
 * The player reported it (verbatim): "al principio de la partida habra 9 barcos distribuidos por
 * sus zonas". The sea seeded only the water the captain stood in, so the two far enemy yards held
 * nobody. The mode answers with every zone that has a producer, and the world fills them all.
 */
export function garrisonZones(world) {
  const module = garrisonModule();
  if (!module || typeof module.zonesWithProducers !== "function") return [];
  return module.zonesWithProducers(world?.yards);
}

/** The garrison module, loaded once and remembered. */
let garrisonCache = null;
function garrisonModule() {
  return garrisonCache;
}

/** Hand the mode the garrison module once it is ready. Called by the screen and by the tests. */
export function bindGarrison(module) {
  garrisonCache = module && typeof module.zoneGarrison === "function" ? module : null;
}

// The module connects itself as soon as it is available, so no caller has to remember.
import("../garrison.js").then((module) => bindGarrison(module)).catch(() => {});

/**
 * The garrison settings in force, read from the live block the screen writes (S222-B/C).
 *
 * S297-B: how many sails a yard keeps is the level's, not the flat setting: a level past the first
 * adds `levelShips` per enemy yard. The delay is not a difficulty number and does not grow.
 */
function garrisonSettings(world = null) {
  const live = settingsBlock("conquest") ?? {};
  const plan = conquestPlan(world?.conquestLevel, live);
  return {
    ships: plan.shipsPerYard,
    delayS: Number.isFinite(Number(live.delayS)) ? Number(live.delayS) : CONQUEST.garrisonDelayS,
  };
}

/** A fresh enemy carries nothing of a level: the map is the goal. */
export function stamp() {
  return { level: 1 };
}

/**
 * What a fresh conquest sea opens with: the map's ownership.
 *
 * It does NOT seed the sails: `world.js` owns that (and importing it from here would make the
 * two modules depend on each other). The mode only says what is its own, which is who owns the
 * map, and the world keeps its own quota.
 */
export function seed(world) {
  const base = world && typeof world === "object" ? world : {};
  // S296-A: the level rides with the world, and a save written before it existed opens at level 1.
  const level = normaliseLevel(base.conquestLevel);
  const plan = conquestPlan(level, settingsBlock("conquest"));
  // The mode is stamped on the world by `createWorld` before this runs, and a seed that
  // replaced the record would erase it: the world would come back as the shipped mode.
  return {
    ...base,
    mode: base.mode ?? id,
    conquestLevel: level,
    yards: startingOwnership(plan),
    // S224: the loose sails are seeded once, with the map. They are not replaced afterwards, so
    // this is the only moment they appear.
    corsairs: corsairsToSeed(level),
  };
}

/** How many corsairs a fresh conquest seeds, from the plan of her level (S224-C/S297-C). */
function corsairsToSeed(level = 1) {
  return conquestPlan(level, settingsBlock("conquest")).corsairs;
}

/**
 * Whether the last yard has just changed hands (S215-B).
 *
 * `advance` follows the mode interface: it returns the NEXT world, or null to stay. A conquest
 * does not seed a new map when it is won — the map is the goal, not a stage — so there is never
 * a next world to return: the victory is a question the screen asks with `conquestWon`. The
 * first version of this returned the boolean, which `updateWorld` read as "the next world" and
 * handed back `true`, wiping the sea.
 */
export function advance() {
  return null;
}

/** How far into the map the player is: the yards she owns out of the ones the map holds. */
export function progress(world) {
  const owners = world?.yards?.owners && typeof world.yards.owners === "object" ? world.yards.owners : {};
  // S253: a neutral port is not an objective. Counting every yard on the map as the target made the
  // conquest read as six to take when only the enemy's three are — and with two neutral ports the
  // player can never win, because a neutral is never hers.
  const ids = Object.keys(owners);
  const total = ids.filter((yardId) => owners[yardId] !== NEUTRAL).length;
  const mine = ids.filter((yardId) => owners[yardId] === PLAYER).length;
  return { level: mine, done: mine, target: total };
}

/** The conquest level a world is played at, read on its own (S301-B). Junk or missing is level 1. */
export function conquestLevelOf(world) {
  return normaliseLevel(world?.conquestLevel);
}

/**
 * The difficulty of the sea the player goes back to after this victory (S301-A).
 *
 * The victory card names the next level and what it brings, so it asks the same plan the next sea
 * is seeded from, read from the live settings block (`conquestPlan` answers the shipped defaults
 * when given no block).
 */
export function nextLevelPlan(world) {
  const level = normaliseLevel(world?.conquestLevel) + 1;
  return { level, ...conquestPlan(level, settingsBlock("conquest") ?? null) };
}

/** The same answer read out of a stored record, without loading the sea. */
export function progressFromSave(record) {
  let world = record?.world;
  if (typeof world === "string") {
    try {
      world = JSON.parse(world);
    } catch {
      world = null;
    }
  }
  return progress(world);
}

/** The mode as the registry hands it out. */
export const conquest = {
  id,
  labelKey,
  descriptionKey,
  enemiesPerZone: enemiesPerZoneCap,
  // S222: the mode's answer when a zone has shipyards to ask, instead of a flat cap.
  zoneGarrison: zoneGarrisonOf,
  // S258: every zone a fresh sea fills on her first frame, so the map opens as a map.
  garrisonZones,
  // S259: a conquest map is the map. Her enemies belong to the water they hold, so the sea never
  // forgets a sail for being far from the captain — which is what made them vanish over time.
  forgetsSailsForDistance: false,
  stamp,
  seed,
  advance,
  progress,
  progressFromSave,
  // S260: whether the conquest is decided — the map AND the water. A mode that has no victory of
  // her own does not answer, which is what keeps the coast played by levels.
  won: conquestDecided,
};

/**
 * The census the player reads on the water (S266): every enemy sail still afloat, by zone, and how
 * many there are in all.
 *
 * The player reported it (verbatim): "si yo tengo en conffiguracion 3 astilleros enemigos y 5
 * barcos por astillero mas 8 barcos independientes, cuando empiezo la partida de conquista deberia
 * haber 23 barcos enemigos en el mar, pero tengo muchos menos". Measured, the 23 were all there —
 * 15 of garrison and 8 loose — and what she was counting was what fits on the screen: two of the
 * three squadrons are born more than 2500 m from her port, so the map opens with her looking at a
 * handful of the fleet. A count she can read is the honest answer: the sea does hold them.
 *
 * It counts what `sailsAfloat` counts, so the census and the victory can never disagree, and it
 * adds the zone of each sail, because "23 in all" is not the same as "23 within reach".
 */
export function sailCensus(world) {
  const encounters = Array.isArray(world?.encounters) ? world.encounters : [];
  const byZone = {};
  let total = 0;
  for (const encounter of encounters) {
    if (!encounter || typeof encounter !== "object") continue;
    if (encounter.type !== "enemy") continue;
    const status = encounter.combat?.status;
    if (status === "sunk" || status === "surrendered") continue;
    total += 1;
    const zoneId = typeof encounter.zoneId === "string" && encounter.zoneId !== "" ? encounter.zoneId : null;
    if (zoneId) byZone[zoneId] = (byZone[zoneId] ?? 0) + 1;
  }
  return { total, byZone };
}
