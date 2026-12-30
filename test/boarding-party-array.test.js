import test from "node:test";
import assert from "node:assert/strict";
import { resolveDefeatedEnemies } from "../src/model/sea-combat.js";
import { createEnemyCombatant, createPlayerCombatant } from "../src/model/combat.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";

/**
 * S465: a struck enemy is taken when the SQUADRON carries the soldiers to take her.
 *
 * The player reported it through `smoke-sale` (S63): a surrendered enemy never joined the fleet, and
 * the run's own save showed only the captain. Measured in the model: `resolveDefeatedEnemies` passed
 * the boarding PARTY — an array of combatants — to `canBoard`, which expects ONE combatant and reads
 * `crew` off it. `soldiersWorth([...])` answers 0, so every boarding was refused as `no-soldiers`
 * and no prize could ever be taken, whatever the squadron carried.
 *
 * The rule the game states (S160-B): a capture demands soldiers, and the party is the squadron under
 * the helm. A hull with no soldiers loots and sails on; a party that is outnumbered does not take her
 * either. Both of those stay true — what was broken is that the soldiers were never counted.
 */

const design = buildShip(
  {
    hullId: "galeon-pequeno",
    batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
    crew: { marino: 34, artillero: 10, soldado: 26 },
    days: 45,
    cargoKg: 0,
    ballastKg: 3_000,
    equipmentKg: 2_500,
    reserveKg: 1_500,
  },
  12_000,
);

/** A struck enemy of the given hull, with nobody left to defend her. */
const struck = (hullId = "galeon-guerra") => {
  const combat = createEnemyCombatant({ id: 901, hullId }, { id: "costera" }, 7);
  // S465: the people are `crew`; `condition.crew` is a percentage derived from them. Emptying the
  // percentage left a full deck of defenders and the boarding was refused as "outnumbered".
  combat.crew = { marino: 0, artillero: 0, soldado: 0, remero: 0 };
  combat.condition.crew = 0;
  combat.status = "surrendered";
  return {
    id: 901,
    type: "enemy",
    hullId,
    x: 300,
    y: 0,
    heading: 0,
    currentSpeedKn: 0,
    drift: { heading: 0, speedKn: 0 },
    combat,
  };
};

const worldWith = (encounter) => ({
  v: 1,
  seed: 7,
  rngState: 7,
  nextId: 900,
  gold: 0,
  timeS: 0,
  ship: { x: 0, y: 0, heading: 0, currentSpeedKn: 0, speedKn: 5 },
  encounters: [encounter],
});

test("S465: a squadron with soldiers takes the struck hull", () => {
  const captain = createPlayerCombatant(toRuntimeShip(design, { name: "Capitana" }));
  assert.equal(captain.crew.soldado, 26, "the fixture must carry soldiers, or the test proves nothing");
  const out = resolveDefeatedEnemies(worldWith(struck()), {
    zone: "costera",
    boardingParty: [captain],
    nextId: () => 950,
  });
  const captured = (out.events ?? []).find((event) => event.kind === "captured");
  assert.ok(captured, `the prize must be taken, events were ${JSON.stringify((out.events ?? []).map((e) => e.kind))}`);
  assert.equal(captured.prize.hullId, "galeon-guerra", "and it must be HER hull");
});

test("S465: a squadron with no soldiers loots her and sails on", () => {
  // The rule S160-B wrote, kept: a party with nobody to board with does not take her. This is what
  // makes the soldiers mean something, so the fix must not have turned every capture into a free one.
  const noOne = createPlayerCombatant(
    toRuntimeShip(
      buildShip(
        {
          hullId: "galeon-pequeno",
          batteries: [],
          crew: { marino: 34, artillero: 10, soldado: 0 },
          days: 45,
          cargoKg: 0,
          ballastKg: 3_000,
          equipmentKg: 2_500,
          reserveKg: 1_500,
        },
        12_000,
      ),
      { name: "Sin soldados" },
    ),
  );
  const out = resolveDefeatedEnemies(worldWith(struck()), {
    zone: "costera",
    boardingParty: [noOne],
    nextId: () => 950,
  });
  const kinds = (out.events ?? []).map((event) => event.kind);
  assert.ok(!kinds.includes("captured"), `nobody should take her, events were ${JSON.stringify(kinds)}`);
  assert.ok(kinds.includes("boarding-refused"), "and the refusal is said out loud");
});
