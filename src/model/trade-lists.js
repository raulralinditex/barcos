/**
 * S413/S415: the two lists of the Comercio tab, and which captain belongs in each.
 *
 * The player asked for the tab in her own words (verbatim): "hacemos un tab separado para las
 * acciones de comercio, con dos partes, una para asignar acciones de comercio de las capitanas que
 * estan en el astillero, y otra una con todas las capitanas que tienen acciones de comercio,
 * independientemente que este en el astillero o no, en esta parte, podemos acabar con la accion de
 * comercio de cualquier capitana recuperando el dinero".
 *
 * Two questions, two different answers, and neither is "the whole fleet":
 *   - ASSIGN: only the captains tied up at the yard the screen is showing. The player chose it
 *     (verbatim of the option): "Asignar solo amarradas". A captain under way cannot be given a new
 *     mission from a port she is not in.
 *   - IN FORCE: every captain with a mission, wherever she is. That is the whole point of the second
 *     half: the player must be able to cancel a mission of a squadron she is not looking at.
 *
 * Pure and UI-free: the screen decides which yard it is showing, this decides who is listed.
 */

import { captains, shipsAtYard } from "./fleet.js";
import { missionOf } from "./mission-store.js";
import { normaliseMission } from "./trade-mission.js";

/** The captains tied up at this yard, in fleet order, without a mission in force (S413). */
export function captainsToAssign(fleet, yardId, missions) {
  if (typeof yardId !== "string" || !yardId) return [];
  const moored = new Set(shipsAtYard(fleet, yardId).map((ship) => ship.id));
  return captains(fleet).filter((captain) => {
    if (!moored.has(captain.id)) return false;
    // A captain already trading is not offered a second mission: she has one (S388).
    return normaliseMission(missionOf(missions, captain.id)) === null;
  });
}

/**
 * Every captain with a mission in force, wherever she is (S415), with her mission.
 *
 * A record of a captain the fleet no longer holds is not listed (S416): the mission is an orphan, and
 * a row the player cannot act on is worse than no row.
 */
export function captainsTrading(fleet, missions) {
  const byId = new Map(captains(fleet).map((captain) => [captain.id, captain]));
  const list = [];
  for (const captainId of Object.keys(missions && typeof missions === "object" ? missions : {})) {
    const captain = byId.get(captainId) ?? null;
    if (!captain) continue;
    const mission = normaliseMission(missionOf(missions, captainId));
    if (!mission) continue;
    list.push({ captain, mission });
  }
  return list;
}
