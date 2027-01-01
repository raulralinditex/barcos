/** Pure port decisions. The sea adapter applies returned changes and performs all I/O. */
import { supplySeconds } from "./game-time.js";
import { isDryRefugeArrival, moorableSquadrons } from "./mission-mooring.js";
import { fleetUpkeep, moorSquadron } from "./fleet.js";
import { burnReserves, wagesFor } from "./supply.js";
import { quayFor, yardEnterable } from "./yards.js";
import { recallOrder } from "./orders.js";

/** The edge is assigned before mooring; the adapter handles watcher separately. */
export function arrivalEdge(inPort, wasInPort) {
  return { arrived: inPort && !wasInPort, wasInPort: inPort };
}

/** Call after mooring: that operation may have written and replaced live fleet state. */
export function arrivalOutcome({ arrived, crossed, yards, gameOver, playerCombat, activeYardId }) {
  if (crossed && quayFor(yards, crossed.id) === null) return { kind: "closed", yardId: crossed.id };
  if (!arrived || gameOver || !playerCombat) return { kind: "none" };
  if (!yardEnterable(yards, activeYardId)) return { kind: "closed", yardId: activeYardId };
  return { kind: "enter" };
}

/** Entry decisions precede the adapter's banner or save and navigation. */
export function shipyardEntry(world, yard, yards) {
  if (!world || !yard) return "none";
  return yardEnterable(yards, yard.id) ? "enter" : "closed";
}

/** The adapter assigns reserves before calculating wages, then shows the warning before recall. */
export function burnVoyage(watcher, reserves, dt) {
  return watcher ? null : burnReserves(reserves, dt);
}

export function voyageWages(daysSpent, captainId, fleet, gold) {
  const owed = wagesFor(daysSpent, captainId, fleetUpkeep(fleet));
  return { owed, gold: owed > 0 ? Math.max(0, gold - owed) : gold };
}

export function helmDry(dried, captainId, escorts) {
  const helmIds = new Set([captainId, ...escorts.map((escort) => escort.id)]);
  return dried.some((id) => helmIds.has(id));
}

/** Compute the recall only when the sea has a world. */
export function recallToOwnYard(world, yards, activeOrder) {
  if (!world) return null;
  return recallOrder(yards, { x: world.ship.x, y: world.ship.y }, activeOrder, world);
}

/** Build eligible lines once, before the adapter starts mooring individual captains. */
export function mooringLines({ helmId, hull, escorts, order, squadrons, missions, yard, yards, reserves }) {
  const refugeArrival = isDryRefugeArrival({ order, yard, yards, hullIds: [helmId, ...escorts.map((escort) => escort.id)], reserves });
  const lines = [
    { captainId: helmId, hull, escorts, order: refugeArrival ? null : order ?? null },
    ...squadrons.map((squadron) => ({
      captainId: squadron.id, hull: squadron.ship, escorts: squadron.escorts ?? [],
      order: squadron.order?.destination ?? null,
    })),
  ];
  return { refugeArrival, lines: moorableSquadrons(lines, missions) };
}

/** A single captain's decision, against the fleet resulting from the previous captain. */
export function moorLine(fleet, line, yard, yards, refugeArrival, helmId) {
  if (!yard || quayFor(yards, yard.id) === null) return { fleet: null, clearHelm: false };
  const next = moorSquadron(fleet, yard.id, line.captainId, line.escorts.map((escort) => escort.id));
  if (next.ships.every((ship, index) => ship === (fleet?.ships ?? [])[index])) return { fleet: null, clearHelm: false };
  return { fleet: next, clearHelm: refugeArrival && line.captainId === helmId };
}

/** A new reserve map, or null when no assignment is needed. */
export function refillDryHulls(fleet, reserves) {
  const full = {};
  for (const ship of fleet?.ships ?? []) {
    if (!ship || typeof ship.id !== "string") continue;
    if (!ship.yardId) continue;
    if (Number(reserves[ship.id]) > 0) continue;
    const days = Number(ship.days);
    if (!Number.isFinite(days) || days <= 0) continue;
    full[ship.id] = supplySeconds(days);
  }
  return Object.keys(full).length === 0 ? null : { ...reserves, ...full };
}
