/**
 * S388-S391: the trade mission of a squadron.
 *
 * The player's request (verbatim): "poder asignar a un barco la mision de comercio con un dinero
 * asignado y que este barco compre mercancia por ese valor en un astillaro mio o neutral y lo venda
 * en otro y asi sucesivamente". Her decisions: the route may be fixed or free ("las dos opciones"),
 * and the mission never sells at a loss ("No, espera a que haya margen").
 *
 * A mission is a third kind of order, beside the destination and the pick-up round: it owns a
 * purse, it carries a load, and it knows which port it is sailing to. The rules are pure — the
 * sea screen moves the hulls and lays the cargo out on the holds — so what a mission does when a
 * squadron ties up can be measured without a canvas.
 *
 * It does not keep a second inventory (S114): the manifest is the hold's, and `cargoKg` is its
 * weight, exactly as the manual trade does.
 */

import { commodityById, shipyardById } from "../data/naval-data.js";
import {
  COMMERCE,
  buyCargo,
  holdOf,
  marketBoardNow,
  sellCargo,
  shipHold,
  withStock,
} from "./commerce.js";
import { neutralYards, playerYards, yardInPlay } from "./yards.js";

/** The tuning of the mission, in one declared place (S79: every design number is data). */
export const TRADE_MISSION = {
  /**
   * Seconds of game time the squadron stays moored while she trades (S393). The player asked to
   * see the merchant in port (verbatim): "cuando el mercante entra en el puerto a operar se ve al
   * mercante en el puerto, fondeado". A trade that resolved in the same frame she arrived would
   * never be seen.
   */
  dockSeconds: 6,
  /** The phases of a round (S389). */
  phase: { toBuy: "toBuy", toSell: "toSell", waiting: "waiting" },
  /**
   * The two ways a route USED to be chosen (S390), kept only to read an older save (S453).
   *
   * The player replaced them with a list of yards (verbatim): "en vez de tener dos opciones una
   * automatica y otra manual de donde comprar y donde vender, vamos a hacer que se pueda elegir una
   * lista de astilleros y que automaticamente en funcion de la ganancia elija automaticamente ir a
   * un sitio u otro". So `mode` is no longer a decision the model takes: `allowedYardsOf` reads it
   * and answers the list the mission really meant, and nothing else in this file consults it.
   */
  mode: { free: "free", fixed: "fixed" },
  /** Why a mission is holding instead of trading (S391). */
  reason: { noMargin: "no-margin", noRoute: "no-route" },
};

const PHASES = Object.values(TRADE_MISSION.phase);

const isYard = (id) => typeof id === "string" && Boolean(shipyardById(id));
const isGold = (value) => Number.isFinite(value) && value >= 0;

/**
 * S451: the yards a mission may work, read from either shape of the record (S453).
 *
 * The new shape is one flat list, and an EMPTY list means every tradeable yard — the free mode it
 * replaced. The old shape is `mode` plus a pair: a `fixed` mission is read as the list of its two
 * ports, which is exactly what it was, and a `free` one as the empty list. Nothing is rewritten and
 * nothing is migrated: the list is additive and the old fields are interpreted.
 *
 * Answers `null` when the record cannot be read as a list at all, so the caller can drop it whole
 * (S395). A listed yard that does not exist is not repaired into a shorter list: shrinking the list
 * would widen the mission's freedom, which is the opposite of what the player asked for.
 */
export function allowedYardsOf(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  if (Array.isArray(record.allowedYards)) {
    const list = [];
    for (const id of record.allowedYards) {
      if (!isYard(id)) return null;
      // The player ticking the same yard twice is a slip, not a second port.
      if (!list.includes(id)) list.push(id);
    }
    return list;
  }
  if (record.mode === TRADE_MISSION.mode.free) return [];
  if (record.mode === TRADE_MISSION.mode.fixed) {
    if (!isYard(record.buyYardId) || !isYard(record.sellYardId)) return null;
    return record.buyYardId === record.sellYardId ? [record.buyYardId] : [record.buyYardId, record.sellYardId];
  }
  return null;
}

/**
 * The yards a mission may trade at (S389): the player's own and the neutral ones, never an
 * enemy's. `world` is the sea, because who owns a yard is a fact about that map and not about
 * the catalogue.
 */
export function tradeableYardIds(yards, world = null) {
  const usable = (id) => isYard(id) && (world ? yardInPlay(world, id) : true);
  return [...playerYards(yards), ...neutralYards(yards)].filter(usable);
}

/** The live board of one yard, at her current stock (S119).
 *
 * The market key is the yard's own id, which is the convention the whole game uses (S113,
 * S135): a yard that lists her own market trades those shares, and a yard without a list of
 * her own trades her zone's. Passing the yard id means a new yard needs no rule of her own.
 */
function boardOf(yardId, markets) {
  if (!shipyardById(yardId)) return [];
  return marketBoardNow(yardId, markets?.[yardId] ?? {});
}

/**
 * The best pair of ports a mission can work right now (S390): the commodity, where to buy her
 * and where to sell her, and the margin per unit of the whole round trip.
 *
 * The margin is measured against the price each yard quotes at THIS moment, so a drained market
 * stops being a route by itself — which is the whole point of the market with memory (S119).
 * A pair that pays nothing is not a route: the mission would sail to lose money, and the player
 * chose never to sell at a loss (S391).
 *
 * S451/S452: the only input to the choice is the mission's list of yards. Every ordered pair of
 * marked ports is a candidate — a yard is not the "buy port" or the "sell port", it is a port this
 * mission may work, and the round decides which is which. The player said it in her own words
 * (verbatim): "y que pueda comprar y vender en cualquier estillero de esa lista".
 *
 * An EMPTY list is every tradeable yard: own and neutral, never an enemy's (S389). That is the free
 * mode the list replaced, and it is what a mission with no yards marked means.
 *
 * `buyYardId`/`sellYardId` are NOT read here. They are the round in force — what the mission is
 * doing right now — and they are cleared when a round ends, so they can never pin the choice.
 */
export function planTrade({ yards, markets, budget = 0, allowedYards = [], world = null } = {}) {
  const tradeable = tradeableYardIds(yards, world);
  // S451: a marked list narrows the sea; an empty one is the whole sea, as before.
  const pool = Array.isArray(allowedYards) && allowedYards.length > 0
    ? tradeable.filter((id) => allowedYards.includes(id))
    : tradeable;
  // S452: a voyage needs two different ports, so one usable yard has no route at all.
  if (pool.length < 2) return null;

  const boards = new Map();
  const board = (id) => {
    if (!boards.has(id)) boards.set(id, new Map(boardOf(id, markets).map((row) => [row.id, row])));
    return boards.get(id);
  };

  let best = null;
  for (const from of pool) {
    for (const to of pool) {
      if (from === to) continue;
      const here = board(from);
      const there = board(to);
      for (const [commodityId, origin] of here) {
        const destination = there.get(commodityId);
        if (!destination) continue;
        if (!(origin.buy > 0) || !(destination.sell > 0)) continue;
        // What one unit costs to buy and pays to sell, at the prices of this very moment.
        const margin = destination.sell - origin.buy;
        if (!(margin > 0)) continue;
        // A unit the purse cannot pay for is not a route this mission can work.
        if (origin.buy > budget) continue;
        if (!best || margin > best.margin) {
          best = { buyYardId: from, sellYardId: to, commodityId, margin, unitBuy: origin.buy, unitSell: destination.sell };
        }
      }
    }
  }
  return best;
}

/**
 * Give a squadron a mission (S388). The budget leaves the purse in the same step, so the gold
 * can never be spent twice, and a budget the purse cannot cover is refused whole: nothing is
 * taken and nothing is credited.
 */
export function startMission({ gold, budget, allowedYards, mode = null, buyYardId = null, sellYardId = null } = {}) {
  const purse = Number(gold);
  const wanted = Math.floor(Number(budget) || 0);
  if (!isGold(purse) || wanted <= 0 || wanted > purse) return null;
  // S453: the list is the decision, and the old pair is read into it, so a caller that still speaks
  // `mode` + ports keeps working. A `fixed` mission asked for without a readable pair is refused
  // instead of silently becoming "every yard": widening a mission is worse than not creating it.
  const list = Array.isArray(allowedYards)
    ? allowedYardsOf({ allowedYards })
    : allowedYardsOf({ mode: mode ?? TRADE_MISSION.mode.free, buyYardId, sellYardId });
  if (list === null) return null;
  return {
    gold: purse - wanted,
    mission: {
      // S451: the player's list IS the mission's decision, stored whole and in her order.
      allowedYards: list,
      // S453: `mode` is no longer a decision, only the word an older build understands. It is DERIVED
      // from the list — a mission pinned to a set of ports was `fixed`, one free of any list was
      // `free` — so the record says the same thing to a reader of either shape.
      mode: list.length === 0 ? TRADE_MISSION.mode.free : TRADE_MISSION.mode.fixed,
      budget: wanted,
      phase: TRADE_MISSION.phase.toBuy,
      // The round's ports are chosen by `planTrade` and cleared when the round ends (S452).
      buyYardId: null,
      sellYardId: null,
      commodityId: null,
      manifest: [],
      cargoKg: 0,
      cost: 0,
      earned: 0,
      waitingReason: null,
    },
  };
}

/** What a cancelled mission gives back to the purse (S388): the budget and what she earned. */
export function cancelMission(mission) {
  const budget = Number(mission?.budget);
  return { gold: isGold(budget) ? budget : 0 };
}

/**
 * Capacity to pass to buyAtYard, whose contract subtracts mission.cargoKg itself.
 * Only the captain's actual free room is offered; escort capacity remains unused pending S8b.
 * A hull's cargoKg includes generic cargo as well as the manifest (withHold's mass rule).
 */
export function missionPurchaseCapacityKg(ship, mission) {
  const missionKg = Math.max(0, Number(mission?.cargoKg) || 0);
  const unitKg = Number(commodityById(mission?.commodityId)?.kgPerUnit);
  const capacityKg = Number(ship?.capacityKg);
  if (!Number.isFinite(capacityKg) || capacityKg <= 0 || !Number.isFinite(unitKg) || unitKg <= 0) return missionKg;
  const carriedKg = Math.max(0, Number(ship?.cargoKg) || 0, shipHold(ship).cargoKg);
  const freeUnits = Math.floor(Math.max(0, capacityKg - carriedKg) / unitKg);
  return missionKg + freeUnits * unitKg;
}

/** Apply only the mission's manifest delta, leaving every other unit aboard. */
export function mergeMissionHold(hold, previous, next) {
  const before = holdOf(previous?.manifest);
  const after = holdOf(next?.manifest);
  const changes = new Map();
  for (const entry of before.manifest) changes.set(entry.commodityId, (changes.get(entry.commodityId) ?? 0) - entry.units);
  for (const entry of after.manifest) changes.set(entry.commodityId, (changes.get(entry.commodityId) ?? 0) + entry.units);
  const manifest = holdOf(hold?.manifest).manifest.map((entry) => {
    const change = changes.get(entry.commodityId) ?? 0;
    if (change >= 0) return entry;
    const removed = Math.min(entry.units, -change);
    changes.set(entry.commodityId, change + removed);
    return { ...entry, units: entry.units - removed };
  });
  for (const [commodityId, units] of changes) {
    if (units <= 0) continue;
    const index = manifest.findIndex((entry) => entry.commodityId === commodityId);
    if (index < 0) manifest.push({ commodityId, units });
    else manifest[index] = { ...manifest[index], units: manifest[index].units + units };
  }
  return holdOf(manifest);
}

/**
 * The units a mission can buy at one yard: what the purse pays for, what the offered capacity
 * takes, and what the yard actually has (S119: a yard does not sell what she lacks).
 */
function unitsAffordable({ mission, yardId, markets, capacityKg }) {
  const board = boardOf(yardId, markets).find((row) => row.id === mission.commodityId);
  if (!board || !(board.buy > 0)) return { board, units: 0 };
  const stock = Math.floor(board.stock);
  if (stock <= 0) return { board, units: 0 };
  const byPurse = Math.floor(mission.budget / board.buy);
  const freeKg = Math.max(0, (Number(capacityKg) || 0) - (Number(mission.cargoKg) || 0));
  const bySpace = Math.floor(freeKg / board.kgPerUnit);
  return { board, units: Math.max(0, Math.min(byPurse, bySpace, stock)) };
}

/**
 * Buy the load at the yard the mission is at (S389). Refused whole when the mission is not at
 * the port of her phase, when the squadron cannot carry it, or when the yard has nothing: a
 * refused purchase pays nothing and loads nothing.
 *
 * `capacityKg` is the caller's offered capacity, including the mission cargo already aboard;
 * the sea currently offers only the captain's free room (S8a).
 *
 * S424: the yard is that many units poorer for having sold them, and the answer carries the
 * moved market memory beside the mission. The memory belongs to the SEA — it travels in the game
 * save with `markets` — never to the mission record, so it is answered and not stored: an
 * operation whose memory is not persisted is an operation that moved nothing.
 */
export function buyAtYard({ mission, yardId, markets, capacityKg } = {}) {
  if (!mission || mission.phase !== TRADE_MISSION.phase.toBuy) return null;
  if (!mission.commodityId || mission.buyYardId !== yardId) return null;
  const { board, units } = unitsAffordable({ mission, yardId, markets, capacityKg });
  if (!board || units <= 0) return null;
  const bought = buyCargo(
    { manifest: mission.manifest, capacityKg, cargoKg: mission.cargoKg, gold: mission.budget },
    mission.commodityId,
    units,
    yardId,
    { unitPrice: board.buy, availableStock: board.stock },
  );
  if (!bought) return null;
  return {
    units: bought.units,
    paid: bought.paid,
    // S424: buying drains the port, exactly as the shipyard's manual trade does.
    memory: withStock(markets?.[yardId] ?? {}, mission.commodityId, -bought.units),
    mission: {
      ...mission,
      budget: bought.gold,
      manifest: bought.hold.manifest,
      cargoKg: bought.hold.cargoKg,
      // What this load cost, kept apart from the budget: the margin of the sale is measured
      // against it, and it is not the same number as what is left in the purse.
      cost: bought.paid,
      phase: TRADE_MISSION.phase.toSell,
      waitingReason: null,
    },
  };
}

/**
 * Sell the load at the yard the mission is at (S389, S391). The mission never sells at a loss:
 * when the sale would not pay more than the load cost, she stays moored and waits for the
 * market to come back (S119), and the caller is told so instead of being handed a loss.
 *
 * Selling empties the holds and starts the next round: the purse keeps what the sale paid, the
 * books keep the gain, and the mission goes back to looking for a load.
 *
 * S424: the yard is that many units richer for having bought them, and the answer carries the
 * moved market memory, again for the sea to persist. `sellCargo` walks the stock up unit by unit
 * only to quote each unit's price; this walk is the one the memory keeps, applied once.
 */
export function sellAtYard({ mission, yardId, markets, returnToPurse = COMMERCE.returnToPurse } = {}) {
  // S414: the switch is a 1/0 like every other one of the settings screen (S88), so the rule reads
  // it as a truth value and a caller may pass either.
  const toPurseOn = Boolean(returnToPurse);
  if (!mission || mission.phase !== TRADE_MISSION.phase.toSell) return null;
  if (mission.sellYardId !== yardId) return null;
  const held = holdOf(mission.manifest);
  const load = held.manifest.find((entry) => entry.commodityId === mission.commodityId) ?? null;
  if (!load || load.units <= 0) return null;

  const sold = sellCargo(
    { manifest: mission.manifest, gold: mission.budget },
    mission.commodityId,
    load.units,
    yardId,
    { memory: markets?.[yardId] ?? {} },
  );
  if (!sold) return null;

  const cost = Number(mission.cost) || 0;
  if (!(sold.earned > cost)) {
    // Not a bad trade, a bad moment: she holds the cargo and the market recovers (S391). Nothing
    // was bought from her, so the memory she answers is the one she was handed.
    return {
      sold: false,
      earned: 0,
      toPurse: 0,
      memory: markets?.[yardId] ?? {},
      mission: { ...mission, phase: TRADE_MISSION.phase.waiting, waitingReason: TRADE_MISSION.reason.noMargin },
    };
  }
  // S414: the margin of this sale. With the switch on it leaves for the common purse and the mission
  // keeps her budget whole, so cancelling still returns the budget and the same money is never paid
  // twice. With it off the mission keeps it, exactly as before this rule.
  const margin = sold.earned - cost;
  // S433: what the mission SPENT to buy comes back to her budget, and only what she EARNED leaves.
  //
  // Buying takes the load out of `mission.budget`; that money is capital, not profit, and S414 says in
  // the player's own words that "el presupuesto de la misión no cambia y sigue siendo cancelable
  // entero". Measured before this rule: a mission with 20000 bought a load, sold it with the common
  // purse switch on, and came out with 288; the next round spent that and left 0, after which
  // `planTrade` answers no route at all because a unit costs more than she can pay. The voyage ended
  // not because the sea had no trade left, but because the mission had lost money she had earned.
  //
  // So the budget is restored to what it was before the purchase, and the margin — the profit — is
  // what goes to the common purse. Cancelling still returns the budget whole, and the same gold is
  // never paid twice because the profit never entered the budget in the first place.
  const capital = Math.max(0, Number(mission.budget) || 0) + cost;
  return {
    sold: true,
    earned: sold.earned,
    toPurse: toPurseOn ? margin : 0,
    // S424: selling fills the port, exactly as the shipyard's manual trade does.
    memory: withStock(markets?.[yardId] ?? {}, mission.commodityId, sold.units),
    mission: {
      ...mission,
      budget: toPurseOn ? capital : sold.gold,
      earned: toPurseOn ? 0 : (Number(mission.earned) || 0) + margin,
      manifest: sold.hold.manifest,
      cargoKg: sold.hold.cargoKg,
      cost: 0,
      phase: TRADE_MISSION.phase.toBuy,
      waitingReason: null,
      // S451/S452: the round is over, so the ports of the round go with it. The mission is not
      // pinned to a direction: the next port is chosen inside the list, by what pays.
      buyYardId: null,
      sellYardId: null,
      commodityId: null,
    },
  };
}

/**
 * A saved mission, repaired (S395). A record that cannot be trusted is no mission at all, so a
 * broken one is dropped whole instead of being half-restored into a purse that never existed.
 */
export function normaliseMission(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  // S453: the list is the decision, so a record that carries neither a readable list nor a readable
  // old `mode` is not a mission. A record that carries the new field needs no `mode` at all.
  const allowedYards = allowedYardsOf(record);
  if (allowedYards === null) return null;
  if (!isGold(record.budget) || record.budget <= 0) return null;
  if (!PHASES.includes(record.phase)) return null;
  const buyYardId = record.buyYardId === null || record.buyYardId === undefined ? null : record.buyYardId;
  const sellYardId = record.sellYardId === null || record.sellYardId === undefined ? null : record.sellYardId;
  if (buyYardId !== null && !isYard(buyYardId)) return null;
  if (sellYardId !== null && !isYard(sellYardId)) return null;
  const hold = holdOf(Array.isArray(record.manifest) ? record.manifest : []);
  return {
    // S451: one flat list of yards. It is answered for every record, old or new, so the model never
    // has to ask which shape it was handed.
    allowedYards,
    // S453: `mode` is a save-compatibility field and nothing more: it is DERIVED from the list, so an
    // old record keeps reading as it did and a new one still answers a reader that only knows the old
    // word. No rule in this file consults it — the list is the whole decision.
    mode: allowedYards.length === 0 ? TRADE_MISSION.mode.free : TRADE_MISSION.mode.fixed,
    budget: record.budget,
    phase: record.phase,
    buyYardId,
    sellYardId,
    commodityId: typeof record.commodityId === "string" ? record.commodityId : null,
    manifest: hold.manifest,
    cargoKg: hold.cargoKg,
    cost: isGold(record.cost) ? record.cost : 0,
    earned: Number.isFinite(record.earned) ? record.earned : 0,
    waitingReason: typeof record.waitingReason === "string" ? record.waitingReason : null,
  };
}

/** The yard a mission sails to next (S389), or null when she has no route in force. */
export function missionDestination(mission) {
  if (!mission) return null;
  // S449: a mission waiting for a route is not under way, so she has nowhere to be sent.
  //
  // The player reported it (verbatim): "he dado una mision a un barco, la ha hecho una vez, ida y
  // vuelta, pero se ha quedado dando vueltas al astillero de origen sin seguir el ciclo". The loop
  // parks her as `waiting` when no route pays, but nothing read that phase back: she kept her pair,
  // so she skipped the re-planning block; she was not `toBuy` or `toSell`, so no trading branch
  // took her; and the sailing branch asked this function where to go, which answered the BUY port —
  // the yard she had just left. She sailed there, could not buy, and set off again. The circle.
  if (mission.phase === TRADE_MISSION.phase.waiting) return null;
  const yardId = mission.phase === TRADE_MISSION.phase.toSell ? mission.sellYardId : mission.buyYardId;
  return isYard(yardId) ? yardId : null;
}
