/**
 * The sea's fight, as a pure step (S315).
 *
 * The rules of combat have lived in `src/model/combat.js` for a long time — `fireBroadside`,
 * `applyDamage`, `targetForSide` are pure and tested. What lived in `src/ui/sea.js` was the
 * ORCHESTRATION: pick the target the fog lets the player see, fire the beam that bears, apply the
 * damage, and paint a tracer for every shot. Three of those four are simulation, and a headless tick
 * needs them with no canvas in sight.
 *
 * So this module owns the orchestration, and it reports what happened as EVENTS instead of drawing
 * it. The sea paints the events; a server can read them; neither owns the rule.
 *
 * Pure and UI-free: no `document`, no `localStorage`, no clock. The generator comes in as an
 * argument, exactly as it already does in `combat.js`.
 */

import { targetForSide } from "./autofire.js";
import { closestTarget, escortFire } from "./squadron.js";
import { deckFire } from "./boarding.js";
import { fortFire, occupierFire } from "./fort.js";
import { tickCombatant } from "./combat.js";
import { fortShotDamage } from "./fort-shot-damage.js";
import { ammoById, pieceById } from "../data/naval-data.js";
import { applyDamage, fireBroadside } from "./combat.js";

/**
 * One beam of the captain's battery, fired at whatever bears (S315).
 *
 * Answers `{ fired, reason, volley, target, events }`:
 *
 * - `fired` is whether any gun went off at all, so a caller can tell a silent tick from a broadside.
 * - `reason` says why nothing fired when nothing did: `no-combatant`, `no-target` or `reloading`.
 *   The screen turns those into its own banners; the model does not know how to say anything.
 * - `volley` is the shots, as `fireBroadside` already returns them.
 * - `target` is the combatant that was shot at, with the damage already applied, so a caller that
 *   keeps the fight in its own record can write it back without looking anything up again.
 * - `events` is what a screen would paint: a tracer per shot, then a hit or a splash.
 *
 * The damage goes through `applyDamage`, which is the same door every other hit in the game uses:
 * a fort's guns, an escort's volley and the captain's beam must not disagree about what a hit costs.
 */
export function fireCaptainBroadside({
  ship,
  combatant,
  encounters = [],
  side,
  rangeM,
  rnd,
  extraTargets = [],
  // A target that is not a sail — the yard the enemy holds — carries no drifting position and no
  // hull of her own; her damage goes through her own rule, which the caller applies.
  isTargetOnly = () => false,
} = {}) {
  if (!combatant || typeof combatant !== "object") {
    return { fired: false, reason: "no-combatant", volley: [], target: null, events: [] };
  }
  if (combatant.status !== "fighting") {
    return { fired: false, reason: "no-combatant", volley: [], target: null, events: [] };
  }
  if (!ship || !Number.isFinite(Number(rangeM))) {
    return { fired: false, reason: "no-target", volley: [], target: null, events: [] };
  }

  const hit = targetForSide(ship, encounters, side, rangeM, extraTargets);
  if (!hit) {
    return { fired: false, reason: "no-target", volley: [], target: null, events: [] };
  }
  const { target, distance } = hit;

  // The guns that answer for this beam, at this distance, with the round they carry.
  const { volley } = fireBroadside(combatant, side, distance, rnd);
  if (volley.length === 0) {
    return { fired: false, reason: "reloading", volley: [], target: null, events: [] };
  }

  const events = [];
  let shotAt = null;
  for (const shot of volley) {
    events.push({ kind: "tracer", from: { x: ship.x, y: ship.y }, to: { x: target.x, y: target.y } });
    if (!shot.hit) {
      events.push({ kind: "splash", at: { x: target.x, y: target.y }, spreadM: 70 });
      continue;
    }
    if (isTargetOnly(target)) {
      // The caller owns that target's damage rule; the step only reports that it was struck.
      events.push({ kind: "hit", at: { x: target.x, y: target.y }, targetId: target.id, damage: shot.damage });
      continue;
    }
    const applied = applyDamage(target.combat, shot.damage);
    target.combat = applied.combatant ?? target.combat;
    shotAt = target;
    events.push({
      kind: "hit",
      at: { x: target.x, y: target.y },
      targetId: target.id,
      damage: shot.damage,
      casualties: applied.casualties,
    });
  }

  return { fired: true, reason: "fired", volley, target: shotAt, events };
}

/**
 * Every escort's broadside, fired at whatever she bears on (S316).
 *
 * `escortsFire` in the sea did the same three jobs the captain's did — pick the closest target,
 * fire, paint — but for a whole list of hulls across two commands. The picking and the firing are
 * `closestTarget` and `escortFire` (`squadron.js`), both already pure; what this adds is the loop
 * over the commands and the events, so the sea keeps only the painting.
 *
 * `lines` is the commands in the order the sea fires them: the one under the helm, then the others.
 * `quiet` says whether a command's fire is worth announcing, which is a decision about the screen
 * and therefore travels in the input, not in the rule.
 *
 * The fort is a special target: `activeYardAttackable` decides whether it may be shot at, and the
 * damage goes through the caller's own rule for a yard (S93). Both arrive as callbacks because they
 * are the sea's knowledge of the map, not the fight's.
 */
export function fireEscortBroadside({
  lines = [],
  targets = [],
  rnd,
  mayAttackFort = () => true,
  isFortTarget = (target) => target?.id === "fort",
} = {}) {
  const events = [];
  for (const [lineIndex, line] of lines.entries()) {
    for (const escort of line?.escorts ?? []) {
      const target = closestTarget(targets, escort);
      if (!target) continue;
      const isFort = isFortTarget(target);
      if (isFort && !mayAttackFort()) continue;

      const { volley, side } = escortFire(escort, target, rnd);
      if (!volley.length) continue;

      const fired = [];
      for (const shot of volley) {
        if (!shot.hit) {
          fired.push({ kind: "splash", at: { x: target.x, y: target.y }, spreadM: 70 });
          continue;
        }
        if (!isFort) {
          const applied = applyDamage(target.combat, shot.damage);
          target.combat = applied.combatant ?? target.combat;
        }
        fired.push({
          kind: "hit",
          at: { x: target.x, y: target.y },
          targetId: target.id,
          damage: shot.damage,
          ...(isFort ? { fortOnly: true } : {}),
        });
      }
      events.push({
        kind: "escort-volley",
        lineIndex,
        quiet: Boolean(line?.quiet),
        escortId: escort.id,
        escortName: escort.name,
        side,
        from: { x: escort.x, y: escort.y },
        to: { x: target.x, y: target.y },
        targetId: target.id,
        shots: fired,
      });
    }
  }
  return { events };
}

/**
 * The deck fire of every friendly hull within boarding reach (S317).
 *
 * Boarding is crew damage and nothing else: `deckFire` (`boarding.js`) already says what it costs,
 * and `applyDamage` is the one door every wound goes through. This adds the loop over the commands
 * and the events.
 */
export function fireDeckVolleys({ lines = [], targets = [] } = {}) {
  const events = [];
  for (const line of lines) {
    for (const hull of line?.hulls ?? []) {
      const target = closestTarget(targets, hull);
      if (!target) continue;
      const distance = Math.hypot(hull.x - target.x, hull.y - target.y);
      const fire = deckFire(hull.combat ?? hull, distance);
      if (fire.crew <= 0) continue;
      const applied = applyDamage(target.combat, fire);
      target.combat = applied.combatant ?? target.combat;
      events.push({
        kind: "deck-fire",
        quiet: Boolean(line?.quiet),
        hullId: hull.id,
        hullName: hull.name,
        targetId: target.id,
        at: { x: target.x, y: target.y },
        damage: fire,
        casualties: applied.casualties,
      });
    }
  }
  return { events };
}

/**
 * A yard's guns answering the squadrons that came for her (S246, S318).
 *
 * The yard fires at whoever is in her reach and outside the harbour's safe zone (S66), and her
 * damage goes through her own rule (`fortShotDamage`), not a sail's. Both facts arrive as inputs
 * because they are the map's and the harbour's, not the fight's: `mayFire` decides who is a legal
 * target, `position` says where the yard stands (S216 — measuring from the origin put every hull
 * on the wrong side of her reach and she never fired).
 */
export function fireFortAtSquadrons({
  fort,
  position,
  hulls = [],
  rnd,
  mayFire = () => true,
  isSafe = () => false,
  damageScale,
} = {}) {
  if (!fort || !Array.isArray(fort.pieces)) return { events: [] };
  const at = position ?? { x: 0, y: 0 };
  const line = hulls.filter((hull) => hull?.combat && hull.combat.status === "fighting");
  const events = [];

  for (const side of ["babor", "estribor"]) {
    for (const hull of line) {
      const distance = Math.hypot(hull.x - at.x, hull.y - at.y);
      // The safe zone is the harbour's own rule (S66): nobody shoots into it, the yard included.
      if (isSafe(hull)) continue;
      if (!mayFire(hull)) continue;
      const { volley } = fortFire(fort, side, distance, rnd);
      for (const shot of volley) {
        if (!shot.hit) {
          events.push({ kind: "splash", at: { x: hull.x, y: hull.y }, spreadM: 70 });
          continue;
        }
        // The yard's damage is her own rule, and it needs the catalogue's records, not their ids.
        const piece = pieceById(shot.pieceId);
        const ammo = ammoById(shot.ammoId);
        const damage = shot.damage ?? (piece && ammo ? fortShotDamage(piece, ammo, distance, damageScale) : null);
        const applied = damage ? applyDamage(hull.combat, damage) : { combatant: hull.combat, casualties: 0 };
        hull.combat = applied.combatant ?? hull.combat;
        events.push({
          kind: "fort-hit",
          hullId: hull.id,
          at: { x: hull.x, y: hull.y },
          from: { x: at.x, y: at.y },
          damage,
          casualties: applied.casualties,
        });
      }
    }
  }
  return { events };
}

/**
 * The occupiers of a yard the enemy holds, shooting at whoever comes to take her back (S93, S319).
 *
 * A held yard is not a shelter: while she is theirs she fires at the player's captain with the yard's
 * own guns, and her reload is on the sea's own clock — ticking with 0 left them permanently loaded
 * at the first volley and reloading never.
 *
 * The safe zone is honoured like every other hostile (S66): the player opens the sea inside the port,
 * and a battery at point-blank on a captain who has not weighed anchor sinks her before she sails.
 */
export function fireOccupiersAtCaptain({ fort, ship, combatant, dt = 0, rnd, isSafe = () => false, damageScale } = {}) {
  if (!fort || !Array.isArray(fort.pieces)) return { events: [], fort };
  if (!combatant || combatant.status !== "fighting") return { events: [], fort };
  if (!ship) return { events: [], fort };
  if (isSafe(ship)) return { events: [], fort };

  const ticked = tickCombatant(fort, dt);
  const distance = Math.hypot(ship.x, ship.y);
  const events = [];

  for (const side of ["babor", "estribor"]) {
    const { volley } = occupierFire(ticked, side, distance, rnd);
    for (const shot of volley) {
      if (!shot.hit) {
        events.push({ kind: "splash", at: { x: ship.x, y: ship.y }, spreadM: 70 });
        continue;
      }
      const piece = pieceById(shot.pieceId);
      const ammo = ammoById(shot.ammoId);
      const damage = shot.damage ?? (piece && ammo ? fortShotDamage(piece, ammo, distance, damageScale) : null);
      if (!damage) continue;
      const applied = applyDamage(combatant, damage);
      events.push({
        kind: "occupier-hit",
        at: { x: ship.x, y: ship.y },
        damage,
        casualties: applied.casualties,
        combatant: applied.combatant ?? combatant,
      });
    }
  }
  return { events, fort: ticked };
}
