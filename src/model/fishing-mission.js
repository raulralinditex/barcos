/**
 * S445-S446: la misión de pesca, un bucle como el de comercio.
 *
 * The player's request (verbatim): "igualmente pasa con la pesca y la tecla p cuando se le da a la
 * tecla p a una capitana que pueda entrar en el bajio, se crea una mision de pesca, igual que la de
 * comercio, pero recoge pesca y la lleva al astillero propio o neutral mas cercano donde la pueda
 * vender, la vende y vuelve a pescar".
 *
 * So the mission is the SAME shape as a trade mission and a different trade:
 *
 *   ground → fish until the hold is full (or the trip's cap) → the nearest own or neutral yard that
 *   BUYS the catch → sell → back to the ground.
 *
 * Two rules are deliberately not re-implemented here:
 *
 * 1. **Who buys the catch** is `tradeableYardIds` and `tradedHere` (S442, `commerce.js`): the ports
 *    that may be traded with at all, filtered by the one question a fishmonger asks. A second list
 *    of "ports that buy fish" would be a second answer to a question the game already answers.
 * 2. **What she catches** is `fishing.js` (S437-S439): the ground's richness, the draft, the hold.
 *    This module only says WHERE she is going and WHEN the trip turns the page.
 *
 * Pure and UI-free: the sea decides when to call it, exactly as it does with `trade-mission.js`.
 */

import { SHIPYARDS, shipyardById } from "../data/naval-data.js";
import { holdOf, sellCargo, tradedHere, withStock } from "./commerce.js";
import { FISHING } from "./fishing.js";
import { tradeableYardIds } from "./trade-mission.js";

/** The tuning of the mission, in one declared place (S79: every design number is data). */
export const FISHING_MISSION = {
  /** What kind of mission this record is (S447: one captain, one mission, of either kind). */
  kind: "fishing",
  /**
   * The phases of a round (S446), in the order she sails them.
   *
   * `toGround` is both the beginning and the end of the loop: selling turns the page back to it, so
   * the mission never has a "done" state — a voyage that ends is a voyage the player cancels.
   */
  phase: { toGround: "toGround", fishing: "fishing", toSell: "toSell" },
  /**
   * How many units of the catch a trip carries before she turns for port (S446: "pescar hasta llenar
   * (o hasta un tope)").
   *
   * The hold is the real ceiling — `computeBudget` decides it (S438) — and this is the smaller of the
   * two on purpose: a small hull fills her hold before the cap, a big one turns for port at the cap
   * instead of spending an afternoon filling a hold the market would then pay less for (S119).
   */
  capUnits: 8,
};

const PHASES = Object.values(FISHING_MISSION.phase);

/** A point of the sea, or null: a caladero that is not a place is not a caladero. */
const pointOf = (value) => {
  const x = Number(value?.x);
  const y = Number(value?.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null;
};

/** A whole, non-negative count. */
const whole = (value) => Math.max(0, Math.floor(Number(value) || 0));

/** A yard that may take the catch: one of the catalogue's, or null for "not chosen yet". */
const isYard = (id) => typeof id === "string" && Boolean(shipyardById(id));

/**
 * Give a captain a fishing mission (S445).
 *
 * `sellYardId` is normally null: the buyer is chosen by the MODEL once the hold is full
 * (`nearestFishingBuyer`), because the player's whole ask is that she decides nothing. A caller that
 * names one — a test, a future order — gets it as long as it is a real yard.
 *
 * A ground that is not a point, or a cap that is not a count, answers null instead of a mission the
 * sea would then have to repair: a mission is an order, and an order nobody can sail is not one.
 */
export function startFishingMission({ ground, sellYardId = null, capUnits = FISHING_MISSION.capUnits } = {}) {
  const place = pointOf(ground);
  if (!place) return null;
  if (sellYardId !== null && sellYardId !== undefined && !isYard(sellYardId)) return null;
  const cap = Math.floor(Number(capUnits));
  return {
    kind: FISHING_MISSION.kind,
    phase: FISHING_MISSION.phase.toGround,
    ground: place,
    sellYardId: sellYardId ?? null,
    capUnits: Number.isFinite(cap) && cap > 0 ? cap : FISHING_MISSION.capUnits,
    caughtUnits: 0,
    seconds: 0,
    progress: 0,
    earned: 0,
  };
}

/**
 * Whether the trip has fished enough to turn for port (S446): the hold is full, or the cap is
 * reached. A mission that is not fishing yet has not fished enough.
 */
export function fishingMissionNeedsSell(mission, { holdFull = false } = {}) {
  const cap = Math.max(1, Math.floor(Number(mission?.capUnits) || FISHING_MISSION.capUnits));
  return Boolean(holdFull) || whole(mission?.caughtUnits) >= cap;
}

/**
 * The nearest own or neutral yard that BUYS the catch (S446, S442).
 *
 * "Nearest" is measured from the point the caller hands over — the hull's own place — because a
 * mission is sailed from where she is and not from the map's middle. The candidates are
 * `tradeableYardIds`, the game's own answer to "who may I trade with" (S389), filtered by
 * `tradedHere` for the one good she carries: a yard that does not list fish is not a fishmonger,
 * however close she is.
 *
 * `shipyards` is where the ports of THIS sea stand (S348/S405): the authored table is the fallback,
 * exactly as it is for a trade order.
 */
export function nearestFishingBuyer({ yards, point, world = null, shipyards = null } = {}) {
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const places = Array.isArray(shipyards) && shipyards.length > 0 ? shipyards : SHIPYARDS;
  const buyers = new Set(
    tradeableYardIds(yards, world).filter((yardId) => tradedHere(yardId, FISHING.commodityId)),
  );
  if (buyers.size === 0) return null;
  let best = null;
  let bestDistance = Infinity;
  for (const yard of places) {
    if (!buyers.has(yard?.id)) continue;
    const yardX = Number(yard.x);
    const yardY = Number(yard.y);
    if (!Number.isFinite(yardX) || !Number.isFinite(yardY)) continue;
    const distance = Math.hypot(yardX - x, yardY - y);
    if (distance < bestDistance) {
      best = yard.id;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Sell the trip's catch at the yard of her phase (S446).
 *
 * The answer is the game's own sale (`sellCargo`, S119/S125): the port pays the price its stock
 * earns, unit by unit, so a big landing pays less per basket. The memory that moved travels back for
 * the sea to persist, exactly as a trade mission's does (S424) — an operation whose memory is not
 * persisted is an operation that moved nothing.
 *
 * Selling turns the page: she goes back to the ground with the holds empty and the trip's books
 * keeping what it earned. A yard that is not her buyer, a phase that is not the selling one, a port
 * that does not trade fish, or an empty hold answers null and nothing is applied.
 */
export function sellFishingMission({ mission, yardId, markets, hold } = {}) {
  if (!mission || mission.phase !== FISHING_MISSION.phase.toSell) return null;
  if (typeof yardId !== "string" || !mission.sellYardId || mission.sellYardId !== yardId) return null;
  if (!isYard(yardId) || !tradedHere(yardId, FISHING.commodityId)) return null;
  const clean = holdOf(hold?.manifest ?? []);
  const line = clean.manifest.find((entry) => entry.commodityId === FISHING.commodityId) ?? null;
  if (!line || line.units <= 0) return null;
  const sold = sellCargo(
    { manifest: clean.manifest, gold: 0 },
    FISHING.commodityId,
    line.units,
    yardId,
    { memory: markets?.[yardId] ?? {} },
  );
  if (!sold) return null;
  return {
    units: sold.units,
    earned: sold.earned,
    hold: sold.hold,
    memory: withStock(markets?.[yardId] ?? {}, FISHING.commodityId, sold.units),
    mission: {
      ...mission,
      phase: FISHING_MISSION.phase.toGround,
      caughtUnits: 0,
      seconds: 0,
      progress: 0,
      earned: (Number(mission.earned) || 0) + sold.earned,
    },
  };
}

/** Back to the ground (S446): the net, the clock and the count start again; the books do not. */
export function fishingMissionToGround(mission) {
  if (!mission || typeof mission !== "object") return null;
  return { ...mission, phase: FISHING_MISSION.phase.toGround, caughtUnits: 0, seconds: 0, progress: 0 };
}

/**
 * What a cancelled fishing mission gives back to the purse (S446): nothing.
 *
 * A trade mission owns a purse (S388); a fishing mission owns a NET. What she has aboard is cargo,
 * and cargo is the captain's (S114) — it stays in her hold and the player sells it, or does not.
 * Answering zero is the honest answer and it keeps the sea's cancel path one rule for both kinds.
 */
export function cancelFishingMission(mission) {
  return { gold: 0 };
}

/**
 * A saved fishing mission, repaired (S395's rule for this kind). A record that cannot be trusted is
 * no mission at all: it is dropped whole instead of being half-restored into a voyage nobody gave.
 */
export function normaliseFishingMission(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
  if (record.kind !== FISHING_MISSION.kind) return null;
  if (!PHASES.includes(record.phase)) return null;
  const ground = pointOf(record.ground);
  if (!ground) return null;
  const sellYardId = record.sellYardId === null || record.sellYardId === undefined ? null : record.sellYardId;
  if (sellYardId !== null && !isYard(sellYardId)) return null;
  const cap = Math.floor(Number(record.capUnits));
  if (!Number.isFinite(cap) || cap <= 0) return null;
  const progress = Number(record.progress);
  return {
    kind: FISHING_MISSION.kind,
    phase: record.phase,
    ground,
    sellYardId,
    capUnits: cap,
    caughtUnits: whole(record.caughtUnits),
    seconds: Math.max(0, Number(record.seconds) || 0),
    progress: Number.isFinite(progress) && progress > 0 && progress < 1 ? progress : 0,
    earned: Number.isFinite(Number(record.earned)) ? Number(record.earned) : 0,
  };
}

/**
 * What the panels say about a fishing mission (S446): the phase, the ground, the buyer, what she has
 * aboard and what the trip has earned. Ids, not names: a yard's name is the player's (S133-B).
 */
export function fishingMissionHud(mission) {
  const clean = normaliseFishingMission(mission);
  if (!clean) return { visible: false };
  return {
    visible: true,
    phase: clean.phase,
    ground: clean.ground,
    yardId: clean.sellYardId,
    caughtUnits: clean.caughtUnits,
    capUnits: clean.capUnits,
    earned: clean.earned,
    seconds: clean.seconds,
    progress: clean.progress,
  };
}
