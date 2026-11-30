/**
 * S195-B: adding provisions at the shipyard reaches the sea.
 *
 * The player reported it (verbatim): "cuando selecciono un buque de la flota, y cambio
 * manualmente los valores del aparejo, no quedan guardados, ademas no puedo añadir dias de
 * suministro en aparejo/carga".
 *
 * The days field was read-only, and behind it was a second defect: the sea's per-hull reserve
 * is the fresher record (S132), so it wins over the sheet. A refit that raised `days` from 10
 * to 90 wrote 90 on the sheet and left the reserve at 10, and the next boot handed the hull
 * its old 10 days back. The rule is that a refit's new days are the new reserve.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { reservesAfterRefit } from "../src/model/supply.js";
import { daysOfSupply, supplySeconds } from "../src/model/game-time.js";

const TEN = supplySeconds(10);

test("S195-B: a refit that raises the days raises the sea's reserve with them", () => {
  const reserves = reservesAfterRefit({ byHull: { cap: TEN } }, "cap", 90);
  assert.equal(Math.round(daysOfSupply(reserves.cap)), 90);
});

test("S195-B: a refit that lowers the days lowers the reserve, never keeps the old one", () => {
  const reserves = reservesAfterRefit({ byHull: { cap: supplySeconds(90) } }, "cap", 10);
  assert.equal(Math.round(daysOfSupply(reserves.cap)), 10);
});

test("S195-B: the other hulls keep their own reserves untouched", () => {
  const reserves = reservesAfterRefit({ byHull: { cap: TEN, other: supplySeconds(40) } }, "cap", 90);
  assert.equal(Math.round(daysOfSupply(reserves.other)), 40);
});

test("S195-B: a hull with no reserve yet simply gets the days the refit bought", () => {
  const reserves = reservesAfterRefit({ byHull: {} }, "cap", 25);
  assert.equal(Math.round(daysOfSupply(reserves.cap)), 25);
});

test("S195-B: a broken record is not a reason to throw", () => {
  assert.deepEqual(reservesAfterRefit(null, "cap", 25), { cap: supplySeconds(25) });
  assert.deepEqual(reservesAfterRefit({ byHull: null }, "cap", 0), { cap: 0 });
  assert.deepEqual(reservesAfterRefit({ byHull: { cap: TEN } }, null, 25), { byHull: { cap: TEN } }.byHull);
});
