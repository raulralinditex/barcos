/**
 * S400-S403: la flota que desaparece.
 *
 * The player reported it (verbatim): "cree dos capitanas con sus flotas, cuando le di a zarpar,
 * desalarece una flota y cuando pierdo la otra van apareciendo los barcos de la flota desaparecida
 * uno a uno segun me los van hundiendo, rarisimo".
 *
 * One rule explains all of it: a loss belongs to the squadron that suffered it. The fleet sheet is
 * what the shipyard lists, and a hull it holds tied up at a yard never entered the water of this
 * voyage, so nothing the sea saw or derived is evidence that she is gone. The sea may only take out
 * of the sheet a hull she actually sailed with, she never derives a moored hull's status from the
 * sheet when she opens, and the register of what she lost is spent by the write that applies it.
 *
 * These are model questions, so they are measured here without a browser: the screen
 * (`src/ui/sea.js`) exports nothing and can only be read, never tested.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { createPlayerCombatant, refreshStatus } from "../src/model/combat.js";
import { isMoored, mergeSeaFleet } from "../src/model/fleet.js";
import { createLossRegister, derivesStatusAtBoot, seaMayTakeHull } from "../src/model/loss.js";

const YARD = "cala-del-abismo";

/** One hull of the sheet. A `yardId` of `null` is open water; a real id is moored there. */
const hull = (id, { commandId = id, yardId = null, hullCondition = 100 } = {}) => ({
  id,
  name: id,
  hullId: "galeon-pequeno",
  speedKn: 5,
  commandId,
  yardId,
  sails: true,
  batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
  crew: { marino: 30, artillero: 6, soldado: 10 },
  crewAlive: { marino: 30, artillero: 6, soldado: 10 },
  condition: { hull: hullCondition, rigging: 100, crew: 100, morale: 100 },
});

/**
 * The player's situation: captain A moored at a yard with her escort (already touched on her sheet,
 * `hull: 0`), and captain B at sea with hers. The sea is sailing B.
 */
const sheet = () => ({
  v: 1,
  captainId: "a",
  ships: [
    hull("a", { yardId: YARD }),
    hull("a-escort", { commandId: "a", yardId: YARD, hullCondition: 0 }),
    hull("b"),
    hull("b-escort", { commandId: "b" }),
  ],
});

const ids = (fleet) => (fleet?.ships ?? []).map((ship) => ship.id);
const shipOf = (fleet, id) => (fleet?.ships ?? []).find((ship) => ship.id === id) ?? null;

test("S400: the sea may only take out of the sheet a hull she sailed with", () => {
  const fleet = sheet();
  // The helm's own loss is the voyage's to write.
  assert.equal(seaMayTakeHull(fleet, "b-escort"), true, "a hull lost at sea must leave the sheet");
  // A hull of the other captain, tied up at a yard, never sailed: her loss is not the sea's.
  assert.equal(seaMayTakeHull(fleet, "a-escort"), false, "a moored hull must never be pruned");
  assert.equal(seaMayTakeHull(fleet, "a"), false, "her moored captain neither");
  assert.equal(seaMayTakeHull(fleet, "nobody"), false, "a hull the sheet does not hold is not a loss");
  assert.equal(seaMayTakeHull(fleet, null), false, "and an id that is not one is not a loss");
});

test("S400: a loss of one squadron never removes a hull of another from the merged sheet", () => {
  const stored = sheet();
  // The page's snapshot holds the whole fleet, as `state.fleet` does when the sea opens.
  const live = sheet();
  const removed = ["b-escort"].filter((id) => seaMayTakeHull(stored, id));
  const merged = mergeSeaFleet(stored, live, { removed });

  assert.ok(!ids(merged).includes("b-escort"), "the hull the voyage lost must leave the sheet");
  assert.ok(ids(merged).includes("a-escort"), "the other captain's moored hull must still be listed");
  assert.ok(ids(merged).includes("a"), "and her captain with her");
  assert.equal(
    shipOf(merged, "a-escort")?.condition?.hull,
    0,
    "her sheet is the yard's, exactly as the yard last wrote it",
  );
  assert.equal(shipOf(merged, "a-escort")?.commandId, "a", "S403: no hull changes squadron over a foreign loss");
});

test("S401: booting the sea does not turn a moored hull sunk", () => {
  const fleet = sheet();
  assert.equal(isMoored(fleet, "a-escort"), true, "the sheet holds her tied up at a yard");

  // What the boot does with her: build the combatant from the sheet and derive her status only
  // when she was in the water. A moored hull keeps the status the shipyard gave her.
  const moored = createPlayerCombatant(shipOf(fleet, "a-escort"));
  if (derivesStatusAtBoot(fleet, "a-escort", null)) refreshStatus(moored);
  assert.equal(moored.status, "fighting", "a moored hull is not sunk by opening the sea");
  assert.equal(moored.condition.hull, 0, "and her sheet condition is untouched");

  // A hull actually afloat still derives her status: a wreck must still be drawn and paid.
  const afloat = { ...shipOf(fleet, "b-escort"), condition: { hull: 0, rigging: 0, crew: 0, morale: 0 } };
  const sunk = createPlayerCombatant(afloat);
  if (derivesStatusAtBoot(fleet, "b-escort", null)) refreshStatus(sunk);
  assert.equal(sunk.status, "sunk", "a hull that is in the water and at zero hull is lost");

  // S205-A is preserved: a moored hull the sea save says fought does derive her status.
  assert.equal(
    derivesStatusAtBoot(fleet, "a-escort", { condition: { hull: 0 } }),
    true,
    "a record of this voyage's water is evidence she sailed, even if the sheet has her moored",
  );
});

test("S402: the loss register is spent by the write that applies it", () => {
  const register = createLossRegister();
  register.note("b-escort");
  assert.deepEqual(register.ids(), ["b-escort"], "the register holds what this voyage took");

  const live = sheet();
  const applied = mergeSeaFleet(sheet(), live, { removed: register.ids() });
  assert.ok(!ids(applied).includes("b-escort"), "the write applied the loss to the stored sheet");

  register.clear();
  assert.deepEqual(register.ids(), [], "once applied, the loss is spent");

  // A later write cannot delete by an old loss: a sheet that still lists her keeps her.
  const later = mergeSeaFleet(sheet(), live, { removed: register.ids() });
  assert.ok(ids(later).includes("b-escort"), "an old loss must not delete from a later sheet");
});

/**
 * S412: a hull the SEA is sailing may be pruned even if the sheet calls her moored.
 *
 * The player's report (verbatim): "tengo varias capitanas en el mar...". The defect measured in
 * `smoke-two-captains`: `enterYard` moors the captain AND her escorts when the player walks into a
 * yard, so an escort that was really under way carries `yardId`. When she then goes down, the sea
 * takes her out of the squadron but `seaMayTakeHull` refuses to delete her from the sheet, because
 * the sheet says she is moored (S400). She is left in the yard's fleet list with her hull at zero,
 * forever: a ghost the player can neither sink again nor repair.
 *
 * The rule of S400 protects a hull that did NOT sail — one of another captain, waiting at a quay.
 * It must not protect a hull this voyage was actually sailing. The caller knows which is which: the
 * sea holds her in its own squadron. That fact is what `sailed` says, and it is never assumed.
 */
test("S412: the sea may take out a hull it was sailing, even when the sheet calls her moored", () => {
  const fleet = sheet();
  // The moored escort of the OTHER captain is still untouchable: nothing about her sailed.
  assert.equal(seaMayTakeHull(fleet, "a-escort"), false, "S400 is untouched: she never sailed");
  // The same hull, when the sea is really sailing her, is the voyage's own loss.
  assert.equal(
    seaMayTakeHull(fleet, "a-escort", { sailed: true }),
    true,
    "a hull the sea holds in a squadron may be pruned whatever the sheet says",
  );
  // And the opt-in never invents a hull the sheet does not hold.
  assert.equal(seaMayTakeHull(fleet, "nobody", { sailed: true }), false);
  assert.equal(seaMayTakeHull(fleet, null, { sailed: true }), false);
  // A hull afloat is unaffected by the flag: she was always the sea's.
  assert.equal(seaMayTakeHull(fleet, "b-escort", { sailed: false }), true);
});
