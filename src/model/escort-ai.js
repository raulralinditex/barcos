/**
 * What an escort does this tick (S454-S456).
 *
 * A formation (`formation.js`) is a datum: where each hull sits relative to her captain and how much
 * sail the captain keeps. The DEFENCE formation is more than that — the player asked for a squadron
 * that reacts — and a reaction is not a station, so it does not live in the formation table.
 *
 * The player put it plainly (verbatim): "cuando llega un barco enemigo, toda la escolta reaciona
 * para hundirlo ... pero luego la escolta vuelve a formar un circulo entorno a la capitana".
 *
 * So this module owns exactly two decisions, both pure:
 *
 * - `squadronThreat`: is there an enemy inside the detection radius the game already uses?
 * - `escortOrders`: what is every escort's DESTINATION this tick — the enemy, or her own station.
 *
 * The destination is what makes the return honest: the escort is never placed anywhere. She is given
 * a point and `stepEscort` sails to it at her own speed, so a hull that chased a corsair two
 * kilometres away takes as long as she takes to come home. Nothing here teleports.
 *
 * The captain is not in this module at all. She is the fixed centre of the ring: she has no target,
 * she does not chase, and `captainSpeedShare: 0` in her formation is what stops her.
 */

import { COMBAT } from "./combat.js";
import { escortStation, formationById } from "./formation.js";

/** The formation whose escorts react to a hostile (S454). The other two are stations and nothing else. */
export const REACTIVE_FORMATION_ID = "defensa";

/** A hull that is no longer in the fight: sunk or struck, her colours down (S456). */
function outOfTheFight(combat) {
  const status = combat?.status;
  return status === "sunk" || status === "surrendered";
}

/**
 * Whether an encounter is a hostile the squadron may react to.
 *
 * A sail the sea has not built a combatant for yet is still a hostile: the screen creates the
 * combatant when she closes in, so demanding one would mean the squadron only notices an enemy the
 * player has already engaged. What is excluded is the fight that is OVER.
 */
function isHostile(encounter) {
  if (!encounter || encounter.type !== "enemy") return false;
  return !outOfTheFight(encounter.combat);
}

/**
 * The hostile the squadron reacts to, or `null` (S455).
 *
 * The radius is `COMBAT.engageRadiusM`, the one the game already uses to decide when an enemy is
 * engaged at all, and it is measured from the CAPTAIN — the centre of the ring. Measuring from each
 * escort would make the rule depend on where the escorts happen to be, which is the thing the player
 * asked to stop being true: the whole squadron reacts, not the hull that happens to be near.
 *
 * The nearest hostile wins, so a squadron between two enemies does not split.
 *
 * A caller may name its own radius (the settings screen owns that number), and a broken one falls
 * back to the shipped value instead of turning the reaction off by accident.
 */
export function squadronThreat({ captain, enemies = [], engageRadiusM = COMBAT.engageRadiusM } = {}) {
  const named = Number(engageRadiusM);
  const radius = Number.isFinite(named) && named > 0 ? named : COMBAT.engageRadiusM;
  const centre = { x: Number(captain?.x) || 0, y: Number(captain?.y) || 0 };
  let threat = null;
  let nearest = Infinity;
  for (const enemy of Array.isArray(enemies) ? enemies : []) {
    if (!isHostile(enemy)) continue;
    const x = Number(enemy.x);
    const y = Number(enemy.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
    const distance = Math.hypot(x - centre.x, y - centre.y);
    if (distance > radius || distance >= nearest) continue;
    threat = enemy;
    nearest = distance;
  }
  return threat;
}

/**
 * Every escort's destination this tick, and whether the squadron is hunting (S455, S456).
 *
 * Answers `{ hunting, targetId, orders }`, one order per escort in the order they were handed over:
 *
 * - `{ kind: "hunt", destination, targetId }` — the enemy is inside the detection radius and EVERY
 *   escort of the squadron goes for her, not only the one that happens to be near;
 * - `{ kind: "station", destination, targetId: null }` — no enemy in reach, so her destination is
 *   her own station in the ring. That is the way home, and it is a destination and not a state: an
 *   escort sailing back is still in `defensa` (S456).
 *
 * Only the defence formation reacts. `navegacion` and `combate` answer their stations exactly as
 * they always did, which is what keeps S457 true.
 *
 * The destination of a station order is in WORLD coordinates (`escortStation`), because it is what
 * `stepEscort` reads. A caller with no hull data still gets the shipped stations.
 */
export function escortOrders({
  formation = null,
  captain = null,
  escorts = [],
  enemies = [],
  extents = null,
  engageRadiusM = COMBAT.engageRadiusM,
} = {}) {
  const line = Array.isArray(escorts) ? escorts : [];
  const sailIn = formationById(formation?.id ?? formation).id;
  const reactive = sailIn === REACTIVE_FORMATION_ID;
  const threat = reactive ? squadronThreat({ captain, enemies, engageRadiusM }) : null;

  const orders = line.map((escort, index) => {
    if (threat) {
      return {
        kind: "hunt",
        destination: { x: Number(threat.x), y: Number(threat.y) },
        targetId: threat.id ?? null,
      };
    }
    return {
      kind: "station",
      destination: escortStation(captain, index, sailIn, extents),
      targetId: null,
    };
  });

  return { hunting: Boolean(threat), targetId: threat?.id ?? null, orders };
}
