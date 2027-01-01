import test from "node:test";
import assert from "node:assert/strict";

import { fmtInt, fmtOne, fmtTwo } from "../src/ui/format.js";

for (const [name, formatter, maximumFractionDigits] of [
  ["fmtInt", fmtInt, 0],
  ["fmtOne", fmtOne, 1],
  ["fmtTwo", fmtTwo, 2],
]) {
  test(`${name} preserves the es-ES number format`, () => {
    const expected = new Intl.NumberFormat("es-ES", { maximumFractionDigits });
    for (const value of [0, 1.005, 1234.5, 1234.567, -9876.543]) {
      assert.equal(formatter.format(value), expected.format(value), `${name}: ${value}`);
    }
  });
}
