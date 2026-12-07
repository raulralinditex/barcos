/**
 * S280: a wreck of ours is placed where the hull went down, never at her formation station.
 *
 * The player reported it (verbatim): "todavia de vez en cuando cuando barcos enemigos hunden
 * barcos mios, aparecen todavia el dibulo del barco hundido cerca del astillero principal".
 *
 * The mechanism, measured: `state.escorts` is built from the fleet sheet at boot, and each entry
 * is first placed on her formation station around the captain (`createEscort` → `escortStation`)
 * and only then overwritten with the position the sea save remembers — `...(place ? {x, y} : {})`
 * at `src/ui/sea.js:5381`. An escort the save has no position for therefore keeps her station,
 * and while the captain is in port that station is the harbour itself. `leaveWreck` reads the
 * position from `state.world.escorts` (`:4268`), so a hull sunk before the sea ever wrote her a
 * real position leaves her wreck beside the shipyard instead of where she went down.
 *
 * The rule this file pins: the wreck takes the position of the hull that sank, and a station
 * derived from the captain is never that position. Pure, so the sea screen keeps only the
 * question "where was she" and this module answers it.
 */

import test from "node:test";
import assert from "node:assert/strict";


import { capturePosition, createEscort, escortStation, lineWithPrize, prizeJoiningSquadron } from "../src/model/formation.js";

/** A captain moored at her own yard, which is where a convoy usually is when it is jumped. */
const MOORED_CAPTAIN = { x: 210, y: 70, heading: 0 };

test("S280: an escort the save knows nothing about is born on her station, beside the captain", () => {
  // The premise the defect rests on: without a saved position, `createEscort` places her at the
  // captain's own station. This is correct for a convoy that is putting to sea together — the
  // formation is the point — and it is why the wreck rule cannot trust it afterwards.
  const escort = createEscort({ id: "esc1", speedKn: 6 }, MOORED_CAPTAIN, 0);
  const station = escortStation(MOORED_CAPTAIN, 0);
  assert.deepEqual({ x: escort.x, y: escort.y }, station);
});

test("S280: that station is the harbour when the captain is moored, which is the reported bug", () => {
  // Measured: a hull sunk on her station leaves her wreck within a couple of hundred metres of the
  // home port, which is what the player sees as "el dibujo del barco hundido cerca del astillero".
  const escort = createEscort({ id: "esc1", speedKn: 6 }, MOORED_CAPTAIN, 0);
  const distanceFromYard = Math.hypot(escort.x - MOORED_CAPTAIN.x, escort.y - MOORED_CAPTAIN.y);
  assert.ok(
    distanceFromYard < 200,
    `a station beside the captain must be close to the yard she is moored at, measured ${distanceFromYard}`,
  );
});

test("S280: a hull whose real position the sea knows keeps it, and that is where her wreck goes", () => {
  // The case that already works: the sea save remembers where she was, so the overwrite at boot
  // puts her in open water and `leaveWreck` reads the true position from her.
  const saved = { x: -1500, y: 2400, heading: 1.2, currentSpeedKn: 4 };
  const escort = createEscort({ id: "esc1", speedKn: 6 }, MOORED_CAPTAIN, 0);
  const placed = { ...escort, ...saved };
  const distanceFromYard = Math.hypot(placed.x - MOORED_CAPTAIN.x, placed.y - MOORED_CAPTAIN.y);
  assert.ok(distanceFromYard > 1000, `a saved position in open water must stay far from the yard, got ${distanceFromYard}`);
});

/**
 * S280, the defect itself: a prize joins the squadron where she was taken.
 *
 * `joinSquadron(prize, encounter)` in `src/ui/sea.js:4117` is handed the encounter — which knows
 * where the enemy was — and passed it nowhere: the hull was placed on her station around the
 * captain. With the captain moored, a prize captured in open water appeared beside the home port,
 * and if she was sunk before the formation moved her, `leaveWreck` read that station and left her
 * wreck at the shipyard. That is the drawing the player kept seeing.
 */

test("S280: a prize joins where she was taken, not on her station beside the captain", () => {
  const captain = MOORED_CAPTAIN;
  const takenAt = { x: -1800, y: 2900 };
  const prize = { id: "presa-1", name: "Presa", speedKn: 6 };
  const joined = prizeJoiningSquadron([], captain, prize, 0, takenAt);
  assert.ok(joined, "the prize must join the line");
  const distanceFromYard = Math.hypot(joined.x - captain.x, joined.y - captain.y);
  assert.ok(
    distanceFromYard > 1000,
    `a prize taken in open water must appear there, not beside the port (measured ${distanceFromYard} m from the yard)`,
  );
  assert.deepEqual({ x: joined.x, y: joined.y }, takenAt);
});

test("S280: a prize with no known position still joins on her station, as before", () => {
  // The fallback has to keep working: a caller that knows nothing about where she was taken
  // (a save written before this rule, a test) must still get a hull in formation.
  const joined = prizeJoiningSquadron([], MOORED_CAPTAIN, { id: "presa-2", speedKn: 6 }, 0, null);
  assert.ok(joined);
  assert.deepEqual({ x: joined.x, y: joined.y }, escortStation(MOORED_CAPTAIN, 0));
});

test("S280: coordinates that are null or empty are not a capture at (0,0)", () => {
  // Measured in review (R3-002): `Number(null)`, `Number("")` and `Number(false)` all give 0, so a
  // `takenAt` whose coordinates are null or blank was read as a capture exactly at the origin and
  // OVERWROTE the formation station, instead of falling back to it. The fallback test above only
  // passed a null `takenAt`, never a `takenAt` with null fields, so it missed this.
  const station = escortStation(MOORED_CAPTAIN, 0);
  for (const bad of [{ x: null, y: null }, { x: "", y: "" }, { x: false, y: false }]) {
    const joined = prizeJoiningSquadron([], MOORED_CAPTAIN, { id: "presa-3", speedKn: 6 }, 0, bad);
    assert.ok(joined);
    assert.deepEqual(
      { x: joined.x, y: joined.y },
      station,
      `${JSON.stringify(bad)} must fall back to the station, not read as (0,0)`,
    );
  }
});

test("S280: the capture position is a rule of its own, and a blank one falls back", () => {
  // Found in review of 53c4e55 (R3-001): the earlier version of this test asserted the source text
  // of `src/ui/sea.js` with a regex, which can pass on a commented-out call and fail on a harmless
  // reformat — it proved nothing about behaviour. The rule now lives in `capturePosition`, so it is
  // exercised directly: a real coordinate is a position, and anything blank is "put her on station".
  assert.deepEqual(capturePosition({ x: -1800, y: 2900, heading: 1.5 }), { x: -1800, y: 2900, heading: 1.5 });
  for (const blank of [null, undefined, {}, { x: null, y: null }, { x: "", y: "" }, { x: false, y: false }]) {
    assert.deepEqual(capturePosition(blank), {}, `${JSON.stringify(blank)} must mean "on station"`);
  }
});

test("S280: joining uses that rule, so the two cannot drift apart", () => {
  // The integration the source assertion was trying to protect, proved by behaviour instead: what
  // `prizeJoiningSquadron` places is exactly what `capturePosition` answers.
  const where = { x: -1800, y: 2900, heading: 1.5 };
  const joined = prizeJoiningSquadron([], MOORED_CAPTAIN, { id: "presa-9", speedKn: 6 }, 0, where);
  assert.deepEqual({ x: joined.x, y: joined.y, heading: joined.heading }, capturePosition(where));
});

test("S280: the step that joins a prize puts her where she was taken, in one call", () => {
  // Found in review of 1dad007 (R3-001): the earlier version could only assert the SOURCE TEXT of
  // `src/ui/sea.js`, because that module exports nothing. It would pass on a commented-out call and
  // fail on a harmless reformat, so it proved nothing about the integration where the bug lived.
  // The step is now `lineWithPrize` in the model, so the integration is exercised directly: hand it
  // the line, the captain, the prize and the encounter, and the new line has her where she was taken.
  const takenAt = { x: -1800, y: 2900, heading: 1.5 };
  const line = lineWithPrize([], MOORED_CAPTAIN, { id: "presa-7", speedKn: 6 }, takenAt, { status: "fighting" });
  assert.ok(line, "the prize must join");
  assert.equal(line.length, 1);
  assert.deepEqual({ x: line[0].x, y: line[0].y }, { x: takenAt.x, y: takenAt.y });
  assert.equal(line[0].id, "presa-7");
  assert.deepEqual(line[0].combat, { status: "fighting" });
});

test("S280: a prize already in the line is not added twice, and the line is not mutated", () => {
  const existing = [{ id: "presa-8", x: 0, y: 0, combat: { status: "fighting" } }];
  assert.equal(lineWithPrize(existing, MOORED_CAPTAIN, { id: "presa-8", speedKn: 6 }, { x: 1, y: 2 }), null);
  assert.equal(existing.length, 1, "the caller's line must not be touched");
});
