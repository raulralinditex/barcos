/**
 * The panels of the sea, floating (S152).
 *
 * The player asked for it (verbatim): "haz los paneles que se ven en el mar flotantes", and
 * chose both behaviours between three options (verbatim): "Las dos: arrastrables y plegables",
 * with the note that the drag must go by the title so the click that folds is never mistaken
 * for a drag.
 *
 * Everything here is pure and lives outside the DOM on purpose: which panels exist, where one
 * may sit, what a saved layout means, and which panels are folded. The screen reads these
 * answers; it never invents them.
 *
 * The rule that outlives the feature: a saved layout is a hint, never a command. A window that
 * shrank, a monitor that changed, or a hand-edited record must not leave a panel where the
 * player cannot grab it again, so every stored position is clamped to the visible area on the
 * way in. A layout that cannot be read at all is the same as no layout: the CSS corners win.
 */

/** Where the layout is remembered. The screen owns the storage; this file owns the key. */
export const LAYOUT_KEY = "barcos:sea-layout:v1";

/**
 * The seven panels of the sea, in the order the screen declares them.
 *
 * `handle` says what the drag takes hold of: `title` for a panel that already has a heading
 * (S268: the title is the handle, so folding by click and dragging by title never collide) and
 * `bar` for the ones with no heading, which get a bar of their own. `size` is the fallback
 * footprint used to clamp a position when the real element cannot be measured — the minimap is
 * a 170 px chart and stays one (S271), so folding it hides it instead of shrinking it.
 */
export const SEA_PANELS = Object.freeze([
  Object.freeze({ id: "ship", handle: "title", size: Object.freeze({ width: 220, height: 300 }) }),
  Object.freeze({ id: "voyage", handle: "title", size: Object.freeze({ width: 170, height: 150 }) }),
  Object.freeze({ id: "duel", handle: "title", size: Object.freeze({ width: 320, height: 240 }) }),
  Object.freeze({ id: "port", handle: "title", size: Object.freeze({ width: 260, height: 200 }) }),
  Object.freeze({ id: "wind", handle: "title", size: Object.freeze({ width: 260, height: 300 }) }),
  Object.freeze({ id: "actions", handle: "bar", size: Object.freeze({ width: 260, height: 120 }) }),
  Object.freeze({ id: "minimap", handle: "bar", size: Object.freeze({ width: 170, height: 170 }) }),
]);

const PANEL_IDS = new Set(SEA_PANELS.map((panel) => panel.id));

/** The declaration of one panel, or `null` for anything that is not a panel of the sea. */
export function panelById(id) {
  return SEA_PANELS.find((panel) => panel.id === id) ?? null;
}

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);

/**
 * A position brought back into the visible area (S270).
 *
 * The maximum is the view minus the panel, and it is floored at zero: a panel wider than the
 * window must pin to the top-left corner, not be pushed out on the opposite side by a negative
 * maximum, which is the same defect wearing a hat.
 */
export function clampPanel(position, size, view) {
  const panelW = Math.max(0, Number(size?.width) || 0);
  const panelH = Math.max(0, Number(size?.height) || 0);
  const viewW = Math.max(0, Number(view?.width) || 0);
  const viewH = Math.max(0, Number(view?.height) || 0);
  const maxX = Math.max(0, viewW - panelW);
  const maxY = Math.max(0, viewH - panelH);
  const x = isFiniteNumber(position?.x) ? position.x : 0;
  const y = isFiniteNumber(position?.y) ? position.y : 0;
  return {
    x: Math.min(maxX, Math.max(0, x)),
    y: Math.min(maxY, Math.max(0, y)),
  };
}

/**
 * One panel's entry from a stored record, or `null` when the entry says nothing usable.
 *
 * S281: an entry that carries only the fold flag is a real entry — a panel the player folded
 * without ever moving her. It keeps no position, so the CSS corner still answers for her.
 */
function entryOf(raw, known) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const { x, y } = raw;
  if (!isFiniteNumber(x) || !isFiniteNumber(y)) {
    return known.folded === true ? { folded: true } : null;
  }
  const entry = { x, y };
  if (known.folded === true) entry.folded = true;
  return entry;
}

/**
 * A stored layout as an object the screen can apply, keeping only the panels that exist and
 * the entries that are positions (S270).
 *
 * A record that is absent, unreadable, or not an object at all is the same as no layout: the
 * CSS corners are the design, and an empty object is how the screen asks for them. Positions
 * are NOT clamped here — this function does not know the window; `layoutFromRecord` does.
 */
export function normaliseLayout(raw) {
  let parsed = raw;
  if (typeof raw === "string") {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

  const layout = {};
  for (const [id, value] of Object.entries(parsed)) {
    if (!PANEL_IDS.has(id)) continue;
    const entry = entryOf(value, value);
    if (entry) layout[id] = entry;
  }
  return layout;
}

/**
 * The layout to apply, clamped to the window it is about to be applied in (S270).
 *
 * `sizes` and `view` are optional so a caller that has no measurements can still read a stored
 * layout; without them nothing is clamped, which is the honest answer when the window is not
 * known. `sizes` is keyed by panel id and falls back to the declared footprint.
 */
export function layoutFromRecord(raw, { view = null, sizes = {} } = {}) {
  const layout = normaliseLayout(raw);
  if (!view || !isFiniteNumber(view.width) || !isFiniteNumber(view.height)) return layout;

  const clamped = {};
  for (const [id, entry] of Object.entries(layout)) {
    // S281: an entry with no position is a panel the player folded and never moved. She keeps her
    // CSS corner, so there is nothing to clamp — and clamping nothing would read as (0,0), which is
    // the defect this rule exists to fix.
    if (!isFiniteNumber(entry.x) || !isFiniteNumber(entry.y)) {
      clamped[id] = { folded: true };
      continue;
    }
    const size = sizes[id] ?? panelById(id)?.size ?? { width: 0, height: 0 };
    const position = clampPanel(entry, size, view);
    clamped[id] = entry.folded ? { ...position, folded: true } : position;
  }
  return clamped;
}

/**
 * The same layout with one panel moved (S270, S269).
 *
 * Pure: the argument is not the answer, so the screen can keep the previous layout while it
 * paints the new one. A moved panel is unfolded, because dragging a panel is asking to see it.
 * An id that is not a panel of the sea is ignored instead of stored under a made-up name.
 */
export function withPanelAt(layout, id, position) {
  if (!PANEL_IDS.has(id)) return layout;
  const previous = normaliseLayout(layout);
  const entry = { x: position?.x ?? 0, y: position?.y ?? 0 };
  // S282: moving a panel must not forget that she was folded. `clampSeaPanels` moves a folded panel
  // on a resize, and dropping the flag here made the next reload unfold her — the per-panel fold
  // memory S269 promises. Found in review (R3-002).
  if (previous[id]?.folded === true) entry.folded = true;
  return { ...previous, [id]: entry };
}

/**
 * The same layout with one panel folded or unfolded (S269). Its position is untouched.
 *
 * S281: a panel the player has never moved has no position of her own, and folding must not give
 * her one. This used to fall back to {x: 0, y: 0}, so folding a panel she had left in her CSS
 * corner recorded the top-left corner of the screen; the next apply or reload moved her there and
 * she could stack on another panel. That is the opposite of what S269 and S270 promise: a fold
 * changes whether the body shows, never where the panel is. Found in review (R3-001, CRITICAL).
 *
 * So: with no stored position, folding stores ONLY the flag, and unfolding forgets the entry
 * entirely, which is how "never moved" is written.
 */
export function foldPanel(layout, id, folded) {
  if (!PANEL_IDS.has(id)) return layout;
  const previous = normaliseLayout(layout);
  const entry = previous[id];
  if (!entry) return folded ? { ...previous, [id]: { folded: true } } : previous;
  if (!folded) {
    // A panel that has no position of her own and is unfolded is simply "never moved": the entry
    // goes away entirely, which is how an absent layout is written.
    if (!isFiniteNumber(entry.x) || !isFiniteNumber(entry.y)) {
      const { [id]: _gone, ...rest } = previous;
      return rest;
    }
    const { x, y } = entry;
    return { ...previous, [id]: { x, y } };
  }
  return { ...previous, [id]: { ...entry, folded: true } };
}

/** The layout that forgets everything (S272): every panel back to its corner, all unfolded. */
export function resetLayout() {
  return {};
}
