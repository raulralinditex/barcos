/**
 * S408: what the sea's detail panel says about a trade mission.
 *
 * The player asked for it (verbatim): "cuando estas en el mar, en el panel de detalle tiene que
 * poner en que mision esta desde donde a donde y cuanto ha ganado".
 *
 * Pure and UI-free: it answers the numbers the screen paints, and nothing about the DOM. The two
 * yards come out as ids because the name of a yard is the player's — she may have renamed it, and
 * only the screen knows the names (S133-B, `yardDisplayName`). Resolving an id to a name here would
 * be a second rule for the same question.
 *
 * The direction is read from the phase, not from the fields: a mission carries both ports for the
 * whole round, and "from A to B" means the way she is sailing, which is what the phase says.
 */

import { TRADE_MISSION, normaliseMission } from "./trade-mission.js";

/** A number that can be painted, or zero: a record that cannot be read is not `NaN` on screen. */
function count(value) {
  const numeric = Number(value);
  return Number.isFinite(numeric) && numeric > 0 ? numeric : 0;
}

/**
 * The mission line for the captain under the helm, or `{ visible: false }` when she has none.
 *
 * `fromYardId` is where the round started and `toYardId` is the port she is making for, so the
 * pair reads as a direction in the phase she is in. A mission that has not chosen its ports yet
 * (S390: a free mission waiting for the markets) answers both as null instead of guessing: the
 * line still shows, because the player asked to see WHICH mission she is on, and a mission with no
 * route yet is still a mission.
 */
export function missionHud(mission) {
  // The same normaliser the save goes through decides what a mission is: a record that cannot be
  // read is not a mission, and the panel has nothing to say about it.
  const clean = normaliseMission(mission);
  if (!clean) return { visible: false };
  const phase = clean.phase;
  const buyYardId = clean.buyYardId;
  const sellYardId = clean.sellYardId;
  // Sailing to sell: she is coming FROM the port she bought at and making FOR the buyer's.
  // Sailing to buy (and waiting, which is a buy she cannot start yet): the other way round.
  const toSell = phase === TRADE_MISSION.phase.toSell;
  return {
    visible: true,
    phase,
    fromYardId: toSell ? buyYardId : sellYardId,
    toYardId: toSell ? sellYardId : buyYardId,
    earned: count(clean.earned),
    budget: count(clean.budget),
    cargoKg: count(clean.cargoKg),
  };
}
