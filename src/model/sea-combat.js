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
