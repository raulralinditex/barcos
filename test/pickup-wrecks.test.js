/**
 * S377: the pick-up key works the wrecks too, not only the golden buoys.
 *
 * The player asked for it (verbatim): "cuando le das a la tecla G ademas de buscar tesoros, busca
 * pecios hundidos". A wreck is paid by sailing over it, exactly like a treasure (S128), and the
 * order refused to aim at one: it filtered `type === "treasure"` in both halves of the round, so a
 * sea with three wrecks and no buoy answered "no golden buoy left".
 */

import assert from "node:assert/strict";
import test from "node:test";

import { ORDER, orderProgress, pickUpOrder } from "../src/model/orders.js";

const ship = (x, y) => ({ x, y });

test("S377: the pick-up aims at a wreck when that is what the sea has", () => {
  const sea = [
    { id: 1, type: "wreck", x: 300, y: 0 },
    { id: 2, type: "enemy", x: 40, y: 0 },
  ];
  const order = pickUpOrder(ship(0, 0), sea);
  assert.ok(order, "a sea with a wreck is a sea with something to pick up");
  assert.equal(order.kind, ORDER.pickUp);
  assert.equal(order.targetId, 1, "the wreck is the mark");
  assert.deepEqual({ x: order.x, y: order.y }, { x: 300, y: 0 });
});

test("S377: a wreck is never aimed at instead of a nearer buoy, nor the other way round", () => {
  // The round takes the NEAREST thing worth collecting, whichever kind it is: the point of the key
  // is to save the player the trip, not to prefer one kind of salvage.
  const sea = [
    { id: 1, type: "treasure", x: 400, y: 0 },
    { id: 2, type: "wreck", x: 120, y: 0 },
  ];
  assert.equal(pickUpOrder(ship(0, 0), sea).targetId, 2, "the nearer wreck wins");
  const swapped = [
    { id: 1, type: "wreck", x: 400, y: 0 },
    { id: 2, type: "treasure", x: 120, y: 0 },
  ];
  assert.equal(pickUpOrder(ship(0, 0), swapped).targetId, 2, "and the nearer buoy wins");
});

test("S377: the round counts wrecks, so it is not over after the buoys", () => {
  const sea = [
    { id: 1, type: "treasure", x: 100, y: 0 },
    { id: 2, type: "wreck", x: 200, y: 0 },
  ];
  const order = pickUpOrder(ship(0, 0), sea);
  assert.equal(order.remaining, 2, "the round sets out for both kinds");
  // The buoy is collected: the round owes the wreck, and it moves to her.
  const next = orderProgress(ship(100, 0), order, [sea[1]]);
  assert.ok(next, "the round is not over while the wreck is still afloat");
  assert.equal(next.targetId, 2);
  assert.equal(next.remaining, 1);
  // And with the wreck collected too, the round is over.
  assert.equal(orderProgress(ship(200, 0), next, []), null);
});

test("S377: an enemy and a shipyard are still not salvage", () => {
  assert.equal(pickUpOrder(ship(0, 0), [{ id: 1, type: "enemy", x: 5, y: 5 }]), null);
  assert.equal(pickUpOrder(ship(0, 0), [{ id: 1, type: "yard", x: 5, y: 5 }]), null);
});
