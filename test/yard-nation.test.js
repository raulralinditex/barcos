/**
 * S351/S352/S354: each shipyard belongs to a nation, and the three are distinct.
 *
 * The player asked for it (verbatim): "si yo soy de un pais, y los enemigos son de otro, los
 * astilleros neutrales seran de otros paises que no sean los dos anteriores, en esos astilleros
 * neutrales se podran comprar barcos de esos paises, asi, si consigo un astillero enemigo, entonces
 * podre comprar barcos del pais enemigo".
 *
 * The rule is a function of ONE thing: the country the player chose. That is what makes it testable
 * without a browser, and what lets a captured yard keep selling the nation she had when she was the
 * enemy's: her nation is not her owner's.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { COUNTRIES, DEFAULT_COUNTRY } from "../src/data/naval-data.js";
import { foundingOwnersOf, neutralCountries, nextCountry, nationForOwner, nationOfYard, yardNations } from "../src/model/yard-nation.js";
import { yardFlagFor } from "../src/model/flag.js";
import { addCaptain, enterYard, reconcileCaptainPosition, seaPositionFor, shipsAtYard } from "../src/model/fleet.js";
import { shipyardIn, shipyardsOf, withPlacedYards } from "../src/model/world.js";

test("S351: the enemy is another country, never the player's", () => {
  for (const mine of COUNTRIES) {
    const enemy = nextCountry(mine);
    assert.notEqual(enemy, mine, `${mine}: the enemy cannot be the player's own country`);
    assert.ok(COUNTRIES.includes(enemy), `${mine}: the enemy is not a country`);
  }
});

test("S351: the neutrals are neither the player's nor the enemy's", () => {
  for (const mine of COUNTRIES) {
    const enemy = nextCountry(mine);
    for (const neutral of neutralCountries(mine)) {
      assert.notEqual(neutral, mine, `${mine}: a neutral yard cannot fly the player's country`);
      assert.notEqual(neutral, enemy, `${mine}: a neutral yard cannot fly the enemy's country`);
      assert.ok(COUNTRIES.includes(neutral), `${mine}: ${neutral} is not a country`);
    }
  }
});

test("S351: the neutrals are every country left, in catalogue order", () => {
  // The order is the rule's, so two clients agree on which neutral gets which nation.
  const mine = "inglaterra";
  const enemy = nextCountry(mine);
  const left = COUNTRIES.filter((id) => id !== mine && id !== enemy);
  assert.deepEqual(neutralCountries(mine), left);
});

test("S351: a whole map hands each yard a nation, and the three roles differ", () => {
  // The default conquest map: one player yard, two neutral, three enemy.
  const owners = {
    "puerto-casa": "player",
    "ensenada-abierta": "neutral",
    "cala-del-abismo": "neutral",
    "caleta-de-sal": "enemy",
    "rada-del-mediodia": "enemy",
    "fondeadero-del-fin": "enemy",
  };
  const order = Object.keys(owners);
  const mine = "espana";
  const nations = yardNations(owners, order, mine);

  assert.equal(nations["puerto-casa"], mine, "the player's yard flies her country");

  const enemy = nextCountry(mine);
  for (const id of ["caleta-de-sal", "rada-del-mediodia", "fondeadero-del-fin"]) {
    assert.equal(nations[id], enemy, `${id} is the enemy's and must sell the enemy's country`);
  }

  // The two neutral yards take the two countries that are left, and they are not the same one.
  const free = neutralCountries(mine);
  assert.equal(nations["ensenada-abierta"], free[0]);
  assert.equal(nations["cala-del-abismo"], free[1]);
  assert.notEqual(nations["ensenada-abierta"], nations["cala-del-abismo"], "two neutral yards of one map cannot be one nation");
});

test("S352: more neutral yards than free countries repeats, and never breaks", () => {
  // The map allows four neutrals; after the player and the enemy only two countries are free.
  const owners = {
    "puerto-casa": "player",
    n1: "neutral",
    n2: "neutral",
    n3: "neutral",
    n4: "neutral",
    e1: "enemy",
  };
  const order = Object.keys(owners);
  const mine = "inglaterra";
  const nations = yardNations(owners, order, mine);
  const free = neutralCountries(mine);
  assert.equal(free.length, 2, "the fixture assumes two free countries");

  assert.deepEqual(
    [nations.n1, nations.n2, nations.n3, nations.n4],
    [free[0], free[1], free[0], free[1]],
    "the fourth yard takes the free list from the start",
  );
  // And every one of them is still a legal neutral: not the player's, not the enemy's.
  const enemy = nextCountry(mine);
  for (const id of ["n1", "n2", "n3", "n4"]) {
    assert.notEqual(nations[id], mine);
    assert.notEqual(nations[id], enemy);
  }
});

test("S354: a yard keeps her nation when she changes hands", () => {
  // The point of the whole feature: take an enemy yard and buy her country's hulls there. The nation
  // is the PLACE's, so it is the same before and after the conquest — only the owner changes.
  const mine = "inglaterra";
  const enemy = nextCountry(mine);
  const before = nationOfYard({ "caleta-de-sal": "enemy" }, "caleta-de-sal", mine);
  const after = nationOfYard({ "caleta-de-sal": "player" }, "caleta-de-sal", mine);
  assert.equal(before, enemy, "an enemy yard sells the enemy's country");
  assert.equal(after, mine, "once it is hers, the yard is her own port");

  // But the nation the yard HAD is what the feature promises she keeps selling, so the value the
  // map derives must not depend on who owns her for the enemy's case to survive the conquest.
  const kept = nationForOwner(mine, "enemy", 0);
  assert.equal(kept, enemy, "the enemy's nation is a fact about the enemy, not about the conquest");
});

test("S351: the same country always gives the same nations", () => {
  // Two clients of the same game must agree on which yard sells what.
  const owners = { a: "player", b: "neutral", c: "enemy" };
  const order = ["a", "b", "c"];
  for (const mine of COUNTRIES) {
    assert.deepEqual(yardNations(owners, order, mine), yardNations(owners, order, mine));
  }
});

test("S351: a broken map answers a nation instead of throwing", () => {
  // A save without a map (the shipped mode) has one yard and it is the player's.
  assert.equal(nationOfYard(null, "puerto-casa", DEFAULT_COUNTRY), DEFAULT_COUNTRY);
  assert.equal(nationOfYard({}, "puerto-casa", "portugal"), "portugal");
  assert.equal(nationOfYard({ a: "player" }, "no-existe", "espana"), "espana");
  // An unknown country falls back to the shipped default, as the rest of the country model does.
  assert.equal(nationOfYard({ a: "player" }, "a", "marte"), DEFAULT_COUNTRY);
  // An unknown owner is treated as the enemy's: a yard with a broken owner is still a place.
  assert.equal(nationForOwner("inglaterra", "pirata", 0), nextCountry("inglaterra"));
  assert.doesNotThrow(() => yardNations(undefined, undefined, undefined));
  assert.doesNotThrow(() => nationOfYard(undefined, undefined, undefined));
});

test("S355: two neutral yards of different countries fly different flags", () => {
  // The old rule derived the neutral's colours by subtraction (`foreign[1]`), so every neutral port
  // flew the same flag and the chart read as one neutral power. With a nation per yard, it does not.
  const owners = { mine: "player", n1: "neutral", n2: "neutral", e1: "enemy" };
  const order = Object.keys(owners);
  const mine = "inglaterra";
  const nations = yardNations(owners, order, mine);
  const flagOf = (id) => yardFlagFor(owners[id], mine, nations[id]);
  assert.notEqual(flagOf("n1"), flagOf("n2"), "two neutral ports of two countries cannot fly one flag");
  assert.notEqual(flagOf("n1"), flagOf("mine"), "a neutral does not fly the player's flag");
  assert.equal(flagOf("mine"), "inglaterra", "her own port flies her country");
});

test("S358: a yard taken from the enemy keeps selling the enemy's country", () => {
  // The clause the whole feature exists for (verbatim): "si consigo un astillero enemigo, entonces
  // podre comprar barcos del pais enemigo". The nation is the PLACE's, so it must not follow the
  // owner. The founding map is reconstructed from the live record's key order, which a conquest
  // does not change.
  const mine = "inglaterra";
  const enemy = nextCountry(mine);

  // The map as drawn: her port, two neutrals, one enemy.
  const drawn = { "puerto-casa": "player", n1: "neutral", n2: "neutral", "cala-de-sal": "enemy" };
  const before = nationOfYard(foundingOwnersOf({ owners: drawn }), "cala-de-sal", mine);
  assert.equal(before, enemy, "an enemy yard sells the enemy's country");

  // She takes it: only the owner changes, the key order does not.
  const taken = { ...drawn, "cala-de-sal": "player" };
  const after = nationOfYard(foundingOwnersOf({ owners: taken }), "cala-de-sal", mine);
  assert.equal(after, enemy, "once taken, the yard must still sell the country it had as the enemy's");

  // And her OWN port still sells her country: the rule did not swallow the player's shop.
  assert.equal(nationOfYard(foundingOwnersOf({ owners: taken }), "puerto-casa", mine), mine);
});

test("S358: a neutral yard taken by the player keeps its own nation too", () => {
  // The same rule, for the other owner: the place is what sells, never who holds it. The map carries
  // her founding record, which a conquest does not touch.
  const mine = "espana";
  const drawn = { mine: "player", n1: "neutral", n2: "neutral", e1: "enemy" };
  const map = { owners: drawn, founding: { ...drawn } };
  const free = neutralCountries(mine);
  assert.equal(nationOfYard(foundingOwnersOf(map), "n1", mine), free[0]);
  const taken = { ...map, owners: { ...drawn, n1: "player" } };
  assert.equal(nationOfYard(foundingOwnersOf(taken), "n1", mine), free[0]);
});

test("S358: the founding record survives a conquest, and an old save falls back to her shape", () => {
  // The map as it was drawn, then the player taking two enemy yards: the founding record answers.
  const drawn = { "puerto-casa": "player", n1: "neutral", e1: "enemy", e2: "enemy" };
  const map = { owners: { ...drawn, e1: "player", e2: "player" }, founding: { ...drawn } };
  const founding = foundingOwnersOf(map);
  assert.equal(founding["puerto-casa"], "player");
  assert.equal(founding.n1, "neutral");
  assert.equal(founding.e1, "enemy", "a yard she took is still the enemy's place");
  assert.equal(founding.e2, "enemy");

  // An old save has no founding record. It falls back to the map's shape, which is exact while
  // nobody has taken anything — the honest best effort, and the reason the record exists.
  const untouched = { "puerto-casa": "player", n1: "neutral", e1: "enemy" };
  assert.deepEqual(
    foundingOwnersOf({ owners: untouched }),
    untouched,
    "an untouched map is its own founding record",
  );
  // And it is exactly this fallback that cannot be trusted after a conquest: with two enemy yards
  // taken, the shape reads them as the player's and there is no record left of what they were. The
  // map writes `founding` precisely so this question never has to be guessed.
  const taken = { "puerto-casa": "player", n1: "neutral", e1: "player", e2: "player" };
  const guessed = foundingOwnersOf({ owners: taken });
  assert.deepEqual(
    Object.keys(guessed),
    Object.keys(taken),
    "the fallback still answers every yard, it just cannot know what they were",
  );
  // The map's record answers what the guess cannot: the yard is the enemy's place, not hers.
  assert.equal(
    foundingOwnersOf({ owners: taken, founding: { ...drawn } }).e1,
    "enemy",
    "the record is what makes a taken yard keep her nation",
  );
  // And the plan, when the caller knows it, wins over the shape.
  const planned = foundingOwnersOf({ owners: drawn }, { neutralYards: 0 });
  assert.equal(planned.n1, "enemy", "with no neutral ports planned, the second yard is the enemy's");
});

test("S348: a captain tied up at a PLACED yard is not read as afloat", () => {
  // The defect the player reported (verbatim): "he conquistado un astillero, primero, entre en el,
  // pero no me mostraba mis barcos, luego me los mostro, pero no habia capitana ... entre en el
  // astillero y me habia desaparecido la capitana otra vez".
  //
  // The cause: `reconcileCaptainPosition` read the position against the AUTHORED table, so a
  // captain moored at a yard the map had placed on a beach matched no authored ring, read as
  // afloat, and the boot wrote `yardId: null` over her mooring.
  const world = withPlacedYards({ seed: 7 });
  const yard = shipyardIn(world, "caleta-de-sal");
  assert.ok(yard, "the fixture needs the placed yard");
  // The authored table still has her somewhere else: that is the whole point.
  assert.notDeepEqual({ x: yard.x, y: yard.y }, { x: 700, y: 900 }, "the placed yard did not move");

  const captain = { id: "cap", name: "Alfa", speedKn: 5, yardId: "caleta-de-sal", commandId: "cap" };
  const fleet = { captainId: "cap", ships: [captain] };

  // Without the placed table, the old behaviour: she reads as afloat. Kept as the contrast that
  // proves the parameter is what fixes it.
  assert.equal(reconcileCaptainPosition(fleet, { x: yard.x, y: yard.y }).ships[0].yardId, null);

  // With the yards of THIS sea, her mooring survives.
  assert.equal(
    reconcileCaptainPosition(fleet, { x: yard.x, y: yard.y }, { yards: shipyardsOf(world) }).ships[0].yardId,
    "caleta-de-sal",
    "a captain at a placed yard must stay moored there",
  );

  // And the position the sheet writes back is the placed yard's, not the authored one.
  assert.deepEqual(seaPositionFor(fleet, { yards: shipyardsOf(world) }), { x: yard.x, y: yard.y, heading: 0 });
});

test("S359: entering a shipyard moors the captain who was sailing from it", () => {
  // The player reported it (verbatim): "ahora una vez rendido el astillero, la primera vez que entro
  // no veo los barcos en el tab de la flota, salgo y vuelvo a entrar y ya veo los barcos, pero con
  // dos capitanas en vez de una".
  //
  // The cause: `stationYardId` marks a hull as placed at the anchor she sailed from, so a position
  // inside that yard's ring does not mean she is moored there (S255). That rule is right for a
  // captain who has just put to sea — but it also protected a captain who had ENTERED the yard,
  // because nothing tells "I am here because I sailed" from "I am here because I walked in". So the
  // yard listed nobody, and buying a hull there made a SECOND captain instead of an escort.
  //
  // The decision: entering a port is mooring. `stationYardId` is spent the moment the yard is
  // opened, and `moorSquadron` brings her in like any other arrival.
  const world = withPlacedYards({ seed: 7 });
  const yard = shipyardIn(world, "caleta-de-sal");
  const captain = { id: "cap", name: "Alfa", speedKn: 5, yardId: null, commandId: "cap", stationYardId: "caleta-de-sal" };
  const fleet = { captainId: "cap", ships: [captain] };

  // The sea still protects her while she is AT SEA: she sailed, so her position is the anchor.
  assert.equal(
    reconcileCaptainPosition(fleet, { x: yard.x, y: yard.y }, { yards: shipyardsOf(world) }).ships[0].yardId,
    null,
    "at sea, the anchor she sailed from is still not a mooring (S255)",
  );

  // Entering the yard is a different act: it spends the station and moors her there.
  const entered = enterYard(fleet, "caleta-de-sal", "cap");
  assert.equal(entered.ships[0].yardId, "caleta-de-sal", "entering a port moors her in it");
  assert.equal(entered.ships[0].stationYardId, undefined, "and spends the station she sailed with");
  // The yard now lists her, which is the first symptom gone.
  assert.equal(shipsAtYard(entered, "caleta-de-sal").length, 1);

  // And a hull bought there is her ESCORT, not a second captain: one captain, as it should be.
  const bought = addCaptain(entered, { id: "new", name: "Avispa", speedKn: 5, yardId: "caleta-de-sal" });
  assert.equal(bought.captainId, "cap", "the fleet keeps its captain");
  assert.equal(bought.ships.find((ship) => ship.id === "new").commandId, "cap", "the new hull answers to her");
  const captains = bought.ships.filter((ship) => ship.id === ship.commandId);
  assert.equal(captains.length, 1, "buying in a port with a captain there must not make a second one");
});
