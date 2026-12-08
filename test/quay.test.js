/**
 * S289/S290/S292: a shipyard's quay and its berths.
 *
 * The quay is a fixed disc: two thirds of the mooring ring (S289, "muelle medio"). The berths are
 * the places around it where a moored hull is drawn, bow to the quay (S290). When there are more
 * hulls than places, the rest go to a second ring (S292).
 *
 * Pure and storage-free: the same yard in, the same berths out.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { BERTH, berthsOf, nearestFreeBerth, quayRadiusM } from "../src/model/quay.js";

const yard = { id: "t", x: 1000, y: -500, mooringM: 120 };

test("S289: the quay is two thirds of the mooring ring", () => {
  assert.equal(quayRadiusM(yard), 80);
});

test("S289: a yard with no usable ring has no quay", () => {
  assert.equal(quayRadiusM({ ...yard, mooringM: 0 }), 0);
  assert.equal(quayRadiusM({ ...yard, mooringM: Number.NaN }), 0);
  assert.equal(quayRadiusM(null), 0);
});

test("S290: the first ring of berths sits outside the quay, around the yard", () => {
  const berths = berthsOf(yard);
  const first = berths.filter((b) => b.ring === 1);
  assert.equal(first.length, BERTH.perRing[0], "the first ring has its configured places");
  for (const berth of first) {
    const distance = Math.hypot(berth.x - yard.x, berth.y - yard.y);
    assert.ok(distance > quayRadiusM(yard), "a berth lies outside the quay, never on it");
    assert.ok(
      Math.abs(distance - BERTH.ringM[0]) < 1e-6,
      `the first ring is at ${BERTH.ringM[0]} m, got ${distance.toFixed(3)}`,
    );
  }
});

test("S290: the berths are spread evenly around the yard, not stacked", () => {
  const first = berthsOf(yard).filter((b) => b.ring === 1);
  const angles = first.map((b) => Math.atan2(b.y - yard.y, b.x - yard.x));
  const sorted = [...angles].sort((a, b) => a - b);
  const step = (2 * Math.PI) / first.length;
  for (let i = 1; i < sorted.length; i += 1) {
    assert.ok(Math.abs(sorted[i] - sorted[i - 1] - step) < 1e-6, "every gap is the same angle");
  }
});

test("S292: more hulls than places go to a second ring, further out", () => {
  const berths = berthsOf(yard);
  const second = berths.filter((b) => b.ring === 2);
  assert.equal(second.length, BERTH.perRing[1], "the second ring has its configured places");
  for (const berth of second) {
    const distance = Math.hypot(berth.x - yard.x, berth.y - yard.y);
    assert.ok(Math.abs(distance - BERTH.ringM[1]) < 1e-6, "the second ring sits further out");
  }
});

test("S291: a berth is numbered once, so a place can be named by its index", () => {
  const berths = berthsOf(yard);
  const indexes = berths.map((b) => b.index);
  assert.deepEqual(indexes, [...new Set(indexes)].sort((a, b) => a - b), "indexes are unique and ordered");
});

test("S291: the nearest free berth is the closest one that nobody holds", () => {
  const berths = berthsOf(yard);
  const point = { x: yard.x + 200, y: yard.y };
  const nearest = nearestFreeBerth(berths, new Set(), point);
  const taken = new Set([nearest.index]);
  const next = nearestFreeBerth(berths, taken, point);
  assert.notEqual(next.index, nearest.index, "a taken berth is never handed out again");
  assert.ok(
    Math.hypot(next.x - point.x, next.y - point.y) >= Math.hypot(nearest.x - point.x, nearest.y - point.y),
    "the next free berth is no closer than the one that was taken",
  );
});

test("S291: with every berth taken there is no free berth", () => {
  const berths = berthsOf(yard);
  const all = new Set(berths.map((b) => b.index));
  assert.equal(nearestFreeBerth(berths, all, { x: yard.x, y: yard.y }), null);
});

test("S289: a yard with no ring gets no berths", () => {
  assert.deepEqual(berthsOf({ ...yard, mooringM: 0 }), []);
});
