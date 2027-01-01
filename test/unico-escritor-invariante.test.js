import test from "node:test";
import assert from "node:assert/strict";
import { mergeSeaFleet } from "../src/model/fleet.js";
import { carryMarketMoves, normaliseMarkets, stockOf, withStock } from "../src/model/commerce.js";

/**
 * S429: the invariant the two writers are held to today, written down before anything moves.
 *
 * The spec is `odd/tasks/el-mar-es-unico-escritor.md`. The refactor makes a single module the
 * owner of the shared records; this file is the promise that owner must keep, expressed through
 * the two functions that keep it TODAY (`mergeSeaFleet` and `carryMarketMoves`).
 *
 * Why before the refactor and not after: if the invariant cannot be written and made green on the
 * code as it stands, the contract has a hole, and it is much cheaper to find that with a test than
 * with two hundred lines moved. Every assertion here must keep holding after the reconcilers are
 * deleted, which is what makes the deletion safe rather than hopeful.
 *
 * The two directions are both real and both have bitten this game:
 *   - the shipyard writes while the sea holds a stale copy (S151: the autosave erased a purchase);
 *   - the sea writes while the shipyard holds a stale copy (S424: the settle step rolled back a
 *     mission's trade).
 */

const ship = (id, fields = {}) => ({ id, commandId: id, speedKn: 5, ...fields });

/* ------------------------------------------------------------------ the fleet sheet */

test("S429: a hull the shipyard bought survives a sea autosave from a stale copy", () => {
  // The player bought a hull in the yard. The sea has been open the whole time and still holds the
  // fleet it loaded before the purchase: her copy has no entry for it.
  const bought = ship("new-hull", { yardId: "puerto-casa", sails: true });
  const stored = { captainId: "capA", ships: [ship("capA", { yardId: "puerto-casa" }), bought] };
  const live = { captainId: "capA", ships: [ship("capA", { yardId: "puerto-casa" })] };

  const merged = mergeSeaFleet(stored, live);
  assert.ok(
    merged.ships.some((entry) => entry.id === "new-hull"),
    "the purchase must not be erased by the sea's stale copy",
  );
  assert.equal(merged.captainId, "capA", "and the fleet keeps a captain that exists");
});

test("S429: what the sea observed comes back onto the sheet, and only that", () => {
  // The other direction: the sea fought and the sheet is the stale one. What she brings back is
  // what she saw (damage, crew) and what she did (a hold), never the fields she does not own.
  const stored = {
    captainId: "capA",
    ships: [ship("capA", {
      yardId: "puerto-casa",
      condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
      crewAlive: { marino: 30 },
      name: "Santa Ana",
      stationYardId: "puerto-casa",
    })],
  };
  const live = {
    captainId: "capA",
    ships: [ship("capA", {
      yardId: null,
      condition: { hull: 40, rigging: 100, crew: 100, morale: 100 },
      crewAlive: { marino: 12 },
      manifest: [{ commodityId: "sal", units: 5 }],
      cargoKg: 500,
    })],
  };

  const merged = mergeSeaFleet(stored, live, { holdsChanged: ["capA"] });
  const captain = merged.ships.find((entry) => entry.id === "capA");
  assert.equal(captain.condition.hull, 40, "the sea's damage reaches the sheet");
  assert.equal(captain.crewAlive.marino, 12, "and her crew");
  assert.equal(captain.yardId, null, "and where she is");
  assert.equal(captain.name, "Santa Ana", "but the sheet's own name survives: the sea does not own it");
  assert.deepEqual(captain.manifest, [{ commodityId: "sal", units: 5 }], "the hold she changed comes back");
  assert.equal(captain.cargoKg, 500);
  assert.equal(captain.stationYardId, undefined, "the station she sailed from is spent, not carried");
});

test("S429: a hull only the stale copy knows is not resurrected", () => {
  // The sea sank a hull and said so. Her stale copy still carries the entry, and reading it as
  // truth would bring the dead hull back (S402: the loss register is what makes the drop stick).
  const stored = { captainId: "capA", ships: [ship("capA", { yardId: null })] };
  const live = { captainId: "capA", ships: [ship("capA", { yardId: null }), ship("sunk", { yardId: null })] };

  const merged = mergeSeaFleet(stored, live, { removed: ["sunk"] });
  assert.ok(!merged.ships.some((entry) => entry.id === "sunk"), "a hull the sea reported lost stays gone");
});

/* ------------------------------------------------------------------ the market */

test("S429: a trade the shipyard made survives a sea autosave from a stale copy", () => {
  // The player bought salt in the yard: the port she bought from is drained in the record. The sea
  // has been open and holds the market at rest, with a baseline that says so.
  const base = normaliseMarkets({ "puerto-casa": { stock: { sal: 30 } } });
  const live = normaliseMarkets({ "puerto-casa": { stock: { sal: 60 } } });
  const synced = normaliseMarkets({ "puerto-casa": { stock: { sal: 60 } } });

  const carried = carryMarketMoves(base, live, synced);
  assert.equal(stockOf(carried["puerto-casa"], "sal"), 30, "the yard's purchase is not rolled back");
});

test("S429: a trade the sea made survives a shipyard write from a stale copy", () => {
  // S424, the direction that actually bit: a mission drained the port while the sea was running,
  // and the yard wrote the record from the market it had loaded earlier.
  const base = normaliseMarkets({ "puerto-casa": { stock: { sal: 60 } } });
  const live = normaliseMarkets({ "puerto-casa": { stock: { sal: 20 } } });
  const synced = normaliseMarkets({ "puerto-casa": { stock: { sal: 60 } } });

  const carried = carryMarketMoves(base, live, synced);
  assert.equal(stockOf(carried["puerto-casa"], "sal"), 20, "the mission's drain survives the write");
});

test("S429: both sides moving the same port add up instead of cancelling", () => {
  // The yard sold 10 into the port while a mission drained 20 from it. Neither move may be lost:
  // what the record gets is its own figure plus the sea's movement.
  let base = normaliseMarkets({ "puerto-casa": { stock: { sal: 60 } } });
  base = { ...base, "puerto-casa": withStock(base["puerto-casa"], "sal", 10) };
  const live = normaliseMarkets({ "puerto-casa": { stock: { sal: 40 } } });
  const synced = normaliseMarkets({ "puerto-casa": { stock: { sal: 60 } } });

  const carried = carryMarketMoves(base, live, synced);
  assert.equal(stockOf(carried["puerto-casa"], "sal"), 50, "the yard's 10 and the sea's -20 both count");
});

test("S429: with no baseline nothing is carried, because nothing was agreed", () => {
  // A sea that never settled has no idea what it moved. Copying the whole live stock onto the
  // record would double it, so the honest answer is to carry nothing and let the record stand.
  const base = normaliseMarkets({ "puerto-casa": { stock: { sal: 30 } } });
  const live = normaliseMarkets({ "puerto-casa": { stock: { sal: 20 } } });

  const carried = carryMarketMoves(base, live, null);
  assert.equal(stockOf(carried["puerto-casa"], "sal"), 30, "the record stands as the yard wrote it");
});
