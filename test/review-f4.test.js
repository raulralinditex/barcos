import test from "node:test";
import assert from "node:assert/strict";
import { HULLS, PIECES } from "../src/data/naval-data.js";
import { newHull, newPiece, normaliseCatalogue } from "../src/model/catalogue.js";
import { CATALOGUE_KEY, applyCatalogue, bootCatalogue, loadStoredCatalogue, saveStoredCatalogue } from "../src/storage/catalogue-storage.js";

test("S19 historical hull and piece edits survive a reload", () => {
  const data = new Map();
  globalThis.localStorage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  const hull = HULLS.find((entry) => entry.id === "galeon-guerra");
  const piece = PIECES[0];
  const before = structuredClone({ hull, piece });
  const price = Math.round(hull.priceGold * 1.1);
  const range = piece.rangeM * 1.1;
  try {
    const edited = normaliseCatalogue({ hulls: [{ id: hull.id, priceGold: price }], pieces: [{ id: piece.id, rangeM: range }] });
    applyCatalogue(edited);
    assert.equal(saveStoredCatalogue(edited), true);
    Object.assign(hull, before.hull);
    Object.assign(piece, before.piece);
    bootCatalogue();
    assert.equal(hull.priceGold, price);
    assert.equal(piece.rangeM, range);
  } finally {
    Object.assign(hull, before.hull);
    Object.assign(piece, before.piece);
    delete globalThis.localStorage;
  }
});

test("S19 old-format player records load and opaque saved records survive saving", () => {
  const created = newHull({ name: "Barco de prueba", arqueo: [100, 200], lengthM: 20, beamM: 6 });
  const opaque = { id: "future-record", provenance: "nueva", futureField: 42 };
  const piece = newPiece({ name: "Pieza de prueba", shotKg: 4, rangeM: 300, reloadS: 90 });
  const data = new Map([[CATALOGUE_KEY, JSON.stringify({ hulls: [created, opaque], pieces: [piece] })]]);
  globalThis.localStorage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  try {
    const loaded = loadStoredCatalogue();
    assert.ok(loaded.hulls.some((entry) => entry.id === created.id));
    assert.ok(loaded.pieces.some((entry) => entry.id === piece.id));
    assert.equal(saveStoredCatalogue(loaded), true);
    const saved = JSON.parse(data.get(CATALOGUE_KEY));
    assert.deepEqual(saved.hulls.find((entry) => entry.id === opaque.id), opaque);
    assert.ok(loadStoredCatalogue().hulls.some((entry) => entry.id === created.id));
    assert.ok(loadStoredCatalogue().pieces.some((entry) => entry.id === piece.id));
  } finally { delete globalThis.localStorage; }
});

test("S19 a partial catalogue write preserves other stored override fields", () => {
  const hull = HULLS.find((entry) => entry.id === "galeon-guerra");
  const prior = { id: hull.id, priceGold: hull.priceGold * 1.1, lengthM: hull.lengthM * 1.1 };
  const data = new Map([[CATALOGUE_KEY, JSON.stringify({ hulls: [], pieces: [], overrides: { hulls: [prior], pieces: [] } })]]);
  globalThis.localStorage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  try {
    assert.equal(saveStoredCatalogue({ hulls: [{ id: hull.id, priceGold: hull.priceGold }], pieces: [] }), true);
    assert.equal(JSON.parse(data.get(CATALOGUE_KEY)).overrides.hulls[0].lengthM, prior.lengthM);
  } finally { delete globalThis.localStorage; }
});

test("S19 preserves unknown overrides and refuses to overwrite an unreadable save", () => {
  const opaque = { id: "removed-historical-hull", priceGold: 37, future: true };
  const data = new Map([[CATALOGUE_KEY, JSON.stringify({ hulls: [], pieces: [], overrides: { hulls: [opaque], pieces: [] } })]]);
  globalThis.localStorage = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
  try {
    assert.equal(saveStoredCatalogue(loadStoredCatalogue()), true);
    assert.deepEqual(JSON.parse(data.get(CATALOGUE_KEY)).overrides.hulls, [opaque]);
    data.set(CATALOGUE_KEY, "{broken");
    assert.equal(saveStoredCatalogue(normaliseCatalogue(null)), false);
    assert.equal(data.get(CATALOGUE_KEY), "{broken");
  } finally { delete globalThis.localStorage; }
});
