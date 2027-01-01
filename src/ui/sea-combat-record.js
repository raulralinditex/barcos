import { pieceById } from "../data/naval-data.js";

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
