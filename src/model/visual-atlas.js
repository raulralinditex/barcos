/**
 * Pure source-cell lookup for the approved Carta de derrota sprite sheets.
 *
 * This module only maps an existing hull/effect/icon key to an atlas rectangle. It does not
 * change hull data, combat, movement, hitboxes, controls or state; unknown art keys return null
 * so the caller can keep using the existing procedural drawing as a fallback.
 */
const HULL_ORDER = Object.freeze([
  "barca-costera", "pinaza", "patache", "carabela-latina", "bark-armado",
  "jacht", "galeon-pequeno", "zabra", "fluyt", "nao-armada",
  "galeon-guerra", "gran-mercante", "galeaza", "gran-galeon", "gran-buque-real",
]);

const UI_ICON_ORDER = Object.freeze([
  "compass", "anchor", "wind", "hull", "rigging", "crew",
  "guns", "cannonball", "doubloons", "supplies", "alert", "return",
]);

const EFFECT_ROWS = Object.freeze({ wake: 0, muzzle: 1, impact: 2, splash: 3 });

/** The hull cell in the ally or hostile 5x3 atlas, or null for an unlisted hull/faction. */
export function hullFrame(hullId, faction = "ally") {
  const index = HULL_ORDER.indexOf(hullId);
  if (index < 0 || (faction !== "ally" && faction !== "enemy")) return null;
  return {
    key: faction === "enemy" ? "fleetHostile" : "fleetAlly",
    x: (index % 5) * 128,
    y: Math.floor(index / 5) * 96,
    width: 128,
    height: 96,
  };
}

/** The UI icon cell in the 6x2 32px atlas, or null for an unknown key. */
export function iconFrame(icon) {
  const index = UI_ICON_ORDER.indexOf(icon);
  if (index < 0) return null;
  return { x: (index % 6) * 32, y: Math.floor(index / 6) * 32, width: 32, height: 32 };
}

/** The frame cell in the 6x4 64px effect atlas, or null for an invalid frame/type. */
export function effectFrame(effect, frame) {
  const row = EFFECT_ROWS[effect];
  if (row === undefined || !Number.isInteger(frame) || frame < 0 || frame > 5) return null;
  return { x: frame * 64, y: row * 64, width: 64, height: 64 };
}

export { EFFECT_ROWS, HULL_ORDER, UI_ICON_ORDER };
