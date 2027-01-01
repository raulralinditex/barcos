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
export function homeYard() {
  return SHIPYARDS.find((yard) => yard.home) ?? SHIPYARDS[0] ?? null;
}

export function homeYardId() {
  return homeYard()?.id ?? null;
}

/**
 * Bring every moored hull home (S299-C).
 *
 * A new map gives the player her home port and nothing else, so a hull tied up at any other yard
 * would sit at an enemy or a neutral quay. Those hulls go home, lose their berth, and take a berth
 * there again. A hull at sea (`yardId: null`) is not moored, so it is left as it is.
 */
export function returnHomeFleet(fleet, { helmId = null } = {}) {
  const home = homeYardId();
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  if (!home) return { ...fleet, ships };
  // S458: with a helmsman named, only she and her own squadron come home; every other command keeps
  // the place she had.
  //
  // The player reported it (verbatim): "puedes ver como todavia las capitanas aparecen en el astillero
  // que clikeo, aunque este muy lejos de el", and confirmed they appeared after a conquest. Measured:
  // five captains 7039 m from a 130 m ring appeared moored in it. This function moored EVERY hull,
  // which was written for a real report of its own — "cuando le doy a volver al astillero para seguir
  // en el nivel 2, mis barcos desaparecen" — because a fleet left at sea made the shipyard open empty.
  //
  // Both complaints are true, and the rule that satisfies both is narrower: the shipyard is never
  // empty because the HELMSMAN is home, and no captain is moved from water she is actually sailing.
  const helm = typeof helmId === "string" && helmId ? helmId : null;
  const helmHull = helm ? ships.find((ship) => ship && ship.id === helm) ?? null : null;
  // The squadron that travels with the helm: her own hull and the hulls that answer to her command.
  const mine = helmHull
    ? (ship) => Boolean(ship) && (ship.id === helm || (ship.commandId ?? fleet?.captainId) === helm)
    : () => true;
  const moored = ships.map((ship) => {
    if (!ship || typeof ship !== "object") return ship;
    // The voyage is over: EVERY hull comes home, including the one that was under way. The sea
    // writes `yardId: null` for a hull that sails, and the shipyard lists only the hulls moored at
    // the quay it is showing, so a captain left at sea came back to an empty shipyard. That is
    // exactly what the player reported (verbatim): "cuando le doy a volver al astillero para seguir
    // en el nivel 2, mis barcos desaparecen".
    //
    // A stationYardId names the quay a hull sailed from; that quay is not the player's any more.
    const station = ship.stationYardId && ship.stationYardId !== home ? { stationYardId: null } : {};
    // S458: a command that is not the helm's, and is under way, is left exactly as she is.
    if (!mine(ship) && (ship.yardId ?? null) === null) return ship;
    if (ship.yardId === home) return { ...ship, ...station };
    return { ...ship, ...station, yardId: home, berth: null };
  });
  return withBerths({ ...fleet, ships: moored }, home);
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
export function nextConquestSea(world, { fleet = null, ship = { id: null, hullId: null, speedKn: 5 }, seed = 1, gold = 0, helmId = null } = {}) {
  const level = normaliseLevel(world?.conquestLevel) + 1;
  const fresh = createWorld(seed, ship, gold, fleet, CONQUEST_ID, { level });
  const kept = world?.discovered ? { discovered: world.discovered } : {};
  // The new voyage opens with the squadron moored at home, not in the open water a fresh world
  // places a captain in. The sea's position settles the fleet's mooring (S196), and open water
  // reads as `yardId: null`, so the shipyard — which lists the hulls of the quay it shows — came
  // up empty. The player reported exactly that (verbatim): "cuando le doy a volver al astillero
  // para seguir en el nivel 2, mis barcos desaparecen".
  const home = homeYard();
  const atHome = home
    ? { ship: { ...fresh.ship, x: home.x, y: home.y } }
    : {};
  return {
    world: { ...fresh, ...atHome, ...kept },
    // S458: the helmsman comes home so the shipyard is never empty; every other command keeps the
    // water she was sailing. The helm is named by the caller because this module has no world.
    fleet: returnHomeFleet(fleet, { helmId: helmId ?? ship?.id ?? null }),
    level,
  };
}
