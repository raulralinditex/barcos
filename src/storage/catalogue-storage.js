/**
 * Where the editable catalogue lives between sessions (S83).
 *
 * Storage only, like `settings-storage.js`: the rules are in `catalogue.js`, which
 * stays pure and testable. The key carries the game's own prefix and holds the records
 * the player created or edited, never a copy of the shipped catalogue: a shipped record
 * that was never touched is not stored, so a game update is not fought by an old save.
 */

import { HULLS, PIECES } from "../data/naval-data.js";
import { factoryCatalogue, normaliseCatalogue } from "../model/catalogue.js";

export const CATALOGUE_KEY = "barcos:catalogue:v1";

/** The catalogue stored in this browser, already merged and safe. Never throws. */
export function loadStoredCatalogue() {
  try {
    const raw = localStorage.getItem(CATALOGUE_KEY);
    return normaliseCatalogue(raw ? JSON.parse(raw) : null);
  } catch {
    return normaliseCatalogue(null);
  }
}

/** Write the catalogue to the browser. A storage failure keeps it for this session. */
export function saveStoredCatalogue(catalogue) {
  try {
    const raw = localStorage.getItem(CATALOGUE_KEY);
    const previous = raw ? JSON.parse(raw) : {};
    if (!previous || typeof previous !== "object" || Array.isArray(previous)) return false;
    if (["hulls", "pieces"].some((kind) => previous[kind] != null && !Array.isArray(previous[kind]))) return false;
    if (previous.overrides != null && (typeof previous.overrides !== "object" || Array.isArray(previous.overrides))) return false;
    if (["hulls", "pieces"].some((kind) => previous.overrides?.[kind] != null && !Array.isArray(previous.overrides[kind]))) return false;
    const factory = factoryCatalogue();
    const fields = {
      hulls: ["arqueo", "lengthM", "beamM", "draftRefM", "maxPiecesPerSide", "crewMin", "priceGold"],
      pieces: ["shotKg", "rangeM", "reloadS", "mountKg", "priceGold"],
    };
    const stored = { ...previous, overrides: { ...(previous.overrides ?? {}) } };
    for (const kind of ["hulls", "pieces"]) {
      const factoryById = new Map(factory[kind].map((record) => [record.id, record]));
      const records = [...(previous[kind] ?? [])];
      for (const record of catalogue?.[kind] ?? []) {
        if (record?.provenance !== "nueva" || factoryById.has(record.id)) continue;
        const index = records.findIndex((entry) => entry?.id === record.id);
        if (index < 0) records.push(record);
        else records[index] = { ...records[index], ...record };
      }
      stored[kind] = records;
      const overrides = [...(previous.overrides?.[kind] ?? [])];
      for (const record of catalogue?.[kind] ?? []) {
        const shipped = factoryById.get(record?.id);
        if (!shipped) continue;
        const index = overrides.findIndex((entry) => entry?.id === record.id);
        const next = index < 0 ? { id: record.id } : { ...overrides[index] };
        for (const key of fields[kind]) {
          if (!Object.hasOwn(record, key) || record[key] === undefined) continue;
          delete next[key];
          if (JSON.stringify(record[key]) !== JSON.stringify(shipped[key])) next[key] = record[key];
        }
        if (Object.keys(next).length > 1) {
          if (index < 0) overrides.push(next);
          else overrides[index] = next;
        } else if (index >= 0) overrides.splice(index, 1);
      }
      stored.overrides[kind] = overrides;
    }
    localStorage.setItem(CATALOGUE_KEY, JSON.stringify(stored));
    return true;
  } catch {
    return false;
  }
}

/**
 * Put a catalogue into the live data the rest of the game imports (S83).
 *
 * The shipped lists are module-level arrays that every model already holds a reference
 * to, so the merge is applied **in place**: a new hull is pushed, an edited shipped
 * hull is updated field by field, and no import has to change. That is the same shape
 * the settings use, where the blocks are mutated rather than replaced.
 *
 * Returns what ended up live, so a caller can report it.
 */
export function applyCatalogue(catalogue) {
  const merged = normaliseCatalogue(catalogue ?? null);
  const live = { hulls: HULLS, pieces: PIECES };

  for (const target of [
    { list: HULLS, incoming: merged.hulls },
    { list: PIECES, incoming: merged.pieces },
  ]) {
    const byId = new Map(target.list.map((entry) => [entry.id, entry]));
    for (const record of target.incoming) {
      const existing = byId.get(record.id);
      if (existing) {
        // A shipped record: copy the numbers in, never the identity and never the object.
        for (const [key, value] of Object.entries(record)) {
          if (key === "id") continue;
          if (JSON.stringify(existing[key]) === JSON.stringify(value)) continue;
          existing[key] = value;
        }
        continue;
      }
      target.list.push(record);
      byId.set(record.id, record);
    }
  }
  return live;
}

/** The boot step both screens run: read what is stored and put it into the live data. */
export function bootCatalogue() {
  return applyCatalogue(loadStoredCatalogue());
}
