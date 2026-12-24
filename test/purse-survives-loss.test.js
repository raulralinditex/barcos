/**
 * S180: losing the last hull costs the hulls, not the purse.
 *
 * The player reported it (verbatim): "despues de que se hunde la capitana, los doblones
 * desaparecen". Measured: a voyage that ended with 50,000 doblones came back to the shipyard
 * showing 12,000 — the starting purse — because the way out of a lost voyage deleted the whole
 * `barcos:game:v1` record, and the gold lives in it.
 *
 * What a lost voyage may erase is the sea: the world, the combat, the markets. The purse is
 * not the sea's. It is the player's, it survived the sinking, and the shipyard reads it from
 * that same record.
 *
 * These tests pin the rule in the model, so the screen's handler has one place to ask.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { purseAfterLoss, PURSE_KEYS } from "../src/model/loss.js";
import { levelFromGameSave } from "../src/model/levels.js";

test("S180: the purse survives the loss of the voyage", () => {
  const record = {
    gold: 50000,
    markets: { "puerto-casa": { stock: { sal: 60 } } },
    fort: { boughtGuns: 3 },
    world: "{\"v\":1}",
    combat: { player: { condition: { hull: 0 } } },
    supplyByHull: { cap: 1200 },
  };
  const after = purseAfterLoss(record);
  assert.equal(after.gold, 50000, "the purse must survive");
  // S383 REPLACES what this test used to say ("the dead sea must go"). The player's rule (verbatim):
  // "el mar no debe de cambiar". Even this nearly empty world survives, because a sea is a sea: the
  // shipyard reads its level out of it, and nothing else about it is the voyage's to erase.
  assert.equal(typeof after.world, "string", "the sea stays; only its voyage is gone");
  assert.equal(after.combat, undefined, "the dead fight must go");
  assert.equal(after.supplyByHull, undefined, "the dead squadron's reserves must go");
  // What the shipyard owns stays: the fort she invested in, and the markets she traded.
  assert.deepEqual(after.fort, { boughtGuns: 3 }, "the fort is the yard's, not the sea's");
  assert.deepEqual(after.markets, { "puerto-casa": { stock: { sal: 60 } } }, "the markets are the yard's");
});

test("S180: a broken or missing record yields the starting purse, never NaN", () => {
  for (const bad of [null, undefined, {}, { gold: "mucho" }, { gold: -5 }, { gold: NaN }]) {
    const after = purseAfterLoss(bad);
    assert.ok(after, "a broken record must still give a record");
    assert.equal(typeof after.gold, "number", `gold must be a number, got ${after.gold}`);
    assert.ok(after.gold >= 0, `gold must not be negative, got ${after.gold}`);
  }
});

test("S180: a purse of zero is kept as zero, not replaced by a default", () => {
  // A player who spent everything keeps her zero: the rule is "the purse survives", and
  // replacing it with a starting amount would be a gift the loss did not earn.
  assert.equal(purseAfterLoss({ gold: 0 }).gold, 0);
});

test("S180: the keys a lost voyage erases are declared, not guessed", () => {
  // The list is the rule: whatever is not in it survives, and the purse is never in it.
  assert.ok(!PURSE_KEYS.includes("gold"), "the purse must never be erased with the sea");
  for (const key of ["world", "combat", "supplyByHull", "ship"]) {
    assert.ok(PURSE_KEYS.includes(key), `${key} belongs to the dead voyage and must be erased`);
  }
  assert.ok(!PURSE_KEYS.includes("fort"), "the fort survives");
  assert.ok(!PURSE_KEYS.includes("markets"), "the markets survive");
});

/* ------------------------------------ S208: the level survives the lost voyage */

test("S208: losing the last hull does not reset the level the player reached", () => {
  // The player reported it (verbatim): "cuando pierdo todos los barcos y vuelvo al astillero
  // en nivel alcanzado vuelve a 1". The level lives inside `world`, and a lost voyage drops
  // the world, so her progress went with it.
  const world = { level: 5, levelVictories: 2, mode: "batalla-nivel", encounters: [{ id: 1 }], gold: 9 };
  const after = purseAfterLoss({ gold: 3000, world: JSON.stringify(world), combat: { player: {} } });
  const kept = JSON.parse(after.world);
  assert.equal(kept.level, 5, "the level reached is the player's, not the voyage's");
  assert.equal(kept.levelVictories, 2, "and the victories already won in it");
  assert.equal(kept.mode, "batalla-nivel", "the mode the save is playing, so the chip can read it");
});

test("S208/S368: the voyage dies with the fleet, but the MAP is hers", () => {
  // The ships, the sails she was fighting and the fog she had lit belong to the voyage and go with it.
  //
  // The SEED does not, and this test used to say it did. Without it the game drew a new world on the
  // next boot — new islands, the shipyards in other places — and the ports she still owned came back
  // floating on a coast that had never held them. The player reported it (verbatim): "cuando me matan
  // la capitana se resetea el juego y cambia el mapa".
  const world = { level: 3, levelVictories: 1, mode: "batalla-nivel", encounters: [{ id: 1 }], seed: 7, fog: { x: 1 } };
  const after = purseAfterLoss({ gold: 10, world: JSON.stringify(world) });
  const kept = JSON.parse(after.world);
  // S383 REPLACES the list this test used to pin. The player's rule (verbatim): "el mar no debe de
  // cambiar". What used to be thrown away here — the encounters and the fog — is the sea itself, and
  // a captain who goes down does not repaint the ocean. What dies is the voyage's bookkeeping.
  for (const gone of ["combat", "supplyByHull", "order", "escorts", "squadrons", "ship"]) {
    assert.equal(kept[gone], undefined, `${gone} is the voyage's and must not survive`);
  }
  assert.deepEqual(kept.encounters, [{ id: 1 }], "the sails she was fighting are still there");
  assert.deepEqual(kept.fog, { x: 1 }, "and the fog she had lit");
  assert.equal(kept.seed, 7, "the map is hers: the same seed draws the same coast");
});

test("S208: the shipyard reads the surviving level out of the record it gets", () => {
  const world = { level: 4, levelVictories: 1, mode: "batalla-nivel" };
  const after = purseAfterLoss({ gold: 10, world: JSON.stringify(world) });
  assert.equal(levelFromGameSave(after), 4, "the chip in the title bar must read the level she reached");
});

test("S208: a record with no world, or a broken one, still loses cleanly", () => {
  // No world at all: nothing to keep, and the shipyard shows level 1 as it always has.
  assert.equal(purseAfterLoss({ gold: 10 }).world, undefined);
  assert.equal(levelFromGameSave(purseAfterLoss({ gold: 10 })), 1);
  // A world that cannot be parsed is the same case, and never throws.
  const broken = purseAfterLoss({ gold: 10, world: "{not json" });
  assert.equal(broken.world, undefined);
  assert.equal(levelFromGameSave(broken), 1);
});

test("S208: a world that only carries the level is still kept", () => {
  const after = purseAfterLoss({ gold: 10, world: JSON.stringify({ level: 9 }) });
  assert.deepEqual(JSON.parse(after.world), { level: 9 });
});
