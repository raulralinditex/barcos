import assert from "node:assert/strict";
import test from "node:test";

import { createFortCombatant, fortGarrisonShare, fortShowsBar, occupyFort } from "../src/model/fort.js";

/**
 * S303-S305: what the chart draws over a shipyard, and how long.
 *
 * The bar over a yard on the minimap used to be drawn for the home port only, and it read
 * `state.fortCombat` — whichever yard was active — so a siege painted its progress over the
 * wrong harbour. These are the two pure answers the chart needs per yard, so the rule can be
 * pinned without a browser: how much garrison is left, and whether there is a fight to show.
 */

/** A yard's fort as the map keeps it: `createFortCombatant` is what `fortOf` builds. */
const fortAt = (crew, { hull = 100 } = {}) => {
  const fort = createFortCombatant();
  fort.condition = { ...fort.condition, hull, crew };
  return fort;
};

/* ------------------------------------------------------------------ S304: how long */

test("S304: a fort at full garrison reads the whole bar", () => {
  assert.equal(fortGarrisonShare(fortAt(100)), 100);
});

test("S304: a battered garrison reads the part of it that is left", () => {
  assert.equal(fortGarrisonShare(fortAt(40)), 40);
});

test("S304: the share of a yard still standing is her crew condition", () => {
  // A fort's garrison is counted in men (`crew.artillero + crew.soldado`) and measured in
  // percent of her initial complement (`condition.crew`). The bar is the percent: a yard with
  // 100 men out of 212 is a yard half beaten, and the bar has to say half.
  const fort = createFortCombatant();
  fort.crew = { marino: 0, artillero: 112, soldado: 100 };
  fort.initialCrew = 212;
  fort.condition = { ...fort.condition, crew: 50 };
  assert.equal(fortGarrisonShare(fort), 50);
});

test("S304: the share of a yard the enemy took is the occupiers, not her old crew", () => {
  // S123: over a taken yard the bar is "del ancho que le queda a los ocupantes". The men who
  // walked in are the fight now; the yard's own complement is not what has to be broken.
  const fort = fortAt(100, { hull: 0 });
  fort.status = "surrendered";
  occupyFort(fort);
  fort.occupation.condition.crew = 40;
  assert.equal(fortGarrisonShare(fort), 40);
});

test("S304: the share never leaves 0..100, whatever the record says", () => {
  assert.equal(fortGarrisonShare(fortAt(140)), 100, "over a hundred is a full bar, not a wider one");
  assert.equal(fortGarrisonShare(fortAt(-20)), 0, "below zero is an empty bar, not a negative one");
  assert.equal(fortGarrisonShare(fortAt(Number.NaN)), 0, "a broken record has no garrison to show");
});

test("S304: a yard with no fort has no garrison to draw", () => {
  // The player's own port that was never taken has no fort at all (`fortOf` answers null for
  // her on purpose): there is nothing to break, and so nothing to measure.
  assert.equal(fortGarrisonShare(null), 0);
  assert.equal(fortGarrisonShare(undefined), 0);
  assert.equal(fortGarrisonShare({}), 0);
});

/* --------------------------------------------------------------- S305: when there is a bar */

test("S305: an untouched yard shows no bar, only the ring of her colour", () => {
  // S123: "En pie: la marca es el color del puerto y no hay barra". A chart with up to twelve
  // yards cannot carry twelve full bars over a 170 px circle.
  assert.equal(fortShowsBar(fortAt(100)), false);
});

test("S305: a yard whose garrison is already worn shows her bar", () => {
  assert.equal(fortShowsBar(fortAt(99)), true);
  assert.equal(fortShowsBar(fortAt(40)), true);
});

test("S305: a yard taken by the enemy shows her bar even at full strength", () => {
  // A held yard is the objective of a siege (S93), and her bar is what the fight is against.
  // `occupyFort` only walks in once she has struck, so the record has to be surrendered first.
  const fort = fortAt(100, { hull: 0 });
  fort.status = "surrendered";
  occupyFort(fort);
  assert.equal(fortShowsBar(fort), true);
});

test("S305: a yard with no fort shows no bar", () => {
  assert.equal(fortShowsBar(null), false);
  assert.equal(fortShowsBar(undefined), false);
  assert.equal(fortShowsBar({}), false);
});
