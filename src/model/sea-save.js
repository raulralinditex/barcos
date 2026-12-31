/**
 * Pure sea persistence decisions; the adapter owns storage, write ordering and acknowledgement.
 *
 * prepareSave(live, stored, claims) returns { payload, fleet, settled }:
 * - live is the sea state plus fishingRecords (a Map); stored.game is the latest parsed game,
 *   and stored.fleet is an optional freshly read fleet sheet. claims contains removed and
 *   holdsChanged id arrays. If no fleet sheet is supplied, fleet is null: game and fleet
 *   writes read at different times and must not be combined into one storage transaction.
 * - payload is the game record; settled is the proposed purse/market baselines and world.
 *   The adapter applies it around the game write and restores the baselines if that write fails.
 * - fleet is the merged fleet, when requested. A successful fleet write alone spends claims.
 * No input is mutated. Values are not deep-cloned when the existing serializers share them.
 */
import { carryMarketMoves, normaliseMarkets, recoverMarkets } from "./commerce.js";
import { normaliseGold } from "./economy.js";
import { mergeSeaFleet, withLiveCondition } from "./fleet.js";
import { serializeMissions } from "./mission-store.js";
import { destinationOf } from "./orders.js";
import { carryPurse } from "./purse.js";
import { serialiseCombatant, serializeWorld } from "./world.js";

/** Parse the legacy ship before the adapter reads the fleet record. */
export function parseLegacyShip(json) {
  const legacy = JSON.parse(json ?? "null");
  return legacy && Number.isFinite(legacy.speedKn) ? legacy : null;
}

/** Parse a game record, rejecting corrupted records and normalising saved gold. */
export function parseSavedGame(json) {
  try {
    const game = JSON.parse(json);
    if (game && game.gold !== undefined) return { ...game, gold: normaliseGold(game.gold) };
  } catch {
    /* fall through */
  }
  return null;
}

/** Prepare the fleet separately, after the game write (or for a fleet-only write). */
export function prepareFleetSave(live, storedFleet, claims) {
  const fleet = withLiveCondition(live.fleet, [
    { id: live.runtimeShip?.id, combat: live.playerCombat },
    ...live.escorts.map((escort) => ({ id: escort.id, combat: escort.combat })),
    ...live.squadrons.flatMap((squadron) => [
      { id: squadron.id, combat: live.captainCombat.get(squadron.id) },
      ...(squadron.escorts ?? []).map((escort) => ({ id: escort.id, combat: escort.combat })),
    ]),
  ]);
  return mergeSeaFleet(storedFleet, fleet, claims);
}

/** Compute the figures and baselines without consuming them. */
export function settleSharedGameFigures(live, storedGame) {
  let gold = live.gold;
  let markets = live.markets;
  if (storedGame) {
    gold = carryPurse(live, normaliseGold(storedGame.gold)).gold;
    markets = carryMarketMoves(normaliseMarkets(storedGame.markets), markets, live.marketsSynced);
  }
  markets = recoverMarkets(markets, live.marketElapsedS);
  return { gold, goldSynced: gold, markets, marketsSynced: markets, marketElapsedS: 0 };
}

export function prepareSave(live, stored, claims = {}) {
  const figures = settleSharedGameFigures(live, stored.game);
  const world = {
    ...live.world,
    gold: live.goldEarned,
    order: {
      throttle: live.ui.throttle,
      turn: 0,
      ...(live.activeOrder ? { destination: destinationOf(live.activeOrder) } : {}),
    },
  };
  const payload = {
    gold: figures.gold,
    markets: figures.markets,
    missions: serializeMissions(live.missions),
    fishingByCaptain: Object.fromEntries(live.fishingRecords),
    supplyLeftS: Number(live.supplyByHull[live.runtimeShip?.id]) || 0,
    supplyByHull: { ...live.supplyByHull },
    victories: live.victories,
    fort: live.fortCombat
      ? {
          condition: { ...live.fortCombat.condition },
          crew: { ...live.fortCombat.crew },
          status: live.fortCombat.status,
          boughtGuns: Math.max(0, Math.floor(Number(live.fortCombat.boughtGuns) || 0)),
          occupation: live.fortCombat.occupation
            ? {
                condition: { ...live.fortCombat.occupation.condition },
                crew: { ...live.fortCombat.occupation.crew },
                initialCrew: live.fortCombat.occupation.initialCrew,
                crewDamagePool: live.fortCombat.occupation.crewDamagePool,
              }
            : undefined,
        }
      : undefined,
    combat: live.playerCombat
      ? {
          escorts: Object.fromEntries(
            live.escorts.filter((escort) => escort.combat)
              .map((escort) => [escort.id, serialiseCombatant(escort.combat)]),
          ),
          player: serialiseCombatant(live.playerCombat),
          squadrons: {
            escorts: Object.fromEntries(
              live.squadrons.flatMap((squadron) =>
                (squadron.escorts ?? []).filter((escort) => escort.combat)
                  .map((escort) => [escort.id, serialiseCombatant(escort.combat)]),
              ),
            ),
            ...Object.fromEntries(
              [...live.captainCombat.entries()].map(([id, combat]) => [id, serialiseCombatant(combat)]),
            ),
          },
        }
      : undefined,
    world: serializeWorld({
      ...world,
      combat: {
        captainId: live.runtimeShip?.id ?? null,
        captain: live.playerCombat,
        escorts: Object.fromEntries(live.escorts.map((escort) => [escort.id, escort.combat])),
        captains: Object.fromEntries(live.captainCombat.entries()),
        squadronEscorts: Object.fromEntries(
          live.squadrons.flatMap((squadron) =>
            (squadron.escorts ?? []).filter((escort) => escort.combat).map((escort) => [escort.id, escort.combat]),
          ),
        ),
      },
    }),
  };
  const fleet = Object.hasOwn(stored, "fleet") ? prepareFleetSave(live, stored.fleet, claims) : null;
  return { payload, fleet, settled: { ...figures, world } };
}
