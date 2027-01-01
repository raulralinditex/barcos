/**
 * S213: the squadron sails in a formation, and a key changes it.
 *
 * The player asked for it (verbatim): "lo que quiero es una tecla que al apretar, la capitana
 * reduzca la velocidad y el resto de la flota le adelante hasta alcanzar la misma distancia que
 * tenia a la capitana, adelantada a ella, esto sera una formacion de combate, implementalo de
 * tal forma que mas adelante podamos tener mas formaciones de combate diferente".
 *
 * Her decisions (verbatim): "ahora tendriamos la formacion de navegacion" and "y quisieramos la
 * formacion de combate".
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  DEFAULT_FORMATION_ID,
  FORMATIONS,
  escortStation,
  formationById,
  nextFormation,
  stationIn,
} from "../src/model/formation.js";

test("S213-A: navigation is the formation a squadron starts in", () => {
  assert.equal(DEFAULT_FORMATION_ID, "navegacion");
  assert.equal(FORMATIONS[0].id, "navegacion");
  assert.equal(formationById(undefined).id, "navegacion", "an older save with no formation sails in navigation");
  assert.equal(formationById("no-existe").id, "navegacion", "an unknown id falls back instead of throwing");
});

test("S213-B: the key cycles the list and wraps around", () => {
  // The rule is the CYCLE, not today's list: every formation's next is the following entry, the
  // last wraps to the first, and an unknown id starts the cycle from the first. Written against
  // `FORMATIONS` so a fourth formation is covered the day it is added.
  FORMATIONS.forEach((formation, index) => {
    const expected = FORMATIONS[(index + 1) % FORMATIONS.length];
    assert.equal(
      nextFormation(formation.id).id,
      expected.id,
      `${formation.id} must cycle to ${expected.id}${index === FORMATIONS.length - 1 ? ", wrapping to the first" : ""}`,
    );
  });
  assert.equal(
    nextFormation(undefined).id,
    FORMATIONS[1 % FORMATIONS.length].id,
    "an unknown id starts the cycle from the first",
  );
});

test("S213-C: battle formation puts the squadron AHEAD, at the same distance", () => {
  for (const index of [0, 1, 2, 3, 4, 5]) {
    const astern = stationIn("navegacion", index);
    const ahead = stationIn("combate", index);
    assert.equal(ahead.x, -astern.x, `escort ${index}: the distance is the same, mirrored through her`);
    assert.equal(ahead.y, astern.y, `escort ${index}: and it keeps the beam it was on`);
    assert.ok(astern.x < 0, `escort ${index}: navigation rides astern, as it always did`);
    assert.ok(ahead.x > 0, `escort ${index}: battle rides ahead, which is the point of it`);
  }
});

test("S213-D: the captain shortens sail in battle, and only there", () => {
  assert.equal(formationById("navegacion").captainSpeedShare, 1, "she leads at full speed in navigation");
  const battle = formationById("combate").captainSpeedShare;
  assert.ok(battle > 0 && battle < 1, `battle must slow her so the squadron can pass, got ${battle}`);
});

test("S213: every formation has what the screens read from it", () => {
  for (const formation of FORMATIONS) {
    assert.equal(typeof formation.id, "string");
    assert.ok(formation.id.length > 0);
    assert.equal(typeof formation.nameKey, "string", `${formation.id} needs a translatable name`);
    assert.equal(typeof formation.station, "function");
    const first = formation.station(0);
    assert.ok(Number.isFinite(first.x) && Number.isFinite(first.y), `${formation.id} must answer a station`);
  }
});

test("S213-F: the station is placed relative to the captain, not teleported", () => {
  // `escortStation` is where the hull must go, not where she is put: the same captain in both
  // formations answers two different points, and the escort sails to the new one.
  const captain = { x: 1000, y: 500, heading: 0 };
  const astern = escortStation(captain, 0, "navegacion");
  const ahead = escortStation(captain, 0, "combate");
  assert.equal(astern.x, 1000 - 120);
  assert.equal(ahead.x, 1000 + 120);
  assert.equal(astern.y, ahead.y, "both on the same beam");
});
