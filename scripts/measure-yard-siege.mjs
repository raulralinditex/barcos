/**
 * How long a siege takes, measured: the player's battery against the yard's, and hers against us.
 *
 * Not a test: a measurement, in the format the feature documents compare before and after
 * (`odd/tasks/castigar-el-astillero.md`). The player said it plainly (verbatim): "ahora los
 * astilleros enemigos son muy dificiles de conseguir, me hunden todos los barcos". That is a
 * feeling; this prints the numbers behind it so a change can be argued with a table.
 *
 * The yard is not a hull: her garrison is the target, not her walls (`FORT.toughness` is masonry).
 * So the measure is two clocks, side by side:
 *
 *   - how many broadsides WE need to break her garrison down to the surrender threshold, and
 *   - how many volleys SHE needs to put our hull on the bottom.
 *
 * A siege the player wins has to be the shorter of the two, with room to break off and come back.
 *
 * Usage: node scripts/measure-yard-siege.mjs [label]
 */

import { COMBAT, damageRoll, hullToughness } from "../src/model/combat.js";
import { garrisonSurrenderPct } from "../src/model/boarding.js";
import { FORT, createFortCombatant } from "../src/model/fort.js";
import { AMMO, HULLS, PIECES, ammoById, hullById, pieceById } from "../src/data/naval-data.js";

const label = process.argv[2] ?? "baseline";

/** The standoff a siege is fought at: inside the yard's reach, and what a captain can hold. */
const RANGE_M = 300;

/** Every gun a hull puts on one beam, as her catalogue loadout rigs her. */
function beamOf(hull) {
  const batteries = hull?.defaultLoadout?.batteries ?? [];
  const pieces = [];
  for (const battery of batteries) {
    if (battery.side !== "babor" && battery.side !== "swivel") continue;
    for (let i = 0; i < battery.qty; i += 1) {
      pieces.push({ pieceId: battery.pieceId, ammoId: battery.ammoId });
    }
  }
  return pieces;
}

/** What one volley of that beam does to a target of `toughness`, at `rangeM`. */
function volleyAgainst(hull, targetToughness, rangeM, roundOverride = null) {
  let hullDamage = 0;
  let crewDamage = 0;
  let ready = 0;
  let slowestReload = 0;
  for (const p of beamOf(hull)) {
    const piece = pieceById(p.pieceId);
    const ammo = ammoById(roundOverride ?? p.ammoId);
    if (!piece || !ammo) continue;
    const reach = piece.rangeM * (ammo.rangeFactor ?? 1);
    if (reach < rangeM) continue;
    ready += 1;
    slowestReload = Math.max(slowestReload, piece.reloadS);
    const falloff = 1 - 0.5 * (rangeM / reach);
    const damage = damageRoll(piece, ammo, falloff, 1);
    hullDamage += damage.hull / targetToughness;
    crewDamage += damage.crew;
  }
  return { guns: ready, hullDamage, crewDamage, reloadS: slowestReload };
}

/**
 * The best round each hull can actually load, per gun.
 *
 * The yard is broken by her GARRISON, not by her walls, so the round that matters is the one that
 * kills men. `metralla` puts 80 % of its weight into crew and `bala-hierro` 5 %, and only some guns
 * can carry it — which is the whole reason the ammunition work (S352) exists.
 */
function bestRoundFor(hull) {
  const options = [];
  for (const p of beamOf(hull)) {
    const piece = pieceById(p.pieceId);
    if (!piece) continue;
    for (const ammoId of piece.ammo) {
      options.push(ammoId);
    }
  }
  const unique = [...new Set(options)];
  let best = null;
  for (const ammoId of unique) {
    const measured = volleyAgainst(hull, 1, RANGE_M, ammoId);
    if (!best || measured.crewDamage > best.crewDamage) best = { ammoId, ...measured };
  }
  return best;
}

const yard = createFortCombatant({});
const surrenderPct = garrisonSurrenderPct(yard);
const crewToBreak = yard.initialCrew * (1 - surrenderPct / 100);
/** Crew damage points needed to remove those men (`COMBAT.casualtyPoints` each). */
const crewDamageToBreak = crewToBreak * COMBAT.casualtyPoints;

/** The yard's own volley: every gun on BOTH beams bears, at every hull in reach. */
function yardVolley() {
  const piece = pieceById(FORT.pieceId);
  const ammo = ammoById(piece.ammo?.[0] ?? "bala-hierro");
  const perSide = yard.pieces.filter((p) => p.side === "babor").length;
  const falloff = 1 - 0.5 * (RANGE_M / piece.rangeM);
  const damage = damageRoll(piece, ammo, falloff, 1);
  return {
    guns: perSide * 2,
    damage,
    reloadS: piece.reloadS,
    /** World seconds between volleys: the reload is compressed by the arcade time scale. */
    secondsBetween: piece.reloadS / COMBAT.timeScale,
  };
}

const yardShot = yardVolley();

const report = {
  label,
  rangeM: RANGE_M,
  yard: {
    hullToughness: yard.hullToughness,
    condition: yard.condition,
    guns: yardShot.guns,
    gunReachM: pieceById(FORT.pieceId).rangeM,
    reloadS: yardShot.reloadS,
    secondsBetweenVolleys: Number(yardShot.secondsBetween.toFixed(2)),
    crew: yard.initialCrew,
    surrenderPct,
    crewToBreak: Math.round(crewToBreak),
    crewDamageToBreak: Math.round(crewDamageToBreak),
    perVolleyOnAReferenceHull: {
      hull: Number(yardShot.damage.hull.toFixed(1)),
      rigging: Number(yardShot.damage.rigging.toFixed(1)),
      crew: Number(yardShot.damage.crew.toFixed(1)),
    },
  },
  /** One row per hull: what she does to the yard, and how long she lasts against it. */
  hulls: HULLS.map((hull) => {
    const mine = volleyAgainst(hull, yard.hullToughness, RANGE_M);
    const toughness = hullToughness(hull);
    // The yard fires EVERY gun she has, on both beams, at every hull in reach (`fireFortAtSquadrons`
    // walks `["babor", "estribor"] x every hull`): the volley that lands on one hull is all of them.
    const hullPerYardVolley = (yardShot.damage.hull * yardShot.guns) / toughness;
    const crewPerYardVolley = yardShot.damage.crew * yardShot.guns;
    const volleysToSinkMe = hullPerYardVolley > 0 ? 100 / hullPerYardVolley : Infinity;
    // A hull with no soldiers strikes at `baseSurrenderPct` of her crew.
    const strikePct = garrisonSurrenderPct({ crew: hull.defaultLoadout?.crew ?? {}, initialCrew: 1 });
    const crewTotal = Object.values(hull.defaultLoadout?.crew ?? {}).reduce((sum, n) => sum + n, 0);
    const volleysToStrikeMe = crewPerYardVolley > 0
      ? (crewTotal * (strikePct / 100) * COMBAT.casualtyPoints) / crewPerYardVolley
      : Infinity;
    const myVolleysToBreakHer = mine.crewDamage > 0 ? crewDamageToBreak / mine.crewDamage : Infinity;
    const mySecondsToBreakHer = mine.guns > 0 ? (myVolleysToBreakHer * mine.reloadS) / COMBAT.timeScale : Infinity;
    const mySecondsToDie = Math.min(volleysToSinkMe, volleysToStrikeMe) * yardShot.secondsBetween;
    return {
      hull: hull.id,
      toughness: Number(toughness.toFixed(2)),
      gunsOnABeam: mine.guns,
      reloadS: mine.reloadS,
      crewDamagePerVolley: Number(mine.crewDamage.toFixed(2)),
      volleysToBreakHer: Number.isFinite(myVolleysToBreakHer) ? Number(myVolleysToBreakHer.toFixed(0)) : null,
      secondsToBreakHer: Number.isFinite(mySecondsToBreakHer) ? Number(mySecondsToBreakHer.toFixed(0)) : null,
      secondsToDie: Number.isFinite(mySecondsToDie) ? Number(mySecondsToDie.toFixed(0)) : null,
      /** Under 1 the siege is a fight; over 1 it is a chore the player cannot win. */
      ratio: Number.isFinite(mySecondsToBreakHer) && Number.isFinite(mySecondsToDie) && mySecondsToDie > 0
        ? Number((mySecondsToBreakHer / mySecondsToDie).toFixed(2))
        : null,
      /** The same siege with the round that kills men, which is what the yard actually yields to. */
      bestRound: (() => {
        const best = bestRoundFor(hull);
        if (!best || !(best.crewDamage > 0) || !(best.guns > 0)) return null;
        const volleys = crewDamageToBreak / best.crewDamage;
        const seconds = (volleys * best.reloadS) / COMBAT.timeScale;
        return {
          ammo: best.ammoId,
          crewDamagePerVolley: Number(best.crewDamage.toFixed(2)),
          volleysToBreakHer: Number(volleys.toFixed(0)),
          secondsToBreakHer: Number(seconds.toFixed(0)),
          ratio: Number.isFinite(mySecondsToDie) && mySecondsToDie > 0 ? Number((seconds / mySecondsToDie).toFixed(2)) : null,
        };
      })(),
    };
  }),
  pieces: PIECES.map((piece) => ({
    piece: piece.id,
    reloadS: piece.reloadS,
    reachM: piece.rangeM,
    ammo: [...piece.ammo],
  })),
  ammo: AMMO.map((ammo) => ({ ammo: ammo.id, massFactor: ammo.massFactor, split: ammo.damageSplit })),
};

console.log(JSON.stringify(report, null, 2));
