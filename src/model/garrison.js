/**
 * S222: the squadron an enemy shipyard keeps in her own water.
 *
 * Until now the enemies of a zone were a quota: the water held three sails, and a sunk one was
 * replaced at once. The player asked for something with a source instead (verbatim): "los barcos
 * enemigos se reponen en una zona, si hay algun astillero enemigo en esa zona, y se reponen
 * despues de un tiempo de delay configurable, cada astillero enemigo, crea un numero configurable
 * de barcos".
 *
 * So a zone's enemies come from the shipyards that hold it:
 *
 *   - an enemy yard keeps `ships` sails in her water, and puts another one in after `delayS`;
 *   - a yard the player took keeps NONE, and never puts one back (S222-D);
 *   - a yard the enemy retook keeps them again, from scratch (S222-E).
 *
 * What is already afloat is never touched (S222-F): conquering a yard stops the replacements, it
 * does not sink the squadron. The rule only answers "how many, and may another one come in".
 *
 * Pure and storage-free: same world, same answer.
 */

import { SHIPYARDS, shipyardById } from "../data/naval-data.js";
import { OWNER, ownerOf } from "./yards.js";

export const GARRISON = {
  /** How many sails one enemy yard keeps in her water (S222-B). Configurable on screen. */
  ships: 3,
  /** Seconds of world time between a lost sail and her replacement (S222-C). */
  delayS: 90,
};

/**
 * The zone a shipyard's water is, or null for a yard that is not on the map.
 *
 * S222: the answer is a fact about the yard, not a query to the world. The world's own
 * `shipyardZone` would close a cycle — the mode imports this file, this file would import the
 * world, and the world imports the modes — so the band is resolved here from the same radii the
 * world uses, by asking the yard's own distance from the centre.
 *
 * A caller that has the world can pass `zoneIdOf` to override it, which is what the tests do when
 * they want to be explicit about the water.
 */
export function zoneOfYard(yardId, zoneIdOf = null) {
  const yard = shipyardById(yardId);
  if (!yard) return null;
  if (typeof zoneIdOf === "function") {
    const id = zoneIdOf(yard);
    return id ? { id } : null;
  }
  return { id: ZONE_OF_YARD[yardId] ?? null };
}

/**
 * The water each shipyard of the catalogue sits in, by id (S222).
 *
 * Three yards, three waters, and it is a fact of the map: `puerto-casa` in the coast,
 * `ensenada-abierta` in the open, `cala-del-abismo` in the abyss. Keeping it here as a table is
 * what lets the garrison rule stay free of the world module; a yard the table does not know
 * answers null, which is the honest answer for a yard that is not on the map.
 */
const ZONE_OF_YARD = {
  "puerto-casa": "costera",
  "ensenada-abierta": "abierto",
  "cala-del-abismo": "abismo",
  // S257: the three yards the six-yard map added. They were missing, so their enemies produced
  // nothing and a conquest sea had no sails coming from them. The test pins this table to the
  // geometry, so a future yard cannot be left out the same way.
  "caleta-de-sal": "costera",
  "rada-del-mediodia": "abierto",
  "fondeadero-del-fin": "abismo",
  // S298-A: the six yards the catalogue gained so a conquest level can add enemy ports. Two per
  // band, and the last of the catalogue is abyssal, which is what the zone test pins.
  "bahia-de-los-faros": "costera",
  "rada-del-levante": "abierto",
  "fondeadero-de-las-brumas": "abismo",
  "caleta-del-sur": "costera",
  "ensenada-del-oeste": "abierto",
  "cala-profunda": "abismo",
};

/**
 * The yards of one zone that still produce enemies (S222-A/D/E).
 *
 * `yards` is the map record (`{ owners, forts }`). A yard produces when she is on the map and
 * her owner is the enemy. A neutral yard does not send a squadron out: she would rather trade.
 */
export function producingYards(yards, zoneId) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).filter((yardId) => {
    if (ownerOf(yards, yardId) !== OWNER.enemy) return false;
    const zone = zoneOfYard(yardId);
    return Boolean(zone) && zone.id === zoneId;
  });
}

/**
 * What one zone should hold right now, and whether she may be topped up.
 *
 * `afloat` is how many enemy sails of that zone are on the water. `sinceLast` is how many seconds
 * have passed since this zone last put a sail in. The answer is the number the zone may hold and
 * whether one more may come in now.
 */
export function zoneGarrison(yards, zoneId, { afloat = 0, sinceLast = 0, settings = GARRISON } = {}) {
  const yardsHere = producingYards(yards, zoneId);
  const ships = Math.max(0, Math.floor(Number(settings?.ships) || 0));
  const delayS = Math.max(0, Number(settings?.delayS) || 0);
  const cap = yardsHere.length * ships;
  const room = Math.max(0, cap - Math.max(0, Math.floor(Number(afloat) || 0)));
  // A yard that is not the enemy's sends nobody, so a zone with no producer never refills.
  const maySpawn = yardsHere.length > 0 && room > 0 && Number(sinceLast) >= delayS;
  return { cap, room, maySpawn, producers: yardsHere };
}

/**
 * The zones a fresh conquest sea fills on her first frame (S258).
 *
 * The player reported it (verbatim): "al principio de la partida habra 9 barcos distribuidos por
 * sus zonas". The sea used to seed only the water the captain was standing in — measured, seven
 * sails and all of them coastal — so the two far enemy yards held nobody until she sailed to
 * them. A map is the fight, and the fight is the whole map: every zone that has a producer opens
 * with her squadron already afloat.
 */
export function zonesWithProducers(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  const zones = new Set();
  for (const yardId of Object.keys(owners)) {
    if (ownerOf(yards, yardId) !== OWNER.enemy) continue;
    const zone = zoneOfYard(yardId);
    if (zone?.id) zones.add(zone.id);
  }
  return [...zones];
}

/**
 * The clock a zone keeps for her next replacement, advanced one tick (S222-C).
 *
 * The clock only matters while there is room and a producer. A zone that is full keeps her clock
 * at zero, so the first sail lost is replaced after a whole delay and not at once: a clock that
 * kept counting while the zone was full would make every replacement instant, which is exactly
 * the behaviour the player asked to remove.
 */
export function advanceGarrisonClock(previousS, dt, { room = 0, producers = 0 } = {}) {
  const before = Math.max(0, Number(previousS) || 0);
  const step = Math.max(0, Number(dt) || 0);
  if (producers <= 0 || room <= 0) return 0;
  return before + step;
}

/** Every yard of the map with the zone she holds, for a screen that explains the map. */
export function yardsByZone(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).map((yardId) => ({
    yardId,
    owner: ownerOf(yards, yardId),
    zoneId: zoneOfYard(yardId)?.id ?? null,
  }));
}

/** The shipyards of the catalogue, so a caller can name them without importing the data. */
export function allYards() {
  return SHIPYARDS.map((yard) => yard.id);
}


/* ------------------------------------------------------------------ S224: loose corsairs */

/**
 * Sails that belong to no shipyard (S224).
 *
 * The player asked for them (verbatim): "C, enemigos sueltos que no son reemplazados". They are
 * the answer to a quiet sea: her own port's water holds no enemy yard, so by the garrison rule it
 * would be empty, and the sea she opens from the shipyard had nothing in it.
 *
 * A corsair is NOT replaced. Once sunk she is gone for good, which is what lets a player clean a
 * water instead of fighting the same sail forever. The count is a setting, and the sea seeds them
 * once, when the voyage opens.
 */
export const CORSAIRS = {
  /** How many loose sails the sea carries at once (S224-C). Configurable on screen. */
  ships: 4,
};

/** How many corsairs a sea should have seeded, from the settings in force. */
export function corsairCount(settings = CORSAIRS) {
  // A missing or broken value falls back to the shipped number; an explicit zero is a real
  // answer (a sea with no corsairs), which is why `|| 0` is not enough here.
  const value = Number(settings?.ships);
  const ships = Number.isFinite(value) ? value : CORSAIRS.ships;
  return Math.max(0, Math.floor(ships));
}
