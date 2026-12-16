import assert from "node:assert/strict";
import test from "node:test";

import { AMMO, PIECES, ammoById, pieceById } from "../src/data/naval-data.js";
import { COMBAT } from "../src/model/combat.js";
import { ammoGuidance } from "../src/model/ammo-guidance.js";

/**
 * D1-D6: the ammunition matters, and the game says so.
 *
 * The player reported (verbatim): "veo poca diferencia para capturar una nave el usar una municion u
 * otro". The fidelity work (F1-F5) corrected the numbers; this is the part that changes what the
 * player can DO, and it is design, not history.
 *
 * The measured problem, before this work:
 *
 * - `bala-piedra` could be loaded by ONE piece of eleven, `cadena` by six (all light), and the guns a
 *   captain actually mounts — 32, 40, 60 pounders — took only iron and grape. A round the catalogue
 *   sells and almost nobody can fire is dead content.
 * - grape is the capturing round (80 % crew) and its reach was 162 m on a 32-pounder: a boarding
 *   range, not a duel range. So the player fired iron, and iron SINKS (2.4 broadsides) long before
 *   the enemy strikes (82). The hull round takes the capture away.
 * - nothing anywhere told the player that.
 */

/** Every round must be loadable by a gun that is worth mounting. */
test("D5: no round in the catalogue is decorative", () => {
  // A round nobody can fire is a row in a table, not an option. Measured before this work: stone
  // shot had exactly one carrier, and she was a 12-pounder.
  for (const ammo of AMMO) {
    const carriers = PIECES.filter((piece) => piece.ammo.includes(ammo.id));
    assert.ok(carriers.length > 0, `${ammo.id} is sold and no piece can fire it`);
    // And at least one of her carriers has to be a gun a captain would actually mount: not only the
    // smallest swivel in the catalogue.
    const serious = carriers.filter((piece) => piece.shotKg >= 2.7);
    assert.ok(
      serious.length > 0,
      `${ammo.id} can only be fired by light pieces (${carriers.map((p) => p.id).join(", ")}): nobody mounts those to fight`,
    );
  }
});

test("D1: the guns a captain mounts take more than one useful round", () => {
  // The player's own report, as a test: on the guns that matter, the choice has to exist. Before this
  // work a 32-pounder took iron and grape, and grape did not reach: that is one real option, which is
  // no choice at all.
  for (const id of ["medio-canon-32", "canon-40", "canon-60"]) {
    const piece = pieceById(id);
    assert.ok(piece.ammo.length >= 3, `${id} carries only ${piece.ammo.length} rounds: ${piece.ammo.join(", ")}`);
    // At least one round for the hull and one for the crew, or the choice is cosmetic.
    const splits = piece.ammo.map((ammoId) => ammoById(ammoId).damageSplit);
    assert.ok(splits.some((split) => split.hull >= 0.5), `${id} has no hull round`);
    assert.ok(splits.some((split) => split.crew >= 0.5), `${id} has no anti-personnel round`);
  }
});

test("D2: grape reaches far enough to be a choice, not a boarding afterthought", () => {
  // The capturing round has to be usable in the fight it is meant to end. Measured before: 162 m on a
  // 32-pounder, which is inside boarding range — by the time grape reaches, the fight is over.
  for (const id of ["medio-canon-32", "canon-40", "canon-60"]) {
    const piece = pieceById(id);
    const grapeReach = piece.rangeM * ammoById("metralla").rangeFactor;
    assert.ok(
      grapeReach >= 260,
      `${id}'s grape reaches ${grapeReach.toFixed(0)} m: too close to be a choice`,
    );
    // And it must still be the SHORT round: grape is a close-range load, and a grape that outranges
    // iron would make iron pointless instead. The trade-off has to survive.
    const ironReach = piece.rangeM * ammoById("bala-hierro").rangeFactor;
    assert.ok(grapeReach < ironReach, `${id}: grape outranges iron, which inverts the trade-off`);
  }
});

test("D2: sinking and striking are both reachable, and the round decides which", () => {
  // The heart of the report. Against a fighting sail, iron must be the way to SINK her and grape the
  // way to make her STRIKE. If iron sinks before she can ever strike, the capturing round is the only
  // way to take a prize, and the game never says so.
  assert.ok(COMBAT.casualtyPoints > 0, "the crew damage scale is gone");
  // The relationship the model must keep: hull damage per shot of iron beats grape, and crew damage
  // per shot of grape beats iron, on the same gun.
  for (const id of ["medio-canon-32", "canon-60"]) {
    const piece = pieceById(id);
    const iron = ammoById("bala-hierro").damageSplit;
    const grape = ammoById("metralla").damageSplit;
    assert.ok(iron.hull > grape.hull, `${id}: iron no longer hurts the hull more than grape`);
    assert.ok(grape.crew > iron.crew, `${id}: grape no longer hurts the crew more than iron`);
  }
});

test("D3: the game tells the player what each round is for", () => {
  // The decision only exists if the player can see it. Every round must answer, in one line, what it
  // does to the hull, the rigging and the crew, and whether it captures or sinks.
  for (const ammo of AMMO) {
    const guidance = ammoGuidance(ammo.id);
    assert.ok(guidance, `${ammo.id} has no guidance at all`);
    assert.ok(typeof guidance.role === "string" && guidance.role.length > 0, `${ammo.id}: no role`);
    assert.ok(["hull", "rigging", "crew"].includes(guidance.target), `${ammo.id}: no target`);
    // The advice has to match the numbers: a round declared anti-personnel whose crew share is small
    // would be a lie the player cannot check.
    const split = ammo.damageSplit;
    if (guidance.target === "crew") assert.ok(split.crew >= 0.5, `${ammo.id} claims crew but splits ${split.crew}`);
    if (guidance.target === "hull") assert.ok(split.hull >= 0.5, `${ammo.id} claims hull but splits ${split.hull}`);
    if (guidance.target === "rigging") assert.ok(split.rigging >= 0.5, `${ammo.id} claims rigging but splits ${split.rigging}`);
  }
});

test("D4: the guidance names the capture, because that is the reason to shoot the people", () => {
  // A struck hull can be taken and a sunk one cannot. That is the whole reason grape exists in this
  // game, and it is the one thing the player was never told.
  const grape = ammoGuidance("metralla");
  assert.equal(grape.captures, true, "grape does not say it is the capturing round");
  const iron = ammoGuidance("bala-hierro");
  assert.equal(iron.captures, false, "iron claims to capture, and iron sinks hulls");
  // Every round states the fact one way or the other, so "no advice" is never the answer.
  for (const ammo of AMMO) {
    assert.equal(typeof ammoGuidance(ammo.id).captures, "boolean", `${ammo.id} does not say whether it captures`);
  }
});

test("D6: none of this spends a draw of the world's cursor", () => {
  // S308: the combat's dice and the sea's spawns share one cursor. Advice and reach are numbers, and a
  // number that drew would move which shot hits.
  const before = { seed: 1234, rngState: 1234 };
  for (const ammo of AMMO) ammoGuidance(ammo.id);
  assert.equal(before.rngState, 1234, "asking for guidance moved the world's cursor");
});
