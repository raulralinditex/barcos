/**
 * S386: a configuration travels as a file.
 *
 * The player asked for it (verbatim): "tambien vamos a crear la funcionalidad de import/export
 * configuration".
 *
 * The rule that makes this safe, and the reason it is a module of its own: an imported file is a
 * HINT, never a command. A configuration is a handful of numbers a hand can edit and a file can
 * corrupt, so every value goes through the normaliser the stored settings already use. An unknown
 * key is dropped instead of being written, a value out of range is brought back inside it, and a
 * document that is not one of ours is refused whole. Nothing here can break a game, and nothing here
 * can invent a setting the game does not have.
 *
 * Pure and storage-free, like the rest of the model: the screen reads the file and writes it.
 */

import { normaliseSettings } from "./settings.js";
import { normaliseLayout } from "./sea-panels.js";

/** What a configuration file says it is, so a random JSON is never read as one. */
export const SETTINGS_EXPORT_FORMAT = "barcos-config";

/**
 * The version of the document this build writes and the newest one it can read.
 *
 * A newer file is refused instead of half-read: reading it with older rules would silently drop
 * whatever it added, and the player would think the import worked.
 */
export const SETTINGS_EXPORT_VERSION = 1;

/**
 * The configuration as the text a player saves to a file (S386).
 *
 * `layout` is the sea's own record — where each panel is, whether it is folded and whether it is
 * shown — because "which panels the sea shows" is part of a configuration, not a separate idea. Both
 * halves are normalised on the way out, so what leaves is exactly what the game would accept back.
 */
export function exportSettings({ settings, layout } = {}, { indent = 2 } = {}) {
  return JSON.stringify(
    {
      format: SETTINGS_EXPORT_FORMAT,
      version: SETTINGS_EXPORT_VERSION,
      // Written in a stable order: a file the player may read and diff should not shuffle itself
      // between two exports of the same configuration.
      settings: sortKeys(normaliseSettings(settings)),
      layout: sortKeys(normaliseLayout(layout)),
    },
    null,
    indent,
  );
}

/**
 * The configuration a file holds, or `null` when it holds none (S386).
 *
 * Null is the answer for everything that is not one of our documents — a wrong `format`, a version
 * this build cannot read, broken JSON, a value that is not a string — because a refused import must
 * leave the game as it was. That is the difference between "no configuration" and "an empty one",
 * and returning an empty configuration for a bad file would silently reset everything.
 */
export function importSettings(text) {
  if (typeof text !== "string" || text.trim() === "") return null;
  let parsed = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
  if (parsed.format !== SETTINGS_EXPORT_FORMAT) return null;
  const version = Number(parsed.version);
  if (!Number.isFinite(version) || version < 1 || version > SETTINGS_EXPORT_VERSION) return null;
  // Clamped and filtered, never trusted: the same door the stored settings go through.
  return {
    settings: normaliseSettings(parsed.settings),
    layout: normaliseLayout(parsed.layout),
  };
}

/** A flat object with its keys in a stable order, so two exports of one configuration match. */
function sortKeys(source) {
  const sorted = {};
  for (const key of Object.keys(source ?? {}).sort()) sorted[key] = source[key];
  return sorted;
}
