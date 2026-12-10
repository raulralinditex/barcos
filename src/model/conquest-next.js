/**
 * S299: a conquered sea gives way to the next level, and what the player owns comes with her.
 *
 * The player asked for it (verbatim): "tus barcos se conservan", and, in the victory card, that she
 * goes back to the shipyard while the sea resets at a higher difficulty. So the map is rebuilt from
 * its own starting ownership at the next level, and the fleet, the purse and the markets are not
 * touched by this module at all: the caller writes them as they stand.
 *
 * Pure and storage-free. The shipyard owns the write (`victoryBack` in `src/ui/sea.js`); this file
 * only answers "what is the next sea, and where are the hulls once it starts".
 */

import { SHIPYARDS } from "../data/naval-data.js";
import { withBerths } from "./fleet.js";
import { normaliseLevel } from "./levels.js";
import { createWorld } from "./world.js";
import { id as CONQUEST_ID } from "./modes/conquest.js";

/** The yard the player starts from: the one the catalogue marks as home, or the first one. */
export function homeYardId() {
  return (SHIPYARDS.find((yard) => yard.home) ?? SHIPYARDS[0])?.id ?? null;
}

/**
 * Bring every moored hull home (S299-C).
 *
 * A new map gives the player her home port and nothing else, so a hull tied up at any other yard
 * would sit at an enemy or a neutral quay. Those hulls go home, lose their berth, and take a berth
 * there again. A hull at sea (`yardId: null`) is not moored, so it is left as it is.
 */
export function returnHomeFleet(fleet) {
  const home = homeYardId();
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  if (!home) return { ...fleet, ships };
  const moved = ships.map((ship) => {
    if (!ship || typeof ship !== "object") return ship;
    // A stationYardId names the quay a hull sailed from; that quay is no longer the player's, and a
    // hull at sea would be anchored at it on the next start, so it goes whether or not she is moored.
    const station = ship.stationYardId && ship.stationYardId !== home ? { stationYardId: null } : {};
    // `null` is the sea, and a missing `yardId` is the home port by the fleet's own rule.
    if (!ship.yardId || ship.yardId === home) return Object.keys(station).length ? { ...ship, ...station } : ship;
    return { ...ship, ...station, yardId: home, berth: null };
  });
  return withBerths({ ...fleet, ships: moved }, home);
}

/**
 * The next sea of a conquest the player has won (S299-A/B).
 *
 * The new world is born at the level after the one just won, with the same fleet and the same
 * ship, and with the map back to its starting ownership: `createWorld` seeds it from the mode's own
 * plan for that level. The fog the player has already lit stays lit (`discovered`), because it is a
 * fact about the sea she has sailed, not about the map. Everything else of the previous sea — the
 * sails, the wrecks, the victory already announced — is the previous level's and does not come
 * along.
 *
 * `seed` is passed in so the caller picks the randomness and a test can pin it.
 */
export function nextConquestSea(world, { fleet = null, ship = { id: null, hullId: null, speedKn: 5 }, seed = 1, gold = 0 } = {}) {
  const level = normaliseLevel(world?.conquestLevel) + 1;
  const fresh = createWorld(seed, ship, gold, fleet, CONQUEST_ID, { level });
  const kept = world?.discovered ? { discovered: world.discovered } : {};
  return {
    world: { ...fresh, ...kept },
    fleet: returnHomeFleet(fleet),
    level,
  };
}
