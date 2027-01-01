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
import { closestTarget, escortFire, nextCommandShip } from "./squadron.js";
import { deckFire, gapBetween } from "./boarding.js";
import {
  damageFort,
  damageOccupiedFort,
  fortBoardable,
  fortFire,
  fortHeldByEnemy,
  occupierFire,
  occupyFort,
  portClosed,
  recoveredFrom,
} from "./fort.js";
import { aiStep, applyDamage, fireBroadside, tickCombatant, wreckPrize } from "./combat.js";
import { gateByDepth } from "./depth-rule.js";
import { fortShotDamage } from "./fort-shot-damage.js";
import { canBoard } from "./boarding.js";
import { defeatedHold, enemyHoldFor } from "./commerce.js";
import { captureableShip, capturedShip } from "./sale.js";
import { markDefeated, recordVictory } from "./world.js";
import { ammoById, pieceById } from "../data/naval-data.js";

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
      // S374: the deck fire reaches the water between the hulls, not the water between their
      // centres, so a galleon can hail a galleon again.
      const fire = deckFire(hull.combat ?? hull, gapBetween(hull, target, distance));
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
export function fireOccupiersAtCaptain({ fort, ship, combatant, position = { x: 0, y: 0 }, dt = 0, rnd, isSafe = () => false, damageScale } = {}) {
  if (!fort || !Array.isArray(fort.pieces)) return { events: [], fort };
  if (!combatant || combatant.status !== "fighting") return { events: [], fort };
  if (!ship) return { events: [], fort };
  if (isSafe(ship)) return { events: [], fort };

  const ticked = tickCombatant(fort, dt);
  const distance = Math.hypot(ship.x - position.x, ship.y - position.y);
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

/**
 * One tick of the yard's own fight (S320).
 *
 * The sea used to run this inline: walk the occupiers in the moment she strikes, tell the map a yard
 * that struck in an assault is the enemy's now (S230-B), tick her guns, defend herself against the
 * squadrons, and fire at every enemy sail in her reach. Only the banners and the tracers belonged to
 * the screen.
 *
 * It answers `{ fort, lostYardId, events }`. `lostYardId` is the yard that changed hands this tick,
 * or null: the caller writes it into the map (`loseYard`) and announces it, because writing a map is
 * the record's business and announcing is the screen's. The step never mutates its inputs.
 *
 * `enemyFiresAtYard` and `damageScale` come in as inputs for the same reason as everywhere else: they
 * are settings and map knowledge, not the fight's.
 */
export function tickFortCombat({
  fort,
  dt = 0,
  yards = null,
  activeYardId = null,
  ownerOf = () => null,
  position = { x: 0, y: 0 },
  enemies = [],
  rnd,
  damageScale,
  damageScaleOf = () => damageScale,
} = {}) {
  if (!fort || typeof fort !== "object") return { fort: null, lostYardId: null, events: [] };

  // S93: the moment she strikes, the enemy walks in. The guard is `portClosed`, not
  // `fortHeldByEnemy`: the latter already requires an occupation, so a save written before the rule
  // would never be given one and could never be retaken. `occupyFort` is idempotent.
  let next = portClosed(fort) ? occupyFort({ ...fort, condition: { ...fort.condition }, crew: { ...fort.crew } }) : fort;

  // S230-B: a yard that struck in an assault is the enemy's now, and the map has to say so.
  let lostYardId = null;
  if (yards && activeYardId && portClosed(next) && ownerOf(yards, activeYardId) === "player") {
    lostYardId = activeYardId;
  }

  const events = [];
  if (portClosed(next)) return { fort: next, lostYardId, events };

  // A pure step may not write on the fort it was handed, and `tickCombatant` mutates the pieces in
  // place. The clone has to reach the pieces, not just the outer object.
  next = tickCombatant(
    { ...next, pieces: (next.pieces ?? []).map((piece) => ({ ...piece })) },
    dt,
  );

  // S244: the yard defends herself against the squadrons that came for her, the player's included.
  // That half lives in `fireFortAtSquadrons`, which the caller runs with the allied hulls.

  // Enemy sails and an enemy-owned yard are on the same side of the player's fight.
  // Without a map, preserve the original single-player-yard behavior.
  const yardOwner = yards && activeYardId ? ownerOf(yards, activeYardId) : null;
  for (const encounter of enemies) {
    if (encounter?.type !== "enemy" || yardOwner === "enemy") continue;
    const distance = Math.hypot(encounter.x - position.x, encounter.y - position.y);
    if (distance > 2000) continue; // the caller's engage radius is wider; her guns gate by reach
    const combat = encounter.combat;
    if (!combat || combat.status !== "fighting") continue;
    for (const side of ["babor", "estribor"]) {
      const { volley } = fortFire(next, side, distance, rnd);
      for (const shot of volley) {
        if (!shot.hit) continue;
        const damage = shot.damage ?? null;
        const scale = damageScaleOf(encounter);
        events.push({
          kind: "fort-hit-sail",
          encounterId: encounter.id,
          at: { x: encounter.x, y: encounter.y },
          pieceId: shot.pieceId,
          ammoId: shot.ammoId,
          distance,
          damageScale: scale,
          damage,
        });
      }
    }
  }

  return { fort: next, lostYardId, events };
}

/**
 * Every hostile sail's own turn: aim, step, fire (S321).
 *
 * This is the largest block `processCombat` carried inline, and it is pure: the AI is `aiStep`
 * (`combat.js`), the damage doors are `applyDamage` and `damageFort`, and the safe zone is
 * `clampToSafeZone`. What the sea added was the tracers, the splash and the banners.
 *
 * `yardTarget` is the yard as a hull in the target line, or null when the player has not offered her
 * as a target. A squadron bombarding a yard does not manoeuvre against her (S74): her walls are not a
 * beam to be presented, so she fires from where she lies. That is why the assault branch exists here
 * and why it answers `assaulted` instead of moving the sail.
 *
 * It answers `{ encounters, assaulted, firedAtYard, events }`. The encounters are new objects: a pure
 * step does not write on the sea's own array.
 */
export function stepHostileSails({
  encounters = [],
  allies = [],
  ship = null,
  combatant = null,
  fort = null,
  yardTarget = null,
  dt = 0,
  now = 0,
  rnd,
  wind = null,
  engageRadiusM = 2000,
  isSafe = () => false,
  clampSafe = (position) => position,
  terrain = null,
} = {}) {
  const events = [];
  let assaulted = false;
  let firedAtYard = false;
  const next = [];

  for (const encounter of encounters) {
    if (encounter?.type !== "enemy") {
      next.push(encounter);
      continue;
    }

    const line = yardTarget ? [...allies, yardTarget] : allies;
    const nearest = closestTarget(line, encounter);
    const distance = nearest
      ? Math.hypot(encounter.x - nearest.x, encounter.y - nearest.y)
      : ship
        ? Math.hypot(encounter.x - ship.x, encounter.y - ship.y)
        : Infinity;
    if (distance > engageRadiusM && !encounter.combat) {
      next.push(encounter);
      continue;
    }
    if (!encounter.combat || encounter.combat.status !== "fighting") {
      next.push(encounter);
      continue;
    }

    const combat = tickCombatant(
      { ...encounter.combat, pieces: (encounter.combat.pieces ?? []).map((piece) => ({ ...piece })) },
      dt,
    );
    let sail = { ...encounter, combat };

    // A squadron bombarding the yard fires from where it lies: her walls are not a beam.
    const assaulting = Boolean(yardTarget) && nearest?.combat === fort;
    if (assaulting) {
      assaulted = true;
      const at = Math.hypot(sail.x - yardTarget.x, sail.y - yardTarget.y);
      for (const side of ["babor", "estribor"]) {
        const { volley } = fireBroadside(sail.combat, side, at, rnd);
        for (const shot of volley) {
          if (!shot.hit) continue;
          const applied = damageFort(fort, shot.damage);
          firedAtYard = true;
          events.push({ kind: "yard-hit", encounterId: sail.id, damage: shot.damage, casualties: applied.casualties });
        }
      }
      next.push(sail);
      continue;
    }

    // S347: the fallback is for a hull that CAN be hurt, not for whatever hull the sea has.
    //
    // A sea with nobody afloat still carries a hull to stand in for the player (S207): the watcher
    // is parked beside the yard with no combatant at all, because watching is not fighting. The
    // fallback offered that hull to every sail in reach, so the tracers and the `hit` events were
    // reported for a target nothing could damage — the screen painted hits that cost nothing and
    // `applyDamage` was never called. The player read it exactly as it was (verbatim): "queda uno
    // al lado del astillero, que no se mueve, y los enemigos le disparan pero no se hunde".
    //
    // A combatant that is sunk or struck is out of the fight for the same reason `alliedTargets`
    // skips her, so the rule is the fight's own status, not the hull's presence.
    const fallback = ship && combatant?.status === "fighting" ? { id: ship.id, ...ship, combat: combatant } : null;
    const aimedAt = nearest ?? fallback;
    if (!aimedAt) {
      next.push(sail);
      continue;
    }
    const result = aiStep(sail, aimedAt, dt, rnd, { wind });
    // The shallow water is a wall for a hostile sail too (S339): her manoeuvre is refused the shoal
    // by the same gate the captain passes, and her draft comes from her catalogue hull.
    const gated = gateByDepth(terrain, sail, { x: result.enemy.x, y: result.enemy.y });
    sail = {
      ...sail,
      x: gated.x,
      y: gated.y,
      heading: result.enemy.heading,
      currentSpeedKn: result.enemy.currentSpeedKn,
    };

    // S66: an enemy that ends her step inside the safe zone is pushed back out and does not fire.
    let volley = result.volley;
    if (isSafe(sail)) {
      const pushed = clampSafe(sail);
      sail = { ...sail, x: pushed.x, y: pushed.y };
      volley = [];
    }

    for (const shot of volley) {
      events.push({
        kind: "tracer",
        from: { x: sail.x, y: sail.y },
        to: { x: aimedAt.x, y: aimedAt.y },
      });
      if (!shot.hit) {
        events.push({ kind: "splash", at: { x: aimedAt.x, y: aimedAt.y }, spreadM: 70 });
        continue;
      }
      if (fort && aimedAt.combat === fort) {
        const applied = damageFort(fort, shot.damage);
        firedAtYard = true;
        events.push({ kind: "yard-hit", encounterId: sail.id, damage: shot.damage, casualties: applied.casualties });
        continue;
      }
      if (aimedAt.combat) {
        const applied = applyDamage(aimedAt.combat, shot.damage);
        aimedAt.combat = applied.combatant ?? aimedAt.combat;
      }
      events.push({
        kind: "hit",
        at: { x: aimedAt.x, y: aimedAt.y },
        targetId: aimedAt.id,
        damage: shot.damage,
      });
    }

    next.push(sail);
  }

  return { encounters: next, assaulted, firedAtYard, events };
}

/**
 * What a hit on a yard decides (S322).
 *
 * `hitOccupiedFort` in the sea mixed three things: applying the damage, deciding whether the yard
 * changed hands, and — when it did — writing the map, announcing it and saving. The first two are
 * the rule; the third is the record's business and the screen's.
 *
 * It answers `{ fort, outcome, boarding }`:
 *
 * - `outcome` is `"none"`, `"retaken"` (the occupiers broke and she is ours again, S93) or
 *   `"stormed"` (her own garrison broke and she struck or her walls went, S226).
 * - `boarding` is `{ allowed, reason, mine, theirs, needed }` when the yard struck and has to be
 *   walked onto (S243), or null. A boarding that is not allowed is a REASON, not a failure: the
 *   caller says why and the player can come back with troops.
 *
 * `wasHeld` is read by the caller BEFORE the hit, because the hand-over is a transition (S230-C):
 * asking "is she still attackable?" after the damage can never be false for a yard that was held.
 */
export function resolveYardHit({ fort, damage, wasHeld, attackable, boardingParty = [] } = {}) {
  if (!fort || typeof fort !== "object") return { fort: null, outcome: "none", boarding: null };

  // A copy deep enough that the caller's record is never written by a pure step.
  const hit = {
    ...fort,
    condition: { ...fort.condition },
    crew: { ...fort.crew },
    pieces: (fort.pieces ?? []).map((piece) => ({ ...piece })),
    ...(fort.occupation
      ? { occupation: { ...fort.occupation, condition: { ...fort.occupation.condition }, crew: { ...fort.occupation.crew } } }
      : {}),
  };

  // A yard the enemy took from the player: her occupiers take the hit (S93). A yard with her own
  // garrison: the garrison does, and when it breaks she strikes (S226).
  // `damageOccupiedFort` answers `{ fort, ... }` and `damageFort` answers `{ combatant, ... }` —
  // the two doors were written at different times. Read both rather than assuming one shape.
  const damaged = wasHeld
    ? damageOccupiedFort(hit, damage).fort ?? hit
    : damageFort(hit, damage).combatant ?? hit;

  // The occupiers broke: the yard is ours again (S93).
  const retaken = recoveredFrom(damaged, wasHeld);
  // A yard with her own garrison is taken when the fight ends.
  const stormed = !wasHeld && typeof attackable === "function" ? !attackable(damaged) : false;
  if (!retaken && !stormed) return { fort: damaged, outcome: "none", boarding: null };

  // S243: a garrison that struck does not hand the yard over by itself — she is boarded, and the
  // boarding is an action with its own key, not a side effect of the volley that broke her.
  // A yard whose WALLS went is not boarded: there is nobody to walk onto.
  let boarding = null;
  if (stormed && damaged.status === "surrendered") {
    boarding = fortBoardable(boardingParty, damaged);
    if (!boarding.allowed) return { fort: damaged, outcome: "stormed", boarding };
  }

  return { fort: damaged, outcome: retaken ? "retaken" : "stormed", boarding };
}

/* --------------------------------------------------- what a beaten enemy leaves (S335) */

/**
 * The last thing the combat tick did that still needed a browser: resolving the enemies that are
 * finished.
 *
 * `resolveDefeatedEnemies` in `src/ui/sea.js` did the rule and the persistence in one `.map()`: it
 * counted the victory, fished the hold out of the water, decided whether the prize could be boarded,
 * built the wreck — and then wrote the fleet sheet, saved it twice, and announced three banners. The
 * first half is simulation and a server needs it; the second half is a screen and a save.
 *
 * So the step answers `{ world, events }` like the eight before it:
 *
 * - `world` has the encounters this pass resolved, the ids it finished (S139) and the victories it
 *   counted (S150). It is a NEW record: the one passed in is never written.
 * - `events` is what a screen would say. Kinds: `victory`, `enemy-sunk`, `enemy-surrendered`,
 *   `captured`, `boarding-refused`, `cargo-taken`, `cargo-left`.
 *
 * What stays with the caller, on purpose: whether the prize joins the live squadron, whether the
 * hold is written to the fleet sheet, and WHEN the save happens. Those are the screen's, and moving
 * them would change when a voyage is persisted.
 *
 * `nextId` is the sea's counter, spent by every prize so two captures of one enemy never share a
 * name (S334). `zone` is the water's loot factor (S61); `boardingParty` is the captain's combatant.
 */
export function resolveDefeatedEnemies(world, { zone = null, boardingParty = null, nextId = null } = {}) {
  const base = world && typeof world === "object" ? world : {};
  const encounters = Array.isArray(base.encounters) ? base.encounters : [];

  let counter = Number.isFinite(Number(nextId)) ? Number(nextId) : Number(base.nextId);
  if (!Number.isFinite(counter)) counter = 1;

  const events = [];
  const finished = [];
  const beaten = [];
  const resolved = [];

  for (const encounter of encounters) {
    if (!encounter || encounter.type !== "enemy" || !encounter.combat) {
      resolved.push(encounter);
      continue;
    }
    const status = encounter.combat.status;
    if (status !== "sunk" && status !== "surrendered") {
      resolved.push(encounter);
      continue;
    }

    // Beating a hostile is a victory (S74, S150).
    beaten.push(encounter);
    events.push({ kind: "victory", encounterId: encounter.id, status });

    // Her hold is the real prize (S115). S379 changed where a SUNK one pays: the player's rule
    // (verbatim) "cuando rescatas el pecio, recibes todo que que llevaba en la bodega" means the goods
    // of a hull that goes down travel in her wreck and are collected by sailing over it, not handed
    // over at the moment she sinks. A hull that strikes her colours hands everything over on the spot.
    // Only the DECISION is made here; writing the captain's hold to the fleet sheet is the screen's.
    const carried = enemyHoldFor(encounter);
    const spoils = defeatedHold(carried, status);
    if (spoils && spoils.cargoKg > 0 && status === "surrendered") {
      events.push({ kind: "cargo-taken", encounterId: encounter.id, spoils, status });
    }

    // Taking her is a boarding, and a boarding needs soldiers (S160-B).
    const boarding = status === "surrendered" ? canBoard(boardingParty, encounter.combat) : null;
    const prize = status === "surrendered" && boarding?.allowed
      ? capturedShip(encounter, { id: `prize-${encounter.id}-${counter}` })
      : null;

    if (status === "surrendered" && !prize) {
      const reason = boarding?.reason === "no-soldiers"
        ? "no-soldiers"
        : boarding?.reason === "outnumbered"
          ? "outnumbered"
          : null;
      if (reason) {
        events.push({
          kind: "boarding-refused",
          encounterId: encounter.id,
          reason,
          mine: boarding.mine,
          theirs: boarding.theirs,
          needed: boarding.needed,
        });
      }
    }

    if (prize) {
      counter += 1;
      finished.push(encounter.id);
      events.push({ kind: "captured", encounterId: encounter.id, prize, encounter });
      // She is gone from the sea: the caller puts her in the fleet and in the squadron.
      continue;
    }

    // A sunk hull is finished too (S139): her wreck is a different encounter id.
    finished.push(encounter.id);
    events.push({
      kind: status === "sunk" ? "enemy-sunk" : "enemy-surrendered",
      encounterId: encounter.id,
    });
    // S379: the wreck carries what the hull was carrying. The sea pays it when a hull of the
    // squadron sails over it, which is what makes salvaging a trip and not a bonus.
    const wreckHold = status === "sunk" ? defeatedHold(carried, status) : null;
    resolved.push({
      id: encounter.id,
      type: "wreck",
      x: encounter.x,
      y: encounter.y,
      heading: encounter.heading ?? 0,
      gold: wreckPrize(encounter, zone),
      zoneId: zone?.id ?? encounter.zoneId,
      ...(wreckHold && wreckHold.cargoKg > 0
        ? { manifest: wreckHold.manifest, cargoKg: wreckHold.cargoKg }
        : {}),
    });
  }

  // The finished ids are applied AFTER the new list exists (S139): writing them into the record as
  // the loop went would land on the object the reassignment replaced, and the enemy came back.
  let next = { ...base, encounters: resolved };
  for (const id of finished) next = markDefeated(next, id);
  for (const encounter of beaten) next = recordVictory(next, encounter);
  next = { ...next, nextId: counter };

  return { world: next, events };
}

/* ------------------------------------------------ who takes the wheel (S336) */

/**
 * Who steers when the captain is lost.
 *
 * `handOverCommand` in `src/ui/sea.js` was the last function of the combat tick that could not run
 * without a browser: it searched the whole water for the next hull in line, buried the lost captain
 * on the fleet sheet, rebuilt the sea's own `ship` record with the new hull's spec, pruned the
 * squadron — and saved three times in the middle of it. The decision is simulation; the saves, the
 * banner and the fleet sheet are the screen's.
 *
 * Answers `{ handed, reason, helm, buried, events }`:
 *
 * - `handed` is whether the wheel changed hands.
 * - `reason` says why nothing happened when nothing did: `captain-afloat`, `no-survivor`,
 *   `captain-not-lost`.
 * - `helm` is the hull that took over, as the sea has to write her: id, position, heading and speed.
 *   Her hull's spec and turn factor are NOT here: they are catalogue knowledge (S159), and a model
 *   that has to be handed a lookup table is not pure. The screen reads them.
 * - `buried` is `{ id, status }` of the captain who is gone.
 *
 * Her own escorts come first (S117). With none left, another captain afloat takes the helm: that is
 * a squadron switch, and the caller performs it — this step only says that someone is left.
 */
export function handOverCommand(input = {}) {
  // A destructured default does not fire for `null`, and a caller with no state at all must not
  // throw: this is the door every other step in this module also guards.
  const { line = [], captainId = null, afloat = [] } = input ?? {};
  const allies = Array.isArray(line) ? line : [];
  const next = nextCommandShip(allies);
  const status = allies[0]?.combat?.status;

  // Nothing to steer at all: a caller with no helm is not a captain who was lost.
  if (allies.length === 0) {
    return { handed: false, reason: "no-captain", helm: null, buried: null, events: [] };
  }

  if (!next) {
    // S205-B only applies to a captain who is actually LOST. A helm with no combatant yet — the boot
    // builds it a few lines later, and a switch can leave it null for a frame — is not a dead
    // captain, and burying her here took a living hull off the fleet sheet at every boot.
    if (status !== "sunk" && status !== "surrendered") {
      return { handed: false, reason: "captain-not-lost", helm: null, buried: null, events: [] };
    }
    const survivor = (Array.isArray(afloat) ? afloat : []).find((squadron) => squadron?.id);
    if (!survivor) {
      return { handed: false, reason: "no-survivor", helm: null, buried: null, events: [] };
    }
    const lostId = allies[0]?.id ?? captainId;
    return {
      handed: true,
      reason: "switched-squadron",
      helm: { id: survivor.id },
      buried: { id: lostId, status },
      events: [{ kind: "command-switched", lostId, lostStatus: status, toId: survivor.id }],
    };
  }

  const previousId = allies[0]?.id ?? captainId;
  return {
    handed: true,
    reason: "escort-took-over",
    helm: {
      id: next.id,
      x: next.x,
      y: next.y,
      heading: next.heading,
      currentSpeedKn: next.currentSpeedKn,
      speedKn: next.speedKn,
    },
    buried: { id: previousId, status },
    events: [{ kind: "command-handover", lostId: previousId, lostStatus: status, toId: next.id }],
  };
}
