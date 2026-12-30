/**
 * Orders model: what a squadron does besides holding the helm (S155-F/G).
 *
 * The player asked for two things once a captain is selected (verbatim): "clicando 2 veces
 * sobre un sitio moverla a ese sitio", and "una tecla para que se mueva automaticamente
 * llendo hacia las bolas amarillas a recoger los doblones". Both are the same machinery: an
 * order names a point of the sea, and the squadron sails to it with her own speed, her own
 * inertia, her own turning circle and the wind of the day.
 *
 * Pure and UI-free: it says which helm to hold and how much sail to carry. The sea screen is
 * the only thing that moves a hull.
 */

import { SHIPYARDS } from "../data/naval-data.js";
import { nearestOwnYard } from "./yards.js";


export const ORDER = {
  /** Sail to a point and stop being under orders on arrival. */
  destination: "destination",
  /** Chase the nearest golden buoy until the sea has none left. */
  pickUp: "pickUp",
  /**
   * Sail to the yard a trade mission is working (S389).
   *
   * The player chose a mission that sails for real (verbatim): "A: navega de verdad en el mar",
   * and that is attacked like any other squadron ("combate real con enemigos"). So this is not a
   * timer: it is a destination with a yard's id on it, and everything the sea already does to a
   * destination — the wind, the inertia, the enemies that bear — happens to it unchanged.
   */
  trade: "trade",
};

/**
 * How close a hull has to be to count as arrived, in metres. The world already pays a
 * treasure within `WORLD.pickupRadiusM`, so a destination is the same radius: an order the
 * player gave on a buoy is collected by the same rule that pays it.
 *
 * S264: the number lives HERE and not in `world.js`, because the world imports this file to sail
 * a squadron nobody steers. Reading `WORLD` from the top of this module made the two wait for each
 * other and every test died on "Cannot access WORLD before initialization". The two numbers agree
 * by being the same 60 m, which `test/orders.test.js` pins against the world.
 */
export const ARRIVAL_RADIUS_M = 60;

const isPoint = (point) => Number.isFinite(point?.x) && Number.isFinite(point?.y);

/** The compass bearing from `from` to `to`, in the sea's convention (0 east, clockwise). */
export function bearingTo(from, to) {
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/**
 * An order to sail to a point. A point that is not a point is not an order: a double click
 * on nothing must leave the squadron exactly as she was.
 */
export function destinationOrder(point, from) {
  if (!isPoint(point)) return null;
  const origin = isPoint(from) ? from : { x: 0, y: 0 };
  return {
    kind: ORDER.destination,
    x: point.x,
    y: point.y,
    distanceM: Math.hypot(point.x - origin.x, point.y - origin.y),
    arrived: false,
  };
}

/**
 * The order that sends a dry squadron back to the nearest shipyard of her own (S302).
 *
 * A hull that runs out of supply is not stopped today: she sails on with nothing aboard. The
 * player asked for the consequence (verbatim): "cuando un barco se queda sin suministro, se va al
 * astillero propio mas cercano". The answer is a plain destination order aimed at that yard's
 * anchor, with the yard's id on it so the screen can name her.
 *
 * `current` is the order already in force. A squadron already sailing to a yard of hers is not
 * reordered on every frame (S302-F), so this answers null when there is nothing to change. No yard
 * of hers is no order at all: the sea keeps the plain warning it always had.
 */
export function recallOrder(yards, from, current = null, world = null) {
  if (!isPoint(from)) return null;
  const positions = yardsOf(world);
  const yardId = nearestOwnYard(yards, from, positions);
  if (!yardId) return null;
  const yard = positions.find((entry) => entry?.id === yardId);
  if (!yard) return null;
  // Already sailing there: the same yard, or a destination that IS her anchor (a player's own
  // double click on the quay builds the second one). Nothing to change, so nothing comes back.
  if (current && current.kind === ORDER.destination) {
    const sameYard = current.yardId === yardId;
    const sameSpot = Math.hypot(Number(current.x) - yard.x, Number(current.y) - yard.y) < 1;
    if (sameYard || sameSpot) return null;
  }
  return { ...destinationOrder({ x: yard.x, y: yard.y }, from), yardId };
}

/**
 * Whether an encounter is something the pick-up key works (S377).
 *
 * A golden buoy and a sunk hull are the same thing to the world: both are paid by sailing over them
 * (S128). The order used to take only treasures, so a sea with three wrecks and no buoy answered
 * "no golden buoy left". The player asked for the wreck to count too (verbatim): "cuando le das a la
 * tecla G ademas de buscar tesoros, busca pecios hundidos".
 *
 * An enemy is not salvage: sailing into her is a fight, not a pick-up.
 */
export function isSalvage(encounter) {
  return Boolean(encounter) && (encounter.type === "treasure" || encounter.type === "wreck");
}

/**
 * An order to work the salvage, aimed at the nearest piece of it: a golden buoy or a wreck. Both are
 * paid by sailing over them, which the world already does for any hull of the squadron (S128).
 *
 * `remaining` is how many buoys this round set out for (S158). The sea tops its treasures
 * back up to the zone's quota on every tick, so "no golden buoy left" never comes true and
 * an order that waited for it became an endless loop of sail-collect-sail. The round ends
 * when the buoys it named are collected.
 */
export function pickUpOrder(from, encounters) {
  if (!isPoint(from) || !Array.isArray(encounters)) return null;
  let best = null;
  let bestDistance = Infinity;
  // S181: the round names the buoys it set out for. Counting how many are in the water made
  // the order endless, because the sea tops its quota back up on every tick: the count went
  // down by one and the sea put one back. The ids are the round; what the sea seeds later is
  // another round, started by the player.
  const ids = [];
  for (const encounter of encounters) {
    if (!isSalvage(encounter) || !isPoint(encounter)) continue;
    if (Number.isFinite(encounter.id)) ids.push(encounter.id);
    const distance = Math.hypot(encounter.x - from.x, encounter.y - from.y);
    if (distance < bestDistance) {
      best = encounter;
      bestDistance = distance;
    }
  }
  if (!best) return null;
  return {
    kind: ORDER.pickUp,
    targetId: best.id,
    x: best.x,
    y: best.y,
    distanceM: bestDistance,
    arrived: false,
    remaining: ids.length,
    ids,
  };
}

/**
 * The helm and the sail one tick of an order asks for.
 *
 * The turn is proportional to the angle left to close, normalised to the rudder's own range,
 * so a hull a few degrees off her course makes a small correction instead of swinging the
 * helm hard over. A destination is sailed at full sail; a pick-up too, because the point of
 * the order is to save the player the trip, not to cruise.
 *
 * An order that is not an order, or a hull with no position, yields a straight helm and no
 * sail: the caller keeps the wheel it already had instead of being handed a random one.
 */
export function steerTowards(ship, order) {
  if (!isPoint(ship) || !isPoint(order)) return { turn: 0, throttle: 0 };
  const heading = Number.isFinite(ship.heading) ? ship.heading : 0;
  const wanted = bearingTo(ship, order);
  let delta = (wanted - heading) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  // A full helm only for a quarter turn or more; inside that it is proportional.
  const turn = Math.max(-1, Math.min(1, delta / (Math.PI / 4)));
  return { turn, throttle: 1 };
}

/**
 * The yards of one sea, resolved without importing `world.js` (S405).
 *
 * `world.js` imports THIS module to sail a squadron nobody steers, so reaching for `shipyardsOf`
 * here would close a cycle and every test would die on an uninitialised binding. The rule is the
 * same one, kept in one line: a sea that carries her own placed yards answers with them, and a sea
 * with none answers the authored table. `garrison.js` resolves the zone of a yard the same way and
 * for the same reason.
 */
function yardsOf(world) {
  const placed = world?.shipyards;
  return Array.isArray(placed) && placed.length === SHIPYARDS.length ? placed : SHIPYARDS;
}

/**
 * An order to sail to a yard on the business of a trade mission (S389).
 *
 * The mark is the yard's own anchor, and the id travels with it so the screen can name the port
 * she is making for and the mission can tell "arrived" from "still at sea". A yard that is not
 * in the catalogue is not a destination: a mission that names one is a mission with no route.
 *
 * S405: the anchor is the yard's place on THIS sea, not her row in the authored table. The player
 * reported (verbatim): "la mision de comercio no funciona, no llega a ningun puerto, cuando elige
 * ella marca un punto en el mar y cuando llega ahi permanece sin moverse". The sea places her yards
 * on the beaches of her own map (`withPlacedYards`), so resolving the order against `SHIPYARDS` sent
 * the merchant to a point of open water: she arrived, `currentShipyard` found no quay there, nothing
 * was bought, the phase never advanced and she sat still. The order and the arrival test have to
 * resolve the same yard, and the yard is the one the sea sails.
 *
 * A caller with no world keeps the authored table, which is exactly what `shipyardsOf` answers for
 * a sea with none: the fallback is the model's, not a second rule invented here.
 */
export function tradeOrder(yardId, from, world = null) {
  const yard = yardsOf(world).find((entry) => entry?.id === yardId) ?? null;
  if (!yard) return null;
  // S435: the order carries the yard's own mooring radius, so "arrived" and "tied up" are the same
  // distance. Without it a merchant stopped in the band between the two radii and never traded.
  const radiusM = Number.isFinite(Number(yard.mooringM)) && Number(yard.mooringM) > 0
    ? Number(yard.mooringM)
    : ARRIVAL_RADIUS_M;
  return {
    ...destinationOrder({ x: yard.x, y: yard.y }, from),
    kind: ORDER.trade,
    yardId: yard.id,
    radiusM,
  };
}

/**
 * Whether the squadron has tied up at the yard her trade order names (S393).
 *
 * S435: the arrival radius is the YARD's mooring radius, not the generic one.
 *
 * The player reported it (verbatim): "los barcos mios todavia se encayan en la costa, las misiones de
 * comercio terminan con un barco encayado en la playa sin continuar con su mision". Measured: a yard's
 * `mooringM` is 160 and `ARRIVAL_RADIUS_M` is 60, so there is a BAND of a hundred metres where the
 * yard already treats her as tied up (`currentShipyard` answers the yard) but her order does not
 * count as arrived. A merchant that reached that band stopped, could not buy or sell because the
 * mission's own step asks the yard and the phase never advanced, and sat there for ever — the
 * beached, stuck merchant the player is looking at.
 *
 * Using the yard's own radius makes the two agree by construction: if the port says she is in, the
 * order says she arrived. `order.radiusM` carries it from `tradeOrder`, which is where the yard is
 * resolved, so the test and the order always name the same yard AND the same distance.
 */
export function arrivalAtYard(ship, order) {
  if (!order || order.kind !== ORDER.trade || !isPoint(ship)) return false;
  const radius = Number.isFinite(Number(order.radiusM)) && Number(order.radiusM) > 0
    ? Number(order.radiusM)
    : ARRIVAL_RADIUS_M;
  return Math.hypot(Number(order.x) - ship.x, Number(order.y) - ship.y) <= radius;
}

/**
 * Whether a trade order is over. It ends where a destination ends — inside the arrival radius —
 * and never on a phase: the mission decides what happens once she is tied up (S393).
 */
export function tradeOrderDone(ship, order) {
  if (!order || order.kind !== ORDER.trade) return false;
  return arrivalAtYard(ship, order);
}

/**
 * Whether taking the wheel SUSPENDS this order instead of cancelling it (S396).
 *
 * The player asked for both halves (verbatim): "con la tecla C o el raton, puedo coger el control
 * de la capitana y operar con ella, luego con otra tecla vuelve a comerciar". Steering by hand has
 * always ended whatever order was live — that is what makes the wheel the wheel — but a merchant
 * who loses her trip the moment the player touches the helm cannot be handed back to her business.
 *
 * So a trade order survives the hand: it is parked, and the key that returns the command resumes
 * it. Every other order keeps the old rule and is cleared.
 */
export function suspendsOnHelm(order, mission) {
  if (!order || order.kind !== ORDER.trade) return false;
  return Boolean(mission) && typeof mission === "object";
}

/**
 * The order the command key puts back (S396): the trade order that was parked when the player took
 * the wheel, rebuilt from what her record kept. Anything else answers null, so the key does
 * nothing on a squadron that is not trading.
 */
export function resumeTrade(order) {
  if (!order || order.kind !== ORDER.trade) return null;
  return destinationOf(order);
}

/**
 * Whether the order is over. A destination ends when the hull is inside the arrival radius;
 * a pick-up ends when the round has no buoy left to chase, which `orderProgress` decides.
 *
 * A pick-up must never answer `true` here for reaching her buoy (S158): reaching it is the
 * point of the trip, not the end of it. The bug the player reported was exactly that, and it
 * left her stopped on the buoy she had just collected.
 *
 * `cancelled` is the player taking the wheel: steering by hand ends whatever order was live,
 * which is the rule the double click was announced with.
 */
export function orderDone(ship, order, { cancelled = false } = {}) {
  if (!order || typeof order !== "object") return false;
  if (cancelled) return true;
  // S392: a trade order ends where a destination ends, and only there.
  if (order.kind === ORDER.trade) return tradeOrderDone(ship, order);
  if (order.kind !== ORDER.destination) return false;
  if (!isPoint(ship)) return false;
  return Math.hypot(ship.x - order.x, ship.y - order.y) <= ARRIVAL_RADIUS_M;
}

/**
 * The next tick of a pick-up order: keep the buoy being chased while she is still afloat,
 * move to the nearest one when she is gone, and end the round when the buoys it set out for
 * are all collected (S158).
 *
 * This is what makes the order a loop instead of one trip, without making it a life
 * sentence: the captain collects, the next buoy becomes the mark without the player touching
 * anything, and the round ends when her list is empty instead of when the sea stops seeding.
 */
export function orderProgress(ship, order, encounters) {
  if (!order || order.kind !== ORDER.pickUp) return order ?? null;
  const list = Array.isArray(encounters) ? encounters : [];
  const current = list.find((encounter) => isSalvage(encounter) && encounter.id === order.targetId);
  // S181: the round is the list of ids it named. A buoy is owed while it is still in the
  // water, whether or not it is the one being chased right now — the sea keeps seeding new
  // ones, and those are not this round's business.
  const named = Array.isArray(order.ids) ? order.ids : null;
  const stillAfloat = named
    ? named.filter((id) => list.some((entry) => isSalvage(entry) && entry.id === id))
    : null;
  const remaining = named
    ? stillAfloat.length
    : (Number.isFinite(order.remaining) ? Math.max(0, order.remaining) : null);
  if (current) return { ...order, x: current.x, y: current.y, remaining };
  // The buoy this tick was aimed at is gone: she was collected, or she drifted out of the
  // sea. S181: `remaining` is already the count of the round's named buoys still afloat, so
  // it needs no second subtraction here — doing it twice ended a three-buoy round after two
  // and left one named buoy uncollected.
  const left = remaining;
  if (left === 0) return null;
  // The next mark is the nearest buoy this round named, never one the sea seeded afterwards.
  const candidates = named
    ? list.filter((entry) => isSalvage(entry) && named.includes(entry.id) && isPoint(entry))
    : list;
  const next = pickUpOrder(ship, candidates);
  if (!next) return null;
  return {
    ...next,
    // A round keeps the ids it started with: picking the next mark must not re-name the round.
    ids: named ?? next.ids,
    remaining: named ? Math.min(left, next.remaining) : (left === null ? next.remaining : Math.min(left, next.remaining)),
  };
}

/** The wheel is the player's again: no order is live. */
export function clearOrder() {
  return null;
}

/**
 * The distance an order still has to sail, for the banner and the mark. Zero when there is
 * no order, so a caller can print it without a second check.
 */
export function orderDistance(ship, order) {
  if (!isPoint(ship) || !isPoint(order)) return 0;
  return Math.hypot(order.x - ship.x, order.y - ship.y);
}

/* ---------------------------------------------------------------- S264: a squadron's own trip */

/**
 * The helm and the sail a squadron keeps when nobody is steering her (S264).
 *
 * The player reported it (verbatim): "cuando tenemos dos capitanas a una con una velocidad o un
 * destino, y cambiamos a otra capitana, la primera se para, si cambiamos a otra capinata la
 * primera tiene que seguir como si no hubiera perdido el foco durante un tiempo digamos 10
 * segundo o similar, estos 10 segundos configurables".
 *
 * Three answers, in the order the player chose them:
 *
 *   - a DESTINATION outlives the helm (S264-B). She sails it to the end, and the grace does not
 *     touch it: a trip is an order, not a favour. This is why the point travels in the squadron's
 *     record instead of being thrown away when the helm changes hands.
 *   - a bare SPEED is a GRACE (S264-C). She keeps it while `graceLeftS` is above zero and comes to
 *     rest when it runs out, which is what makes a handover feel like a handover instead of a stop.
 *   - a squadron with neither is simply hove to, as she always was.
 *
 * `graceLeftS` of zero is the rule switched off (S265-C): she stops at once.
 */
export function sailFor(ship, order, { graceLeftS = 0 } = {}) {
  const grace = Number(graceLeftS);
  const destination = order?.destination;
  if (isPoint(ship) && isPoint(destination)) return steerTowards(ship, destination);
  const throttle = Number(order?.throttle);
  const turn = Number(order?.turn);
  return {
    throttle: Number.isFinite(grace) && grace > 0 && Number.isFinite(throttle) ? throttle : 0,
    turn: Number.isFinite(turn) ? turn : 0,
  };
}

/**
 * The destination a live order carries, in the shape a squadron's record keeps (S264-A).
 *
 * A pick-up round keeps the ids it set out for, because that list IS the round (S181): without
 * it the parked captain would work the buoys forever, since the sea tops her quota back up on
 * every tick. A broken order yields nothing, so parking her is parking a squadron with no trip.
 */
export function destinationOf(order) {
  if (!isPoint(order)) return null;
  const kind = order.kind === ORDER.pickUp ? ORDER.pickUp : order.kind === ORDER.destination ? ORDER.destination : order.kind === ORDER.trade ? ORDER.trade : null;
  if (!kind) return null;
  const ids = Array.isArray(order.ids) ? order.ids.filter((id) => Number.isFinite(id)) : [];
  return {
    kind,
    x: order.x,
    y: order.y,
    ...(kind === ORDER.trade && typeof order.yardId === "string" ? { yardId: order.yardId } : {}),
    ...(kind === ORDER.trade && Number.isFinite(order.radiusM) && order.radiusM > 0 ? { radiusM: order.radiusM } : {}),
    ...(Number.isFinite(order.targetId) ? { targetId: order.targetId } : {}),
    ...(ids.length > 0 ? { ids } : {}),
  };
}

/** Whether the parked squadron has reached the point of her trip (S264-B). */
export function reachedDestination(ship, destination) {
  if (!isPoint(ship) || !isPoint(destination)) return false;
  return Math.hypot(destination.x - ship.x, destination.y - ship.y) <= ARRIVAL_RADIUS_M;
}
