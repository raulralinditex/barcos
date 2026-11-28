/**
 * S73: the duel panel shows every engaged hull, ours and theirs.
 *
 * The panel used to show only the nearest enemy, so the player could watch the hostile's
 * hull fall but not her own. These tests pin the roster: who is in, who is out, in what
 * order, and what happens with broken data.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { conditionShare, dangerLabel, duelRoster, duelVisible } from "../src/model/duel-panel.js";

const fighting = (condition) => ({ status: "fighting", condition });
const hull = (id, x, y, condition = { hull: 100, rigging: 100, crew: 100 }, status = "fighting") => ({
  id,
  name: `Hull ${id}`,
  x,
  y,
  combat: { status, condition },
});

const ship = { x: 0, y: 0 };

/* ---------------------------------------------------------------- who is in the roster */

test("S73: our fighting hulls and the engaged enemy are both listed", () => {
  const roster = duelRoster({
    ours: [hull("cap", 0, 0)],
    theirs: [hull("enemy", 0, 300)],
    engageRadiusM: 620,
    ship,
  });
  assert.deepEqual(roster.map((entry) => entry.id), ["cap", "enemy"]);
  assert.deepEqual(roster.map((entry) => entry.side), ["ours", "theirs"]);
});

test("S73: our hulls are listed before theirs", () => {
  // The enemy is nearer than the escort, and still comes second: the player reads her
  // own side first.
  const roster = duelRoster({
    ours: [hull("cap", 0, 0), hull("escort", 0, 400)],
    theirs: [hull("enemy", 0, 50)],
    engageRadiusM: 620,
    ship,
  });
  assert.deepEqual(roster.map((entry) => entry.side), ["ours", "ours", "theirs"]);
  assert.deepEqual(roster.map((entry) => entry.id), ["cap", "escort", "enemy"]);
});

test("S73: each group is ordered nearest first", () => {
  const roster = duelRoster({
    ours: [hull("far", 0, 500), hull("near", 0, 100)],
    theirs: [hull("enemyFar", 0, -400), hull("enemyNear", 0, -100)],
    engageRadiusM: 620,
    ship,
  });
  assert.deepEqual(roster.map((entry) => entry.id), ["near", "far", "enemyNear", "enemyFar"]);
});

test("S73: a sunk or struck hull leaves the roster", () => {
  const roster = duelRoster({
    ours: [hull("cap", 0, 0), hull("lost", 0, 100, { hull: 0, rigging: 0, crew: 0 }, "sunk")],
    theirs: [hull("enemy", 0, 200), hull("taken", 0, 210, { hull: 50, rigging: 50, crew: 20 }, "surrendered")],
    engageRadiusM: 620,
    ship,
  });
  assert.deepEqual(roster.map((entry) => entry.id), ["cap", "enemy"]);
});

test("S73: an enemy outside the engage radius is not in the fight", () => {
  const roster = duelRoster({
    ours: [hull("cap", 0, 0)],
    theirs: [hull("near", 0, 300), hull("far", 0, 900)],
    engageRadiusM: 620,
    ship,
  });
  assert.deepEqual(roster.map((entry) => entry.id), ["cap", "near"]);
});

test("S73: the edge of the engage radius still counts", () => {
  const roster = duelRoster({
    ours: [],
    theirs: [hull("edge", 620, 0)],
    engageRadiusM: 620,
    ship,
  });
  assert.deepEqual(roster.map((entry) => entry.id), ["edge"]);
});

test("S73: the three bars come across as they are", () => {
  const roster = duelRoster({
    ours: [hull("cap", 0, 0, { hull: 80, rigging: 45, crew: 92 })],
    theirs: [],
    ship,
  });
  assert.deepEqual(
    { hull: roster[0].hull, rigging: roster[0].rigging, crew: roster[0].crew },
    { hull: 80, rigging: 45, crew: 92 },
  );
});

test("S73: a broken condition reads as zero instead of NaN", () => {
  const roster = duelRoster({
    ours: [{ id: "cap", x: 0, y: 0, combat: { status: "fighting", condition: { hull: NaN } } }],
    theirs: [],
    ship,
  });
  assert.equal(roster[0].hull, 0);
  assert.equal(roster[0].rigging, 0);
  assert.equal(roster[0].crew, 0);
});

test("S73: a broken roster never throws", () => {
  for (const broken of [undefined, null, {}, { ours: null, theirs: null }, { ours: [null, {}] }]) {
    const roster = duelRoster(broken);
    assert.ok(Array.isArray(roster), `input ${JSON.stringify(broken)}`);
  }
});

test("S73: with nobody fighting the panel is empty and hidden", () => {
  const roster = duelRoster({ ours: [], theirs: [], ship });
  assert.deepEqual(roster, []);
  assert.equal(duelVisible(roster), false);
  assert.equal(duelVisible(null), false);
});

test("S194: a captain alone on an empty sea is not a fight, so the panel stays hidden", () => {
  // The player asked for it (verbatim): "que este panel se vea solo cuando estamos en
  // combate". Her own hull is always in the roster — she is afloat and her combat says so —
  // so counting rows kept the panel on screen for the whole voyage.
  const roster = duelRoster({ ours: [hull("cap", 0, 0)], theirs: [], ship });
  assert.equal(roster.length, 1, "her own hull is still listed");
  assert.equal(duelVisible(roster), false, "with no enemy in it there is no fight to show");
});

test("S73/S194: with an enemy in the fight the panel shows", () => {
  const roster = duelRoster({ ours: [hull("cap", 0, 0)], theirs: [hull("foe", 0, 100)], ship });
  assert.equal(duelVisible(roster), true);
});

test("S73: a hull with no position is listed last, not dropped", () => {
  const roster = duelRoster({
    ours: [hull("nowhere", NaN, NaN), hull("near", 0, 100)],
    theirs: [],
    ship,
  });
  assert.deepEqual(roster.map((entry) => entry.id), ["near", "nowhere"]);
});

/* ---------------------------------------------------------------- the bar shares */

test("S73: a condition of 50 is half the bar", () => {
  assert.equal(conditionShare(50), 0.5);
  assert.equal(conditionShare(100), 1);
  assert.equal(conditionShare(0), 0);
});

test("S73: a broken share is clamped instead of painting a broken bar", () => {
  for (const broken of [NaN, undefined, null, "abc", -20, 250, Infinity]) {
    const share = conditionShare(broken);
    assert.ok(Number.isFinite(share) && share >= 0 && share <= 1, `value ${String(broken)} gave ${share}`);
  }
});

/* ---------------------------------------------------------------- the danger label (S142) */

test("S142: a danger number is painted as a whole number", () => {
  assert.equal(dangerLabel(0), 0);
  assert.equal(dangerLabel(396), 396);
  assert.equal(dangerLabel(395.6), 396);
});

test("S142: a number that cannot be read is no number, never NaN", () => {
  // The panel paints `dangerLabel(...)` straight into the row. A module served from cache
  // that predates the number, or a hand-edited save, must leave the cell empty instead of
  // writing "NaN" next to the player's ship.
  for (const broken of [undefined, null, NaN, "abc", {}, [], -1, -0.5, Infinity, -Infinity]) {
    assert.equal(dangerLabel(broken), null, `value ${String(broken)} must not be painted`);
  }
});

test("S142: the roster carries a danger number the label accepts for every hull", () => {
  const roster = duelRoster({
    ours: [{ id: "a", name: "A", x: 0, y: 0, combat: { status: "fighting", condition: { hull: 80, rigging: 70, crew: 60 } } }],
    theirs: [],
    engageRadiusM: 1000,
    ship: { x: 0, y: 0 },
  });
  assert.equal(roster.length, 1);
  assert.equal(dangerLabel(roster[0].danger), roster[0].danger, "the roster must hand over a paintable number");
});
