/**
 * S300: on a conquest sea only the yards of the map are in play.
 *
 * The catalogue grows past the map (S298), so a conquest sea must not draw, pick or sail to a yard
 * the map does not hold. Every other mode keeps the whole catalogue it always had.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { yardInPlay } from "../src/model/yards.js";

const conquest = {
  mode: "conquista",
  yards: { owners: { "puerto-casa": "player", "ensenada-abierta": "enemy" }, forts: {} },
};

test("S300: a yard the conquest map holds is in play, whoever owns it", () => {
  assert.equal(yardInPlay(conquest, "puerto-casa"), true);
  assert.equal(yardInPlay(conquest, "ensenada-abierta"), true);
});

test("S300: a yard the conquest map does not hold is not in play", () => {
  assert.equal(yardInPlay(conquest, "cala-del-abismo"), false);
});

test("S300: batalla por nivel keeps the whole catalogue in play", () => {
  assert.equal(yardInPlay({ mode: "batalla-por-nivel" }, "cala-del-abismo"), true);
  assert.equal(yardInPlay({ mode: "batalla-por-nivel", yards: conquest.yards }, "cala-del-abismo"), true);
});

test("S300: a conquest with no map yet filters nothing, so an old save still opens", () => {
  assert.equal(yardInPlay({ mode: "conquista" }, "cala-del-abismo"), true);
  assert.equal(yardInPlay({ mode: "conquista", yards: { owners: {} } }, "cala-del-abismo"), true);
});
