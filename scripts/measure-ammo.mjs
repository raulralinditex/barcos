/**
 * What the guns do, measured, before and after the ammunition work.
 *
 * Not a test: a measurement. It prints the numbers a player feels — how many broadsides it takes to
 * sink a sail, to make her strike, and how far each round reaches — so the change can be compared
 * against the game as it was instead of argued about.
 *
 * Usage: node scripts/measure-ammo.mjs [label]
 */

import { AMMO, HULLS, PIECES, ammoById, hullById, pieceById } from "../src/data/naval-data.js";
import { COMBAT, damageRoll, hullToughness } from "../src/model/combat.js";
import { garrisonSurrenderPct } from "../src/model/boarding.js";

const label = process.argv[2] ?? "baseline";

/** The hull the fight is measured against: a fighting sail, not the biggest and not the smallest. */
const ENEMY_HULL = "galeon-guerra";
/** A typical crew of that hull, and the soldiers aboard her. */
const ENEMY_CREW = 180;
const ENEMY_SOLDIERS = 30;

const hull = hullById(ENEMY_HULL);
const toughness = hullToughness(hull);
const surrenderPct = garrisonSurrenderPct({
  crew: { soldado: ENEMY_SOLDIERS, marino: ENEMY_CREW - ENEMY_SOLDIERS },
  initialCrew: ENEMY_CREW,
});
const crewToStrike = ENEMY_CREW * (surrenderPct / 100);

/** Rounds to sink her, and rounds to make her strike, for one gun of this piece with this round. */
function measure(pieceId, ammoId, distanceM = 0) {
  const piece = pieceById(pieceId);
  const ammo = ammoById(ammoId);
  if (!piece || !ammo) return null;
  // Point blank: the falloff of a shot at the muzzle is the best case the round can do.
  const damage = damageRoll(piece, ammo, distanceM === 0 ? 1 : 0.5, 1);
  const hullPerShot = damage.hull / toughness;
  const crewPerShot = damage.crew / COMBAT.casualtyPoints;
  return {
    piece: pieceId,
    ammo: ammoId,
    reachM: Math.round(piece.rangeM * ammo.rangeFactor),
    hullPerShot: Number(hullPerShot.toFixed(2)),
    crewPerShot: Number(crewPerShot.toFixed(2)),
    shotsToSink: Number((100 / hullPerShot).toFixed(1)),
    shotsToStrike: Number(((ENEMY_CREW - crewToStrike) / crewPerShot).toFixed(1)),
  };
}

const report = {
  label,
  enemy: { hull: ENEMY_HULL, crew: ENEMY_CREW, soldiers: ENEMY_SOLDIERS, hullToughness: Number(toughness.toFixed(2)), surrenderPct: Number(surrenderPct.toFixed(0)) },
  /** Which round each piece can actually be loaded with: the constraint the player lives with. */
  loadable: PIECES.map((piece) => ({ piece: piece.id, ammo: [...piece.ammo] })),
  /**
   * Every round on every piece, so the comparison does not depend on which gun the player mounts.
   * `null` where the piece cannot carry the round: that is the accessibility problem, measured.
   */
  matrix: PIECES.flatMap((piece) => AMMO.map((ammo) => (piece.ammo.includes(ammo.id) ? measure(piece.id, ammo.id) : { piece: piece.id, ammo: ammo.id, loadable: false }))),
  /** The two guns a captain most often ends up with, side by side. */
  common: ["medio-canon-32", "canon-60"].flatMap((pieceId) => AMMO.map((ammo) => (pieceById(pieceId).ammo.includes(ammo.id) ? measure(pieceId, ammo.id) : { piece: pieceId, ammo: ammo.id, loadable: false }))),
  /** How many pieces can carry each round: 0 means a round the catalogue sells and nobody can fire. */
  reach: AMMO.map((ammo) => ({ ammo: ammo.id, pieces: PIECES.filter((piece) => piece.ammo.includes(ammo.id)).length })),
  /** The historical cadence, for comparing the reload the game uses. */
  cadence: PIECES.map((piece) => ({ piece: piece.id, reloadS: piece.reloadS, shotsPerHour: Number((3600 / piece.reloadS).toFixed(1)) })),
  hulls: HULLS.length,
};

console.log(JSON.stringify(report, null, 2));
