/**
 * S302: a squadron that runs dry sails back to the nearest shipyard of her own.
 *
 * The player asked for it (verbatim): "ahora vamos a hacer que cuando lun barco se queda sin
 * suministro, se va al astillero propio mas cercano". What is pinned here is the pure half: which
 * yard is "the nearest one of her own", and the order that sends her there.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { nearestOwnYard, OWNER } from "../src/model/yards.js";
import { recallOrder, destinationOrder } from "../src/model/orders.js";

/** A map of three yards: hers at the origin, a neutral one near, an enemy one far. */
const map = {
  owners: { "puerto-casa": OWNER.player, "cala-del-abismo": OWNER.neutral, "caleta-de-sal": OWNER.enemy },
  forts: {},
};
/** The catalogue positions of those yards (puerto-casa 0,0 · cala-del-abismo 4600,0 · caleta-de-sal 700,900). */
const nearHome = { x: 100, y: 100 };
const nearNeutral = { x: 4400, y: 100 };
const nearEnemy = { x: 700, y: 860 };

test("S302-B: the nearest yard of her own is hers, never a neutral or an enemy", () => {
  assert.equal(nearestOwnYard(map, nearHome), "puerto-casa");
  // From the neutral's doorstep the answer is still HER port: a neutral is a market, not a refuge.
  assert.equal(nearestOwnYard(map, nearNeutral), "puerto-casa");
  assert.equal(nearestOwnYard(map, nearEnemy), "puerto-casa");
});

test("S302-B: with two yards of her own the nearest one wins", () => {
  const two = { owners: { "puerto-casa": OWNER.player, "cala-del-abismo": OWNER.player, "caleta-de-sal": OWNER.enemy }, forts: {} };
  assert.equal(nearestOwnYard(two, nearHome), "puerto-casa");
  assert.equal(nearestOwnYard(two, nearNeutral), "cala-del-abismo");
});

test("S302-B: a map with no yard of hers has no answer, and neither has a broken one", () => {
  const none = { owners: { "puerto-casa": OWNER.neutral, "cala-del-abismo": OWNER.enemy }, forts: {} };
  assert.equal(nearestOwnYard(none, nearHome), null);
  assert.equal(nearestOwnYard(null, nearHome), null);
  assert.equal(nearestOwnYard(map, null), null);
  assert.equal(nearestOwnYard(map, { x: "junk", y: 1 }), null);
});

test("S302-C: the recall is an order to sail to that yard, and it names the yard", () => {
  const order = recallOrder(map, nearHome);
  assert.equal(order.kind, "destination");
  assert.equal(order.yardId, "puerto-casa");
  // The destination is the yard's own anchor, which is what the helm sails to.
  assert.equal(order.x, 0);
  assert.equal(order.y, 0);
});

test("S302-B: a recall with no yard of hers is no order at all", () => {
  const none = { owners: { "puerto-casa": OWNER.enemy }, forts: {} };
  assert.equal(recallOrder(none, nearHome), null);
});

test("S302-F: a squadron already sailing to a yard of hers is not reordered", () => {
  const order = destinationOrder({ x: 0, y: 0 }, nearHome);
  // The same order the recall would build: nothing to do, so no new order comes back.
  assert.equal(recallOrder(map, nearHome, order), null);
});
