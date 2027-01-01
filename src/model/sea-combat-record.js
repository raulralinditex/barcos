/**
 * S202: where in the sea save a hull's live combat record lives.
 *
 * The sea save keeps three kinds of combatant, and which one a hull is depends on two
 * different questions: is she the captain holding the helm, and is she a captain at all.
 *
 *   - `player`             the captain under the helm (`state.playerCombat`)
 *   - `escorts[id]`        a hull of HER command
 *   - `squadrons[id]`      any other captain afloat, and her own escorts
 *
 * The shipyard only knew the first two, and it decided by `fleet.captainId === shipId`. So a
 * captain who was not the fleet's own — the one the player had taken the helm of and then left
 * parked — was looked up as an escort, found nothing, and every rearm and every repair bought
 * there was lost the next time she sailed. The player reported the family of it (verbatim):
 * "cuando tengo dos capitanas, y una no esta activa, no responde al fuego enemigo".
 *
 * Pure and storage-free: it answers which slot a hull occupies in a record it is given, and
 * nothing else. The caller reads and writes that slot.
 */

/** The slot a hull's live record occupies: `player`, `escorts` or `squadrons`. */
export const COMBAT_SLOT = { player: "player", escort: "escorts", squadron: "squadrons" };

/**
 * Which slot of the sea save belongs to `shipId`.
 *
 * `captainId` is the fleet's own captain, and `activeId` is the captain under the helm: the two
 * are different the moment the player takes another helm, and the save is keyed by the second.
 * A hull that is not a captain at all is an escort of whoever commands her.
 *
 * `record` is the sea save's `combat` object, which is what makes this decidable without the
 * fleet: a record that already holds her under one key answers by itself. When it holds her
 * nowhere, the ids answer, and a hull that commands nobody and answers to nobody is treated as
 * the active captain's escort, which is what the old rule did and keeps old saves working.
 */
export function combatSlotOf(shipId, { record = null, captainId = null, activeId = null, ships = [] } = {}) {
  if (typeof shipId !== "string") return null;
  // A record that already carries her is the authority: it is where the sea wrote her.
  if (record && typeof record === "object") {
    if (record.squadrons && typeof record.squadrons === "object" && shipId in record.squadrons) {
      return COMBAT_SLOT.squadron;
    }
    if (record.escorts && typeof record.escorts === "object" && shipId in record.escorts) {
      return COMBAT_SLOT.escort;
    }
    if (record.player && typeof record.player === "object" && shipId === activeId) {
      return COMBAT_SLOT.player;
    }
  }
  const ship = (Array.isArray(ships) ? ships : []).find((entry) => entry && entry.id === shipId) ?? null;
  // S232: with no helm named — or one naming a hull that is no longer in the fleet — the fleet's
  // own captain is who the sea boots at the helm (`captainAtHelm` falls back to her), so her
  // record is `player`. Reading `activeId` alone put her under `squadrons`, a slot the sea never
  // writes for her and the boot never reads: the shipyard patched it and the repair was lost.
  const helmNamed = typeof activeId === "string" &&
    (ships.length === 0 || ships.some((entry) => entry && entry.id === activeId));
  const helm = helmNamed ? activeId : captainId;
  // A captain of her own command, and not the one holding the helm: the sea parks her under
  // her own id, not under her escorts'.
  if (ship && ship.commandId === ship.id && ship.id !== helm) return COMBAT_SLOT.squadron;
  if (shipId === helm) return COMBAT_SLOT.player;
  return COMBAT_SLOT.escort;
}

/**
 * The record in `combat` that belongs to `shipId`, or null. One read for every caller, so a
 * rearm quote, a rearm write and a repair patch cannot disagree about where she is.
 */
export function combatRecordOf(combat, shipId, options = {}) {
  const slot = combatSlotOf(shipId, { ...options, record: combat });
  if (!slot || !combat || typeof combat !== "object") return null;
  if (slot === COMBAT_SLOT.player) return combat.player ?? null;
  return combat[slot]?.[shipId] ?? null;
}

/** Resolve the booting hull's saved combat, preferring the world's hull-keyed copy. */
export function savedCombatFor(args = {}) {
  const { savedWorld, savedGame, shipId, fleet } = args ?? {};
  if (typeof shipId !== "string") return null;
  const worldRecord = savedWorld?.combat?.[shipId];
  if (worldRecord != null) return worldRecord;

  const combat = savedGame?.combat;
  const captainId = fleet?.captainId ?? null;
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  const named = savedWorld?.activeId;
  const helm = typeof named === "string" &&
    (ships.length === 0 || ships.some((ship) => ship?.id === named)) ? named : captainId;
  // The yard can change the helm without moving the old combat block, or promote a captain
  // and move player while the old helm is now keyed. A keyed record wins over either identity.
  const helmSlot = combatSlotOf(helm, { record: combat, captainId, activeId: helm, ships });
  const activeId = helmSlot === COMBAT_SLOT.player ? helm : captainId;
  return combatRecordOf(combat, shipId, { captainId, activeId, ships });
}

/**
 * The same sea save with one hull's record replaced. A slot that does not exist yet is created,
 * because a captain the sea has never written still has a record to keep.
 */
export function withCombatRecord(combat, shipId, patch, options = {}) {
  if (!combat || typeof combat !== "object" || typeof shipId !== "string") return combat;
  const slot = combatSlotOf(shipId, { ...options, record: combat });
  if (slot === COMBAT_SLOT.player) {
    return { ...combat, player: { ...(combat.player ?? {}), ...patch } };
  }
  const table = combat[slot] && typeof combat[slot] === "object" ? combat[slot] : {};
  return {
    ...combat,
    [slot]: { ...table, [shipId]: { ...(table[shipId] ?? {}), ...patch } },
  };
}

/**
 * A combatant with the sea save's record applied, or the combatant it was given (S237).
 *
 * The boot used to write the saved record straight onto `state.playerCombat`:
 *
 *     state.playerCombat.condition = { ...state.playerCombat.condition, ...savedCombat.condition };
 *
 * A watched sea has no combatant on purpose (S207), and a save written by an earlier SAILING
 * voyage still carries `combat.player`. That write landed on null and threw before the canvas was
 * ever painted, which is the blank sea the player reported (verbatim): "a veces, cuando le doy a
 * 'ir al mar' me sale el mar vacio, sin nada, sin el minimapa, ni los paneles de detaller,
 * impidiendo volverme al astillero, suele pasar cuando no tengo ninguna nave en el mar".
 *
 * The rule is the merge and nothing else: what the save names wins, what it does not name is
 * kept, and a combatant that does not exist stays non-existent. Pure, so the answer is testable
 * without a browser.
 */
export function restoredCombat(combatant, saved) {
  if (!combatant || typeof combatant !== "object") return combatant ?? null;
  if (!saved || typeof saved !== "object") return combatant;
  return {
    ...combatant,
    condition: { ...combatant.condition, ...(saved.condition ?? {}) },
    crew: { ...combatant.crew, ...(saved.crew ?? {}) },
  };
}
