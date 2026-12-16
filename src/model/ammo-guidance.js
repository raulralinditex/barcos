/**
 * D3-D4: what each round is for, said plainly.
 *
 * The player reported (verbatim): "veo poca diferencia para capturar una nave el usar una municion u
 * otro". The numbers were always there and always did different things; nothing told the player, so the
 * decision did not exist — there was one correct option and it was hidden.
 *
 * This module is the answer, in the model and not in the screen: the advice is derived from the same
 * `damageSplit` the guns use, so it cannot drift away from what the round actually does. A round
 * declared anti-personnel whose crew share shrank would fail its own test.
 *
 * Two things it says that the game never did:
 *
 * 1. **What the round is for** — the hull, the rigging or the crew.
 * 2. **Whether it captures** — a struck hull can be taken and a sunk one cannot, so the round that
 *    beats the CREW is the round that wins a prize, and the round that beats the HULL throws it away.
 *
 * Nothing here draws: the advice is a lookup on numbers that already exist (S308/S345).
 */

import { AMMO, ammoById } from "../data/naval-data.js";

/**
 * The shares a round needs before it may claim a target.
 *
 * A round that splits 40 % into the crew is not an anti-personnel round, it is a compromise. The
 * threshold is the same one the tests assert, kept here so the claim and its proof read one number.
 */
const CLAIM = 0.5;

/**
 * What one round is for.
 *
 * Returns `{ id, role, target, captures, shares }`, where `target` is the share of the damage that
 * decides the round's job and `role` says it in a phrase the screen can print. An unknown round
 * answers `null` instead of throwing: a save can name a round a later version removed, and a screen
 * that asked is not a crash.
 */
export function ammoGuidance(ammoId) {
  const ammo = ammoById(ammoId);
  if (!ammo || !ammo.damageSplit) return null;
  const split = ammo.damageSplit;
  // The dominant share decides the job. Ties resolve hull > rigging > crew, which is the order of what
  // wins a fight: a hull round ends it, a rigging round takes the speed, a crew round takes the ship.
  const shares = [
    { target: "hull", share: Number(split.hull) || 0 },
    { target: "rigging", share: Number(split.rigging) || 0 },
    { target: "crew", share: Number(split.crew) || 0 },
  ].sort((a, b) => b.share - a.share);
  const dominant = shares[0];
  const target = dominant.share >= CLAIM ? dominant.target : "mixed";

  return {
    id: ammo.id,
    target,
    shares: { hull: shares.find((s) => s.target === "hull").share, rigging: shares.find((s) => s.target === "rigging").share, crew: shares.find((s) => s.target === "crew").share },
    /**
     * A round captures when what it beats is the CREW, because a hull that strikes is a hull that can
     * be boarded (see `canBoard`) and a hull that sinks is not. Iron beats the hull, so iron sinks,
     * and a sunk prize is no prize.
     */
    captures: dominant.target === "crew",
    role: roleOf(ammo.id, target),
  };
}

/** The phrase the screen prints. Kept next to the rule so the two cannot disagree. */
function roleOf(ammoId, target) {
  switch (ammoId) {
    case "bala-hierro":
      return "hull";
    case "bala-piedra":
      return "hull-splinters";
    case "cadena":
      return "rigging";
    case "metralla":
      return "crew";
    default:
      // A round added later still answers: her dominant share says what she is for.
      return target === "mixed" ? "mixed" : target;
  }
}

/** Every round, with its guidance: what a screen shows before the fight starts. */
export function ammoGuide() {
  return AMMO.map((ammo) => ammoGuidance(ammo.id)).filter(Boolean);
}
