import test from "node:test";
import assert from "node:assert/strict";

import {
  FLEET_KEY,
  GAME_KEY,
  INTENT,
  applyIntent,
  readFleet,
  readGame,
  writeFleet,
  writeGame,
} from "../src/model/records.js";
import { deserializeWorld, serializeWorld, createWorld, shipyardsOf, withPlacedYards } from "../src/model/world.js";
import { departYard } from "../src/model/fleet.js";
import { buildShip, toRuntimeShip } from "../src/model/shipyard.js";
import { combatRecordOf, withCombatRecord } from "../src/model/sea-combat-record.js";

/**
 * S426: the sea is the only writer of the two shared records, and `src/model/records.js` is that
 * owner. What is pinned here is the module's side of the promise:
 *
 *   - the two keys are written here and nowhere else, so the module must write exactly those;
 *   - a corrupt or hand-edited save never throws;
 *   - an intent the model refuses writes NOTHING and says why;
 *   - a repeated intent writes nothing the second time;
 *   - the combat-slot routing `savePurse` used to do by hand keeps producing the same shapes.
 *
 * Storage is injected, so these are the real rules and not a mock of the screen.
 */

/** A `localStorage`-shaped object, with the calls it saw, so "nothing was written" is checkable. */
function memoryStorage(seed = {}) {
  const data = new Map(Object.entries(seed));
  const writes = [];
  return {
    data,
    writes,
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => {
      writes.push({ key, value });
      data.set(key, String(value));
    },
    removeItem: (key) => data.delete(key),
  };
}

const ship = (id, fields = {}) => ({
  id,
  commandId: id,
  speedKn: 5,
  name: id,
  condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
  crewAlive: { marino: 30 },
  ...fields,
});

/** A world good enough for `deserializeWorld`, so the helm kinds have a sea to write on. */
const sea = () => serializeWorld(createWorld(7, ship("capA"), 500, { ships: [ship("capA")], captainId: "capA" }));

/* ------------------------------------------------------------------ the two keys */

test("S426: the module writes both shared keys and nothing else", () => {
  const storage = memoryStorage();
  assert.equal(writeGame(storage, { gold: 120, fort: { crew: { soldado: 4 } } }), true);
  assert.equal(writeFleet(storage, { ships: [ship("capA")], captainId: "capA" }), true);

  assert.deepEqual(
    storage.writes.map((entry) => entry.key),
    [GAME_KEY, FLEET_KEY],
    "the owner writes the game record and the fleet sheet, in that order, and no third key",
  );
  assert.equal(JSON.parse(storage.data.get(GAME_KEY)).gold, 120);
  assert.equal(JSON.parse(storage.data.get(FLEET_KEY)).captainId, "capA");
});

test("S426: the readers return what was written and never throw on a corrupt save", () => {
  const storage = memoryStorage();
  writeGame(storage, { gold: 90, fort: { condition: { hull: 40, crew: 10 } } });
  assert.equal(readGame(storage).gold, 90, "the purse comes back");
  assert.equal(readGame(storage).fort.condition.hull, 40, "and the fort");

  writeFleet(storage, { ships: [ship("capA")], captainId: "capA" });
  const fleet = readFleet(storage);
  assert.deepEqual(fleet.ships.map((entry) => entry.id), ["capA"]);
  assert.equal(fleet.captainId, "capA");

  // S32: a hand-edited purse can never open the shop with a debt.
  storage.data.set(GAME_KEY, JSON.stringify({ gold: -500, fort: {} }));
  assert.equal(readGame(storage).gold, 0, "a negative purse is clamped by the one rule for gold");

  // A save that is not JSON at all: every reader here promised not to throw.
  storage.data.set(GAME_KEY, "{ not json");
  storage.data.set(FLEET_KEY, "{ not json");
  assert.equal(readGame(storage), null, "a corrupt record reads as no record");
  assert.deepEqual(readFleet(storage), { ships: [], captainId: null }, "and a corrupt sheet as no fleet");

  // A storage that throws on every call is the browser with storage disabled.
  const broken = {
    getItem: () => { throw new Error("denied"); },
    setItem: () => { throw new Error("denied"); },
  };
  assert.equal(readGame(broken), null);
  assert.deepEqual(readFleet(broken), { ships: [], captainId: null });
  assert.equal(writeGame(broken, { gold: 1 }), false, "and a write reports that it did not land");
  assert.equal(writeFleet(broken, { ships: [], captainId: null }), false);
});

/* ------------------------------------------------------------------ the contract */

test("S426: an unknown kind is refused and writes nothing", () => {
  const storage = memoryStorage({ [GAME_KEY]: JSON.stringify({ gold: 10 }) });
  const result = applyIntent(storage, { kind: "not-a-kind", gold: 999 });

  assert.equal(result.applied, false);
  assert.equal(result.written, false);
  assert.equal(result.reason, "unknown-kind");
  assert.deepEqual(storage.writes, [], "a refused intent must not touch storage");
  assert.equal(readGame(storage).gold, 10, "and must not change the record");
});

test("S426: a refused intent reports the reason and writes nothing", () => {
  const storage = memoryStorage({
    [GAME_KEY]: JSON.stringify({ gold: 10, fort: { crew: { soldado: 3 } } }),
  });

  // The helm is a name the model will not invent, and a sea it cannot find.
  const noCaptain = applyIntent(storage, { kind: INTENT.helm, captainId: "" });
  assert.deepEqual(
    { applied: noCaptain.applied, written: noCaptain.written, reason: noCaptain.reason },
    { applied: false, written: false, reason: "no-captain" },
  );

  const noSea = applyIntent(storage, { kind: INTENT.helm, captainId: "capA" });
  assert.deepEqual(
    { applied: noSea.applied, written: noSea.written, reason: noSea.reason },
    { applied: false, written: false, reason: "no-sea" },
  );

  // A purse that is not a number is not a purse.
  const badGold = applyIntent(storage, { kind: INTENT.purse, gold: Number.NaN });
  assert.deepEqual(
    { applied: badGold.applied, written: badGold.written, reason: badGold.reason },
    { applied: false, written: false, reason: "bad-gold" },
  );

  // A patch that is not a patch.
  const badPatch = applyIntent(storage, { kind: INTENT.fort, patch: null });
  assert.equal(badPatch.reason, "bad-patch");

  assert.deepEqual(storage.writes, [], "none of the refusals may reach storage");
  assert.deepEqual(readGame(storage), { gold: 10, fort: { crew: { soldado: 3 } } });
});

test("S426: applying the same intent again writes nothing", () => {
  const storage = memoryStorage({ [GAME_KEY]: JSON.stringify({ gold: 10 }) });
  const intent = { kind: INTENT.missions, missions: { capA: { budget: 200 } } };

  const first = applyIntent(storage, intent);
  assert.equal(first.applied, true);
  assert.equal(first.written, true, "the first application changes the record");
  const bytes = storage.data.get(GAME_KEY);

  const second = applyIntent(storage, intent);
  assert.equal(second.applied, true);
  assert.equal(second.written, false, "the repeated intent is a no-op");
  assert.equal(second.reason, "unchanged");
  assert.equal(storage.data.get(GAME_KEY), bytes, "and the bytes on disk do not move");
  assert.equal(storage.writes.length, 1, "so there was exactly one setItem");
});

test("S426: a corrupt record is refused by the writers that never overwrote one", () => {
  // `writeMissions` and `writeHelmAfloat` gave up on a save they could not parse; `savePurse` and
  // `writeFortSave` treated it as an empty record. The module keeps both answers, per kind.
  const storage = memoryStorage({ [GAME_KEY]: "{ not json" });
  const missions = applyIntent(storage, { kind: INTENT.missions, missions: { capA: { budget: 1 } } });
  assert.deepEqual(
    { applied: missions.applied, written: missions.written, reason: missions.reason },
    { applied: false, written: false, reason: "corrupt-record" },
  );
  assert.deepEqual(storage.writes, [], "the unreadable save is left exactly as it was");

  const purse = applyIntent(storage, { kind: INTENT.purse, gold: 40 });
  assert.equal(purse.applied, true, "the purse writer starts over, as it always did");
  assert.equal(readGame(storage).gold, 40);
});

/* ------------------------------------------------------------------ the combat-slot routing */

const CONTEXT = { captainId: "capA", activeId: "capA", ships: [ship("capA"), ship("esc1", { commandId: "capA" })] };

test("S426: a captain's repair lands in `combat.player`, as `savePurse` wrote it", () => {
  const storage = memoryStorage({
    [GAME_KEY]: JSON.stringify({
      gold: 10,
      combat: { player: { condition: { hull: 30 }, pieces: [{ pieceId: "minion", rounds: 4 }] } },
    }),
  });
  const repaired = ship("capA", { condition: { hull: 100, rigging: 90, crew: 80, morale: 100 }, crewAlive: { marino: 28 } });
  const result = applyIntent(storage, {
    kind: INTENT.purse,
    gold: 5,
    patchedShip: repaired,
    context: CONTEXT,
  });
  assert.equal(result.written, true);

  const saved = readGame(storage);
  assert.equal(saved.gold, 5, "the purse is the one the screen passed");
  assert.deepEqual(saved.combat.player.condition, { hull: 100, rigging: 90, crew: 80, morale: 100 });
  assert.deepEqual(saved.combat.player.crew, { marino: 28 }, "the shape is `crew`, not `crewAlive`");
  assert.deepEqual(saved.combat.player.pieces, [{ pieceId: "minion", rounds: 4 }], "a repair keeps her guns");
  assert.equal(saved.combat.escorts, undefined, "and nobody else is created");
});

test("S426: an escort's repair lands in `combat.escorts[id]`, as `savePurse` wrote it", () => {
  const storage = memoryStorage({
    [GAME_KEY]: JSON.stringify({ gold: 10, combat: { player: { condition: { hull: 100 } } } }),
  });
  const repaired = ship("esc1", { commandId: "capA", condition: { hull: 70, rigging: 70, crew: 70, morale: 70 }, crewAlive: { marino: 20 } });
  applyIntent(storage, { kind: INTENT.purse, gold: 10, patchedShip: repaired, context: CONTEXT });

  const saved = readGame(storage);
  assert.deepEqual(saved.combat.escorts.esc1.condition, { hull: 70, rigging: 70, crew: 70, morale: 70 });
  assert.deepEqual(saved.combat.escorts.esc1.crew, { marino: 20 });
  assert.equal(saved.combat.player.condition.hull, 100, "the captain's slot is untouched");
});

test("S426: a promotion moves `combat.player` onto the new captain, as `savePurse` wrote it", () => {
  const storage = memoryStorage({
    [GAME_KEY]: JSON.stringify({
      gold: 10,
      combat: {
        player: { condition: { hull: 100 }, crew: { marino: 30 } },
        escorts: { capB: { condition: { hull: 50 } } },
      },
    }),
  });
  const result = applyIntent(storage, {
    kind: INTENT.purse,
    gold: 10,
    promoteFrom: "capA",
    promoteTo: "capB",
    context: { ...CONTEXT, captainId: "capB" },
  });
  assert.equal(result.written, true);

  const saved = readGame(storage);
  assert.deepEqual(saved.combat.player.condition, { hull: 50 }, "the new captain is now the player slot");
  assert.deepEqual(saved.combat.escorts.capA.condition, { hull: 100 }, "and the old captain became an escort");
  assert.equal(saved.combat.escorts.capB, undefined, "her old escort slot is spent");
});

test("S426: a refit patches only the crew and drops the spent rounds", () => {
  const storage = memoryStorage({
    [GAME_KEY]: JSON.stringify({
      gold: 10,
      combat: { player: { condition: { hull: 100 }, pieces: [{ pieceId: "minion", rounds: 0 }] } },
      supplyByHull: { capA: 100 },
    }),
  });
  const refitted = ship("capA", { days: 45, condition: { hull: 100 }, crewAlive: { marino: 34 } });
  applyIntent(storage, { kind: INTENT.purse, gold: 10, patchedShip: refitted, refit: true, context: CONTEXT });

  const saved = readGame(storage);
  assert.deepEqual(saved.combat.player.crew, { marino: 34 }, "a refit replaces her crew");
  assert.equal(saved.combat.player.pieces, undefined, "and drops the rounds the last fight spent (S50)");
  assert.ok(saved.supplyByHull.capA > 100, "and the refit's days become the sea's reserve (S195-B)");
});

/* ------------------------------------------------------------------ the other kinds */

test("S426: the helm rides in the same write as the figures it belongs to", () => {
  const world = sea();
  const storage = memoryStorage({ [GAME_KEY]: JSON.stringify({ gold: 10, world }) });

  const result = applyIntent(storage, { kind: INTENT.purse, gold: 25, helm: "capB" });
  assert.equal(result.written, true);
  assert.equal(storage.writes.length, 1, "one intent, one setItem: the helm does not need a second");

  const saved = readGame(storage);
  assert.equal(saved.gold, 25);
  assert.equal(deserializeWorld(saved.world).activeId, "capB", "and the sea knows who is steering");
});

test("S426: a viewed fort writes the map's fort when the map holds it, and `game.fort` otherwise", () => {
  const world = createWorld(7, ship("capA"), 500, { ships: [ship("capA")], captainId: "capA" }, "conquista");
  const yardId = Object.keys(world.yards.forts ?? {})[0] ?? null;
  const withMap = memoryStorage({ [GAME_KEY]: JSON.stringify({ gold: 10, world: serializeWorld(world) }) });

  if (yardId) {
    const result = applyIntent(withMap, {
      kind: INTENT.viewedFort,
      yardId,
      patch: { boughtGuns: 2 },
    });
    assert.equal(result.written, true);
    const patched = deserializeWorld(readGame(withMap).world);
    assert.equal(patched.yards.forts[yardId].boughtGuns, 2, "the map's fort is the one that was written");
    assert.equal(readGame(withMap).fort, undefined, "and `game.fort` was not invented");
  }

  // No map, or a map without that yard: the shipped mode's single fort.
  const shipped = memoryStorage({ [GAME_KEY]: JSON.stringify({ gold: 10, fort: { boughtGuns: 0 } }) });
  const result = applyIntent(shipped, { kind: INTENT.viewedFort, yardId: "puerto-casa", patch: { boughtGuns: 1 } });
  assert.equal(result.written, true);
  assert.equal(readGame(shipped).fort.boughtGuns, 1);
});

test("S426: a fort write merges the patch and carries the top-level fields with it", () => {
  const storage = memoryStorage({
    [GAME_KEY]: JSON.stringify({ gold: 10, fort: { condition: { hull: 40, crew: 10 }, boughtGuns: 1 }, markets: {} }),
  });
  const result = applyIntent(storage, {
    kind: INTENT.fort,
    patch: { condition: { hull: 90, crew: 10 } },
    recordPatch: { gold: 7, markets: { "puerto-casa": { stock: { sal: 3 } } } },
  });
  assert.equal(result.written, true);

  const saved = readGame(storage);
  assert.deepEqual(saved.fort.condition, { hull: 90, crew: 10 }, "the fort patch merges");
  assert.equal(saved.fort.boughtGuns, 1, "and does not drop what it did not name");
  assert.equal(saved.gold, 7, "the top-level purse rides along");
  assert.deepEqual(saved.markets, { "puerto-casa": { stock: { sal: 3 } } });
});

test("S426: a missions write is serialised the way the sea reads it", () => {
  const storage = memoryStorage({ [GAME_KEY]: JSON.stringify({ gold: 10 }) });
  const result = applyIntent(storage, {
    kind: INTENT.missions,
    missions: { capA: { budget: 200, mode: "free" }, capB: null, "": { budget: 1 } },
  });
  assert.equal(result.written, true);
  const saved = readGame(storage);
  assert.deepEqual(Object.keys(saved.missions), ["capA"], "empty keys and empty missions are dropped");
  assert.equal(saved.missions.capA.budget, 200);
});

/* ------------------------------------------------------------------ the fleet sheet (T2b) */

/**
 * The fleet sheet and the sea's position are ONE operation (S426, T2b).
 *
 * `saveFleet` used to write the sheet and then call `syncSeaMooring`, which patched
 * `game.world.ship` from `seaPositionFor`: two `setItem`s for one player action, with a window
 * between them where the sheet named a yard the position did not. The owner now computes both
 * payloads and writes them as one intent, and `writeFleetSave` is that intent.
 *
 * The yards are a function of the sea's seed, so the test hands in the same `placedYards()` the
 * screen builds (`shipyardsOf(withPlacedYards({ seed }))`) instead of inventing positions.
 */
const yardsOf = (seed) => shipyardsOf(withPlacedYards({ seed }));

/** A sea whose `ship` is already somewhere else, so a moved position is visible. */
const seaSave = () =>
  JSON.stringify({
    gold: 100,
    world: JSON.stringify({
      ...JSON.parse(sea()),
      // She is somewhere else, but she is still the same hull (S159): the position the owner
      // writes merges onto her, it does not replace her identity.
      ship: { ...JSON.parse(sea()).ship, x: 999, y: 999, heading: 1 },
    }),
  });

test("S426: a fleet write moves the sheet and the sea's position in ONE operation", () => {
  const storage = memoryStorage({ [GAME_KEY]: seaSave() });
  const yards = yardsOf(7);
  const moored = ship("capA", { yardId: "ensenada-abierta" });

  const result = applyIntent(storage, {
    kind: INTENT.fleet,
    fleet: { ships: [moored], captainId: "capA" },
    yards,
  });
  assert.equal(result.applied, true);
  assert.equal(result.written, true);

  assert.deepEqual(
    storage.writes.map((entry) => entry.key).sort(),
    [FLEET_KEY, GAME_KEY].sort(),
    "one action writes the sheet and the record, and no third key",
  );

  // The sheet.
  const saved = readFleet(storage);
  assert.deepEqual(saved.ships.map((entry) => [entry.id, entry.yardId]), [["capA", "ensenada-abierta"]]);
  assert.equal(saved.captainId, "capA");

  // The position, from `seaPositionFor`: the anchor of the yard the sheet names.
  const position = deserializeWorld(readGame(storage).world).ship;
  const anchor = yards.find((yard) => yard.id === "ensenada-abierta");
  assert.equal(position.x, anchor.x, "the sea's ship stands at the yard the sheet names");
  assert.equal(position.y, anchor.y);
  assert.equal(position.heading, 0);
  assert.equal(position.id, "capA", "and she is still the same hull");
});

test("S426: a fleet write with no captain does not throw and still writes the sheet", () => {
  const storage = memoryStorage({ [GAME_KEY]: seaSave() });
  const before = storage.data.get(GAME_KEY);

  // No captain at all: `seaPositionFor` answers null, so there is no position to write.
  const empty = applyIntent(storage, {
    kind: INTENT.fleet,
    fleet: { ships: [], captainId: null },
    yards: yardsOf(7),
  });
  assert.equal(empty.applied, true, "an empty fleet is a legal sheet, not an error");
  assert.deepEqual(readFleet(storage), { ships: [], captainId: null });
  assert.equal(storage.data.get(GAME_KEY), before, "and a position nobody can compute is not invented");

  // A captain with no yard (at sea): nothing to place either.
  const afloat = memoryStorage({ [GAME_KEY]: seaSave() });
  const atSea = afloat.data.get(GAME_KEY);
  const result = applyIntent(afloat, {
    kind: INTENT.fleet,
    fleet: { ships: [ship("capA", { yardId: null })], captainId: "capA" },
    yards: yardsOf(7),
  });
  assert.equal(result.applied, true);
  assert.equal(afloat.data.get(GAME_KEY), atSea, "a hull at sea keeps the position the sea gave her");
  assert.equal(readFleet(afloat).captainId, "capA");
});

test("S426: the helm rides in the same operation as the departure", () => {
  // A sea whose helm is another captain, so the departure's helm is a real change.
  const other = JSON.parse(seaSave());
  other.world = JSON.stringify({ ...JSON.parse(other.world), activeId: "capB" });
  const storage = memoryStorage({ [GAME_KEY]: JSON.stringify(other) });
  const fleet = { ships: [ship("capA", { yardId: "ensenada-abierta" })], captainId: "capA" };
  const departed = departYard(fleet, "ensenada-abierta", "capA");

  const result = applyIntent(storage, {
    kind: INTENT.fleet,
    fleet: departed,
    yards: yardsOf(7),
    helm: departed.departure?.captainId,
  });
  assert.equal(result.applied, true);
  assert.equal(storage.writes.length, 2, "two keys, one operation: no third write for the helm");

  const record = readGame(storage);
  assert.equal(deserializeWorld(record.world).activeId, "capA", "the sea knows who is steering");
  assert.equal(readFleet(storage).ships[0].yardId, null, "and the sheet says she sailed");
  assert.equal(readFleet(storage).ships[0].stationYardId, "ensenada-abierta", "and where she sailed from");
});

test("S426: a corrupt stored fleet does not throw and is replaced by the sheet asked for", () => {
  const storage = memoryStorage({ [GAME_KEY]: seaSave(), [FLEET_KEY]: "{ not json" });

  const result = applyIntent(storage, {
    kind: INTENT.fleet,
    fleet: { ships: [ship("capA", { yardId: "puerto-casa" })], captainId: "capA" },
    yards: yardsOf(7),
  });
  assert.equal(result.applied, true);
  assert.equal(result.written, true);
  assert.equal(readFleet(storage).captainId, "capA", "the sheet the screen asked for is what is stored");
  assert.equal(deserializeWorld(readGame(storage).world).ship.x, 0, "and the position moved to her yard");
});

/* ------------------------------------------------------------------ the helper the module owns */

test("S426: the combat slot a hull occupies is the same rule the sea reads", () => {
  // The module keeps `withoutCombatPieces` and the routing private; what is pinned here is that the
  // public result agrees with `combatRecordOf`/`withCombatRecord`, the one rule for the slots.
  const combat = { player: { condition: { hull: 100 } } };
  const context = { captainId: "capA", activeId: "capA", ships: [ship("capA"), ship("esc1", { commandId: "capA" })] };
  const patched = withCombatRecord(combat, "esc1", { condition: { hull: 50 } }, context);
  assert.deepEqual(combatRecordOf(patched, "esc1", context), { condition: { hull: 50 } });
});

/* ------------------------------------------------------------------ S428: the deleted reconcilers */

/**
 * S428: `syncSeaMooring` is GONE, and the rule it existed for (S196) is still kept.
 *
 * `syncSeaMooring` lived in `src/ui/app.js` and did exactly one thing: after `saveFleet` wrote the
 * sheet, it patched `game.world.ship` to the anchor of the yard the sheet named. The player
 * reported what happened without it (verbatim): "estando en el astillero 'ensenada abierta'
 * despues de reparar el barco, este aparecio en otro astillero 'Puerto de casa'".
 *
 * Its reason to exist was that the sheet and the position were two writes with a gap between
 * them. T2b made them ONE operation inside the owner, so the reconciler has nothing left to
 * repair and was deleted in T3. What this test pins is that the RULE did not go with it: a
 * repair, a promotion or a mooring still moves the position to the yard the sheet names, and a
 * hull at sea still leaves the position alone.
 *
 * It reads the screen's own source as well, because the failure mode this guards against is the
 * reconciler coming back as a second writer: `app.js` must not call it, and must not write either
 * shared key itself.
 */
test("S428: the S196 mooring rule is kept by the owner, and `syncSeaMooring` is gone", async () => {
  const { readFile } = await import("node:fs/promises");
  const app = await readFile(new URL("../src/ui/app.js", import.meta.url), "utf8");

  assert.doesNotMatch(app, /function\s+syncSeaMooring/, "the reconciler is deleted, not left uncalled");
  assert.doesNotMatch(app, /syncSeaMooring\s*\(/, "and nothing calls a function that no longer exists");
  // S426: the screen asks the owner for a write; it never composes one of the shared keys.
  assert.doesNotMatch(app, /setItem\s*\(\s*(GAME_KEY|FLEET_KEY)/, "app.js writes neither shared key");

  // The rule itself, through the owner: a repair that leaves her moored still moves the position.
  const storage = memoryStorage({ [GAME_KEY]: seaSave() });
  const yards = yardsOf(7);
  const anchor = yards.find((yard) => yard.id === "ensenada-abierta");
  const repaired = applyIntent(storage, {
    kind: INTENT.fleet,
    fleet: { ships: [ship("capA", { yardId: "ensenada-abierta" })], captainId: "capA" },
    yards,
  });
  assert.equal(repaired.written, true);
  const placed = deserializeWorld(readGame(storage).world).ship;
  assert.equal(placed.x, anchor.x, "S196: a repaired hull stays at the yard she was repaired in");
  assert.equal(placed.y, anchor.y);

  // And a hull at sea is not placed anywhere: the position the sea gave her is not overwritten.
  const afloat = memoryStorage({ [GAME_KEY]: seaSave() });
  const before = afloat.data.get(GAME_KEY);
  applyIntent(afloat, {
    kind: INTENT.fleet,
    fleet: { ships: [ship("capA", { yardId: null, stationYardId: "ensenada-abierta" })], captainId: "capA" },
    yards,
  });
  assert.equal(afloat.data.get(GAME_KEY), before, "S196: a hull under way keeps the sea's position");
});

/* ---------------------------------------------------------------- S432: the helm is afloat */

/** A real hull, because `deserializeWorld` rejects a record that is missing any of its fields. */
const runtimeHull = (id) => ({
  ...toRuntimeShip(
    buildShip({
      hullId: "galeon-pequeno",
      batteries: [{ pieceId: "minion", qty: 2, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" }],
      crew: { marino: 30, artillero: 6, soldado: 12 },
      days: 45,
      cargoKg: 0,
      ballastKg: 3_000,
      equipmentKg: 2_500,
      reserveKg: 1_500,
    }, 8000),
    { name: id },
  ),
  id,
  commandId: id,
});

/** A sea that a hand-written stub cannot fake: the deserialiser validates every field. */
const seaFor = (captain, fleet, activeId) => {
  const world = createWorld(4, captain, 0, fleet, "batalla-nivel");
  return { ...world, activeId, ship: { ...world.ship, x: 1200, y: 300, heading: 0 }, encounters: [] };
};

/**
 * S432: the helm never names a hull that is tied up at a quay.
 *
 * The player's bug, measured in the browser: visiting a yard and buying a hull there gave the new
 * hull the helm of the SEA while it was still moored at that yard. The sea then placed her at her
 * berth, so the captain who was actually sailing appeared at the anchor of a yard she had never
 * been to — a visit moved her, which is exactly what S163-F forbids.
 *
 * The rule is one sentence: a helm is who is steering the water, and a hull tied up at a quay is not
 * steering anything. The write is refused instead of applied, so the helm stays where it was.
 */
test("S432: a helm for a moored hull is refused, and the record is not written", () => {
  const captain = { ...runtimeHull("capA"), yardId: null };
  const bought = { ...runtimeHull("capB"), commandId: "capA", yardId: "cala-del-abismo" };
  const fleet = { captainId: "capA", ships: [captain, bought] };
  const storage = memoryStorage({ barcos: {} });
  writeGame(storage, { gold: 40000, world: serializeWorld(seaFor(captain, fleet, "capA")) });

  const applied = applyIntent(storage, { kind: INTENT.fleet, fleet, helm: "capB" });

  const saved = JSON.parse(readGame(storage).world);
  assert.equal(saved.activeId, "capA", "the helm must stay on the hull that is sailing");
  assert.equal(saved.ship.x, 1200, "and the sea must not have been moved to the yard");
  assert.equal(saved.ship.y, 300);
  const sheet = readFleet(storage);
  assert.ok(sheet.ships.some((entry) => entry.id === "capB"), "the purchased hull must still reach the sheet");
  assert.ok(applied.applied, "the intent is not a failure: only the helm part is refused");
});

test("S432: a helm for a hull that IS afloat is applied", () => {
  // The contrast that proves the rule is about being afloat and not about the name.
  const first = { ...runtimeHull("capA"), yardId: null };
  const second = { ...runtimeHull("capB"), yardId: null };
  const fleet = { captainId: "capA", ships: [first, second] };
  const storage = memoryStorage({ barcos: {} });
  writeGame(storage, { gold: 40000, world: serializeWorld(seaFor(first, fleet, "capA")) });

  applyIntent(storage, { kind: INTENT.fleet, fleet, helm: "capB" });
  const saved = JSON.parse(readGame(storage).world);
  assert.equal(saved.activeId, "capB", "a hull on the water may take the helm");
});
