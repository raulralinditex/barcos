import { pieceById } from "../data/naval-data.js";
import { restoredCombat } from "../model/sea-combat-record.js";

/** Restore saved rounds only where the current gun can carry them. */
export function restorePieces(pieces, saved) {
  if (!Array.isArray(saved)) return pieces;
  return pieces.map((piece, index) => {
    const stored = saved[index];
    if (!stored) return piece;
    const samePiece = !stored.pieceId || stored.pieceId === piece.pieceId;
    const carries = samePiece && pieceById(piece.pieceId).ammo.includes(stored.ammoId);
    return {
      ...piece,
      ...(carries ? { ammoId: stored.ammoId } : {}),
      shotsLeft: stored.shotsLeft ?? piece.shotsLeft,
      reloadTimer: stored.reloadTimer ?? 0,
    };
  });
}

/**
 * A hull of the sea with the fight the save remembers put back aboard (S30).
 *
 * The boot restored four hulls by hand — the helm's escorts, the parked captains, their escorts
 * and the player's own combatant — and each copy repeated the same three writes: merge the
 * condition, merge the crew, put the rounds back on the guns the hull carries today. Two of the
 * copies had already drifted into rules of their own (S122 on the rounds, S50 on a refit that
 * drops the pieces and keeps the damage), which is the drift this removes.
 *
 * What the save names wins and what it does not name is kept (S23: the sea save is fresher than
 * the fleet sheet, so the damage of the last voyage beats a sheet that never saw the fight).
 * The rounds go through `restorePieces`, which refuses an ammo the rebuilt gun cannot fire
 * (S122). A combatant that does not exist stays non-existent (S207, S237).
 *
 * Pure: the combatant it is given is never written to. It lives here, beside `restorePieces`,
 * because it is the sea's boot restoring a hull and not the model deciding who owns a record.
 */
export function restoredCombatant(combatant, saved) {
  const merged = restoredCombat(combatant, saved);
  if (!merged || typeof merged !== "object") return merged;
  if (!Array.isArray(saved?.pieces)) return merged;
  return { ...merged, pieces: restorePieces(merged.pieces ?? [], saved.pieces) };
}
