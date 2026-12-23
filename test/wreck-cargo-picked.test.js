/**
 * S379: sailing over a wreck puts her cargo aboard, both for an enemy's wreck and for ours.
 *
 * The player's rule (verbatim): "cuando rescatas el pecio, recibes todo que que llevaba en la
 * bodega, ya sea nave enemiga o propia". The world model already pays the gold of a wreck; this is
 * the other half, and it has to reach the screen's hold or the goods vanish from the sea unpaid.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { createWorld, updateWorld } from "../src/model/world.js";
import { holdOf } from "../src/model/commerce.js";

const ship = (over = {}) => ({
  id: "c1",
  name: "Perla",
  hullId: "galeon-pequeno",
  x: 0,
  y: 0,
  heading: 0,
  sails: true,
  speedKn: 5,
  crewAlive: { marino: 30, artillero: 8, soldado: 20 },
  crew: { marino: 30, artillero: 8, soldado: 20 },
  capacityKg: 40000,
  manifest: [],
  cargoKg: 0,
  ...over,
});

const hold = holdOf([
  { commodityId: "vino", units: 10 },
  { commodityId: "trigo", units: 20 },
]);

test("S379: a wreck under the hull hands over her cargo, and the sea says so", () => {
  const wreck = {
    id: 500,
    type: "wreck",
    x: 0,
    y: 0,
    heading: 0,
    gold: 120,
    zoneId: "abierto",
    manifest: hold.manifest,
    cargoKg: hold.cargoKg,
  };
  const world = createWorld(99, ship(), 0, { ships: [ship()], captainId: "c1" }, "libre");
  const live = { ...world, encounters: [wreck], ship: ship() };
  const next = updateWorld(live, { throttle: 0, turn: 0 }, 0.1);
  // The wreck is picked up: it is gone from the sea and paid.
  assert.equal(next.encounters.some((entry) => entry.id === 500), false, "the wreck is collected");
  assert.ok(next.gold > live.gold, "her gold is paid");
  assert.equal(next.salvaged?.length, 1, "and her cargo is reported once");
  const picked = next.salvaged[0];
  assert.equal(picked.encounterId, 500);
  assert.equal(picked.cargoKg, hold.cargoKg, "the whole hold, as the player asked");
  assert.deepEqual(
    picked.manifest.map((entry) => [entry.commodityId, entry.units]),
    hold.manifest.map((entry) => [entry.commodityId, entry.units]),
    "the same goods she carried",
  );
});

test("S379: a wreck that carries no cargo reports nothing, so the screen says only the gold", () => {
  const bare = { id: 501, type: "wreck", x: 0, y: 0, heading: 0, gold: 80, zoneId: "abierto" };
  const world = createWorld(99, ship(), 0, { ships: [ship()], captainId: "c1" }, "libre");
  const next = updateWorld({ ...world, encounters: [bare], ship: ship() }, { throttle: 0, turn: 0 }, 0.1);
  assert.equal(next.encounters.some((entry) => entry.id === 501), false);
  assert.deepEqual(next.salvaged ?? [], [], "no cargo, no cargo event");
});

test("S379: a wreck out of reach is left alone with her cargo for the next pass", () => {
  const far = {
    id: 502,
    type: "wreck",
    x: 9000,
    y: 9000,
    heading: 0,
    gold: 80,
    zoneId: "abierto",
    manifest: hold.manifest,
    cargoKg: hold.cargoKg,
  };
  const world = createWorld(99, ship(), 0, { ships: [ship()], captainId: "c1" }, "libre");
  const next = updateWorld({ ...world, encounters: [far], ship: ship() }, { throttle: 0, turn: 0 }, 0.1);
  assert.ok(next.encounters.some((entry) => entry.id === 502), "it is still in the water");
  assert.deepEqual(next.salvaged ?? [], [], "and pays nothing yet");
});

/**
 * S382: the cargo belongs to the hull that FOUND the wreck, not to the captain.
 *
 * The player reported it (verbatim): "ahora toda la mercancia va para la capitana, la mercancia se
 * queda en la nave que descubre el pecio". Her rule makes salvaging a reason to spread the squadron
 * out, instead of the captain's hold being the only account worth sailing over a wreck with.
 */

test("S382: the hold goes to the escort that found the wreck, not to the captain", () => {
  const captain = ship();
  const escort = ship({ id: "e1", name: "Sombra", x: 0, y: 0 });
  const wreck = {
    id: 600,
    type: "wreck",
    x: 0,
    y: 0,
    heading: 0,
    gold: 90,
    zoneId: "abierto",
    manifest: hold.manifest,
    cargoKg: hold.cargoKg,
  };
  // The captain is far away and the escort is on top of the wreck.
  const world = createWorld(99, captain, 0, { ships: [captain, escort], captainId: "c1" }, "libre");
  const live = {
    ...world,
    ship: { ...captain, x: 5000, y: 5000 },
    escorts: [{ ...escort, x: 0, y: 0 }],
    encounters: [wreck],
  };
  const next = updateWorld(live, { throttle: 0, turn: 0 }, 0.1);
  assert.equal(next.salvaged?.length, 1, "the escort's find is reported");
  assert.equal(next.salvaged[0].hullId, "e1", "and it names the escort that found it");
  assert.equal(next.salvaged[0].isCaptain, false, "it must not be handed to the captain");
});

test("S382: when the captain finds it herself, the find is hers", () => {
  const captain = ship();
  const wreck = {
    id: 601,
    type: "wreck",
    x: 0,
    y: 0,
    heading: 0,
    gold: 90,
    zoneId: "abierto",
    manifest: hold.manifest,
    cargoKg: hold.cargoKg,
  };
  const world = createWorld(99, captain, 0, { ships: [captain], captainId: "c1" }, "libre");
  const next = updateWorld({ ...world, ship: { ...captain, x: 0, y: 0 }, encounters: [wreck] }, { throttle: 0, turn: 0 }, 0.1);
  assert.equal(next.salvaged[0].hullId, "c1");
  assert.equal(next.salvaged[0].isCaptain, true);
});
