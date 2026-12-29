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
    return normaliseAnyMission(mission) === null;
  });
}
