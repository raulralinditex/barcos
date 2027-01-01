/**
 * S410: which squadrons a quay is allowed to moor.
 *
 * The player asked for it (verbatim): "los barcos en mision de comercio no tienen que depender de
 * donde estoy yo, si yo estoy en un astillero, y el entra en el astillero, yo no tengo que decirle
 * que zarpe, el zarpara sin que yo tenga que hacer nada".
 *
 * Mooring is a fact about reaching a quay (S192, S204), and it is also what makes a hull wait: a
 * moored squadron does not sail until the player tells her to. A merchant working a trade mission
 * already has her order — the mission sails her — so the quay must not take it away from her.
 *
 * Pure and UI-free: the sea builds the lines (she is the one that knows where every hull is), and
 * this decides which of them the quay may tie up.
 */

import { missionOf, normaliseAnyMission } from "./mission-store.js";
import { OWNER, ownerOf } from "./yards.js";

/** A dry recall may end at its own ordered quay, but not at a port it merely passes. */
export function isDryRefugeArrival({ order, yard, yards, hullIds, reserves } = {}) {
  if (!yard || ownerOf(yards, yard.id) !== OWNER.player) return false;
  if (order?.kind !== "destination" || !Number.isFinite(order.x) || !Number.isFinite(order.y)) return false;
  if (!Number.isFinite(yard.x) || !Number.isFinite(yard.y) || Math.hypot(order.x - yard.x, order.y - yard.y) >= 1) return false;
  return Array.isArray(hullIds) && hullIds.some((id) => {
    const value = reserves?.[id];
    return value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) && Number(value) === 0;
  });
}

/**
 * The lines the quay may moor: the ones whose captain has no trade mission in force.
 *
 * A line is `{ captainId, hull, escorts }`, exactly what the sea's own loop builds. A line with no
 * captain is dropped here for the same reason the caller dropped it: a hull nobody commands is not
 * a squadron to tie up.
 *
 * A mission record that cannot be read is not a mission (the same normaliser the save uses decides),
 * so a broken store never keeps a hull out of her quay: she moors exactly as she always did.
 */
export function moorableSquadrons(lines, missions) {
  const list = Array.isArray(lines) ? lines : [];
  return list.filter((line) => {
    if (!line || typeof line.captainId !== "string" || !line.captainId) return false;
    if (!line.hull) return false;
    const mission = missionOf(missions, line.captainId);
    // S447: either kind of mission is her order, so either kind keeps her off the quay's leash.
    if (normaliseAnyMission(mission) !== null) return false;
    // S450: and so does a live ORDER, which is the same rule one step down.
    //
    // The player reported it (verbatim): "cuando he conquistado caleta de mar, se ha roto todo, ha
    // desaparecido la escolta de la capitana, cuando he entrado en caleta de mar, ha aparecido una
    // capitana que estaba pescando". Measured in a traced browser: five captains who were sailing
    // appeared moored at a yard the player had not entered, the moment a conquest changed the map.
    //
    // `moorAtQuay` ties up every squadron whose hull is inside a yard's ring, and this filter only
    // knew about missions. A hull under a destination the player gave her is doing what she was
    // told: the quay has no business ending that before she arrives.
    if (line.order && typeof line.order === "object") return false;
    return true;
  });
}
