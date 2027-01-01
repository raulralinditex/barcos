/** Decisions for the yard. Callers supply snapshots and perform all I/O. */
import { normaliseGold } from "./economy.js";
import { addCaptain, captainShip, captainYardId, captains, departYard, moorSquadron, reconcileCaptainPosition, shipsAtYard, tradingShip, withShipYard, yardSailingCaptain } from "./fleet.js";
import { buyCargo, marketBoardNow, sellCargo, shipHold, withHold, withStock } from "./commerce.js";
import { FISHING } from "./fishing.js";
import { configFromShip } from "./refit.js";
import { lostHullIds, withoutLostHulls } from "./loss.js";
import { missionKindOf, missionOf } from "./mission-store.js";

export function localYardFleet(fleet, yardId) {
  return yardId ? { ...fleet, ships: shipsAtYard(fleet, yardId) } : fleet;
}

export function purchaseCommander(fleet, yardId) {
  return captains(fleet).find((captain) => (captain.yardId ?? null) === (yardId ?? null))?.id ?? null;
}

/** The runtime hull is built by the adapter, which owns clock and randomness. */
export function purchase({ fleet, ship, runtime, gold, yardId, hullIds, refitId }, id) {
  const unchanged = { applied: false, fleet, gold };
  if (!ship?.feasible || (!refitId && ship.price.total > gold) ||
      fleet.ships.some((entry) => entry.id === refitId) || !hullIds.includes(ship.hull.id)) return unchanged;
  const hull = { ...runtime, id, yardId: yardId ?? null };
  const previousCaptainId = fleet.captainId;
  let next = addCaptain(fleet, hull);
  const previous = next.ships.find((entry) => entry.id === previousCaptainId);
  if (previous?.sails === false && previous.yardId === null) next = withShipYard(next, previous.id, hull.yardId);
  return {
    applied: true, fleet: next, gold: gold - ship.price.total,
    selectedCaptainId: purchaseCommander(next, yardId),
    promoted: next.captainId === id && previousCaptainId !== id,
  };
}

export function refitBaselineFor(ship, draft) {
  return draft?.id === ship.id ? { ...ship, days: draft.startDays } : ship;
}

export function prepareRefit({ fleet, yardId, refitId, shipName, config, refitSupplyDraft }) {
  const target = localYardFleet(fleet, yardId).ships.find((entry) => entry.id === refitId);
  if (!target) return null;
  const name = shipName.trim() || target.name;
  return { target, baseline: refitBaselineFor(target, refitSupplyDraft), name, config: { ...config, name } };
}

/** Apply an already-built refit. The existing refit builder creates a transient random id. */
export function refit({ fleet, targetId, result }) {
  if (!result?.applied) return { applied: false, fleet, gold: result?.gold };
  return { applied: true, fleet: { ...fleet, ships: fleet.ships.map((entry) => entry.id === targetId ? result.ship : entry) }, gold: result.gold };
}

export function selectRefit({ fleet, yardId, ship, supplyDays }) {
  if (!localYardFleet(fleet, yardId).ships.some((entry) => entry.id === ship?.id)) return null;
  const config = configFromShip(ship);
  const days = supplyDays ?? config.days;
  return { config: { ...config, days }, refitId: ship.id, supplyDraft: { id: ship.id, days, startDays: days } };
}

export function trade({ side, fleet, refitId, yardId, quote, gold, markets, commodityId, units = 1 }) {
  const unchanged = { fleet, gold, markets };
  const ship = tradingShip(localYardFleet(fleet, yardId), refitId);
  if (!ship || !yardId || !quote) return { ...unchanged, status: "missing" };
  const hold = shipHold(ship);
  let result;
  if (side === "buy") {
    result = buyCargo({ manifest: hold.manifest, capacityKg: ship.capacityKg, cargoKg: ship.cargoKg, gold }, commodityId, units, yardId, { unitPrice: quote.buy, availableStock: quote.stock });
    if (!result) return { ...unchanged, status: "refused" };
  } else {
    const count = hold.manifest.filter((entry) => entry.commodityId === commodityId).reduce((sum, entry) => sum + entry.units, 0);
    if (!count) return { ...unchanged, status: "nothing" };
    result = sellCargo({ manifest: hold.manifest, gold }, commodityId, count, yardId, { unitPrice: quote.sell, memory: markets[yardId] ?? {} });
    if (!result) return { ...unchanged, status: "nothing" };
  }
  return {
    status: "traded", fleet: { ...fleet, ships: fleet.ships.map((entry) => entry.id === ship.id ? withHold(entry, result.hold) : entry) },
    gold: normaliseGold(result.gold), markets: { ...markets, [yardId]: withStock(markets[yardId], commodityId, side === "buy" ? -result.units : result.units) },
    shipId: ship.id, units: result.units, paid: result.paid, earned: result.earned,
  };
}

/** Sell the selected hull's unreserved goods by the same decisions as individual sales. */
export function sellAll({ fleet, refitId, yardId, gold, markets, missions = {} }) {
  const ship = tradingShip(localYardFleet(fleet, yardId), refitId);
  const unchanged = { ok: false, status: "missing", earned: 0, sold: [], skipped: [], fleet, markets, gold };
  if (!ship || !yardId) return unchanged;

  const mission = missionOf(missions, ship.id);
  const reserved = new Set(shipHold(mission).manifest.map((entry) => entry.commodityId));
  if (missionKindOf(mission) === "fishing") reserved.add(FISHING.commodityId);
  const ids = [...new Set(shipHold(ship).manifest.map((entry) => entry.commodityId))];
  let current = { fleet, markets, gold };
  const sold = [], skipped = [];
  for (const commodityId of ids) {
    const quote = marketBoardNow(yardId, current.markets[yardId]).find((row) => row.id === commodityId);
    if (reserved.has(commodityId) || !quote) {
      skipped.push(commodityId);
      continue;
    }
    const result = trade({ ...current, side: "sell", refitId: ship.id, yardId, commodityId, quote });
    if (result.status !== "traded") {
      skipped.push(commodityId);
      continue;
    }
    sold.push({ commodityId, units: result.units, earned: result.earned });
    current = { fleet: result.fleet, markets: result.markets, gold: result.gold };
  }
  return { ok: sold.length > 0, status: sold.length ? "traded" : "nothing", earned: sold.reduce((sum, item) => sum + item.earned, 0), sold, skipped, ...current, shipId: ship.id };
}

export function selectSailingCaptain({ fleet, yardId, pickedId = null, underWay = captainYardId(fleet) === null }) {
  const id = yardSailingCaptain(fleet, yardId, { underWay, pickedId });
  const canSail = Boolean(captainShip(fleet)) && (underWay || localYardFleet(fleet, yardId).ships.some((ship) => ship.id === id));
  return { id, underWay, canSail };
}

export function departure({ fleet, yardId, sailingId, underWay }) {
  const sailing = fleet.ships.find((ship) => ship.id === sailingId) ?? null;
  if (!sailing || (sailing.yardId ?? null) !== (yardId ?? null)) return { action: underWay ? "return" : "empty" };
  const departed = departYard(fleet, yardId, sailingId);
  return { action: "depart", fleet: departed.fleet ?? departed, helm: departed.departure?.captainId };
}

export function reconcileSaved({ fleet, position, freshlyBought, yards, helmId }) {
  return reconcileCaptainPosition(fleet, position, { freshlyBought, yards, helmId });
}

export function dropLost({ fleet, combat }) {
  const gone = lostHullIds(combat).filter((id) => fleet.ships.find((entry) => entry.id === id)?.yardId === null);
  if (!gone.length) return fleet;
  const next = withoutLostHulls(fleet, gone);
  return next.ships.length === fleet.ships.length ? fleet : next;
}

export function moorSaved({ fleet, missions }) {
  const captain = captainShip(fleet);
  if (!captain || missionOf(missions, captain.id)) return fleet;
  const yardId = captainYardId(fleet);
  return yardId ? moorSquadron(fleet, yardId, captain.id) : fleet;
}
