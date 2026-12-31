/**
 * One captain's mission decision, after the sea has performed any autonomous departure.
 *
 * stepCaptainMission({ kind, mission, captain, hold, markets, world, position, yardId,
 *   fishing, atHelm, suspended }, dt) returns { mission, hold, markets, fishing,
 *   purseDelta, missionChanged, writeHold, navigation, events }. A replan followed by a
 * purchase also returns plannedMission, to write before markets and the bought mission.
 * effectOrder, when present, orders the named adapter effects (mission, navigation, banner);
 * absent effects are no-ops. Navigation is an intent (ground, yard, or trade-phase);
 * events describe banners, not DOM. The caller owns the
 * clock, net tick, order application, storage and fleet writes, and supplies fresh inputs
 * for each captain. dt is reserved for the caller's net tick; these phases have no clock.
 * resumeCaptainTrade({ mission, parkedOrder, position, world }) returns { order, reason }.
 * No input is mutated and crediting the returned delta must not move goldSynced.
 */
import { freeRoomKg, FISHING, unitMassKg } from "./fishing.js";
import { FISHING_MISSION, fishingMissionNeedsSell, fishingMissionToGround, nearestFishingBuyer, sellFishingMission } from "./fishing-mission.js";
import { TRADE_MISSION, buyAtYard, mergeMissionHold, missionDestination, missionPurchaseCapacityKg, planTrade, sellAtYard } from "./trade-mission.js";
import { resumeTrade, tradeOrder } from "./orders.js";

export function resumeCaptainTrade({ mission, parkedOrder, position, world } = {}) {
  if (!mission) return { order: null, reason: "no-mission" };
  const parked = parkedOrder ?? tradeOrder(missionDestination(mission), position, world);
  const order = resumeTrade(parked);
  return { order, reason: order ? null : "no-route" };
}

export function stepCaptainMission({ kind, mission, captain, hold, markets = {}, world, position, yardId, fishing, atHelm = false, suspended = false }, dt) {
  const result = { mission, hold, markets, fishing, purseDelta: 0, missionChanged: false, writeHold: false, navigation: null, events: [] };
  if (!mission || !position) return result;

  if (kind === "fishing") {
    const ground = mission.ground;
    if (mission.phase === FISHING_MISSION.phase.toGround) {
      const near = Math.hypot(position.x - ground.x, position.y - ground.y) <= Math.max(60, Number(ground.widthM) || 0);
      if (!near) result.navigation = { kind: "ground", ground };
      else {
        if (!fishing.active) result.fishing = { ...fishing, active: true };
        result.mission = { ...mission, phase: FISHING_MISSION.phase.fishing };
        result.missionChanged = true;
      }
      return result;
    }
    if (mission.phase === FISHING_MISSION.phase.fishing) {
      const caughtUnits = hold.manifest.find((entry) => entry.commodityId === FISHING.commodityId)?.units ?? 0;
      const full = freeRoomKg(captain ?? {}, hold) < unitMassKg();
      const trip = { ...mission, caughtUnits };
      result.mission = trip;
      result.missionChanged = true;
      if (!fishingMissionNeedsSell(trip, { holdFull: full })) return result;
      const buyer = nearestFishingBuyer({ yards: world?.yards, point: position, world, shipyards: world?.shipyards });
      if (!buyer) {
        result.effectOrder = ["banner", "mission"];
        if (atHelm) result.events.push({ kind: "fishing-no-buyer" });
        return result;
      }
      result.mission = { ...trip, phase: FISHING_MISSION.phase.toSell, sellYardId: buyer, caughtUnits };
      result.fishing = { ...fishing, active: false, progress: 0 };
      result.navigation = { kind: "yard", yardId: buyer };
      return result;
    }
    if (mission.phase === FISHING_MISSION.phase.toSell) {
      if (!yardId || yardId !== mission.sellYardId) {
        result.navigation = { kind: "yard", yardId: mission.sellYardId };
        return result;
      }
      const sale = sellFishingMission({ mission, yardId, markets, hold });
      result.missionChanged = true;
      if (!sale) {
        result.mission = { ...fishingMissionToGround(mission), sellYardId: null };
        return result;
      }
      result.markets = { ...markets, [yardId]: sale.memory };
      result.purseDelta = sale.earned;
      result.hold = sale.hold;
      result.writeHold = true;
      result.mission = sale.mission;
      result.events.push({ kind: "fishing-sold", units: sale.units, earned: sale.earned });
      result.navigation = { kind: "ground", ground: sale.mission.ground };
    }
    return result;
  }

  if (kind !== "trade" || suspended) return result;
  let current = mission;
  if (mission.waitingReason === TRADE_MISSION.reason.noRoute || !mission.buyYardId || !mission.sellYardId || !mission.commodityId) {
    const plan = planTrade({ yards: world.yards, markets, budget: mission.budget, allowedYards: mission.allowedYards, world });
    result.missionChanged = true;
    if (!plan) {
      result.mission = { ...mission, phase: TRADE_MISSION.phase.waiting, waitingReason: TRADE_MISSION.reason.noRoute };
      return result;
    }
    current = { ...mission, ...plan, phase: TRADE_MISSION.phase.toBuy, waitingReason: null };
    result.mission = current;
  }
  const target = missionDestination(current);
  const phase = current.phase;
  if (phase === TRADE_MISSION.phase.toBuy && yardId && yardId === current.buyYardId) {
    const bought = buyAtYard({ mission: current, yardId, markets, capacityKg: missionPurchaseCapacityKg(captain, current) });
    if (bought) {
      if (current !== mission) result.plannedMission = current;
      result.markets = { ...markets, [yardId]: bought.memory };
      result.mission = bought.mission;
      result.missionChanged = true;
      result.hold = mergeMissionHold(hold, current, bought.mission);
      result.writeHold = true;
      if (atHelm) result.navigation = { kind: "trade-reset", yardId: bought.mission.sellYardId };
      return result;
    }
  }
  const retrySale = phase === TRADE_MISSION.phase.waiting && current.waitingReason === TRADE_MISSION.reason.noMargin;
  if ((phase === TRADE_MISSION.phase.toSell || retrySale) && yardId && yardId === current.sellYardId) {
    const sold = sellAtYard({ mission: retrySale ? { ...current, phase: TRADE_MISSION.phase.toSell } : current, yardId, markets });
    if (sold) {
      result.effectOrder = ["navigation", "banner"];
      result.markets = { ...markets, [yardId]: sold.memory };
      result.mission = sold.mission;
      result.missionChanged = true;
      result.hold = mergeMissionHold(hold, current, sold.mission);
      result.writeHold = true;
      if (sold.toPurse > 0) result.purseDelta = sold.toPurse;
      if (atHelm) result.navigation = { kind: "trade-reset", yardId: sold.mission.buyYardId ?? target ?? null };
      if (sold.sold) result.events.push({ kind: "trade-sold", earned: sold.earned });
      else if (!retrySale) result.events.push({ kind: "trade-waiting" });
      return result;
    }
  }
  const destination = missionDestination(current);
  if (destination) result.navigation = { kind: "trade-phase", yardId: destination };
  return result;
}
