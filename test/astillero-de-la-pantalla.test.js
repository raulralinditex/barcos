/**
 * S362: the shipyard screen resolves the yard the MAP placed, not the one the authored table wrote.
 *
 * The player reported it (verbatim): "acabo de entrar por primera vez a un astillero conquistado, y
 * no veo mis naves en el", then "si salgo y vuelvo a entrar ya aparece", and finally the diagnosis
 * herself: "creo que ya encontre el error, cuando entro apunta a puerto de casa en vez de al
 * astillero que acabo de conquistar".
 *
 * The screen holds no live `world` object: it reads the sea save, which carries a seed. Reading
 * `state.world` (undefined there) made every yard lookup answer the AUTHORED table, whose
 * coordinates predate the islands, so the port the map had placed on a beach was measured against
 * the place the empty disc gave her — and the screen talked about another port.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { SHIPYARDS, shipyardById } from "../src/data/naval-data.js";
import { currentShipyard, shipyardIn, shipyardsOf, withPlacedYards } from "../src/model/world.js";

/** The placement the screen rebuilds from the save's seed, the same way `placedYards` does. */
const placedOf = (seed) => shipyardsOf(withPlacedYards({ seed }));

test("S362: a placed yard is found where the map put her, not where the table did", () => {
  // The exact finding from the player's own game: she was standing ON the yard and the screen
  // resolved another port.
  const seed = 130296484;
  const yards = placedOf(seed);
  const placed = shipyardIn(withPlacedYards({ seed }), "caleta-de-sal");
  const authored = shipyardById("caleta-de-sal");

  assert.ok(placed && authored, "the fixture needs the yard in both tables");
  assert.notDeepEqual(
    { x: placed.x, y: placed.y },
    { x: authored.x, y: authored.y },
    "this seed must place the yard somewhere the table does not",
  );

  // A hull standing on the placed yard resolves to it when the placed table is used...
  assert.equal(currentShipyard({ x: placed.x, y: placed.y }, { shipyards: yards })?.id, "caleta-de-sal");
  // ...and to nothing when the authored table is, which is the bug the player saw.
  assert.equal(currentShipyard({ x: placed.x, y: placed.y }, null)?.id ?? null, null);
});

test("S362: the screen's yard table is the map's, and every yard keeps her id", () => {
  for (const seed of [4, 77, 130296484]) {
    const yards = placedOf(seed);
    assert.equal(yards.length, SHIPYARDS.length, `seed ${seed}: the screen lost a yard`);
    assert.deepEqual(
      yards.map((yard) => yard.id),
      SHIPYARDS.map((yard) => yard.id),
      `seed ${seed}: the screen reordered or renamed the catalogue`,
    );
    // The home port is the same in both tables, so the fallback still works.
    const home = yards.find((yard) => yard.home);
    assert.equal(home?.id, "puerto-casa");
  }
});
