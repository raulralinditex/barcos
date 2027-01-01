import test from "node:test";
import assert from "node:assert/strict";
import { shipyardById } from "../src/data/naval-data.js";
import {
  ORDER,
  arrivalAtYard,
  clearOrder,
  destinationOf,
  orderDone,
  resumeTrade,
  steerTowards,
  suspendsOnHelm,
  tradeOrder,
  tradeOrderDone,
} from "../src/model/orders.js";

/**
 * S389, S392: the order a trade mission sails with.
 *
 * The player's decisions (verbatim): the mission "navega de verdad en el mar" and she is
 * attacked like any other squadron ("combate real con enemigos"). So the mission is not a
 * timer: it is a destination order with the yard's id on it, aimed at the yard's own anchor.
 */

const yard = shipyardById("cala-del-abismo");
const ship = { x: yard.x - 2000, y: yard.y, heading: 0 };

test("S389: la orden de comercio apunta al atraque del astillero y lleva su id", () => {
  const order = tradeOrder("cala-del-abismo", ship);
  assert.ok(order);
  assert.equal(order.kind, ORDER.trade);
  assert.equal(order.yardId, "cala-del-abismo");
  assert.equal(order.x, yard.x);
  assert.equal(order.y, yard.y);
  assert.ok(order.distanceM > 0);
});

test("S389: un astillero que no existe no es una orden", () => {
  assert.equal(tradeOrder("nave-fantasma", ship), null);
  assert.equal(tradeOrder(null, ship), null);
});

test("S392: la orden de comercio se gobierna como un destino", () => {
  const order = tradeOrder("cala-del-abismo", ship);
  const helm = steerTowards(ship, order);
  assert.ok(helm.throttle > 0, "she carries sail to get there");
  assert.ok(Number.isFinite(helm.turn));
});

test("S392: la orden termina al llegar al atraque, no antes", () => {
  const order = tradeOrder("cala-del-abismo", ship);
  assert.equal(orderDone(ship, order), false);
  const there = { ...ship, x: yard.x + 5, y: yard.y };
  assert.equal(orderDone(there, order), true);
});

test("S393: el atraque se reconoce por la distancia, no por la fase", () => {
  const order = tradeOrder("cala-del-abismo", ship);
  assert.equal(arrivalAtYard(ship, order), false);
  assert.equal(arrivalAtYard({ ...ship, x: yard.x, y: yard.y }, order), true);
  assert.equal(arrivalAtYard(ship, null), false);
});

test("S396: la orden se puede suspender y reanudar sin perder el destino", () => {
  const order = tradeOrder("cala-del-abismo", ship);
  const parked = destinationOf(order);
  assert.ok(parked);
  assert.equal(parked.kind, ORDER.trade);
  assert.equal(parked.yardId, "cala-del-abismo");
  assert.equal(parked.x, yard.x);
  assert.equal(parked.y, yard.y);
  assert.equal(destinationOf(clearOrder()), null);
});

test("S392: una escuadra mercante con el timón tomado no obedece la orden", () => {
  // The sea screen decides this: taking the wheel suspends the order instead of cancelling it
  // (S396). The model only has to keep the order whole for the way back.
  const order = tradeOrder("cala-del-abismo", ship);
  const suspended = destinationOf(order);
  const resumed = tradeOrder(suspended.yardId, ship);
  assert.deepEqual({ ...resumed, distanceM: 0 }, { ...order, distanceM: 0 });
});

test("S389: tradeOrderDone sigue la regla de la orden de destino", () => {
  const order = tradeOrder("cala-del-abismo", ship);
  assert.equal(tradeOrderDone(ship, order), false);
  assert.equal(tradeOrderDone({ ...ship, x: yard.x, y: yard.y }, order), true);
});

test("S396: tomar el timón suspende la orden de comercio en vez de cancelarla", () => {
  const order = tradeOrder("cala-del-abismo", ship);
  const mission = { mode: "free", budget: 2000, phase: "toBuy" };
  assert.equal(suspendsOnHelm(order, mission), true, "a merchant keeps her trip when the player steers");
  assert.equal(suspendsOnHelm(tradeOrder("cala-del-abismo", ship), null), false, "no mission, no suspension: the wheel clears");
  assert.equal(suspendsOnHelm(null, mission), false);
  assert.equal(suspendsOnHelm({ kind: ORDER.destination, x: 0, y: 0 }, mission), false, "a plain destination is still cancelled");
});

test("S396: la orden suspendida vuelve entera al devolver el mando", () => {
  const order = tradeOrder("cala-del-abismo", ship);
  const back = resumeTrade(order);
  assert.equal(back.kind, ORDER.trade);
  assert.equal(back.yardId, "cala-del-abismo");
  assert.equal(back.x, yard.x);
  assert.equal(resumeTrade(null), null);
  assert.equal(resumeTrade({ kind: ORDER.destination, x: 0, y: 0 }), null, "only a trade order is resumed by this key");
});
