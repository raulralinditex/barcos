/**
 * S270: a sea panel keeps where the player put it, and can never be put out of reach.
 *
 * The player asked for the panels of the sea to be floating (verbatim): "haz los paneles que
 * se ven en el mar flotantes", and chose both behaviours (verbatim): "Las dos: arrastrables y
 * plegables". This file pins the part that has to be pure: which panels exist, where each one
 * may sit, what a broken saved layout means, and which of them is folded.
 *
 * The one rule that matters beyond "it works": a saved layout is a hint, never a command. A
 * window that shrank, a monitor that changed, or a hand-edited record must not leave a panel
 * where the player cannot grab it again — the position is clamped to the visible area instead.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  SEA_PANELS,
  LAYOUT_KEY,
  clampPanel,
  foldPanel,
  layoutFromRecord,
  normaliseLayout,
  panelById,
  resetLayout,
  withPanelAt,
} from "../src/model/sea-panels.js";

/** A 1200 × 800 window, the size the smokes use. */
const VIEW = { width: 1200, height: 800 };
/** A panel of the size the HUD really has, so the clamp has something to subtract. */
const SIZE = { width: 200, height: 300 };

test("S270: the sea has the seven panels the feature names, and the badges are not panels", () => {
  const ids = SEA_PANELS.map((panel) => panel.id);
  assert.deepEqual(ids, ["ship", "voyage", "duel", "port", "wind", "actions", "minimap"]);
  // The badges and the overlays answer to no drag and no fold, so they must not be here.
  for (const notAPanel of ["time", "formation", "banner", "gameover", "victory"]) {
    assert.equal(panelById(notAPanel), null, `${notAPanel} must not be a panel`);
  }
});

test("S270: a panel with a title is dragged by it, and the minimap gets a bar of its own", () => {
  // S268: the handle is the title, so the fold click never reads as a drag. The minimap has no
  // title, so it carries its own bar instead of borrowing one.
  assert.equal(panelById("ship").handle, "title");
  assert.equal(panelById("minimap").handle, "bar");
  // The minimap is still a 170 px chart (S271): folding it hides it, it does not resize it.
  assert.equal(panelById("minimap").size.width, 170);
});

test("S270: a panel dropped past the edge is pulled back into the window", () => {
  const clamped = clampPanel({ x: 5000, y: -900 }, SIZE, VIEW);
  assert.deepEqual(clamped, { x: VIEW.width - SIZE.width, y: 0 });
  const inside = clampPanel({ x: 300, y: 200 }, SIZE, VIEW);
  assert.deepEqual(inside, { x: 300, y: 200 });
});

test("S270: a panel bigger than the window pins to the top-left instead of flying off", () => {
  // The visible area minus a panel's size is negative here. Clamping to a negative maximum
  // would push the panel out on the opposite side, which is the same defect wearing a hat.
  const clamped = clampPanel({ x: 400, y: 400 }, { width: 2000, height: 900 }, VIEW);
  assert.deepEqual(clamped, { x: 0, y: 0 });
});

test("S270: a broken or absent layout gives every panel back to its CSS corner", () => {
  for (const broken of [null, undefined, "", "not json", "[]", "42"]) {
    assert.deepEqual(normaliseLayout(broken), {}, `"${broken}" must normalise to an empty layout`);
  }
  // An empty layout is what the CSS answers for, so a fresh player sees the screen as designed.
  assert.deepEqual(layoutFromRecord(null), {});
});

test("S270: a saved layout keeps only the panels that exist, with finite numbers", () => {
  const record = JSON.stringify({
    ship: { x: 40, y: 60, folded: true },
    minimap: { x: 900, y: 620 },
    // A panel the game no longer has, and two entries that are not positions at all.
    ghost: { x: 10, y: 10 },
    voyage: { x: "left", y: null },
    wind: 7,
  });
  assert.deepEqual(normaliseLayout(record), {
    ship: { x: 40, y: 60, folded: true },
    minimap: { x: 900, y: 620 },
  });
});

test("S270: a saved position that no longer fits is clamped when the layout is read", () => {
  // A layout saved on a wide monitor, read on a small window: the panel must come back in.
  const record = JSON.stringify({ minimap: { x: 2400, y: 1400 } });
  const layout = layoutFromRecord(record, { view: VIEW, sizes: { minimap: SIZE } });
  assert.deepEqual(layout.minimap, { x: VIEW.width - SIZE.width, y: VIEW.height - SIZE.height });
});

test("S270: one panel is written without disturbing the others", () => {
  const layout = { ship: { x: 10, y: 20, folded: true } };
  const next = withPanelAt(layout, "wind", { x: 300, y: 400 });
  assert.deepEqual(next.ship, { x: 10, y: 20, folded: true }, "the other panel must survive");
  assert.deepEqual(next.wind, { x: 300, y: 400 });
  // The layout only ever stores `folded: true`: absent means unfolded, which is also what a
  // layout written by an older version of the game says.
  // Pure: the argument is not the answer.
  assert.deepEqual(layout, { ship: { x: 10, y: 20, folded: true } });
  // A panel that is not a panel is ignored rather than stored under a made-up name.
  assert.deepEqual(withPanelAt(layout, "ghost", { x: 1, y: 2 }), layout);
});

test("S269: folding a panel is remembered per panel, and unfolding keeps where it sat", () => {
  const open = withPanelAt({}, "duel", { x: 500, y: 120 });
  const folded = foldPanel(open, "duel", true);
  assert.deepEqual(folded.duel, { x: 500, y: 120, folded: true });
  const reopened = foldPanel(folded, "duel", false);
  assert.deepEqual(reopened.duel, { x: 500, y: 120 }, "unfolding keeps the position and drops the flag");
  // Folding a panel never folds its neighbours: the state is per panel.
  assert.deepEqual(foldPanel(folded, "wind", true).duel.folded, true);
});

test("S272: resetting the layout forgets every position and unfolds every panel", () => {
  assert.deepEqual(resetLayout(), {});
  // The record the screen writes when the player asks for order is the absence of a layout.
  assert.equal(LAYOUT_KEY, "barcos:sea-layout:v1");
});

/**
 * S281: folding a panel never gives her a position she did not have.
 *
 * Found in review of f2dd4d1 (R3-001, CRITICAL, confirmed by the provider's refuter): `foldPanel`
 * fell back to `{ x: 0, y: 0 }` for a panel with no saved position, so folding a panel the player
 * had left in her CSS corner recorded the top-left corner of the screen. The next apply or reload
 * moved her there — she could stack on another panel — which is the opposite of what S269 and S270
 * promise: a fold changes whether the body shows, never where the panel is.
 */
test("S281: folding a panel that was never moved does not record a position", () => {
  const folded = foldPanel({}, "wind", true);
  assert.deepEqual(folded, { wind: { folded: true } });
  // Applied to a window, she keeps no coordinates: her CSS corner still answers for her.
  const applied = layoutFromRecord(JSON.stringify(folded), { view: VIEW, sizes: { wind: SIZE } });
  assert.deepEqual(applied, { wind: { folded: true } });
});

test("S281: unfolding her again leaves no entry at all", () => {
  const folded = foldPanel({}, "wind", true);
  assert.deepEqual(foldPanel(folded, "wind", false), {}, "never moved must be written as no entry");
});

test("S281: a panel that WAS moved keeps her position through a fold and an unfold", () => {
  const moved = withPanelAt({}, "wind", { x: 300, y: 200 });
  const folded = foldPanel(moved, "wind", true);
  assert.deepEqual(folded.wind, { x: 300, y: 200, folded: true });
  assert.deepEqual(foldPanel(folded, "wind", false).wind, { x: 300, y: 200 });
});
