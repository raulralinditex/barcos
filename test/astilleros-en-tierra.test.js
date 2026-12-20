/**
 * S348-S350: the shipyards the game plays with are the ones the map placed, not the ones the
 * catalogue wrote when the sea was an empty disc.
 *
 * The player reported it (verbatim): "ahora los astilleros enemigos son muy dificiles de conseguir,
 * me hunden todos los barcos". Measuring found something worse than a balance complaint:
 * `placeYardsOnBeaches` was written, tested, and never called by the game. The sea, the fort, the
 * mooring, the garrison and the chart all read the raw `SHIPYARDS` table, so a third of the enemy
 * yards of the default map stood on dry land, where no hull can reach them and no gun can be
 * answered.
 *
 * The rule these tests guard: a yard the world OFFERS is a yard the world can REACH. The authored
 * catalogue keeps saying which yard exists, her market and her mooring; the world says where she
 * stands.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  SHIPYARDS,
  hullById,
  pieceById,
} from "../src/data/naval-data.js";
import {
  DRAFT,
  hasApproach,
  runsAgroundAt,
  shipyardsFor,
  terrainFor,
} from "../src/model/depth-rule.js";
import { depthAt } from "../src/model/terrain.js";
import { createWorld, shipyardsOf } from "../src/model/world.js";

/** The seeds the feature document measured on. Same list, so the numbers are comparable. */
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 42, 77, 99, 123, 777, 1234, 2026, 9999, 31337];

/**
 * The authored catalogue, as it was when this module loaded.
 *
 * A fix that "works" by mutating the shared `SHIPYARDS` in place would move every sea at once and
 * break the catalogue's own contract; this snapshot is what catches it.
 */
const AUTHORED = SHIPYARDS.map((yard) => ({ id: yard.id, x: yard.x, y: yard.y, home: Boolean(yard.home) }));

/** A sea of this seed, built the way the game builds one. */
const worldOf = (seed) => createWorld(seed, { id: "cap", speedKn: 5 }, 0, null);

/** The deepest hull a yard must take: her beach is measured against it (S341). */
const DEEPEST = { hullId: "gran-mercante" };

test("S348: no yard the world offers stands on the land", () => {
  // The defect, stated as a rule: a yard on the sand is a target nobody can sail to. The authored
  // table fails this on most seeds; the placed one must not.
  for (const seed of SEEDS) {
    const world = worldOf(seed);
    const terrain = terrainFor(world);
    for (const yard of shipyardsOf(world)) {
      const depth = depthAt(terrain, yard.x, yard.y);
      assert.ok(
        depth > 0,
        `seed ${seed}: ${yard.id} stands on the land (${depth.toFixed(1)} m): no hull can reach her`,
      );
    }
  }
});

test("S348: the world answers the placed yards, and the catalogue keeps hers", () => {
  // Two records, two jobs. The catalogue is authored (what yard exists, her market, her mooring);
  // the world is placed (where she stands). Reading the wrong one is the whole defect.
  const world = worldOf(4);
  const placed = shipyardsOf(world);
  assert.equal(placed.length, SHIPYARDS.length, "a yard went missing in the placement");

  // Every id survives, so a save and the screens keep resolving by id.
  assert.deepEqual(
    placed.map((yard) => yard.id),
    SHIPYARDS.map((yard) => yard.id),
    "the placement reordered or renamed the catalogue",
  );

  // The authored table still holds the authored coordinates: this test is what would catch a fix
  // that "worked" by mutating the shared const in place.
  assert.deepEqual(
    SHIPYARDS.map((yard) => ({ id: yard.id, x: yard.x, y: yard.y, home: Boolean(yard.home) })),
    AUTHORED,
    "the authored catalogue was mutated by the placement: every sea would move at once",
  );

  // And at least one yard of a seed that had her inland is now somewhere else, or nothing changed.
  const inland = SEEDS.find((seed) => {
    const terrain = terrainFor(worldOf(seed));
    return SHIPYARDS.some((yard) => !yard.home && depthAt(terrain, yard.x, yard.y) <= 0);
  });
  assert.ok(inland !== undefined, "no seed put an authored yard on the land: the fixture is stale");
  const before = SHIPYARDS.find((yard) => !yard.home && depthAt(terrainFor(worldOf(inland)), yard.x, yard.y) <= 0);
  const after = shipyardsOf(worldOf(inland)).find((yard) => yard.id === before.id);
  assert.notDeepEqual(
    { x: after.x, y: after.y },
    { x: before.x, y: before.y },
    `seed ${inland}: ${before.id} was on the land and the world kept her there`,
  );
});

test("S349: the placement is a function of the seed, and the home port does not move", () => {
  // Two seas of one seed are one sea: a client and a server have to agree on where the quay is.
  const a = shipyardsOf(worldOf(4));
  const b = shipyardsOf(worldOf(4));
  assert.deepEqual(a, b, "two worlds of the same seed placed the yards differently");

  // Two seeds, two coasts.
  assert.notDeepEqual(
    shipyardsOf(worldOf(4)).map((yard) => `${yard.id}:${yard.x.toFixed(0)},${yard.y.toFixed(0)}`),
    shipyardsOf(worldOf(77)).map((yard) => `${yard.id}:${yard.x.toFixed(0)},${yard.y.toFixed(0)}`),
    "two seeds placed the yards in the same places",
  );

  // The home port guards the water a voyage starts in (S337 keeps it clear of islands).
  for (const seed of SEEDS) {
    const home = shipyardsOf(worldOf(seed)).find((yard) => yard.home);
    assert.ok(home, `seed ${seed}: the map has no home port`);
    assert.equal(home.id, "puerto-casa");
    assert.deepEqual({ x: home.x, y: home.y }, { x: 0, y: 0 }, `seed ${seed}: the home port moved`);
  }
});

test("S350: every placed yard can be shot at from water a hull may enter", () => {
  // A yard whose nearest legal water is beyond the player's longest gun is a decoration: the yard
  // fires at 430 m and the player's best piece reaches 457 m, so the stand-off has to fit inside.
  const reach = pieceById("canon-60").rangeM;
  assert.ok(reach > 0, "the catalogue has no long gun to measure with");

  for (const seed of SEEDS) {
    const world = worldOf(seed);
    const terrain = terrainFor(world);
    for (const yard of shipyardsOf(world)) {
      if (yard.home) continue;
      // The deepest hull of the catalogue must be able to float at her quay (S341).
      assert.equal(
        runsAgroundAt(terrain, DEEPEST, yard),
        false,
        `seed ${seed}: ${yard.id} has less than ${DRAFT.deepestM} m under her keel`,
      );
      assert.ok(
        hasApproach(terrain, yard, DEEPEST),
        `seed ${seed}: ${yard.id} has no way out to open water`,
      );

      // And a hull in legal water can bring her under fire: walk out from the yard until the water
      // takes the deepest hull, and that distance has to fit inside the longest gun.
      let nearest = Infinity;
      for (let r = 0; r <= reach + 1 && nearest === Infinity; r += 5) {
        for (let i = 0; i < 72; i += 1) {
          const angle = (i / 72) * Math.PI * 2;
          const point = { x: yard.x + Math.cos(angle) * r, y: yard.y + Math.sin(angle) * r };
          if (runsAgroundAt(terrain, DEEPEST, point)) continue;
          nearest = r;
          break;
        }
      }
      assert.ok(
        nearest <= reach,
        `seed ${seed}: ${yard.id} can only be shot at from ${nearest} m, past the ${reach} m reach`,
      );
    }
  }
});

test("S348: a world written before the placement still answers a yard table", () => {
  // An old save has no `shipyards`. It must open: the accessor falls back instead of throwing, and
  // the fleet, the fort and the screens keep resolving yards by id.
  const legacy = { ...worldOf(4), shipyards: undefined };
  const yards = shipyardsOf(legacy);
  assert.ok(Array.isArray(yards), "a world with no placed yards answered nothing");
  assert.equal(yards.length, SHIPYARDS.length, "the fallback lost a yard");
  assert.deepEqual(
    yards.map((yard) => yard.id),
    SHIPYARDS.map((yard) => yard.id),
    "the fallback renamed or reordered the catalogue",
  );
  // Broken input never throws: the model is asked from tests, fixtures and the builder screen.
  for (const nothing of [null, undefined, {}, { shipyards: null }]) {
    assert.doesNotThrow(() => shipyardsOf(nothing), `shipyardsOf(${JSON.stringify(nothing)}) threw`);
  }
});
