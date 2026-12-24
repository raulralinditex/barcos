/**
 * S385: the player chooses which panels the sea shows.
 *
 * The player asked for it (verbatim): "vamos a hacer que en la configuracion podamos seleccionar
 * que paneles ver o no ver en el mapa".
 *
 * This is not the fold (S269): a folded panel is still on the screen, its title asking to be opened.
 * A HIDDEN panel is not there at all, so it cannot be dragged, folded or reached, and the sea gets
 * its corner back. The two live side by side: a hidden panel keeps her fold flag, because hiding is
 * about the chart and folding is about her own body.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  SEA_PANELS,
  foldPanel,
  hidePanel,
  isPanelHidden,
  normaliseLayout,
  resetLayout,
  visiblePanels,
  withPanelAt,
} from "../src/model/sea-panels.js";

const ids = SEA_PANELS.map((panel) => panel.id);

test("S385: every panel is visible until the player says otherwise", () => {
  for (const id of ids) {
    assert.equal(isPanelHidden({}, id), false, `${id} must start visible`);
  }
  assert.deepEqual(visiblePanels({}), ids, "and the sea shows all of them");
});

test("S385: hiding one panel leaves every other one alone", () => {
  const layout = hidePanel({}, "minimap", true);
  assert.equal(isPanelHidden(layout, "minimap"), true, "the chart is hidden");
  assert.deepEqual(visiblePanels(layout), ids.filter((id) => id !== "minimap"));
  // A hidden panel keeps her place: showing her again must not teleport her somewhere new.
  assert.equal(isPanelHidden(hidePanel(layout, "minimap", false), "minimap"), false);
});

test("S385: a hidden panel keeps where she was, and whether she was folded", () => {
  const moved = withPanelAt({}, "wind", { x: 400, y: 120 });
  const folded = foldPanel(moved, "wind", true);
  const hidden = hidePanel(folded, "wind", true);
  // Hidden is not moved and not unfolded: it is the same panel, off the chart.
  const shown = hidePanel(hidden, "wind", false);
  assert.equal(shown.wind.x, 400, "she comes back where she was");
  assert.equal(shown.wind.y, 120);
  assert.equal(shown.wind.folded, true, "and still folded");
});

test("S385: the hidden flag survives a save and a load", () => {
  const layout = hidePanel({}, "duel", true);
  // Through the record and back, exactly as the screen stores it.
  const roundTrip = normaliseLayout(JSON.parse(JSON.stringify(layout)));
  assert.equal(isPanelHidden(roundTrip, "duel"), true, "a hidden panel stays hidden after a reload");
});

test("S385: an id that is not a panel of the sea is ignored, not stored", () => {
  const layout = hidePanel({}, "no-existe", true);
  assert.deepEqual(layout, {}, "a made-up panel is not a panel");
  assert.equal(isPanelHidden(layout, "no-existe"), false);
});

test("S385: showing every panel again is a layout the sea can read", () => {
  // "Show all" is what the settings screen offers, and it must not leave debris behind.
  let layout = hidePanel({}, "ship", true);
  layout = hidePanel(layout, "wind", true);
  for (const id of ids) layout = hidePanel(layout, id, false);
  assert.deepEqual(visiblePanels(layout), ids, "all seven are back");
  assert.deepEqual(resetLayout(), {}, "and resetting forgets even that");
});
