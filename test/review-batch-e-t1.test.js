import test from "node:test";
import assert from "node:assert/strict";
import { duelPanelSignature } from "../src/ui/duel-panel-view.js";

const enemy = { id: "enemy", name: "Frigate", hull: 80, rigging: 70, crew: 90, danger: 100, side: "theirs", distanceM: 500 };

test("S3: an enemy's displayed distance changes the repaint signature", () => {
  const before = duelPanelSignature([enemy], false);
  assert.notEqual(duelPanelSignature([{ ...enemy, distanceM: 600 }], false), before);
});

test("S3: an enemy's displayed name changes the repaint signature", () => {
  const before = duelPanelSignature([enemy], false);
  assert.notEqual(duelPanelSignature([{ ...enemy, name: "Frégate" }], false), before);
});

test("S3: unchanged displayed distance and name preserve the repaint signature", () => {
  const before = duelPanelSignature([enemy], false);
  assert.equal(duelPanelSignature([{ ...enemy, distanceM: 500.1 }], false), before);
  assert.notEqual(duelPanelSignature([enemy], true), before);
  assert.notEqual(duelPanelSignature([{ ...enemy, hull: 79 }], false), before);
});
