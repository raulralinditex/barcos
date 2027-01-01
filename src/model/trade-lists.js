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
import { missionKindOf, missionOf, normaliseAnyMission } from "./mission-store.js";

/** The phase label key of either kind of mission (S447): one list, two vocabularies. */
function phaseKeyOf(mission) {
  return missionKindOf(mission) === "fishing" ? `market.mission.fishingPhase.${mission.phase}` : `market.mission.phase.${mission.phase}`;
}

/**
 * One row of the in-force list, for either kind (S447).
 *
 * The two kinds carry different numbers — a trade mission owns a purse, a fishing mission owns a net —
 * so the row carries the kind and the numbers that belong to it, and the screen paints from that
 * instead of guessing which fields exist.
 */
export function missionRow(captain, mission) {
  const kind = missionKindOf(mission);
  const clean = normaliseAnyMission(mission);
  if (!captain || !clean) return null;
  return {
    captain,
    mission: clean,
    kind,
    phaseKey: phaseKeyOf(clean),
    budget: kind === "trade" ? Number(clean.budget) || 0 : 0,
    earned: Number(clean.earned) || 0,
    cargoKg: Number(clean.cargoKg) || 0,
    caughtUnits: kind === "fishing" ? Number(clean.caughtUnits) || 0 : 0,
    buyYardId: kind === "trade" ? clean.buyYardId : null,
    sellYardId: kind === "trade" ? clean.sellYardId : clean.sellYardId,
    ground: kind === "fishing" ? clean.ground : null,
  };
}

/** The captains tied up at this yard, in fleet order, without a mission in force (S413). */
export function captainsToAssign(fleet, yardId, missions) {
  if (typeof yardId !== "string" || !yardId) return [];
  const moored = new Set(shipsAtYard(fleet, yardId).map((ship) => ship.id));
  return captains(fleet).filter((captain) => {
    if (!moored.has(captain.id)) return false;
    // A captain already under orders is not offered a second mission: she has one (S388, S447).
    return normaliseAnyMission(missionOf(missions, captain.id)) === null;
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
    const row = missionRow(captain, missionOf(missions, captainId));
    if (!row) continue;
    list.push(row);
  }
  return list;
}
