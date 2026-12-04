/**
 * Bug: a captain who sails out of a NEUTRAL yard is put back on its anchor, which sits inside the
 * neutral mooring ring. The position then re-moors her there on the next load, and the sea reads
 * her as a watcher: the ship cannot be steered. Leaving a port must not leave her moored in it.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { SHIPYARDS } from "../src/data/naval-data.js";
import { OWNER } from "../src/model/yards.js";
import { departYard, reconcileCaptainPosition, watcherStand } from "../src/model/fleet.js";

const neutral = SHIPYARDS[1];
const map = { owners: { [neutral.id]: OWNER.neutral }, forts: {} };

test("sailing out of a neutral yard does not leave the captain moored at its anchor", () => {
  const fleet = { captainId: "cap", ships: [{ id: "cap", commandId: "cap", speedKn: 5, yardId: neutral.id }] };
  const sailed = departYard(fleet, neutral.id, "cap");
  // The sea places her on the anchor she sailed from, then re-reads her position on the next load.
  const reconciled = reconcileCaptainPosition(sailed, { x: neutral.x, y: neutral.y });
  assert.equal(reconciled.ships[0].yardId, null, "the anchor she just left is not a mooring");
  assert.equal(watcherStand(reconciled, { activeId: "cap" }).watcher, false, "the helm keeps the sea");
});
