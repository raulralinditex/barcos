/**
 * Where the tuning settings live between sessions (S33).
 *
 * Storage only: the rules are in `settings.js`, which stays pure and testable. The
 * key has the game's own prefix and holds a flat map of `group.key` to number, so a
 * human can read it in the browser and a corrupted blob is caught by the normaliser.
 */

import { SETTINGS_BLOCKS, applySettings, normaliseSettings } from "../model/settings.js";

export const SETTINGS_KEY = "barcos:settings:v1";

/** The settings stored in this browser, already normalised. Never throws. */
export function loadStoredSettings() {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    return normaliseSettings(raw ? JSON.parse(raw) : null);
  } catch {
    return normaliseSettings(null);
  }
}

/** Write settings to the browser. A storage failure keeps them for this session. */
export function saveStoredSettings(settings) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(normaliseSettings(settings)));
    return true;
  } catch {
    return false;
  }
}

/**
 * The boot step both screens run: read what is stored and put it into the live
 * constants. Returns what was applied, so the settings screen can show it.
 */
import { bindGarrison, bindSettingsBlocks } from "../model/modes/conquest.js";
import * as garrison from "../model/garrison.js";

export function bootSettings() {
  const applied = applySettings(loadStoredSettings());
  // S220: hand the mode registry the way to read a live block, so a mode can honour a setting
  // without importing this file (which would be a cycle: settings -> modes -> world -> settings).
  bindSettingsBlocks((group) => SETTINGS_BLOCKS[group] ?? null);
  // S222: and the garrison module, so a conquest zone answers from her shipyards instead of a
  // flat cap. It is imported statically here, where there is no cycle to fear.
  bindGarrison(garrison);
  return applied;
}
