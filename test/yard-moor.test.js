/**
 * Bug: a captain who sails through an enemy shipyard's ring moored her squadron there, and the
 * sea then froze her as a watcher on the next load. A mooring is only for a yard she can enter.
 *
 * `quayFor` is the rule the arrival uses: the yard she may tie up at, or null for an enemy yard.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { SHIPYARDS } from "../src/data/naval-data.js";
import { OWNER, quayFor } from "../src/model/yards.js";

const [playerId, neutralId, enemyId] = SHIPYARDS.map((yard) => yard.id);
const map = {
  owners: { [playerId]: OWNER.player, [neutralId]: OWNER.neutral, [enemyId]: OWNER.enemy },
};

test("an enemy yard she cannot enter is no quay: the squadron is not moored there", () => {
  assert.equal(quayFor(map, enemyId), null);
});

test("a neutral port and her own yard are quays", () => {
  assert.equal(quayFor(map, neutralId), neutralId);
  assert.equal(quayFor(map, playerId), playerId);
});
