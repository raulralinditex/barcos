/**
 * S258: a conquest sea opens with every enemy yard's squadron already in her water.
 *
 * The player's report (verbatim): "si son tres barcos por astillero, al principio de la partida
 * habra 9 barcos distribuidos por sus zonas, segun se van eliminando barcos enemigos y mientras
 * el astillero no re rindan iran apareciendo los barcos hundidos con un retraso de 90 s que
 * apareceran cerca de su astillero, los barcos idependientes al principio de la partida seran
 * configurables".
 *
 * Three rules, and the first one is what this file is about: the whole garrison is on the water
 * from the first frame, in EACH yard's own zone — not only the zone the captain happens to be
 * standing in, which is what the sea used to seed (measured: 7 sails, all of them coastal).
 */
import test from "node:test";
import assert from "node:assert/strict";

import { startingOwnership, CONQUEST, bindSettingsBlocks } from "../src/model/modes/conquest.js";
import { SETTINGS_BLOCKS, applySettings } from "../src/model/settings.js";
import { zoneOfYard } from "../src/model/garrison.js";
import { createWorld, updateWorld, GARRISON_SPAWN } from "../src/model/world.js";
import { shipyardById } from "../src/data/naval-data.js";

const captain = () => ({ id: "cap", hullId: "patache", speedKn: 6 });

/** A fresh conquest sea, with the given conquest settings applied the way the screen applies them. */
const seeded = (settings = null) => {
  // The screen's boot step: apply the stored values, then hand the mode the way to read them. A
  // test that skipped this could not see a setting at all, which is what `corsairs` was missing.
  applySettings(settings ? Object.fromEntries(Object.entries(settings).map(([key, value]) => [`conquest.${key}`, value])) : null);
  bindSettingsBlocks((group) => SETTINGS_BLOCKS[group] ?? null);
  const world = createWorld(7, captain(), 0, null, "conquista");
  return updateWorld(world, {}, 0.1);
};

const enemiesOf = (world) => world.encounters.filter((e) => e.type === "enemy");
const garrison = (world) => enemiesOf(world).filter((e) => !e.corsair);
const corsairs = (world) => enemiesOf(world).filter((e) => e.corsair);

test("S258: a fresh conquest sea holds every enemy yard's squadron, in her own water", () => {
  const map = startingOwnership();
  const enemyYards = Object.keys(map.owners).filter((id) => map.owners[id] === "enemy");
  assert.equal(enemyYards.length, 3, "the fixture needs the three enemy yards");
  const world = seeded();
  const sails = garrison(world);
  // Three enemy yards at three sails each: nine hulls, whatever the captain is looking at.
  assert.equal(sails.length, enemyYards.length * CONQUEST.garrisonShips, `nine sails expected, got ${sails.length}`);
  // And each one sits in the water of the yard that sent her, not all in the captain's.
  for (const yardId of enemyYards) {
    const zone = zoneOfYard(yardId).id;
    const inZone = sails.filter((sail) => sail.zoneId === zone);
    assert.equal(inZone.length, CONQUEST.garrisonShips, `${zone} must hold ${CONQUEST.garrisonShips} sails, holds ${inZone.length}`);
  }
});

test("S258: the sails of a yard nobody is near are still on the water", () => {
  // The captain opens at her own port, which is the coastal band: the abyss yard is 3971 m away
  // and used to send nobody. Her squadron has to be there anyway, or the map is not the fight.
  const world = seeded();
  const far = garrison(world).filter((sail) => sail.zoneId === "abismo");
  assert.equal(far.length, CONQUEST.garrisonShips, `the abyss yard's squadron must be afloat, got ${far.length}`);
});

test("S258: the loose sails of the opening are a setting, and they do not replace the garrison", () => {
  const none = seeded({ corsairs: 0 });
  assert.equal(corsairs(none).length, 0, "zero loose sails is a legal sea");
  assert.equal(garrison(none).length, 9, "and the garrisons are still there");

  const many = seeded({ corsairs: 7 });
  assert.equal(corsairs(many).length, 7, "the opening count is the setting's");
  assert.equal(garrison(many).length, 9, "and it does not eat into the garrisons");
});

test("S258: a sunk garrison sail comes back after the delay, beside her own shipyard", () => {
  // The player's rule (verbatim): "segun se van eliminando barcos enemigos y mientras el astillero
  // no re rindan iran apareciendo los barcos hundidos con un retraso de 90 s que apareceran cerca
  // de su astillero". The 90 s half was broken for a reason that had nothing to do with time: the
  // zone's `afloat` count included the loose corsairs, so every water read as over her cap and no
  // shipyard ever replaced anybody. Measured before the fix: coastal stayed at 6 for 135 s.
  const zone = zoneOfYard("caleta-de-sal").id;
  const inZone = (world) => world.encounters.filter((e) => e.type === "enemy" && e.zoneId === zone && e.garrison);
  let world = seeded();
  assert.equal(inZone(world).length, CONQUEST.garrisonShips, "the water opens full");
  // Sink one of the shipyard's own sails, not a corsair.
  const victim = inZone(world)[0];
  world = { ...world, encounters: world.encounters.filter((e) => e.id !== victim.id) };
  assert.equal(inZone(world).length, CONQUEST.garrisonShips - 1, "one is missing");

  // Just short of the delay: nobody has come back yet.
  world = updateWorld(world, {}, CONQUEST.garrisonDelayS - 5);
  assert.equal(inZone(world).length, CONQUEST.garrisonShips - 1, "before the delay nobody replaces her");

  // The delay has run: exactly one sail, and she is beside her shipyard.
  const known = new Set(world.encounters.map((e) => e.id));
  const before = new Set(inZone(world).map((e) => e.id));
  world = updateWorld(world, {}, 10);
  const sails = inZone(world);
  assert.equal(sails.length, CONQUEST.garrisonShips, "after the delay the water is whole again");
  // Only the NEWCOMER has to be beside her shipyard: the sails that were already afloat drift on
  // their own, and the fixture is not about where they have sailed to.
  const arrived = sails.filter((sail) => !before.has(sail.id));
  assert.equal(arrived.length, 1, "exactly one sail comes back per delay");
  const yard = shipyardById("caleta-de-sal");
  for (const sail of arrived) {
    const d = Math.hypot(sail.x - yard.x, sail.y - yard.y);
    assert.ok(d <= GARRISON_SPAWN.maxM + 1, `${sail.hullId} came back ${Math.round(d)} m from her shipyard`);
    assert.ok(d >= GARRISON_SPAWN.minM - 1, `${sail.hullId} came back ${Math.round(d)} m from her shipyard, inside the quay`);
  }
  assert.ok(known.size > 0, "the sea kept her sails");
});
