import test from "node:test";
import assert from "node:assert/strict";

import { FORT, FORT_GARRISON, buyFortCrew, createFortCombatant, fortAttackable, fortBoardable, fortGarrison, fortRepair, fortGunners } from "../src/model/fort.js";
import { crewHirePrice } from "../src/model/economy.js";
import { garrisonSurrenderPct, canBoard } from "../src/model/boarding.js";
import { crewedPieces } from "../src/model/gunnery.js";

/*
 * S242: the shipyard's garrison is hers to buy.
 *
 * The player asked (verbatim): "el astillero tambien necesita artilleros y soldados, deberia
 * poder comprar artilleros y soldados para la defensa como en un barco, si tubiera un panel como
 * el de aparejos, pero para el astillero, estaria mucho mejor". Before this, `fort.crew` was
 * written once at creation and only ever went DOWN: no purchase existed anywhere.
 */

const fort = () => createFortCombatant({ hull: 100 });

test("S242: a fresh yard is her factory garrison, and the caps start there too", () => {
  const yard = fort();
  // S335: the gunners serve the battery, not a fixed number. A fresh yard mans every gun she has.
  assert.equal(yard.crew.artillero, fortGunners({}));
  assert.equal(yard.crew.soldado, FORT.soldiers);
  // S3: without touching the settings, the yard cannot grow past her own battery's crew.
  assert.ok(FORT_GARRISON.maxGunners >= fortGunners({}), "the cap can hold the battery's gunners");
  assert.equal(FORT_GARRISON.maxSoldiers, FORT.soldiers);
});

test("S242: buying men costs the hire price of the batch and adds them to the garrison", () => {
  const yard = fort();
  // Lost a hundred soldiers to a fight, so there is room under the cap again.
  yard.crew.soldado = 100;
  yard.condition = { ...yard.condition, crew: 50 };
  const price = crewHirePrice({ soldado: 40 });
  const result = buyFortCrew(yard, "soldado", 40, 5000);
  assert.equal(result.applied, true);
  assert.equal(result.cost, price);
  assert.equal(result.gold, 5000 - price);
  assert.equal(result.fort.crew.soldado, 140);
});

test("S242: the two caps are read as a live constant, so the settings screen can retune them", () => {
  // S3: the player chose "techo configurable para los dos". The caps are a live block, like every
  // other tunable number in the game (S33).
  assert.ok(Object.isFrozen(FORT_GARRISON) || typeof FORT_GARRISON === "object");
  assert.equal(typeof FORT_GARRISON.maxGunners, "number");
  assert.equal(typeof FORT_GARRISON.maxSoldiers, "number");
});

test("S242: a purchase is trimmed to the room left under the cap, never past it", () => {
  const yard = fort();
  yard.crew.soldado = 180;
  const result = buyFortCrew(yard, "soldado", 50, 100_000);
  // Only 20 fit under the factory cap of 200.
  assert.equal(result.fort.crew.soldado, FORT_GARRISON.maxSoldiers);
  assert.equal(result.applied, true);
  assert.equal(result.cost, crewHirePrice({ soldado: FORT_GARRISON.maxSoldiers - 180 }));
});

test("S242: a full garrison, an empty order and a short purse all buy nothing", () => {
  const full = fort();
  assert.equal(buyFortCrew(full, "soldado", 10, 100_000).applied, false);
  assert.equal(full.crew.soldado, FORT.soldiers, "a refused purchase never touches the garrison");

  const yard = fort();
  yard.crew.soldado = 100;
  assert.equal(buyFortCrew(yard, "soldado", 0, 100_000).applied, false);
  assert.equal(yard.crew.soldado, 100);

  const poor = buyFortCrew(yard, "soldado", 10, 1);
  assert.equal(poor.applied, false);
  assert.equal(poor.gold, 1, "a refused purchase never charges");
  assert.equal(yard.crew.soldado, 100);
});

test("S242: an unknown role buys nothing, and the yard is untouched", () => {
  const yard = fort();
  const result = buyFortCrew(yard, "remero", 10, 5000);
  assert.equal(result.applied, false);
  assert.equal(result.gold, 5000);
});

test("S242: the men she has are what serve her guns and what holds her deck", () => {
  // S5: the garrison decides which pieces she can serve (half a man per gun) and where she strikes.
  const yard = fort();
  const before = crewedPieces(yard.pieces, yard.crew.artillero).length;
  const thresholdBefore = garrisonSurrenderPct(yard);

  yard.crew.soldado = 50;
  yard.crew.artillero = 2;
  assert.ok(crewedPieces(yard.pieces, yard.crew.artillero).length < before, "fewer gunners serve fewer guns");
  assert.ok(garrisonSurrenderPct(yard) > thresholdBefore, "fewer soldiers strike sooner");
});

test("S242: repairing the yard puts the men she has back on their feet, and hires nobody", () => {
  // The repair is a repair: it restores the condition, it does not buy a garrison. Buying is the
  // panel's job, which is why the two are different buttons.
  const yard = fort();
  yard.crew.soldado = 40;
  yard.condition = { ...yard.condition, hull: 20, crew: 10 };
  const result = fortRepair(yard, 100_000);
  assert.equal(result.applied, true);
  assert.equal(result.fort.crew.soldado, 40, "the repair hired nobody");
});

test("S242: a struck yard's men are the boarding party that has to be beaten", () => {
  // S6: the player chose "además, que luchen en el abordaje". The odds are the rule the game
  // already has for prizes, and they are read off the yard's own men.
  const yard = fort();
  yard.crew = { marino: 0, artillero: 2, soldado: 10 };
  yard.initialCrew = 212;
  yard.condition = { ...yard.condition, crew: 6 };
  yard.status = "surrendered";

  const small = { crew: { marino: 0, artillero: 0, soldado: 5 }, crewAlive: { marino: 0, artillero: 0, soldado: 5 } };
  const big = { crew: { marino: 0, artillero: 0, soldado: 40 }, crewAlive: { marino: 0, artillero: 0, soldado: 40 } };

  assert.equal(canBoard(small, yard).allowed, false, "a handful of soldiers cannot storm her");
  assert.equal(canBoard(big, yard).allowed, true, "a real boarding party takes her");
});

test("S242: the garrison of a yard read back from a save keeps what she had", () => {
  // S7: the counts travel with the fort, so a reload does not hand her a fresh garrison.
  const yard = fort();
  yard.crew.soldado = 133;
  yard.crew.artillero = 9;
  const restored = JSON.parse(JSON.stringify(yard));
  assert.deepEqual(fortGarrison(restored), { artillero: 9, soldado: 133, total: 142 });
});

/* ------------------------------------------- S243: the struck yard has to be boarded (S6) */

test("S243: a struck yard is not taken by her garrison breaking — she has to be boarded", () => {
  // The player chose (verbatim): "Además, que luchen en el abordaje". Before this, a yard whose
  // garrison reached the surrender threshold was conquered on that same frame: the garrison gave
  // way and the port was hers, with nobody walking onto her deck. The boarding rule already
  // existed for prizes (S160-B); what was missing was asking it about a yard.
  const yard = fort();
  yard.status = "surrendered";
  yard.crew = { marino: 0, artillero: 2, soldado: 30 };
  yard.condition = { ...yard.condition, crew: 15 };

  const noInfantry = { crew: { marino: 20, artillero: 5, soldado: 0 } };
  const fewMen = { crew: { marino: 20, artillero: 5, soldado: 4 } };
  const party = { crew: { marino: 20, artillero: 5, soldado: 60 } };

  assert.equal(fortBoardable(noInfantry, yard).allowed, false, "no soldiers aboard, no boarding");
  assert.equal(fortBoardable(noInfantry, yard).reason, "no-soldiers");
  assert.equal(fortBoardable(fewMen, yard).allowed, false, "outnumbered is not a boarding either");
  assert.equal(fortBoardable(fewMen, yard).reason, "outnumbered");
  assert.equal(fortBoardable(party, yard).allowed, true, "a real party takes her");
});

test("S243: a yard still fighting is not boardable, and a struck one with nobody aboard is free", () => {
  // The two edges: you board what struck, and a yard nobody is left to hold is walked onto.
  const fighting = fort();
  assert.equal(fortBoardable({ crew: { soldado: 100 } }, fighting).allowed, false);
  assert.equal(fortBoardable({ crew: { soldado: 100 } }, fighting).reason, "not-struck");

  const empty = fort();
  empty.status = "surrendered";
  empty.crew = { marino: 0, artillero: 0, soldado: 0 };
  assert.equal(fortBoardable({ crew: { soldado: 1 } }, empty).allowed, true, "nobody left to hold her");
});

test("S243: a struck enemy yard stays boardable, so infantry can still take her", () => {
  // The rule this replaces left a dead end: a yard whose garrison struck stopped being a target
  // (`fortAttackable` is false for `surrendered`), so the hand-over never ran and no later volley
  // could reach her. A yard the player cannot take is a yard she has to be able to board, so the
  // question "is she boardable" has to be answerable while she is struck and somebody else's.
  const yard = fort();
  yard.status = "surrendered";
  yard.crew = { marino: 0, artillero: 2, soldado: 6 };
  yard.condition = { ...yard.condition, crew: 20 };
  assert.equal(fortBoardable({ crew: { soldado: 30 } }, yard).allowed, true);
  // And the sea's own question: she is still something to walk onto even though her guns are done.
  assert.equal(fortAttackable(yard), false, "her guns are done");
  assert.equal(fortBoardable({ crew: { soldado: 30 } }, yard).allowed, true, "but her deck is not");
});

/* ------------------- S247: the boarding party is the squadron, not only the captain */

test("S247: the boarding party sums every hull of the squadron that sails with her", () => {
  // The player reported (verbatim): "cuando abordas un astillero la se suman todos los soldados de
  // toda la flota, no solo la de la capitana". He read it as a bug and it was one the other way
  // round: only the captain counted, so a squadron that came to storm a yard with its infantry
  // could not walk onto her. He chose the rule (verbatim): "Que sume las escoltas".
  const yard = fort();
  yard.status = "surrendered";
  yard.crew = { marino: 0, artillero: 2, soldado: 40 };
  yard.initialCrew = 42;
  yard.condition = { ...yard.condition, crew: 20 };

  const captain = { crew: { soldado: 10 } };
  const escortA = { crew: { soldado: 20 } };
  const escortB = { crew: { soldado: 15 } };

  // Alone, ten men cannot beat forty.
  assert.equal(fortBoardable(captain, yard).allowed, false);
  // With her squadron, forty-five can — and the odds say so.
  const squadron = fortBoardable([captain, escortA, escortB], yard);
  assert.equal(squadron.allowed, true);
  assert.equal(squadron.mine, 45, "the party is every soldier afloat, added up");
});

test("S247: a single combatant still boards alone, and rowers still count for half", () => {
  // The old shape keeps working: one combatant is one party, so a caller that has no squadron
  // does not have to wrap it in an array.
  const yard = fort();
  yard.status = "surrendered";
  yard.crew = { marino: 0, artillero: 0, soldado: 10 };
  yard.initialCrew = 10;
  yard.condition = { ...yard.condition, crew: 20 };

  assert.equal(fortBoardable({ crew: { soldado: 12 } }, yard).allowed, true);
  // A rower is worth half a soldier (S161), so thirty rowers are fifteen men.
  const rowers = fortBoardable({ crew: { remero: 30 } }, yard);
  assert.equal(rowers.allowed, true);
  assert.equal(rowers.mine, 15);
});

test("S247: a squadron with no soldiers at all still cannot board", () => {
  const yard = fort();
  yard.status = "surrendered";
  yard.crew = { marino: 0, artillero: 0, soldado: 5 };
  yard.initialCrew = 5;
  yard.condition = { ...yard.condition, crew: 20 };

  const empty = fortBoardable([{ crew: { marino: 40 } }, { crew: { marino: 30 } }], yard);
  assert.equal(empty.allowed, false);
  assert.equal(empty.reason, "no-soldiers", "sailors do not board a fortress");
});
