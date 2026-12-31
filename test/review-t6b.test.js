import test from "node:test";
import assert from "node:assert/strict";
import { pieceById } from "../src/data/naval-data.js";
import { serialiseCombat, serialiseCombatant } from "../src/model/world.js";
import { restorePieces } from "../src/ui/sea-combat-record.js";

// The UI wrote this shape before sharing the world's serialiser.
function previousSerialise(combatant) {
  if (!combatant || typeof combatant !== "object") return null;
  return {
    condition: { ...combatant.condition },
    crew: { ...combatant.crew },
    pieces: (combatant.pieces ?? []).map((piece) => ({
      pieceId: piece.pieceId,
      ...(piece.side ? { side: piece.side } : {}),
      ammoId: piece.ammoId,
      shotsLeft: piece.shotsLeft,
      reloadTimer: piece.reloadTimer,
    })),
  };
}

// The three formerly inline rack restorations used this same rule.
function previousRestore(pieces, saved) {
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

test("combatant record matches the world serialiser byte for byte", () => {
  for (const combatant of [
    { condition: { hull: 50, crew: 72 }, crew: { marino: 4 }, pieces: [
      { pieceId: "minion", side: "babor", ammoId: "cadena", shotsLeft: 0, reloadTimer: 2, extra: true },
      { pieceId: "minion", side: "", ammoId: "bala-hierro", shotsLeft: 8 },
    ], extra: true },
    { condition: {}, crew: {} },
  ]) {
    const expected = serialiseCombat({ captainId: "captain", captain: combatant }).captain;
    assert.equal(JSON.stringify(serialiseCombatant(combatant)), JSON.stringify(expected));
    assert.equal(JSON.stringify(serialiseCombatant(combatant)), JSON.stringify(previousSerialise(combatant)));
  }
  assert.equal(serialiseCombatant(null), null);
});

test("rack restoration matches the previous inline rule", () => {
  const pieces = Array.from({ length: 5 }, () => ({ pieceId: "minion", ammoId: "bala-hierro", shotsLeft: 10, reloadTimer: 4 }));
  const cases = [undefined, null, [], [
    { pieceId: "minion", ammoId: "cadena", shotsLeft: 0, reloadTimer: 0 },
    { pieceId: "other", ammoId: "cadena", shotsLeft: 3 },
    { ammoId: "not-ammo", reloadTimer: 7 },
    null,
    { ammoId: "metralla", shotsLeft: null, reloadTimer: null },
  ]];
  for (const saved of cases) {
    const before = JSON.stringify({ pieces, saved });
    assert.deepEqual(restorePieces(pieces, saved), previousRestore(pieces, saved));
    assert.equal(JSON.stringify({ pieces, saved }), before);
  }
});
