/**
 * S74: the shipyard as a combatant.
 *
 * The yard stops being a circle of "keep out" and becomes a static hull with a battery, a
 * garrison and a hull of her own. She fights with the same rules as any ship, she can be
 * carried by a boarding party that breaks her garrison, and while she is in enemy hands
 * the port is closed.
 *
 * Pure and testable: the sea screen and the shipyard screen only apply this.
 */

import { COMBAT, applyDamage } from "./combat.js";
import { pieceById } from "../data/naval-data.js";
import { REPAIR } from "./repair.js";
import { crewHirePrice, normaliseGold } from "./economy.js";
import { BOARDING, boardingOdds, canBoard } from "./boarding.js";
import { soldiersWorth } from "./oars.js";
import { crewedPieces } from "./gunnery.js";

export const FORT = {
  /** Hull condition the yard starts with, before the setting and the victories (S74). */
  hull: 100,
  /**
   * Hull toughness, read like a ship's: how much punishment one point of hull takes. A
   * fortification is masonry and earth, not planking: measured, a galleon of the abyss
   * sinks a hull of toughness 4 in three seconds of world time, which is not a siege.
   * A hundred is measured: one abyss galleon then breaks her garrison in about 55 s of
   * world time, which is a siege the player can sail home to interrupt.
   */
  toughness: 100,
  /** Guns per broadside at the start. Grows by one every `gunsPerVictories` wins. */
  gunsPerSide: 3,
  /** Victories of the player that add one more gun to each broadside. */
  gunsPerVictories: 5,
  /**
   * Garrison: gunners and soldiers, the crew a boarding party has to break. Measured: with
   * fewer than about two hundred men the garrison, not the hull, is what gives way, and a
   * single galleon of the abyss carries her in under a minute.
   */
  /**
   * S335: gunners come from the GUNS, not from a fixed number.
   *
   * The yard's crew used to be `gunners: 12` whatever her battery was, so buying a gun gave her a
   * crew that could not serve it and a captured yard kept twelve men for three guns. The player
   * asked for the rule (verbatim): "los artilleros vendran en funcion de los cañones que tenga el
   * astillero, no de un valor fijo".
   *
   * `gunnersPerGun` is how many men it takes to serve one gun of the yard's battery. It is a rate,
   * not a count, so the crew follows every change of ordnance — the base battery, the victories'
   * bonus, and every gun the player buys.
   */
  gunnersPerGun: 2,
  soldiers: 200,
  /** Rounds each gun carries. A fort is resupplied, so this is generous. */
  shotsPerGun: 40,
  /** What the yard's guns are: coastal ordnance, heavy enough to matter. */
  pieceId: "media-culebrina-9",
  /** Which enemies may assault the yard at all (S74): only the abyss sends a squadron. */
  attackerZoneId: "abismo",
};

/**
 * Fort reinforcement (S100, S102): repairing the yard and buying her extra guns.
 *
 * The whole block is a live constant, so the settings screen (S33) can retune it like
 * every other number in the game. A fort has no purchase price to measure a repair
 * against, so her repair fee is her own pinch: `repairPinch` doblones for a hull taken
 * from wreck to full, in proportion to the damage, never below the ship rule's minimum.
 */
export const FORT_UPGRADE = {
  /** Doblones for each extra gun. One purchase arms both sides, like the victories do. */
  gunCost: 400,
  /** Extra guns per side beyond the battery she earns by victories. */
  maxPerSide: 6,
  /** What putting her from wreck to full costs: her pinch, not a ship price. */
  repairPinch: 800,
};

/**
 * How many men a yard may hold of each role (S242).
 *
 * The player asked to buy the yard's garrison (verbatim): "el astillero tambien necesita
 * artilleros y soldados, deberia poder comprar artilleros y soldados para la defensa como en un
 * barco", and chose the caps (verbatim): "Techo configurable para los dos". They are a live
 * constant like the rest of the fort's numbers, so the settings screen retunes them (S33), and
 * their factory values are the crew a yard is born with — without touching anything, a yard
 * cannot grow, which keeps the shipped balance exactly where it was.
 */
export const FORT_GARRISON = {
  maxGunners: 12,
  maxSoldiers: 200,
};

/** The roles a yard's garrison is made of, and the ones she can hire (S242). */
export const FORT_GARRISON_ROLES = Object.freeze(["artillero", "soldado"]);

const clampGuns = (value, max) => Math.max(0, Math.min(max, Math.floor(Number(value) || 0)));

/** How many guns the player bought for the yard (S100). A save without them reads zero. */
export function fortBoughtGuns(fort) {
  return clampGuns(fort?.boughtGuns, FORT_UPGRADE.maxPerSide * 2);
}

/** Guns per side the yard fights with: base, victories' bonus and bought ones (S100). */
export function fortGunsPerSide({ victories = 0, boughtGuns = 0 } = {}) {
  const wins = Math.max(0, Math.floor(Number(victories) || 0));
  const earned = Math.floor(wins / Math.max(1, FORT.gunsPerVictories));
  return Math.max(0, Math.floor(Number(FORT.gunsPerSide) || 0)) + earned + clampGuns(boughtGuns, FORT_UPGRADE.maxPerSide);
}

/**
 * Room left under the cap (S100). The cap is on the total per side — base, victories and
 * purchases together — so settings that raise `gunsPerSide` eat the headroom first.
 */
export function fortGunHeadroom(fort, { victories = 0 } = {}) {
  const bought = fortBoughtGuns(fort);
  const perSide = fortGunsPerSide({ victories, boughtGuns: bought });
  const cap = Math.max(0, Math.floor(Number(FORT.gunsPerSide) || 0)) + Math.floor(Math.max(0, Math.floor(Number(victories) || 0)) / Math.max(1, FORT.gunsPerVictories)) + FORT_UPGRADE.maxPerSide;
  return Math.max(0, cap - perSide);
}

/** What the next gun costs (S102): the live setting, so the screen prices with it. */
export function fortGunCost() {
  const cost = Number(FORT_UPGRADE.gunCost);
  return Number.isFinite(cost) && cost > 0 ? Math.floor(cost) : 0;
}

/**
 * The men who serve the yard's battery (S335).
 *
 * One gun needs `gunnersPerGun` men, and the battery is whatever `fortGunsPerSide` says: the base
 * guns, the victories' bonus and the ones the player bought, on both beams. A yard with six guns
 * mans twelve men; buy two more and she needs sixteen, because a gun nobody serves is not a gun.
 *
 * Pure and UI-free: the same ordnance in, the same crew out.
 */
export function fortGunners({ victories = 0, boughtGuns = 0 } = {}) {
  return gunnersForGuns(fortGunsPerSide({ victories, boughtGuns }) * 2);
}

/** The men it takes to serve `guns` guns, whatever beam they stand on (S335). */
function gunnersForGuns(guns) {
  const rate = Number(FORT.gunnersPerGun);
  const perGun = Number.isFinite(rate) && rate > 0 ? rate : 2;
  return Math.max(0, Math.round(guns * perGun));
}

/** What the fort's repair costs right now (S100/S102): a quote, nothing is changed. */
export function fortRepairQuote(fort) {
  const segments = ["hull", "crew"];
  const condition = fort?.condition ?? {};
  const worst = Math.min(
    ...segments.map((segment) => {
      const value = Number(condition[segment]);
      return Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 100;
    }),
  );
  const share = Math.max(0, Math.min(1, (100 - worst) / 100));
  const pinch = Number(FORT_UPGRADE.repairPinch);
  const base = Number.isFinite(pinch) && pinch > 0 ? pinch : FORT_UPGRADE.repairPinch;
  const cost = Math.max(REPAIR.minCost, Math.round(base * share));
  const open = fort && fort.status === "fighting" && share > 0;
  return { cost: share > 0 ? cost : 0, damageShare: share, repairable: open };
}

/**
 * Repair the yard (S100): her hull and her garrison back to full, one purse charge.
 * The yard does not have rigging or morale of her own; a taken yard is refused, because
 * the port is closed (S74) and nobody sells anything to an enemy's fortification.
 */
export function fortRepair(fort, purse) {
  if (!fort) return { fort, gold: normaliseGold(purse), applied: false };
  const quote = fortRepairQuote(fort);
  const gold = normaliseGold(purse);
  if (!quote.repairable || gold < quote.cost) return { fort, gold, applied: false };
  fort.condition = { ...fort.condition, hull: 100, crew: 100 };
  return { fort, gold: gold - quote.cost, applied: true, cost: quote.cost };
}

/**
 * Buy one more gun for the yard (S100). One purchase arms both sides, `gunCost` from the
 * purse; refused without room under the cap or without the money, untouched in that case.
 */
export function buyFortGun(fort, purse) {
  const gold = normaliseGold(purse);
  if (!fort || fortGunHeadroom(fort) <= 0 || gold < fortGunCost()) {
    return { fort, gold, applied: false };
  }
  const before = fortBoughtGuns(fort);
  fort.boughtGuns = before + 1;
  // S335: a gun nobody serves is not a gun, so the men who serve it arrive with her. The gunners
  // follow the battery (two per gun), and a purchase adds exactly the men the new gun needs on BOTH
  // beams — the yard fires by broadside, so one bought gun is one gun per side.
  const gained = fortGunners({ boughtGuns: fort.boughtGuns }) - fortGunners({ boughtGuns: before });
  if (gained > 0) {
    fort.crew = { ...(fort.crew ?? {}), artillero: Math.max(0, Math.floor(Number(fort.crew?.artillero) || 0)) + gained };
    fort.initialCrew = Math.max(1, Math.floor(Number(fort.initialCrew) || 0) + gained);
  }
  return { fort, gold: gold - fortGunCost(), applied: true, cost: fortGunCost() };
}

/**
 * The men a yard holds, as whole numbers and a total (S242).
 *
 * A save that carries no `crew` — one written before a yard had a garrison — reads as none of
 * either, which is the same thing `crewedPieces` and `garrisonSurrenderPct` already answer for an
 * empty deck. The count is never invented here: what the yard has is what she has.
 */
export function fortGarrison(fort) {
  const count = (role) => {
    const value = Math.floor(Number(fort?.crew?.[role]));
    return Number.isFinite(value) && value > 0 ? value : 0;
  };
  const artillero = count("artillero");
  const soldado = count("soldado");
  return { artillero, soldado, total: artillero + soldado };
}

/**
 * The cap of one role, or 0 for a role a yard's garrison does not have (S242).
 *
 * A role the yard cannot hold is not a cap of zero to argue about: it is a role she has no
 * business hiring, so `buyFortCrew` refuses it by name rather than by arithmetic.
 */
function garrisonCap(role, fort = null) {
  if (role === "artillero") {
    // S335: the room for gunners follows the battery. A fixed cap of 12 was already full with the
    // six guns a yard starts with, so buying guns could never be matched by the men to serve them —
    // the gun was bought and nobody could crew it.
    const needed = fortGunners({
      victories: Number(fort?.victories) || 0,
      boughtGuns: fortBoughtGuns(fort ?? {}),
    });
    const floor = Math.max(0, Math.floor(Number(FORT_GARRISON.maxGunners) || 0));
    return Math.max(floor, needed);
  }
  if (role === "soldado") return Math.max(0, Math.floor(Number(FORT_GARRISON.maxSoldiers) || 0));
  return 0;
}

/** Room left under a role's cap (S242). Negative room reads as none. */
export function fortCrewHeadroom(fort, role) {
  if (!FORT_GARRISON_ROLES.includes(role)) return 0;
  return Math.max(0, garrisonCap(role, fort) - fortGarrison(fort)[role]);
}

/**
 * Hire men for the yard's garrison (S242).
 *
 * The player asked to buy the yard's garrison like a hull's (verbatim): "deberia poder comprar
 * artilleros y soldados para la defensa como en un barco". So this is the same trade the shipyard
 * already does: the crew hire price of the batch (`crewHirePrice`, the same 45 and 35 of the rest
 * of the game), refused without room under the cap or without the purse.
 *
 * Three answers are not a purchase and none of them touches the yard or the purse: an unknown or
 * unhireable role, an order of nothing, and a cap already reached. A batch that does not fit is
 * trimmed to what fits and charged for what it hired, so the player is never charged for men she
 * did not get.
 *
 * The condition is not touched: it is the share of the initial complement still standing, and
 * hiring men does not heal the ones who fell. It is recomputed from the counts, so the bar tells
 * the truth about the yard after a purchase instead of keeping a stale percentage.
 */
export function buyFortCrew(fort, role, qty, purse) {
  const gold = normaliseGold(purse);
  const refused = { fort, gold, applied: false };
  if (!fort || !FORT_GARRISON_ROLES.includes(role)) return refused;
  const wanted = Math.max(0, Math.floor(Number(qty) || 0));
  if (wanted === 0) return refused;
  const room = fortCrewHeadroom(fort, role);
  if (room <= 0) return refused;
  const hiring = Math.min(wanted, room);
  const cost = crewHirePrice({ [role]: hiring });
  if (!(cost > 0) || gold < cost) return refused;

  const crew = { ...(fort.crew ?? {}) };
  crew[role] = fortGarrison(fort)[role] + hiring;
  // The complement she is measured against grows with her: 100 % is a yard with every man she is
  // allowed to hold, which is what the bar meant before she could hire at all.
  const initialCrew = Math.max(1, fortGarrison({ crew }).total);
  fort.crew = crew;
  fort.initialCrew = initialCrew;
  return { fort, gold: gold - cost, applied: true, hired: hiring, cost };
}

/**
 * Build the yard's combatant (S74). It is a static hull: no speed, no manoeuvre, and the
 * same damage pipeline as a ship, so the rules cannot drift apart.
 *
 * `gunsPerSide` grows with the player's victories: every `gunsPerVictories` wins adds one
 * gun to each broadside, and now with the guns the player bought (S100).
 */
export function createFortCombatant({ victories = 0, boughtGuns = 0, gunsPerSide = FORT.gunsPerSide, hull = FORT.hull, toughness = FORT.toughness } = {}) {
  const perSide = fortGunsPerSide({ victories, boughtGuns, gunsPerSide });
  const piece = pieceById(FORT.pieceId);

  const pieces = [];
  for (const side of ["babor", "estribor"]) {
    for (let i = 0; i < perSide; i += 1) {
      pieces.push({
        pieceId: FORT.pieceId,
        side,
        ammoId: piece?.ammo?.[0] ?? "bala-hierro",
        reloadTimer: 0,
        shotsLeft: FORT.shotsPerGun,
      });
    }
  }

  // S335: the gunners serve the battery that is actually mounted, not a number written in stone.
  const gunners = fortGunners({ victories, boughtGuns });
  const soldiers = Math.max(0, Math.floor(Number(FORT.soldiers) || 0));
  const crew = { marino: 0, artillero: gunners, soldado: soldiers };
  const initialCrew = Math.max(1, gunners + soldiers);
  const hullValue = Number.isFinite(Number(hull)) ? Math.min(100, Math.max(0, Number(hull))) : FORT.hull;

  return {
    kind: "fort",
    name: "Astillero",
    pieces,
    crew,
    initialCrew,
    crewMin: 1,
    maxSpeedKn: 0,
    hullToughness: Number.isFinite(Number(toughness)) && Number(toughness) > 0 ? Number(toughness) : FORT.toughness,
    condition: { hull: hullValue, rigging: 100, crew: 100, morale: 100 },
    crewDamagePool: 0,
    damageDealt: { babor: 0, estribor: 0 },
    status: "fighting",
    /** A fort never moves; the sea screen keeps her at the origin. */
    static: true,
    x: 0,
    y: 0,
    heading: 0,
  };
}

/**
 * Whether one enemy may assault the yard (S74). Only the abyss sends a squadron: a coastal
 * privateer has no business storming a fortification, and letting her try would turn the
 * home port into a permanent nuisance.
 */
export function canAssaultFort(zoneId) {
  return zoneId === FORT.attackerZoneId;
}

/** True once the yard's garrison has broken and she has struck (S74). */
export function fortCaptured(fort) {
  return Boolean(fort) && fort.status === "surrendered";
}

/** True once the yard's hull is gone (S74). A ruined yard is not a captured one. */
export function fortDestroyed(fort) {
  return Boolean(fort) && fort.status === "sunk";
}

/**
 * True while the port is closed to the player (S74): a captured yard takes the repairs and
 * the sailing with her. A destroyed yard is also closed, for the same reason.
 */
export function portClosed(fort) {
  return fortCaptured(fort) || fortDestroyed(fort);
}

/**
 * Whether the yard is a target the enemy may aim at (S234).
 *
 * The sea used `!portClosed(fort)` for this, and `portClosed` answers false for a null fort —
 * "not captured" is not the same question as "there is a yard here". A yard the player owns
 * and never had to take has NO fort (S231), so her own harbour counted as a target and
 * building that target read `fort.name` off nothing: `Cannot read properties of null (reading
 * 'name')`, and the frame loop died before anything else ran.
 *
 * A yard is worth aiming at when she exists and is still standing. A captured or destroyed one
 * is closed: the enemy already has her, or there is nothing left to hit.
 */
export function fortIsTarget(fort) {
  if (!fort || typeof fort !== "object") return false;
  if (typeof fort.status !== "string") return false;
  return !portClosed(fort);
}

/**
 * The yard's next broadside at one beam, as expected damage: what the sea uses to decide
 * whether she fires. Reuses the ship rule for who can shoot and for the round's effect.
 */
export function fortReadyGuns(fort, side) {
  if (!fort || fort.status !== "fighting") return [];
  const available = new Set(crewedPieces(fort.pieces, fort.crew.artillero ?? 0));
  return fort.pieces.filter((p) => available.has(p) && (p.side === side || p.side === "swivel") && p.reloadTimer <= 0 && p.shotsLeft > 0);
}

/** One gun's worth of fire from the yard at a ship `distanceM` away (S74). */
export function fortFire(fort, side, distanceM, rnd) {
  const guns = fortReadyGuns(fort, side).filter((p) => {
    const piece = pieceById(p.pieceId);
    return piece && piece.rangeM >= distanceM;
  });
  const volley = [];
  if (guns.length === 0) return { fort, volley };

  for (const p of guns) {
    const piece = pieceById(p.pieceId);
    p.reloadTimer = piece.reloadS / COMBAT.timeScale;
    p.shotsLeft -= 1;
    const x = distanceM / piece.rangeM;
    const chance = COMBAT.baseAccuracy * (1 - Math.pow(x, 1.6));
    const hit = rnd() < chance;
    volley.push({ pieceId: p.pieceId, side, ammoId: p.ammoId, hit, distanceM });
  }
  return { fort, volley };
}

/**
 * Hit the yard with a ship's volley (S74). She takes damage through the same `applyDamage`
 * a hull does, so her garrison breaks at the same threshold and her hull goes at zero.
 */
export function damageFort(fort, damage) {
  if (!fort || fort.status !== "fighting") return { fort, casualties: 0 };
  return applyDamage(fort, damage);
}

/**
 * What the enemy leaves behind when she takes the yard (S93): a garrison of her own men.
 *
 * The occupation is a separate pool from the yard's own crew on purpose. The yard struck
 * *because* her garrison broke, so measuring the counter-attack on that same pool would
 * start the fight already lost. It is also the number the player has to break: retaking a
 * fortress is beating the men inside it, not knocking down the walls of your own harbour.
 */
export const OCCUPATION = {
  /**
   * Men the occupiers leave in her. A garrison of 212 is a fortress's *defence*, not a
   * force that holds a yard already taken: measured, breaking 212 men with a mid-sized
   * battery took 475 broadsides, which is not a fight, it is a chore. Sixty men is a
   * detachment the player can actually beat — measured, about 20 broadsides with a
   * 20-gun battery — while still being a real fight she can lose.
   */
  garrisonPct: 28,
  /** How much punishment one point of occupying crew takes, at the ship rate. */
  toughness: 1,
  /** Rounds each of her guns carries while she is held. An occupation is not resupplied. */
  shotsPerGun: 8,
  /**
   * The garrison the retaking party leaves behind, as a percentage. Retaking her is not a
   * rebuild (S94): she comes back with her hull as it was, and the men who took her back
   * stay to hold her. Without a floor she would strike again on the very next status
   * refresh, because she struck for having a broken garrison in the first place.
   */
  recoveredGarrisonPct: 45,
};

/**
 * The occupiers' fighting state for one taken yard (S93). Built on demand from the yard
 * itself, so there is exactly one record of "how strong is the enemy inside her" and it
 * lives where the rest of her state lives.
 */
function occupierState(fort) {
  if (!fort) return null;
  if (!fort.occupation) {
    fort.occupation = {
      // A full-strength occupation reads 100, whatever size the detachment is.
      condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
      // S335: the occupiers serve the battery that is actually mounted, like any garrison. They used
      // to read `FORT.gunners`, a fixed number that no longer exists: the field went undefined, the
      // occupiers had no gunners and a taken yard fell silent (S93).
      crew: {
        marino: 0,
        artillero: Math.max(1, fortGunners({ boughtGuns: fortBoughtGuns(fort) })),
        soldado: Math.max(1, Math.round(FORT.soldiers * (OCCUPATION.garrisonPct / 100))),
      },
      initialCrew: Math.max(
        1,
        Math.max(1, fortGunners({ boughtGuns: fortBoughtGuns(fort) })) +
          Math.round(FORT.soldiers * (OCCUPATION.garrisonPct / 100)),
      ),
      crewDamagePool: 0,
    };
  }
  return fort.occupation;
}

/**
 * Hand the yard to the enemy (S93). Called by the sea the moment she strikes, so the
 * occupiers exist before the player can shoot at them. Idempotent: occupying a yard that
 * is already held must not heal the men the player has already killed.
 */
export function occupyFort(fort) {
  if (!fort) return fort;
  if (!fortCaptured(fort) && !fortDestroyed(fort)) return fort;
  occupierState(fort);
  return fort;
}

/**
 * Whether a yard can be ATTACKED at all (S226).
 *
 * The player reported the gap (verbatim): "la funcionalidad cuando me acerco a un astillaro
 * enemigo, se supone que voy a entablar una batalla parecida a una batalla contra un enemigo y si
 * gano o se rinden puedo entrar en el astillero, si no, no puedo entrar".
 *
 * `fortHeldByEnemy` was written for ONE case: retaking your own yard after the enemy took it.
 * That yard is `surrendered` and holds an occupation, and that is what it answers. An ORIGINAL
 * enemy shipyard is different — she is `fighting`, with her own garrison — and it answered false,
 * so the guns never saw her and no gate ever closed. Two symptoms, one hole.
 *
 * A yard is a target when she is not the player's and there is a garrison to break: either the
 * occupiers of a yard that struck, or the standing garrison of a yard that never did.
 */
export function fortAttackable(fort) {
  if (!fort) return false;
  // A yard the enemy took from the player: there are occupiers to break (S93).
  if (fortHeldByEnemy(fort)) return true;
  // An original enemy yard: she is fighting and still has men to man her guns. A yard that is
  // already ours, sunk or struck answers false, so her own port is never a target.
  if (fort.status !== "fighting") return false;
  const hull = Number(fort.condition?.hull);
  const crew = Number(fort.condition?.crew);
  return (Number.isFinite(hull) && hull > 0) || (Number.isFinite(crew) && crew > 0);
}

/** True while the yard is held by the enemy and the player has to take her back (S93). */
export function fortHeldByEnemy(fort) {
  if (!fort) return false;
  return (fortCaptured(fort) || fortDestroyed(fort)) && Boolean(fort.occupation);
}

/**
 * How much fight is left at one yard, 0..100, for the chart's bar (S304).
 *
 * Two different fights share one bar, and they are measured differently on purpose:
 *
 * - A yard the enemy took: what has to be broken is the OCCUPATION, so the bar is
 *   `fortOccupierCondition`, the number S123 shipped and the duel panel already reads.
 * - A yard still standing, being worn down by the player's guns: there is no occupation, and the
 *   wear lives in `condition.crew`, the percentage of her initial complement. That is the measure
 *   the fort's own fight uses, so the bar and the battle cannot disagree.
 *
 * It is NOT `fortOccupierCondition` alone, which answers 100 for every yard still standing —
 * including the enemy port the player is bombarding right now, whose bar would never move.
 *
 * Pure and UI-free. A yard with no fort (her own port that was never taken) has no garrison to
 * draw and answers 0.
 */
export function fortGarrisonShare(fort) {
  if (!fort) return 0;
  const share = fortHeldByEnemy(fort) ? fortOccupierCondition(fort) : Number(fort.condition?.crew);
  if (!Number.isFinite(share)) return 0;
  return Math.max(0, Math.min(100, share));
}

/**
 * Whether the chart draws a garrison bar over one yard at all (S305).
 *
 * S123 settled that a yard in good order is only the ring of her colour: "En pie: la marca es el
 * color del puerto y no hay barra". A chart of 170 px carries up to twelve yards, so a bar is
 * reserved for the yard that has a fight to show — the one the enemy took (S93), whose garrison
 * is what has to be broken to take her back, or one already worn down by the player's guns.
 *
 * Pure and UI-free.
 */
export function fortShowsBar(fort) {
  if (!fort) return false;
  // A record with no garrison to read is not a yard the chart knows anything about: a broken
  // save, a bare hull record. It draws her ring and no bar, rather than an empty one.
  const known = fortHeldByEnemy(fort) || Number.isFinite(Number(fort.condition?.crew));
  if (!known) return false;
  if (fortHeldByEnemy(fort)) return true;
  return fortGarrisonShare(fort) < 100;
}

/** How much fight the occupiers have left, 0..100. A yard in our hands reads 100. */
export function fortOccupierCondition(fort) {
  if (!fortHeldByEnemy(fort)) return 100;
  const crew = Number(fort.occupation?.condition?.crew);
  return Number.isFinite(crew) ? crew : 100;
}

/** True once the occupiers have been broken and the yard is ours again (S93). */
export function fortRecovered(fort) {
  if (!fort) return false;
  return fort.status === "fighting";
}

/**
 * Whether a hit just handed the yard back to the player (S230-C), as the transition it is.
 *
 * The player reported (verbatim): "puedo entrar en el astillero, pero no conquistarlo". The
 * screen decided the hand-over with `!fortAttackable(fort)`, and that gate can never open for a
 * yard that was HELD: `damageOccupiedFort` leaves her `fighting` with a garrison, and a
 * `fighting` fort is attackable by definition (S226). So the condition was false in exactly the
 * state the recovery produces, and `conquerYard` never ran.
 *
 * The answer is the change of hands itself: `fortHeldByEnemy` was true before the hit and is
 * false now. Reading it as a transition means the screen does not have to reason about which of
 * the two ways a yard can be taken it is looking at.
 */
export function recoveredFrom(fort, wasHeld) {
  if (!fort) return false;
  // Without a recorded state before the hit there is nothing to compare: fail closed.
  if (wasHeld !== true) return false;
  return !fortHeldByEnemy(fort);
}

/**
 * Hit the men holding the yard (S93). Their hull is not touched: the player is retaking
 * her own harbour, not bombarding it, and a fortress shelled into rubble is not recovered.
 * Once their garrison breaks, the yard changes hands in the same call.
 */
export function damageOccupiedFort(fort, damage) {
  if (!fortHeldByEnemy(fort)) return { fort, casualties: 0, recovered: false };
  const state = fort.occupation;
  const crew = Number(damage?.crew);
  if (Number.isFinite(crew) && crew > 0) state.crewDamagePool += crew / OCCUPATION.toughness;

  let casualties = 0;
  let recovered = false;
  while (state.crewDamagePool >= COMBAT.casualtyPoints) {
    state.crewDamagePool -= COMBAT.casualtyPoints;
    casualties += 1;
  }
  if (casualties > 0) {
    const alive = state.crew.soldado + state.crew.artillero + state.crew.marino;
    if (alive <= 0) {
      state.condition.crew = 0;
    } else {
      const take = Math.min(casualties, alive);
      // The soldiers are the ones who hold a wall: they take the losses first.
      const fromSoldiers = Math.min(take, state.crew.soldado);
      state.crew.soldado -= fromSoldiers;
      state.crew.artillero = Math.max(0, state.crew.artillero - (take - fromSoldiers));
      state.condition.crew = Math.max(
        0,
        Math.round((100 * (state.crew.soldado + state.crew.artillero + state.crew.marino)) / state.initialCrew),
      );
    }
  }

  if (state.condition.crew <= COMBAT.surrenderCrewPct) {
    // The men who took her are broken and the yard is ours again (S93).
    fort.status = "fighting";
    fort.condition.hull = Math.max(1, fort.condition.hull);
    fort.condition.crew = Math.max(OCCUPATION.recoveredGarrisonPct, fort.condition.crew);
    // The gunners serve the battery that is mounted, exactly as `createFortCombatant` mans it (S335).
    const gunners = gunnersForGuns((fort.pieces ?? []).length);
    fort.crew = { marino: 0, artillero: gunners, soldado: Math.round(FORT.soldiers * (OCCUPATION.recoveredGarrisonPct / 100)) };
    fort.initialCrew = Math.max(1, gunners + FORT.soldiers);
    fort.crewDamagePool = 0;
    // Her guns come back with her, reloaded, with the rounds a yard keeps in her magazine.
    for (const piece of fort.pieces ?? []) {
      piece.reloadTimer = 0;
      piece.shotsLeft = FORT.shotsPerGun;
    }
    delete fort.occupation;
    recovered = true;
  }

  return { fort, casualties, recovered };
}

/**
 * The occupiers' next broadside (S93). They shoot with the yard's own guns, so the player
 * who comes to take her back is under the same fire she would face from any fortification.
 */
export function occupierReadyGuns(fort, side) {
  if (!fortHeldByEnemy(fort)) return [];
  const state = fort.occupation;
  const available = new Set(crewedPieces(fort.pieces, state.crew.artillero ?? 0));
  return (fort.pieces ?? []).filter(
    (p) => available.has(p) && (p.side === side || p.side === "swivel") && p.reloadTimer <= 0 && p.shotsLeft > 0,
  );
}

/** One volley from the men holding the yard, at a ship `distanceM` away (S93). */
export function occupierFire(fort, side, distanceM, rnd) {
  const guns = occupierReadyGuns(fort, side).filter((p) => {
    const piece = pieceById(p.pieceId);
    return piece && piece.rangeM >= distanceM;
  });
  const volley = [];
  if (guns.length === 0) return { fort, volley };

  for (const p of guns) {
    const piece = pieceById(p.pieceId);
    p.reloadTimer = piece.reloadS / COMBAT.timeScale;
    p.shotsLeft -= 1;
    const x = distanceM / piece.rangeM;
    const chance = COMBAT.baseAccuracy * (1 - Math.pow(x, 1.6));
    volley.push({ pieceId: p.pieceId, side, ammoId: p.ammoId, hit: rnd() < chance, distanceM });
  }
  return { fort, volley };
}

/** What a yard is worth to a boarding party: her guns and her stores (S74). */
export function fortPrize(fort) {
  if (!fort) return 0;
  const guns = (fort.pieces ?? []).length;
  const crew = (fort.crew?.soldado ?? 0) + (fort.crew?.artillero ?? 0);
  return guns * 40 + crew * 3;
}

/**
 * Whether a struck yard can be walked onto (S243), and why not when she cannot.
 *
 * The player asked for the garrison to fight for her (verbatim): "Además, que luchen en el
 * abordaje". Until this rule a yard whose garrison reached the surrender threshold changed hands
 * on that same frame — the garrison gave way and the port was the player's, with nobody stepping
 * aboard. The boarding rule for prizes already existed (S160-B, `canBoard`), and it answers
 * exactly this question: the soldiers a party carries against every man still on the deck.
 *
 * So a yard is boarded, not inherited. `canBoard` reads `status` and the crew counts and does not
 * care whether the deck belongs to a hull or a fortress, which is why this reuses it instead of
 * writing a second set of odds that could drift from the first.
 */
export function fortBoardable(mine, fort) {
  if (!fort || fort.status !== "surrendered") return { allowed: false, reason: "not-struck" };
  // S247: the party is the SQUADRON, not only the hull under the helm. The player reported it
  // (verbatim): "cuando abordas un astillero la se suman todos los soldados de toda la flota, no
  // solo la de la capitana", and chose the rule (verbatim): "Que sume las escoltas". A squadron
  // that comes to storm a yard with its infantry is a party, and the men are aboard every hull of
  // it. A single combatant is still a party of one, so a caller with no squadron needs no array.
  const party = Array.isArray(mine) ? mine.filter(Boolean) : [mine];
  if (party.length === 0) return { allowed: false, reason: "no-soldiers", mine: 0, theirs: 0, needed: 0, ratio: 0 };
  if (party.length === 1) return canBoard(party[0], fort);
  // The odds are the rule's, computed once over the summed party: the soldiers of every hull, and
  // the rowers at their share, against every man the yard has left.
  const mineCount = Math.floor(party.reduce((total, combatant) => total + soldiersWorth(combatant), 0));
  const defenders = boardingOdds(party[0], fort).theirs;
  const ratio = defenders > 0 ? mineCount / defenders : mineCount > 0 ? Infinity : 0;
  const needed = Math.ceil(defenders * BOARDING.menPerEnemyMan);
  if (mineCount <= 0) return { allowed: false, reason: "no-soldiers", mine: mineCount, theirs: defenders, needed, ratio };
  if (mineCount < needed) return { allowed: false, reason: "outnumbered", mine: mineCount, theirs: defenders, needed, ratio };
  return { allowed: true, reason: "taken", mine: mineCount, theirs: defenders, needed, ratio };
}
