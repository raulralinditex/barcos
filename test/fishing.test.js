/**
 * S437-S439: la pesca. Fishing is the first activity the depth decides.
 *
 * The spec (`odd/tasks/la-pesca.md`, A1-A4 of `bajio-junto-a-las-islas.md`) says three things that
 * this file measures, one rule at a time:
 *
 *   S437  she fishes in the SHOAL next to the coast, and only there, and only if her hull floats in
 *         it. The rule reads the geography the game already has (`terrainFor`, `depthAt`,
 *         `runsAgroundAt`, `shoalWidthAt`) and invents no second one.
 *   S438  the catch costs GAME TIME and it is CARGO with mass and a price, never gold that appears.
 *         It stops when the hold is full, because a full hold sinks the boat (`computeBudget`).
 *   S439  fishing spends no draw of the world's cursor, and the module is pure: no DOM, no
 *         `Math.random`, testable without a browser.
 *
 * The fixtures are the real model: a real terrain from a seed, a real hull from the shipyard's own
 * builder, and a real ground found by MEASURING the sea instead of writing coordinates by hand.
 */

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { commodityById } from "../src/data/naval-data.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { createWorld } from "../src/model/world.js";
import {
  TERRAIN,
  createTerrain,
  depthAt,
  shoreRadiusAt,
  shoalWidthAt,
  terrainIslands,
} from "../src/model/terrain.js";
import {
  FISHING,
  canFish,
  fishStep,
  fishingHud,
  freeRoomKg,
  groundAt,
  normaliseFishing,
} from "../src/model/fishing.js";
import { es } from "../src/i18n/es.js";
import { en } from "../src/i18n/en.js";

/* ---------------------------------------------------------------- fixtures */

/** The shallowest hull in the catalogue: the one the shoal exists for (1.6 m). */
const SMALL = "barca-costera";
/** The deepest: she must not be able to fish a shoal she cannot float in (5.1 m). */
const DEEP = "gran-mercante";

/** A real hull from the shipyard's builder, with her own draft and her own capacity. */
function hullOf(hullId, { cargoKg = 0, name = hullId } = {}) {
  const design = buildShip(
    {
      hullId,
      batteries: [],
      crew: { marino: 20, artillero: 2, soldado: 6 },
      days: 20,
      cargoKg,
      ballastKg: 0,
      equipmentKg: 0,
      reserveKg: 0,
    },
    1_000_000,
  );
  assert.ok(design, `the catalogue no longer builds ${hullId}`);
  return { ...toRuntimeShip(design, { name }), design };
}

/**
 * Every point of the sea a small hull could fish, found by MEASURING the water.
 *
 * A caladero is shoal water deep enough for the small hull to float (her draft plus the depth rule's
 * margin) and no deeper than the shoal itself. The width is the shoal's own width at that bearing,
 * so the caller can pick the widest ground and the narrowest one out of the same measurement.
 */
function fishablePoints(terrain, { draftM = 1.6, marginM = 0.3 } = {}) {
  const points = [];
  for (const island of terrainIslands(terrain)) {
    for (let index = 0; index < 720; index += 1) {
      const angle = (index / 720) * Math.PI * 2;
      const width = shoalWidthAt(island, angle);
      const shore = shoreRadiusAt(island, angle);
      // Walk out from the sand: the first water the small hull floats in is the inner edge of the
      // caladero, and it stays fishable until the band ends.
      for (let step = 0; step <= width; step += 5) {
        const x = island.x + Math.cos(angle) * (shore + step);
        const y = island.y + Math.sin(angle) * (shore + step);
        const depth = depthAt(terrain, x, y);
        if (depth < draftM + marginM) continue;
        if (depth > TERRAIN.shoalDepthM) break;
        points.push({ terrain, island, angle, width, x, y, depth });
        break;
      }
    }
  }
  return points;
}

/** The widest caladero of a seed: a bay, where the shallow band reaches hundreds of metres out. */
function groundFor(seed = 4) {
  const terrain = createTerrain({ seed });
  const points = fishablePoints(terrain);
  assert.ok(points.length > 0, `seed ${seed} has no shoal a small hull can float in`);
  return points.reduce((best, point) => (point.width > best.width ? point : best), points[0]);
}

/** The narrowest caladero of a seed: a cape, where the shallow band is a hairline by the sand. */
function capeOf(seed = 4) {
  const terrain = createTerrain({ seed });
  const points = fishablePoints(terrain);
  assert.ok(points.length > 0, `seed ${seed} has no shoal a small hull can float in`);
  return points.reduce((worst, point) => (point.width < worst.width ? point : worst), points[0]);
}

/** A world over a seed, so `terrainFor` answers the same coast the fixture measured. */
function worldFor(seed, hull) {
  const fleet = { v: 1, captainId: hull.id, ships: [hull] };
  return createWorld(seed, hull, 0, fleet, "batalla-nivel");
}

/** A hull record placed at a point, which is what the rule reads. */
const placed = (hull, point) => ({ ...hull, x: point.x, y: point.y });

const unitKg = () => commodityById(FISHING.commodityId).kgPerUnit;

/* ------------------------------------------------- S437: only the shoal, and only if she floats */

test("S437: a small hull may fish the shoal next to the coast", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  const verdict = canFish({ world, hull, hold: { manifest: [], cargoKg: 0 } });
  assert.equal(verdict.ok, true, `she must be able to fish a ${Math.round(ground.width)} m shoal (reason ${verdict.reason})`);
  assert.equal(verdict.reason, null, "a yes needs no reason");
  assert.ok(verdict.depth > 0 && verdict.depth <= TERRAIN.shoalDepthM, `the ground is shoal water, got ${verdict.depth} m`);
});

test("S437: a deep hull is refused the shoal she does not float in", () => {
  // Same water, same point: what refuses her is her own draft, and the game's own gate says so.
  const ground = groundFor();
  const small = placed(hullOf(SMALL), ground);
  const deep = placed(hullOf(DEEP), ground);
  const world = worldFor(4, small);
  const verdict = canFish({ world, hull: deep, hold: { manifest: [], cargoKg: 0 } });
  assert.equal(verdict.ok, false, "a gran-mercante draws 5.1 m and the shoal is 3.2 m at its deepest");
  assert.equal(verdict.reason, "aground", `the reason is the depth rule's own, got ${verdict.reason}`);
  assert.equal(groundAt({ world, hull: deep }).ok, false, "and the ground itself is refused");
  // The same place, the same world: the small hull still fishes it, so the fixture is not the cause.
  assert.equal(canFish({ world, hull: small, hold: { manifest: [], cargoKg: 0 } }).ok, true);
});

test("S437: open water is not a caladero", () => {
  // Far from every island the water is the open sea, and the shoal is a place by the coast.
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  const offshore = { x: 0, y: 0 };
  assert.ok(depthAt(ground.terrain, offshore.x, offshore.y) > TERRAIN.shoalDepthM, "the fixture must be deep water");
  const verdict = canFish({ world, hull: placed(hull, offshore), hold: { manifest: [], cargoKg: 0 } });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, "too-deep", `deep water is not a fishing ground, got ${verdict.reason}`);
});

test("S437: the land is not a caladero", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  // A point inside the island: the model's own geography says where the sand is.
  const inside = { x: ground.island.x, y: ground.island.y };
  assert.ok(depthAt(ground.terrain, inside.x, inside.y) <= 0, "the fixture must be land");
  const verdict = canFish({ world, hull: placed(hull, inside), hold: { manifest: [], cargoKg: 0 } });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, "on-land", `the sand is not a ground, got ${verdict.reason}`);
});

test("S437: a sea with no geography and a hull with no place answer no instead of throwing", () => {
  const hull = hullOf(SMALL);
  assert.equal(canFish({}).ok, false, "a caller that passes nothing is refused, not thrown at");
  assert.equal(canFish({}).reason, "no-sea");
  const ground = groundFor();
  const world = worldFor(4, placed(hull, ground));
  assert.equal(canFish({ world, hull: { ...hull, x: NaN, y: 0 } }).reason, "no-place");
});

/* ------------------------------------------- S438: the catch is cargo, over game seconds */

test("S438: the catch lands over seconds of game time, not frames", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  let hold = { manifest: [], cargoKg: 0 };
  let fishing = normaliseFishing({ active: true });

  // One step of one second at a time: the yield is a function of the SECONDS, not of how many calls
  // it took to spend them.
  for (let second = 0; second < 20; second += 1) {
    const step = fishStep({ world, hull, hold, fishing, dt: 1 });
    fishing = step.fishing;
    hold = step.hold;
  }
  const twentySeconds = hold.cargoKg;

  // The same twenty seconds in four steps: the same catch, to the kilo.
  let otherHold = { manifest: [], cargoKg: 0 };
  let otherFishing = normaliseFishing({ active: true });
  for (let chunk = 0; chunk < 4; chunk += 1) {
    const step = fishStep({ world, hull, hold: otherHold, fishing: otherFishing, dt: 5 });
    otherFishing = step.fishing;
    otherHold = step.hold;
  }
  assert.ok(twentySeconds > 0, "twenty seconds of fishing must land something");
  assert.equal(otherHold.cargoKg, twentySeconds, "the same game seconds must land the same catch");
  assert.equal(fishing.seconds, 20, "the record counts the seconds she spent fishing");
  assert.equal(fishing.active, true, "she is still fishing");

  // A step of zero seconds lands nothing: no time, no fish.
  const idle = fishStep({ world, hull, hold, fishing, dt: 0 });
  assert.equal(idle.hold.cargoKg, twentySeconds, "a zero-second step must not add cargo");
  assert.equal(idle.caught, null, "and must not report a catch");
});

test("S438: what she catches is cargo with mass and a price, and no gold appears", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  const step = fishStep({ world, hull, hold: { manifest: [], cargoKg: 0 }, fishing: normaliseFishing({ active: true }), dt: 30 });
  assert.ok(step.caught && step.caught.units > 0, "thirty seconds must land at least one unit");
  const commodity = commodityById(FISHING.commodityId);
  assert.equal(step.caught.commodityId, FISHING.commodityId);
  assert.equal(step.caught.kg, step.caught.units * commodity.kgPerUnit, "the mass is the commodity's own");
  assert.equal(step.caught.valueGold, step.caught.units * commodity.baseGold, "and it is worth what the good is worth");
  assert.equal(step.hold.cargoKg, step.caught.kg, "the hold weighs exactly what came aboard");
  assert.deepEqual(
    step.hold.manifest.map((entry) => [entry.commodityId, entry.units]),
    [[FISHING.commodityId, step.caught.units]],
    "the catch is a manifest line, not a number",
  );
  // No gold: the module answers cargo, and the world's purse is not touched by it.
  assert.equal(step.gold, undefined, "fishing must not answer a purse");
  assert.equal(world.gold, 0, "the world's gold is exactly what it was");
});

test("S438: fishing stops when the hold is full, and does not fill it past what fits", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  const room = freeRoomKg(hull, { manifest: [], cargoKg: 0 });
  assert.ok(room > 0, "the fixture hull must have room to start with");

  // Almost full: a single unit of room is left, so a long step can only land one unit.
  const almost = { manifest: [], cargoKg: room - 1 };
  const step = fishStep({ world, hull, hold: almost, fishing: normaliseFishing({ active: true }), dt: 600 });
  assert.equal(step.hold.cargoKg, room - 1, "one kilo of room is less than a unit, so nothing comes aboard");
  assert.equal(step.fishing.active, false, "a hold that cannot take a unit stops the fishing");
  assert.equal(step.stopReason, "hold-full", `and says why, got ${step.stopReason}`);
  assert.equal(canFish({ world, hull, hold: almost }).reason, "hold-full");

  // And the limit is `computeBudget`'s own: a hull loaded to her cargo maximum has no room at all.
  const budget = hull.design.budget;
  const full = { manifest: [], cargoKg: budget.cargoMaxKg };
  assert.equal(freeRoomKg(hull, full), 0, "a hull at cargoMaxKg has no room, by the budget's own answer");
  assert.equal(canFish({ world, hull, hold: full }).reason, "hold-full");
});

test("S438: a hold that is full stops the fishing for good, and further steps land nothing", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  // A hull whose budget leaves room for exactly one unit.
  const room = freeRoomKg(hull, { manifest: [], cargoKg: 0 });
  let fishing = normaliseFishing({ active: true });
  let hold = { manifest: [], cargoKg: room - unitKg() };
  const first = fishStep({ world, hull, hold, fishing, dt: 60 });
  fishing = first.fishing;
  hold = first.hold;
  assert.ok(first.caught?.units >= 1, "the last unit of room takes the last unit of fish");
  assert.ok(hold.cargoKg <= room, `the hold may never pass its room: ${hold.cargoKg} of ${room}`);
  const after = fishStep({ world, hull, hold, fishing, dt: 60 });
  assert.equal(after.caught, null, "a stopped fishing lands nothing more");
  assert.equal(after.hold.cargoKg, hold.cargoKg, "and the hold does not grow");
});

test("S438: what the ground yields is decided by the POSITION", () => {
  // A wide bay is a richer ground than a cape: same hull, same seconds, different catch.
  const bay = groundFor();
  const cape = capeOf();
  const hull = hullOf(SMALL);
  const world = worldFor(4, placed(hull, bay));
  const at = (point) => {
    const step = fishStep({
      world,
      hull: placed(hull, point),
      hold: { manifest: [], cargoKg: 0 },
      fishing: normaliseFishing({ active: true }),
      dt: 60,
    });
    return step.caught?.units ?? 0;
  };
  const bayUnits = at(bay);
  const capeUnits = at(cape);
  assert.ok(bayUnits > 0 && capeUnits > 0, `both grounds must fish (bay ${bayUnits}, cape ${capeUnits})`);
  assert.ok(
    bayUnits > capeUnits,
    `the wide ground must out-fish the narrow one (bay ${bayUnits} units on ${Math.round(bay.width)} m, cape ${capeUnits} on ${Math.round(cape.width)} m)`,
  );
});

test("S438: leaving the ground stops the fishing instead of landing fish from nowhere", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  const offshore = placed(hull, { x: 0, y: 0 });
  const step = fishStep({
    world,
    hull: offshore,
    hold: { manifest: [], cargoKg: 0 },
    fishing: normaliseFishing({ active: true, seconds: 12, progress: 0.5 }),
    dt: 10,
  });
  assert.equal(step.caught, null, "a hull that is not on a ground catches nothing");
  assert.equal(step.fishing.active, false, "and the fishing stops");
  assert.equal(step.stopReason, "too-deep");
});

/* ------------------------------------------------------- S439: no dice, no DOM */

test("S439: a long fish spends no draw of the world's cursor", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  const before = world.rngState;
  const beforeWorld = JSON.stringify({ rngState: world.rngState, gold: world.gold, timeS: world.timeS, seed: world.seed });
  let fishing = normaliseFishing({ active: true });
  let hold = { manifest: [], cargoKg: 0 };
  for (let tick = 0; tick < 500; tick += 1) {
    const step = fishStep({ world, hull, hold, fishing, dt: 0.1 });
    fishing = step.fishing;
    hold = step.hold;
  }
  assert.ok(hold.cargoKg > 0, "the fixture must actually have fished, or the test proves nothing");
  assert.equal(world.rngState, before, "the world's cursor is exactly where it was");
  assert.equal(
    JSON.stringify({ rngState: world.rngState, gold: world.gold, timeS: world.timeS, seed: world.seed }),
    beforeWorld,
    "and the world itself was not written to",
  );
});

test("S439: the module is pure: no DOM, no clock, no dice", () => {
  const source = readFileSync(new URL("../src/model/fishing.js", import.meta.url), "utf8");
  for (const forbidden of ["document.", "window.", "Math.random(", "performance.now(", "requestAnimationFrame(", "advanceRng(", "mulberry32("]) {
    assert.equal(source.includes(forbidden), false, `fishing.js must not reach for ${forbidden}`);
  }
  assert.equal(/\brnd\s*\(/.test(source), false, "fishing.js must not draw from a cursor");
  assert.equal(/from\s+"\.\.\/ui\//.test(source), false, "the model must not import the screen");
});

test("S439: the same position and the same time always land the same catch", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  const run = () => {
    let fishing = normaliseFishing({ active: true });
    let hold = { manifest: [], cargoKg: 0 };
    for (let tick = 0; tick < 40; tick += 1) {
      const step = fishStep({ world, hull, hold, fishing, dt: 0.5 });
      fishing = step.fishing;
      hold = step.hold;
    }
    return JSON.stringify({ hold, fishing });
  };
  assert.equal(run(), run(), "two identical voyages must land the same catch");
});

/* ---------------------------------------------------- the shape an old save opens with */

test("an old save opens as not fishing", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  assert.deepEqual(normaliseFishing(undefined), { active: false, seconds: 0, progress: 0 });
  assert.deepEqual(normaliseFishing(null), { active: false, seconds: 0, progress: 0 });
  assert.deepEqual(normaliseFishing({ seconds: "basura" }), { active: false, seconds: 0, progress: 0 });
  const step = fishStep({ world, hull, hold: { manifest: [], cargoKg: 0 }, fishing: undefined, dt: 60 });
  assert.equal(step.fishing.active, false, "a world with no fishing state is not fishing");
  assert.equal(step.caught, null, "and lands nothing");
  assert.equal(step.hold.cargoKg, 0);
});

/* ---------------------------------------------------------------- S440: the screen says it */

test("S440: the fishing HUD answers what she is doing, what she has and what is left", () => {
  const ground = groundFor();
  const hull = placed(hullOf(SMALL), ground);
  const world = worldFor(4, hull);
  const step = fishStep({ world, hull, hold: { manifest: [], cargoKg: 0 }, fishing: normaliseFishing({ active: true }), dt: 20 });
  const room = freeRoomKg(hull, step.hold);
  const hud = fishingHud({ fishing: step.fishing, hold: step.hold, roomKg: room });
  assert.equal(hud.visible, true, "a fishing captain shows the row");
  assert.equal(hud.active, true);
  assert.equal(hud.kg, step.hold.cargoKg, "what she carries is the hold's own weight");
  assert.equal(hud.roomKg, room, "and what is left is the budget's room");
  assert.equal(hud.full, false);

  const idle = fishingHud({ fishing: normaliseFishing(null), hold: { manifest: [], cargoKg: 0 }, roomKg: room });
  assert.equal(idle.visible, false, "a captain who never fished shows no row at all");
});

test("S440: the keys the screen needs exist in both languages", () => {
  const keys = [
    "sea.fishing",
    "sea.fishing.on",
    "sea.fishing.off",
    "sea.fishing.full",
    "sea.fishing.ground",
    "sea.banner.fishingStart",
    "sea.banner.fishingStop",
    "sea.banner.fishingCaught",
    "sea.banner.fishingRefused.aground",
    "sea.banner.fishingRefused.too-deep",
    "sea.banner.fishingRefused.on-land",
    "sea.banner.fishingRefused.hold-full",
  ];
  for (const [language, catalogue] of [["es", es], ["en", en]]) {
    for (const key of keys) {
      const value = catalogue[key];
      assert.equal(typeof value, "string", `${language} is missing ${key}`);
      assert.ok(value.trim().length > 0, `${language}/${key} is empty`);
    }
  }
  // The settings field that tunes the yield needs its label too (S79).
  for (const [language, catalogue] of [["es", es], ["en", en]]) {
    assert.ok(catalogue["settings.time.fishing"], `${language} is missing the fishing settings label`);
  }
});

test("S440: the sea screen reads the model instead of deciding on its own", () => {
  const source = readFileSync(new URL("../src/ui/sea.js", import.meta.url), "utf8");
  assert.match(
    source,
    /import\s*\{[^}]*fishStep[^}]*\}\s*from\s*"\.\.\/model\/fishing\.js"/,
    "sea.js must import the fishing model",
  );
  assert.match(source, /canFish\(/, "the screen asks the model whether she may fish");
  assert.match(source, /fishStep\(/, "and advances the fishing with it");
  assert.match(source, /drawFishingGrounds\(/, "the shoal must carry a visible signal (S440)");
  assert.match(source, /key === "p"/, "P is the documented key");
  assert.match(source, /hud-fishing/, "the HUD carries the fishing line");
  assert.match(es["sea.help"], /<strong>P<\/strong>/, "the help line documents the key");
  assert.match(en["sea.help"], /<strong>P<\/strong>/, "the help line documents the key in English too");
});
