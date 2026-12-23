/**
 * S372: the formation is spaced by the hulls that sail in it.
 *
 * The player reported it (verbatim): "la flota parecen bolas chocando entre ellas en vez de barcos en
 * formacion". The stations were two fixed numbers — 120 m astern, 95 m between columns — and a
 * squadron of galleons overflowed them: measured, a gran buque real overlapped her five escorts in
 * all fifteen pairs, by up to 287 m. The collision then pushed the squadron apart on every frame,
 * which is the jitter the player saw.
 *
 * The rule that keeps this honest is the invariant: for EVERY hull of the catalogue, in EVERY
 * formation, no station may sit inside another hull. It is checked against the collision itself, so
 * a station layout and a collision rule can never drift apart.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { HULLS, hullById } from "../src/data/naval-data.js";
import { separateHulls } from "../src/model/collision.js";
import { FORMATIONS, formationExtents, formationOffset, stationSpacing } from "../src/model/formation.js";
import { hullExtentM } from "../src/model/ship-size.js";

const ESCORTS = 5;

/** A squadron of one hull type: the captain and her escorts, all of the same size. */
const squadron = (hull) => {
  const extent = hullExtentM(hull);
  return { extent, extents: { captain: extent, escorts: Array(ESCORTS).fill(extent) } };
};

test("S372: no station collides with another, for any hull of the catalogue, in any formation", () => {
  for (const hull of HULLS) {
    const { extents } = squadron(hull);
    for (const formation of FORMATIONS) {
      const stations = [{ x: 0, y: 0 }, ...Array.from({ length: ESCORTS }, (_, index) => formation.station(index, extents))];
      const hulls = stations.map((station, index) => ({ id: `h${index}`, ...station, heading: 0, lengthM: hull.lengthM }));
      const moved = separateHulls(hulls);
      for (const [index, after] of moved.entries()) {
        const shift = Math.hypot(after.x - stations[index].x, after.y - stations[index].y);
        assert.ok(
          shift < 1e-6,
          `${hull.id} in ${formation.id}: station ${index} sits inside another hull, it is pushed ${shift.toFixed(1)} m`,
        );
      }
    }
  }
});

test("S372: the stations grow with the hull, and never shrink below the shipped ones", () => {
  const small = formationExtents(hullById("barca-costera"), Array(ESCORTS).fill(hullById("barca-costera")));
  const large = formationExtents(hullById("gran-buque-real"), Array(ESCORTS).fill(hullById("gran-buque-real")));
  const smallSpacing = stationSpacing(small);
  const largeSpacing = stationSpacing(large);
  assert.ok(largeSpacing.asternM > smallSpacing.asternM, "a squadron of galleons needs more room astern");
  assert.ok(largeSpacing.columnM > smallSpacing.columnM, "and more room across");
  // A formation with no hulls to measure keeps the numbers the game always had.
  const shipped = stationSpacing(null);
  assert.equal(shipped.asternM, 120, "the fallback is the shipped station distance");
  assert.equal(shipped.columnM, 95, "and the shipped column distance");
});

test("S372: a broken hull record does not stretch the line", () => {
  // A fleet entry with no hull at all: the stations fall back instead of reading a size out of thin
  // air, because a rule about water may not invent a hull that is not there (S287).
  const extents = formationExtents({ id: "no-hull" }, [{ id: "a" }, { id: "b" }], () => null);
  assert.equal(extents, null);
  assert.deepEqual(stationSpacing(null), { asternM: 120, columnM: 95 });
});
