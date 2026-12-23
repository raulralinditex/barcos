/**
 * S379-S381: a sunken hull keeps her whole hold, and the wreck carries it.
 *
 * The player asked for it (verbatim): "vamos a potenciar el comercio, los barcos cuando se hunden
 * conservan todo lo que lleva en la bodega, cuando rescatas el pecio, recibes todo que que llevaba
 * en la bodega, ya sea nave enemiga o propia", and made the own hulls explicit (verbatim): "los
 * pecios de mis barcos hundidos igual".
 *
 * This replaces the rule S115 used to hold — "si se unde, solo conseguimos un % de carga" — with the
 * player's explicit approval to rewrite the tests that pinned it. What a sinking costs is no longer
 * cargo burned in the water: it is the voyage back to the wreck to pick it up.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { COMMERCE, defeatedHold, enemyHoldFor, holdOf, salvageHold } from "../src/model/commerce.js";
import { ownWreck } from "../src/model/sinking.js";
import { wreckPrize } from "../src/model/combat.js";
import { SETTINGS_FIELDS, normaliseSettings } from "../src/model/settings.js";
import { commodityById } from "../src/data/naval-data.js";

const encounter = (id, hullId = "galeon-pequeno") => ({ id, type: "enemy", hullId, zoneId: "abierto" });

test("S379: a sunken hull's hold is not shared out, it goes to the wreck whole", () => {
  const hold = enemyHoldFor(encounter(3));
  const sunk = defeatedHold(hold, "sunk");
  // Nothing is burned at the moment of sinking: what the sea pays is what the wreck carries.
  assert.equal(sunk.cargoKg, hold.cargoKg, "the whole hold must reach the wreck");
  assert.deepEqual(
    sunk.manifest.map((entry) => [entry.commodityId, entry.units]),
    hold.manifest.map((entry) => [entry.commodityId, entry.units]),
    "and it must be the same goods, not an equivalent weight of something else",
  );
});

test("S379/S380: striking the colours and going down now hand over the same hold", () => {
  // The player's two rules have to agree: "si un barco se rinde, tambien conserva lo que lleva en la
  // bodega" and the sunken one above. A prize is worth the cargo either way.
  const hold = enemyHoldFor(encounter(9));
  const struck = defeatedHold(hold, "surrendered");
  const sunk = defeatedHold(hold, "sunk");
  assert.equal(struck.cargoKg, sunk.cargoKg, "a struck hull and a sunk one carry the same");
  assert.equal(struck.cargoKg, hold.cargoKg, "and both are the whole hold");
});

test("S379: a fight that is not over still leaves nothing", () => {
  const hold = enemyHoldFor(encounter(4));
  assert.deepEqual(defeatedHold(hold, "fighting"), { manifest: [], cargoKg: 0 });
  assert.deepEqual(defeatedHold(null, "sunk"), { manifest: [], cargoKg: 0 });
});

test("S381: the share is still a setting, and its factory value is all of it", () => {
  // The player asked "el 35% es configurable?" and settled it: "si no lo es, hazlo configurable".
  // It already was; what changes is the factory value, which now says what S379 says.
  assert.equal(COMMERCE.sunkCargoShare, 1, "the shipped share keeps the whole hold");
  assert.equal(normaliseSettings({})["commerce.sunkCargoShare"], 1, "and the settings screen ships it");
  const field = SETTINGS_FIELDS.find((entry) => entry.key === "sunkCargoShare");
  assert.ok(field, "the field must still exist, so the player can make sinking cost cargo again");
  assert.equal(field.max, 1, "a share is a fraction: it cannot be more than the whole hold");
});

test("S381: a share below the factory value still burns cargo, and it is a real manifest", () => {
  // Keeping the setting means keeping its behaviour: a player who lowers it gets a loss, with whole
  // units, because half a barrel is not a thing a hold can hold.
  const hold = holdOf([{ commodityId: "vino", units: 100 }]);
  const half = salvageHold(hold.manifest, 0.5);
  assert.equal(half.cargoKg, hold.cargoKg / 2, "half the share is half the weight");
  assert.ok(half.manifest.every((entry) => Number.isInteger(entry.units) && entry.units > 0));
  assert.ok(salvageHold(hold.manifest, Number.NaN).cargoKg === 0, "a broken share salvages nothing");
});

test("S379: the wreck carries the hold, both the enemy's and one of ours", () => {
  // A wreck is one shape for both cases, which is why the sea needs no second rule to pay it.
  const enemyHold = enemyHoldFor(encounter(5));
  const sunkEnemy = defeatedHold(enemyHold, "sunk");
  assert.ok(sunkEnemy.cargoKg > 0, "an enemy wreck must carry something to fish out");
  for (const entry of sunkEnemy.manifest) {
    assert.ok(commodityById(entry.commodityId), `${entry.commodityId} is not a commodity`);
    assert.ok(entry.units > 0);
  }
});

test("S379: our own wreck carries the hold she went down with", () => {
  const hold = holdOf([
    { commodityId: "vino", units: 12 },
    { commodityId: "trigo", units: 30 },
  ]);
  const wreck = ownWreck(
    { id: "s1", hullId: "galeon-pequeno", name: "Perla", manifest: hold.manifest, cargoKg: hold.cargoKg },
    { x: 1200, y: -400, heading: 1.5 },
    { id: "abierto", lootFactor: 1.8 },
    7,
  );
  assert.ok(wreck, "a sunk hull of ours leaves a wreck");
  assert.equal(wreck.type, "wreck");
  // The gold the hull was worth is still there; the cargo is the new part.
  assert.equal(wreck.gold, wreckPrize({ hullId: "galeon-pequeno" }, { id: "abierto", lootFactor: 1.8 }));
  assert.ok(wreck.cargoKg > 0, "her hold must travel with the wreck");
  assert.deepEqual(
    wreck.manifest.map((entry) => [entry.commodityId, entry.units]),
    hold.manifest.map((entry) => [entry.commodityId, entry.units]),
    "the same goods she was carrying",
  );
});
