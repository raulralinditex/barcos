/** Shared live world tuning and hull movement, independent of world orchestration. */
import { clamp, normalizeSignedAngle as normalizeAngle } from "./math.js";
import { gateByDepth } from "./depth-rule.js";
import { oarTurnFactor, speedUnderOars } from "./oars.js";
import { windEffect } from "./wind.js";

export const KN_TO_MS = 1852 / 3600;

/**
 * How far from her yard a garrison sail LOOPS when she has nobody to fight (S422).
 *
 * The player's request (verbatim, L1): "ahora, todos los barcos enemigos estan varados en la costa, y
 * solo se mueven si ven a un barco mio, que habria que hacer para que estos barcos tuvieran un poco de
 * movimiento alrededor de su astillero?". Her decision (L2): "Varado + loiter con radio
 * (recomendado)" and "Radio medio y configurable".
 *
 * Before this, the drift heading was drawn ONCE at birth (`spawnOne`) and nothing but the leash, the
 * safe zone and the disengage ever rewrote it, so a sail nobody fought held one bearing until the
 * shore took her. Now she loops the band of water around her own yard at this radius.
 *
 * It ships WELL INSIDE `GARRISON_PATROL_M` on purpose: the leash is a backstop for the exceptional
 * case, and a patrol that needed it every few seconds would be the leash doing the sailing.
 */
export const GARRISON_LOITER_M = 600;

export const WORLD = {
  radiusM: 5200,
  pickupRadiusM: 60,
  /** Rudder authority, rad/s at full helm. */
  maxTurnRate: 0.55,
  /** Gameplay multiplier over real speed, so a 6-knot galleon crosses the coastal band in about half a minute. */
  arcadeScale: 12,
  /** Fraction of max speed gained per second while accelerating. */
  accelerationRate: 0.25,
  /** Encounters appear inside a ring at this distance from the ship. */
  spawnRadiusM: 2600,
  despawnRadiusM: 3400,
  /**
   * Past this distance a ship in combat gives up the chase (S58). It sits well outside
   * the engage radius, so a fight cannot flicker on and off at the edge.
   */
  disengageRadiusM: 4600,
  /**
   * A sail that was in combat and gave up the chase is forgotten much later than a
   * passing one (S58): it is not erased the instant it disengages, which is exactly
   * what read as "the enemy forgot me".
   */
  disengagedDespawnRadiusM: 10200,
  /** Base treasure value before the zone loot factor, in gold. */
  treasureBaseGold: [50, 100],
  /**
   * Water around the home port that no hostile may enter (S66). The port itself is
   * 110 m; the zone is wide enough to cover the approach, so a player can repair and
   * resupply without a fight parked on the quay.
   */
  safeZoneM: 300,
  /**
   * How far from her yard a garrison sail loops when she has nobody to fight (S422).
   *
   * A live tuning number like every other design constant (S79), and deliberately shorter than
   * `GARRISON_PATROL_M`: the patrol contains the sail, so the leash rarely has to intervene.
   */
  garrisonLoiterM: GARRISON_LOITER_M,
};

const moveToward = (current, target, maxDelta) => {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
};

/**
 * Advance the ship one tick. `input.turn` is helm (-1 port .. +1 starboard),
 * `input.throttle` is sail (0 .. 1), `input.wind` is the wind it feels. Speed
 * eases; it never teleports. The wind trims the speed and pushes the hull
 * sideways (S17).
 */
/**
 * The one hull physics every ship obeys (S57): the player's, the enemy's and the
 * escort's. `stepShip` and the enemy AI both call it, so a rule added here reaches
 * every hull on the sea instead of only the captain's.
 *
 * The hull is described by `speedKn` (its own maximum) and `turnFactor` (its share of
 * the rudder rate, S48). `input.wind` is optional: a ship that feels no wind simply
 * sails straight.
 */
export function stepHull(ship, input = {}, dt = 0) {
  const turn = clamp(input.turn ?? 0, -1, 1);
  const throttle = clamp(input.throttle ?? 0, 0, 1);
  const wind = input.wind ?? null;

  // A following wind lets the ship make more way; a head wind holds it back.
  const windFactor = wind ? windEffect(wind, ship.heading ?? 0).speedFactor : 1;
  // Shredded sails slow the hull (S89). The curve was declared in combat.js since S5 and
  // nothing applied it, so a dismasted ship sailed as fast as a whole one. It is applied
  // here, in the one physics every hull obeys (S57), so the rule reaches the player, the
  // escorts and the enemies alike.
  const rigFactor = riggingSpeedFactor(input.rigging);
  const sailKn = ship.speedKn * windFactor * rigFactor;
  // The oars are a reserve propulsion, not an extra engine (S159-A): the hull makes way at
  // the greater of sail and oars, never their sum. `input.oars` is what the sea knows about
  // the crew at the oars; a hull that does not declare them carries no such record and sails
  // exactly as it always did (S159-I).
  const oarKn = Number(input.oars?.speedKn) > 0 ? Number(input.oars.speedKn) : 0;
  const targetSpeed = throttle * speedUnderOars(sailKn, oarKn);
  const currentSpeedKn = moveToward(
    ship.currentSpeedKn ?? 0,
    targetSpeed,
    ship.speedKn * WORLD.accelerationRate * dt,
  );

  // The hull's own share of the rudder rate: a heavy hull turns wider (S48). A ship with
  // no factor on record turns at the base rate, as it always did. A crew at the oars sharpens
  // the helm (S159-F), which is the tactical manoeuvre the oars are for.
  const turnFactor = Number.isFinite(ship.turnFactor) && ship.turnFactor > 0 ? ship.turnFactor : 1;
  const oarTurn = oarTurnFactor(input.oars ?? null);
  const heading = normalizeAngle(
    (ship.heading ?? 0) + turn * WORLD.maxTurnRate * turnFactor * oarTurn * dt,
  );
  const distanceM = currentSpeedKn * KN_TO_MS * WORLD.arcadeScale * dt;

  let x = ship.x + Math.cos(heading) * distanceM;
  let y = ship.y + Math.sin(heading) * distanceM;

  // The wind pushes the hull sideways, perpendicular to where the bow points.
  if (wind) {
    const { driftFactor } = windEffect(wind, heading);
    const driftM = distanceM * driftFactor;
    const beam = heading + Math.PI / 2;
    const side = Math.cos(wind.direction - beam) >= 0 ? 1 : -1;
    x += Math.cos(beam) * driftM * side;
    y += Math.sin(beam) * driftM * side;
  }

  const radius = Math.hypot(x, y);
  if (radius > WORLD.radiusM) {
    const scale = WORLD.radiusM / radius;
    x *= scale;
    y *= scale;
  }

  // The shallow water is a wall (S339). This is the one gate every hull passes — the captain's, the
  // escorts', the enemies' — because it sits in the physics they all share (S57), not in a caller.
  //
  // S368: a hull that could not take her step loses her way through it instead of keeping it.
  //
  // Measured before this: a hull pressed on the shore kept 5 kn and moved 0 m, frame after frame,
  // forever — her speed was returned untouched while the gate gave her back her own position, so
  // nothing ever slowed her and the fleet stayed pinned against the beach. The player reported it
  // (verbatim): "los barcos se quedan bloqueados en las playas ... no pierdan a la flota".
  //
  // What she carries into the next tick is the speed she REALLY made. The share is measured on the
  // step she wanted and the step she got, so open water is untouched (a share of 1 costs nothing)
  // and a hull against the sand is stopped by her own physics instead of by a rule about beaches.
  //
  // S398: what the share was written for is a DEAD STOP, and since the gate slides (S397) that is no
  // longer what a shortened step means. A hull arriving bow-on keeps only a small part of her step,
  // and charging her that share compounded it tick after tick until she was stopped again against a
  // shore the gate had just let her graze — the player's symptom survived the slide. So a hull that
  // SLID, meaning the gate shortened her step but she still made way, keeps the speed she had, exactly
  // as in open water; the beach is not a brake. A hull the gate truly stopped (it handed her back her
  // own position, so she made no way at all) still pays the share S368 asks for.
  const reached = gateByDepth(input.terrain ?? null, ship, { x, y });
  const wantedM = Math.hypot(x - Number(ship.x), y - Number(ship.y));
  const madeM = Math.hypot(reached.x - Number(ship.x), reached.y - Number(ship.y));
  // A hull with no way on has nothing to lose, and a step that was not shortened costs nothing.
  const shortened = wantedM > 1e-9 && madeM < wantedM - 1e-9;
  const stopped = shortened && madeM < 1e-9;
  const carriedKn = stopped ? currentSpeedKn * Math.max(0, madeM / wantedM) : currentSpeedKn;

  return { ...ship, x: reached.x, y: reached.y, heading, currentSpeedKn: carriedKn };
}

/**
 * The share of its speed a hull may still make with the rigging it has left (S89).
 *
 * `combatant` is the same shape `combat.js` hands around; anything missing, broken or
 * absent means a whole rig, because a ship with no combat state has taken no damage. The
 * curve is the one `speedFactor` in combat.js declares, kept here so the physics stays
 * pure and does not import the combat model back.
 */
export function riggingSpeedFactor(combatant) {
  const rigging = Number(combatant?.condition?.rigging);
  if (!Number.isFinite(rigging)) return 1;
  return 0.3 + 0.7 * (clamp(rigging, 0, 100) / 100);
}

/** The captain's hull: the shared physics of `stepHull`, nothing of its own (S57). */
export function stepShip(ship, input = {}, dt = 0) {
  return stepHull(ship, input, dt);
}

