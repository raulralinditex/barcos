/**
 * Sea screen: real-time sailing over the zone world.
 *
 * All rules live in ../model/world.js; this file only renders the world, reads the
 * keyboard and autosaves. Spanish labels (S10), English identifiers (S10).
 */

import { HULLS, SHIPYARDS, ammoById, hullById, pieceById, shipyardById } from "../data/naval-data.js";
import { createAppTranslator } from "../i18n/index.js";
import { localisedAmmo, localisedHull, localisedZone } from "../i18n/terms.js";
import { compassPoint, windAt, windForecast } from "../model/wind.js";
import { waveSwell, waveTileAngle } from "../model/waves.js";
import {
  LAYOUT_KEY,
  SEA_PANELS,
  clampPanel,
  foldPanel,
  hidePanel,
  isPanelHidden,
  layoutFromRecord,
  withPanelAt,
} from "../model/sea-panels.js";
import { separateHullsInWorld } from "../model/collision.js";
import {
  fireCaptainBroadside,
  fireDeckVolleys,
  fireEscortBroadside,
  fireFortAtSquadrons,
  fireOccupiersAtCaptain,
  handOverCommand as handOverCommandModel,
  resolveDefeatedEnemies as resolveDefeatedEnemiesModel,
  resolveYardHit,
  stepHostileSails,
  tickFortCombat,
} from "../model/sea-combat.js";
import { berthsOf } from "../model/quay.js";
import {
  COMBAT,
  aiStep,
  applyDamage,
  bearingTo,
  createEnemyCombatant,
  createPlayerCombatant,
  refreshStatus,
  damageDealt,
  fireBroadside,
  AMMO_SWITCH,
  ammoKeyAmmoId,
  markEngaged,
  openingBonus,
  rangeCircleM,
  describeAmmo,
  loadedShare,
  maneuverFactor,
  setBroadsideAmmo,
  setFleetAmmo,
  readyDamage,
  sideCapacity,
  sideForBearing,
  speedFactor,
  tickCombatant,
  wreckPrize,
} from "../model/combat.js";
import {
  captainAtHelm,
  watcherStand,
  captainShip,
  captainYardId,
  departYard,
  firingLinesFor,
  deserializeFleet,
  fleetUpkeep,
  mergeSeaFleet,
  moorSquadron,
  reconcileCaptainPosition,
  removeShip,
  withLiveCondition,
  commandSailingWith,
  shipsAtYard,
  shipsAvailableAtYard,
  serializeFleet,
  setCaptain,
  squadrons as fleetSquadrons,
  withShipCondition,
} from "../model/fleet.js";
import {
  REPAIR,
  damagedFleetShips,
  needsRepair,
  repairCost,
  repairFleetShip,
  repairShip,
} from "../model/repair.js";
import { ARRIVAL_NOTICE_KEY } from "../model/arrival-notice.js";
import { normaliseGold } from "../model/economy.js";
import { carryPurse, creditPurse } from "../model/purse.js";
import { awardHold, bindGameTime, carryMarketMoves, normaliseMarkets, recoverMarkets, shipHold, withHold } from "../model/commerce.js";
import { MISSION_KEY, missionKeyPlan, missionKindOf, missionOf, missionsForNextVoyage, normaliseMissions, serializeMissions, withMission } from "../model/mission-store.js";
import {
  FISHING_MISSION,
  fishingMissionNeedsSell,
  fishingMissionToGround,
  nearestFishingBuyer,
  normaliseFishingMission,
  sellFishingMission,
} from "../model/fishing-mission.js";
import { missionHud } from "../model/mission-hud.js";
import { moorableSquadrons } from "../model/mission-mooring.js";
import {
  TRADE_MISSION,
  buyAtYard,
  missionDestination,
  planTrade,
  sellAtYard,
} from "../model/trade-mission.js";
import { ownWreck } from "../model/sinking.js";
import { lostHullIds as combatLostIds, createLossRegister, derivesStatusAtBoot, purseAfterLoss, seaMayTakeHull, withoutLostHulls } from "../model/loss.js";
import { isOutOfAmmo } from "../model/rearm.js";
import { bootSettings } from "../model/settings-storage.js";
import { bootCatalogue } from "../model/catalogue-storage.js";
import { AUTOFIRE, enemyFiresAtYard } from "../model/settings.js";
import { DANGER, dangerValue } from "../model/danger.js";
import { GAME_TIME, supplySeconds } from "../model/game-time.js";
import { voyageClock } from "../model/voyage-clock.js";
import { buildReserves, burnReserves, squadronSupply, wagesFor } from "../model/supply.js";
import {
  closestTarget,
  escortFire,
  firingLine,
  nextCommandShip,
  pruneAllies,
  squadronStatus,
} from "../model/squadron.js";
import {
  ESCORT,
  FORMATIONS,
  createEscort,
  formationById,
  formationExtents,
  nextFormation,
  lineWithPrize,
} from "../model/formation.js";
import { createSeaState } from "./sea-state.js";
import { fmtInt, fmtOne, fmtTwo as fmtUpkeep } from "./format.js";
// S437-S440: la pesca. The shoal is a caladero, and the sea has to show it and let the captain work
// it. The rule is the model's (`canFish`, `fishStep`); this file only paints it and reads the key.
import {
  FISHING,
  FISHING_REFUSAL,
  canFish,
  fishStep,
  fishableGrounds,
  fishingHud,
  freeRoomKg,
  normaliseFishing,
  unitMassKg,
  yieldPerSecond,
} from "../model/fishing.js";
import { createTerrain } from "../model/terrain.js";
import { ammoGuidance } from "../model/ammo-guidance.js";
import { strandedHull } from "../model/depth-rule.js";
import { drawTerrain } from "./sea-terrain.js";
import { siegeWarning } from "../model/yard-siege.js";
import { fortShotDamage } from "../model/fort-shot-damage.js";
import { TIME_SCALES, hasEnemyInGunshot, hullBarShare, shipDrawSize, throttleOnTap, timeScaleOnEngage } from "../model/sea-hud.js";
import { flagColours, flagFor, yardFlagFor } from "../model/flag.js";
import { nationOfYard, foundingOwnersOf } from "../model/yard-nation.js";
import { yardOwnerColour, yardWaterRingColour } from "../model/yard-colour.js";
import { normaliseCountry } from "../model/country.js";
import { dangerLabel } from "../model/duel-panel.js";
import { restoredCombat } from "../model/sea-combat-record.js";
import { effectFrame, hullFrame } from "../model/visual-atlas.js";
import { createDuelPanel } from "./duel-panel-view.js";
import { applyVisualIcon, drawVisualFrame, preloadVisualAssets, visualImage, visualPattern } from "./visual-assets.js";
import {
  canAssaultFort,
  createFortCombatant,
  damageFort,
  damageOccupiedFort,
  fortBoardable,
  fortFire,
  fortGarrisonShare,
  fortHeldByEnemy,
  fortIsTarget,
  fortOccupierCondition,
  fortShowsBar,
  occupierFire,
  occupyFort,
  portClosed,
  recoveredFrom,
} from "../model/fort.js";
import {
  conquerYard,
  fortOf,
  loseYard,
  mapWon,
  ownerOf,
  playerYards,
  withFort,
  yardAttackable,
  yardDefendsItself,
  yardEnterable,
  quayFor,
  yardPortClosed,
} from "../model/yards.js";
import { shipTurnFactor } from "../model/turning.js";
import { parseYardNames, yardDisplayName } from "../model/shipyard-names.js";
import { createTrail, stepTrail, trailWidthPx } from "../model/damage-trail.js";
import { normaliseAutoFire, targetForSide } from "../model/autofire.js";
import { priceWithPurse } from "../model/repair.js";
import { runGuarded } from "../model/guarded-step.js";
import { captureableShip, withPrize } from "../model/sale.js";
import {
  WORLD,
  afloatSquadrons,
  advanceRng,
  clampToSafeZone,
  insideSafeZone,
  nearestSquadron,
  safeZoneRadiusM,
  spreadRng,
  withActiveSquadron,
  withAfloatSquadrons,
  ZONE_BANDS,
  createWorld,
  deserializeWorld,
  hullSpec,
  markDefeated,
  nearestShipyard,
  recordVictory,
  serializeWorld,
  updateWorld,
  zoneAtRadius,
  zoneById,
  currentShipyard,
  shipyardsOf,
  withFloatingTreasures,
  withPlacedYards,
  shipyardIn,
} from "../model/world.js";
import { STEER, ZOOM, cameraFor, clampCamera, dragCamera, isDrag, isFollowingCaptain, steerDestination, zoomCamera } from "../model/sea-camera.js";
import { modeOf } from "../model/modes/index.js";
import { nextConquestSea } from "../model/conquest-next.js";
import { yardInPlay } from "../model/yards.js";
import { nextLevelPlan } from "../model/modes/conquest.js";
// S262: how much water is still dirty, so the banner of the last yard tells the truth.
import { sailCensus, sailsAfloat } from "../model/modes/conquest.js";
import { FOG, fogEnabled, fogMask, isDiscovered, isVisible, normaliseDiscovered, visibilityRule } from "../model/fog.js";
import { toughnessForLevel, victoriesForLevel } from "../model/levels.js";
import { canBoard, deckFire } from "../model/boarding.js";
import {
  ORDER,
  clearOrder,
  destinationOrder,
  orderDistance,
  orderDone,
  orderProgress,
  pickUpOrder,
  steerTowards,
  destinationOf,
  recallOrder,
  resumeTrade,
  suspendsOnHelm,
  tradeOrder,
} from "../model/orders.js";

const SHIP_KEY = "barcos:current-ship:v1";
const FLEET_KEY = "barcos:fleet:v1";
const GAME_KEY = "barcos:game:v1";
const COUNTRY_KEY = "barcos:country:v1";
/**
 * The game the player picked for the voyage about to be born (S172).
 *
 * Two authorities, one per moment: a sea already saved is played in the mode her own record
 * names, and this key only decides the mode of a sea that does not exist yet. Without it, a
 * new voyage plays the shipped mode, which is what it always did.
 */
const MODE_KEY = "barcos:mode:v1";
/**
 * S261-C: a fresh conquest was asked for from the victory screen.
 *
 * The shipyard owns the erase, so the sea only leaves the request here; the shipyard reads it
 * once, opens her own restart dialog with the mode already picked, and removes it.
 */
const ERASE_REQUEST_KEY = "barcos:erase-request:v1";

/**
 * The country the player selected in the shipyard: it is the colours of every hull of
 * the fleet and of every yard. Read once when the sea opens, because the country can only
 * change in the shipyard; unreadable storage means the default country.
 */
const playerCountry = (() => {
  try {
    return normaliseCountry(localStorage.getItem(COUNTRY_KEY));
  } catch {
    return normaliseCountry(null);
  }
})();

const PX_PER_M = 0.4; // camera scale: 1 px on screen = 2.5 m of sea
// S430: how far the wheel may take it. The model owns the rule (ZOOM in sea-camera.js) and this
// reads it rather than keeping a second copy of the numbers, which is how the first attempt ended up
// with a floor above the shipped scale.
const ZOOM_MIN = Math.min(ZOOM.min, PX_PER_M);
const ZOOM_MAX = Math.max(ZOOM.max, PX_PER_M);
const MINIMAP_RADIUS = 85;

/**
 * Where the sea screen is looking (S166).
 *
 * `null` means "follow the captain", which is the default and the only state a reload needs:
 * the player looks at her ship. A point means the player clicked the chart and is looking at
 * that piece of sea while her hull keeps sailing wherever it was.
 */

/** The point the sea is drawn around right now. */
/**
 * Where the sea is looking and how close (S430).
 *
 * The camera point is the same one S166 and S378 already shared; the scale is what the mouse wheel
 * changes. Both travel together because every drawing and every hit test needs both, and a view that
 * answered one without the other is how a zoom ends up applied to the picture but not to the click.
 */
function viewCenter() {
  const point = cameraFor({ ship: state.world?.ship, camera: state.camera });
  return { ...point, scale: viewScale() };
}

/** The camera scale, clamped, defaulting to the shipped one. */
function viewScale() {
  const raw = Number(state.zoomScale);
  if (!Number.isFinite(raw) || raw <= 0) return PX_PER_M;
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, raw));
}

const ZONE_PAINT = {
  costera: { deep: "#2e6f8e", shallow: "#3d87a8", ring: "rgba(255,255,255,0.16)" },
  abierto: { deep: "#1b4a70", shallow: "#245d86", ring: "rgba(255,255,255,0.12)" },
  abismo: { deep: "#131f36", shallow: "#1c2a4a", ring: "rgba(200,180,255,0.10)" },
};

const $ = (selector) => document.querySelector(selector);

const els = {
  canvas: $("#sea-canvas"),
  minimap: $("#minimap"),
  windCanvas: $("#wind-canvas"),
  windNow: $("#wind-now"),
  name: $("#hud-ship-name"),
  gold: $("#hud-gold"),
  voyageDays: $("#voyage-days"),
  voyageUpkeep: $("#voyage-upkeep"),
  voyageGoldDays: $("#voyage-gold-days"),
  voyageWorst: $("#voyage-worst"),
  voyageDry: $("#voyage-dry"),
  zone: $("#hud-zone"),
  level: $("#hud-level"),
  levelRow: $("#hud-level-row"),
  // S266: the census of the conquest, shown only by a mode that has a victory of her own.
  censusRow: $("#hud-census-row"),
  census: $("#hud-census"),
  throttle: $("#hud-throttle"),
  speed: $("#hud-speed"),
  heading: $("#hud-heading"),
  hull: $("#hud-hull"),
  rigging: $("#hud-rigging"),
  crew: $("#hud-crew"),
  rounds: $("#hud-rounds"),
  ammo: $("#hud-ammo"),
  oarsRow: $("#hud-oars-row"),
  oars: $("#hud-oars"),
  // S409: the name of the yard under the pointer.
  yardLabel: $("#yard-label"),
  // S408: the trade mission of the captain under the helm, in the ship panel.
  missionRow: $("#hud-mission-row"),
  mission: $("#hud-mission"),
  // S440: the fishing line. It is built by `ensureFishingRow` instead of living in the markup, so a
  // panel the player already has never grows a row that says nothing: the row exists exactly when
  // there is a fishing to report (the same rule the oars and the census follow).
  fishingRow: $("#hud-fishing-row"),
  fishing: $("#hud-fishing"),
  banner: $("#banner"),
  duelPanel: $("#duel-panel"),
  duelRoster: $("#duel-roster"),
  duelOurs: $("#duel-ours"),
  duelTheirs: $("#duel-theirs"),
  timeBadge: $("#time-badge"),
  formationBadge: $("#formation-badge"),
  portPanel: $("#port-panel"),
  portCost: $("#port-cost"),
  portFleet: $("#port-fleet"),
  gameoverOverlay: $("#gameover-overlay"),
  gameoverTitle: $("#gameover-title"),
  gameoverGold: $("#gameover-gold"),
  gameoverBack: $("#gameover-back"),
  victoryOverlay: $("#victory-overlay"),
  victoryTitle: $("#victory-title"),
  victoryBody: $("#victory-body"),
  victoryBack: $("#victory-back"),
  victoryAgain: $("#victory-again"),
};

/* ---------------------------------------------------------------- i18n (S11-S13) */

/** The sea has no selector: it inherits the language chosen in the shipyard (S13). */
const translator = createAppTranslator(
  typeof localStorage === "undefined" ? null : localStorage,
  typeof navigator === "undefined" ? undefined : navigator.language,
);
const t = translator.t;

/** Decorative icon assignments; labels remain the accessible, translated names. */
const HUD_VISUAL_ICONS = [
  ['[data-i18n="sea.gold"]', "doubloons"],
  ['[data-i18n="sea.zone"]', "compass"],
  ['[data-i18n="sea.level"]', "anchor"],
  ['[data-i18n="sea.sail"]', "rigging"],
  ['[data-i18n="sea.oars"]', "rigging"],
  ['[data-i18n="sea.speed"]', "wind"],
  ['[data-i18n="sea.heading"]', "compass"],
  ['[data-i18n="sea.hull"]', "hull"],
  ['[data-i18n="sea.rigging"]', "rigging"],
  ['[data-i18n="sea.crew"]', "crew"],
  ['[data-i18n="sea.rounds"]', "cannonball"],
  ['[data-i18n="sea.ammo"]', "guns"],
  ['[data-i18n="sea.voyage.supplies"]', "supplies"],
  ['[data-i18n="sea.voyage.worst"]', "hull"],
  ['[data-i18n="sea.voyage.dry"]', "alert"],
  ['[data-i18n="sea.voyage.upkeep"]', "doubloons"],
  ['[data-i18n="sea.voyage.purse"]', "doubloons"],
  ['[data-i18n="sea.port.repair"]', "anchor"],
  [".duel-side-ours .duel-side-title", "crew"],
  [".duel-side-theirs .duel-side-title", "alert"],
  [".wind-title", "wind"],
];

/** Translate the static sea markup (HUD labels, help line) once on boot. */
function applyStaticTranslations() {
  document.documentElement.lang = translator.language;
  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.textContent = t(node.dataset.i18n);
  }
  for (const node of document.querySelectorAll("[data-i18n-html]")) {
    node.innerHTML = t(node.dataset.i18nHtml);
  }
  // S239: icons are decorative accents inside existing labels; the translated text stays the
  // accessible name and the original controls, hit areas and layout remain the same.
  for (const [selector, icon] of HUD_VISUAL_ICONS) {
    for (const node of document.querySelectorAll(selector)) applyVisualIcon(node, icon);
  }
}

/* ---------------------------------------------------------------- boot state */

function loadFleet() {
  try {
    // The single-ship key is the save written before fleets existed: adopt it.
    const legacy = JSON.parse(localStorage.getItem(SHIP_KEY) ?? "null");
    const legacyShip = legacy && Number.isFinite(legacy.speedKn) ? legacy : null;
    const fleet = deserializeFleet(localStorage.getItem(FLEET_KEY), legacyShip);
    return { fleet, legacyShip };
  } catch {
    return { fleet: { ships: [], captainId: null }, legacyShip: null };
  }
}

function loadSavedGame() {
  try {
    const game = JSON.parse(localStorage.getItem(GAME_KEY));
    // A corrupted or hand-edited save must not sail with a debt (S32).
    if (game && game.gold !== undefined) return { ...game, gold: normaliseGold(game.gold) };
  } catch {
    /* fall through */
  }
  return null;
}

const loaded = loadFleet();
const { legacyShip } = loaded;

/**
 * S191: the sea's live state, in one object (see ./sea-state.js).
 *
 * Every section reads and writes it through `state`, so a section can be moved out of this
 * file by handing it the object instead of 30 loose module bindings.
 */
const state = createSeaState({
  fleet: loaded.fleet,
  runtimeShip: captainShip(loaded.fleet),
});

/**
 * The yard whose siege was already announced (S233), or null.
 *
 * A boot-owned field, like `yards` and `activeYardId`: it is attached here instead of in
 * `createSeaState` because it only means something once a sea is sailing. A warning fires once
 * per siege — the enemy firing at one of the player's yards is said out loud the first time a shot
 * lands on her, and not again until that assault ends or she changes hands. It lives in the state
 * and never in a module global, so two voyages can never share it.
 */
state.announcedSiege = null;

/** The provision days the shipyard sheet gives one hull (S132). */
function shipDays(shipId) {
  return (state.fleet?.ships ?? []).find((ship) => ship.id === shipId)?.days ?? 0;
}

/**
 * What the voyage owns of the fleet sheet (S151).
 *
 * `lostHullIds` are the hulls this voyage took out of the fleet, and `seaHoldsChanged`
 * are the hulls whose hold the sea itself loaded (a prize taken aboard, S115) or emptied
 * (a hull kept as a wreck, S116). Both are the exceptions the merge is allowed to write;
 * everything else about a hull belongs to the yard. Neither set is ever inferred from a
 * diff, so the sea cannot claim a hold it did not touch.
 *
 * A lost hull is written to the stored sheet by the very next autosave, and that write SPENDS the
 * register (S402): a register that grew forever turned one deletion into a permanent one, and a
 * hull the page still held in memory came back only to be deleted again by a loss long past. A
 * claimed hold is consumed the same way — once the sheet agrees with the sea, the claim has done
 * its job, and keeping it would let the sea overwrite a purchase made afterwards.
 *
 * A loss belongs to the squadron that suffered it (S400): `loseHull` only registers a hull that
 * actually sailed, so the sheet's moored hulls of another captain are never deleted by our write.
 */
const lostHullIds = createLossRegister();
const seaHoldsChanged = new Set();

/**
 * The mode the player chose for a new voyage, or `undefined` so `createWorld` keeps her
 * default (S172). Unreadable storage is no choice, never a broken game.
 */
function readChosenMode() {
  try {
    const stored = localStorage.getItem(MODE_KEY);
    return typeof stored === "string" && stored !== "" ? stored : undefined;
  } catch {
    return undefined;
  }
}

/** The `barcos:game:v1` record as it stands, or null when it cannot be read (S180). */
function readGameRecord() {
  try {
    return JSON.parse(localStorage.getItem(GAME_KEY) ?? "null");
  } catch {
    return null;
  }
}

/* ---------------------------------------------------------------- persistence */

/** Write the fleet back after it changed (a lost escort, a repair). */
function saveFleetState() {
  writeFleetSave();
}

/**
 * The only place the sea writes the fleet sheet (S151).
 *
 * The page's `state.fleet` is a copy taken when the sea opened, and writing it whole erased
 * whatever the yard bought afterwards: the player watched her hold empty itself and the
 * port's stock return to rest without selling a barrel. So the sheet is read fresh and
 * merged: the voyage contributes only what it observed or did, and every other field of
 * every hull stays as the yard last wrote it.
 */
function writeFleetSave() {
  try {
    const stored = deserializeFleet(localStorage.getItem(FLEET_KEY), legacyShip);
    const live = withLiveCondition(state.fleet, [
      { id: state.runtimeShip?.id, combat: state.playerCombat },
      ...state.escorts.map((escort) => ({ id: escort.id, combat: escort.combat })),
      // S203: every other command afloat brings her damage home too. This used to be the helm's
      // squadron only, so the shipyard quoted and listed a stale condition for every captain the
      // player was not steering, and a hull beaten down to 30 % read as untouched.
      ...state.squadrons.flatMap((squadron) => [
        { id: squadron.id, combat: state.captainCombat.get(squadron.id) },
        ...(squadron.escorts ?? []).map((escort) => ({ id: escort.id, combat: escort.combat })),
      ]),
    ]);
    state.fleet = mergeSeaFleet(stored, live, {
      removed: lostHullIds.ids(),
      holdsChanged: [...seaHoldsChanged],
    });
    localStorage.setItem(FLEET_KEY, serializeFleet(state.fleet));
    // The sheet now agrees with the sea about those losses and those holds, so both are spent
    // (S402): a later write cannot delete by an old loss.
    lostHullIds.clear();
    seaHoldsChanged.clear();
  } catch {
    /* storage disabled: the change still lives in memory */
  }
}

/**
 * Settle the two figures the yard also writes into the sea save (S151).
 *
 * The purse and the ports' stock live in the same record the yard edits. The sea only ever
 * moves them by what it did — gold earned or spent on the voyage, and the clock that lets a
 * port recover — so it applies those movements to the record as it stands now instead of
 * writing the figures it remembered from when it opened. Otherwise a purchase made in the
 * yard while the sea was alive was refunded and the port's stock rolled back.
 */
function settleSharedGameFigures() {
  const stored = loadSavedGame();
  if (stored) {
    state.gold = carryPurse(state, normaliseGold(stored.gold)).gold;
    // S424: the ports follow the same rule as the purse. The missions moved them, and replacing the
    // live markets with the stored record wholesale rolled those moves back on every autosave — the
    // port a mission had just drained came back to her resting stock. What is carried is only the
    // movement the sea itself made, on top of whatever the yard wrote.
    state.markets = carryMarketMoves(normaliseMarkets(stored.markets), state.markets, state.marketsSynced);
  }
  state.markets = recoverMarkets(state.markets, state.marketElapsedS);
  state.marketElapsedS = 0;
  state.marketsSynced = state.markets;
  state.goldSynced = state.gold;
}

/**
 * One hull's fight in the shape the block beside the world has always used (S314).
 *
 * `world.js` owns the canonical serialisation now (`serialiseCombat`); this is the same shape,
 * written here because the screen's own payload still carries it while the move settles.
 */
function serialiseOneCombatant(combatant) {
  if (!combatant || typeof combatant !== "object") return null;
  return {
    condition: { ...combatant.condition },
    crew: { ...combatant.crew },
    pieces: (combatant.pieces ?? []).map((piece) => ({
      pieceId: piece.pieceId,
      ...(piece.side ? { side: piece.side } : {}),
      ammoId: piece.ammoId,
      shotsLeft: piece.shotsLeft,
      reloadTimer: piece.reloadTimer,
    })),
  };
}

function saveGame() {
  if (!state.world) return;
  // S175: a voyage whose squadron is gone is over. Writing it back would keep the dead sea
  // alive — the next sail would open at the point where the captain went down, with the
  // hulls the player bought left in the yard, and the sinking dialog would come up again.
  // `state.gameOver` is set the moment nothing is left to sail, and the unload handler runs right
  // after the player leaves, which is exactly the write that used to resurrect her.
  if (state.gameOver) return;
  const sharedFigures = {
    gold: state.gold,
    goldSynced: state.goldSynced,
    markets: state.markets,
    marketsSynced: state.marketsSynced,
    marketElapsedS: state.marketElapsedS,
  };
  let written = false;
  try {
    settleSharedGameFigures();
    // S216: the map travels INSIDE the world, which is what `deserializeWorld` reads. Writing it
    // on the record beside the world left the two disagreeing: the yard changed hands and the
    // reload put it back to the enemy.
    state.world = {
      ...state.world,
      gold: state.goldEarned,
      // S264-E: the helm's live order travels with the voyage. A destination is the player's word
      // on the water and it is what the next captain to take this helm must get back, so the record
      // carries it instead of only the sail and the helm. No order is a record without a trip, which
      // is what every save written before this rule has.
      order: {
        throttle: state.ui.throttle,
        turn: 0,
        ...(state.activeOrder ? { destination: destinationOf(state.activeOrder) } : {}),
      },
    };
    const payload = {
      gold: state.gold,
      markets: state.markets,
      // S395: the trade missions afloat travel with the voyage, one per captain. A reload puts
      // every merchant back on the business she was about instead of leaving her adrift.
      missions: serializeMissions(state.missions),
      fishingByCaptain: Object.fromEntries(fishingRecords),
      // The captain's own reserve, kept in the old key so the sea save stays readable
      // (S132): a save written before the per-hull rule only has this one.
      supplyLeftS: Number(state.supplyByHull[state.runtimeShip?.id]) || 0,
      // The squadron's reserves, one per hull (S132). `supplyLeftS` stays as the
      // captain's own reserve so a save written before the rule still opens with her
      // days, exactly as it did when the single reserve was the whole squadron's.
      supplyByHull: { ...state.supplyByHull },
      victories: state.victories,
      fort: state.fortCombat
        ? {
            condition: { ...state.fortCombat.condition },
            crew: { ...state.fortCombat.crew },
            status: state.fortCombat.status,
            // The player's investment rides with the save (S100): bought guns reload
            // with her, because the combatant is rebuilt from the save on boot.
            boughtGuns: Math.max(0, Math.floor(Number(state.fortCombat.boughtGuns) || 0)),
            // The occupiers travel with the save (S93): a half-broken occupation has to
            // come back half-broken, or the player would retake her for free on reload.
            occupation: state.fortCombat.occupation
              ? {
                  condition: { ...state.fortCombat.occupation.condition },
                  crew: { ...state.fortCombat.occupation.crew },
                  initialCrew: state.fortCombat.occupation.initialCrew,
                  crewDamagePool: state.fortCombat.occupation.crewDamagePool,
                }
              : undefined,
          }
        : undefined,
      // S314: the fight travels inside the world, not beside it. A headless tick has no `state` to
    // read it from, so the record the simulation owns has to be the simulation's own record.
    //
    // The block beside the world is still written while the move settles, and it is not dead code:
    // a build of the game older than this rule reads ONLY that block, and the smokes that pin the
    // escort racks read it too. The boot reads the world's copy first, so the world wins and the two
    // cannot disagree in practice.
    combat: state.playerCombat
      ? {
          escorts: Object.fromEntries(
            state.escorts
              .filter((escort) => escort.combat)
              .map((escort) => [escort.id, serialiseOneCombatant(escort.combat)]),
          ),
          player: serialiseOneCombatant(state.playerCombat),
          squadrons: {
            escorts: Object.fromEntries(
              state.squadrons.flatMap((squadron) =>
                (squadron.escorts ?? [])
                  .filter((escort) => escort.combat)
                  .map((escort) => [escort.id, serialiseOneCombatant(escort.combat)]),
              ),
            ),
            ...Object.fromEntries(
              [...state.captainCombat.entries()].map(([id, combat]) => [id, serialiseOneCombatant(combat)]),
            ),
          },
        }
      : undefined,
    world: serializeWorld({
      ...state.world,
      combat: {
        captainId: state.runtimeShip?.id ?? null,
        captain: state.playerCombat,
        escorts: Object.fromEntries(state.escorts.map((escort) => [escort.id, escort.combat])),
        captains: Object.fromEntries(state.captainCombat.entries()),
        squadronEscorts: Object.fromEntries(
          state.squadrons.flatMap((squadron) =>
            (squadron.escorts ?? []).filter((escort) => escort.combat).map((escort) => [escort.id, escort.combat]),
          ),
        ),
      },
    }),
    };
    localStorage.setItem(GAME_KEY, JSON.stringify(payload));
    written = true;
    // S207-G: a watched sea never writes the fleet sheet. Watching cannot move a hull, moor her
    // or kill her, and the sheet has to come out byte-identical to what the shipyard wrote. The
    // sea's own save above is the sea's business and is still written.
    if (!state.watcher) {
      // The damage also lives on the hull itself, so it survives the way back to the
      // shipyard and a change of captain (S23). Every hull, not only the captain (S90): an
      // escort's damage used to stay in the sea save alone, so the shipyard quoted her
      // repair from a stale sheet. The hold of a hull the sea loaded rides with her too
      // (S114), but only that one: see `writeFleetSave` for why the sheet is merged (S151).
      writeFleetSave();
    }
  } catch {
    // A failed game write must not consume the purse and market movements before a retry.
    if (!written) Object.assign(state, sharedFigures);
    /* storage disabled: the voyage continues in memory */
  }
}

/* ---------------------------------------------------------------- input */

/* The sail step and the clock steps live in the model (S183): the arrows and the HUD
   must agree on them, and a test pins the ladder without a browser. */

/**
 * Whether the captain is moored at a shipyard (S22, S112). The yards are data now, so
 * this asks the table instead of measuring against a radius written here: a new yard is
 * a row, and the repair and the arrival open at her without touching this file.
 */
function inHomePort() {
  return state.world ? Boolean(currentShipyard({ x: state.world.ship.x, y: state.world.ship.y }, state.world)) : false;
}

/**
 * The map's shipyards, from whatever the save holds (S216).
 *
 * Three sources, in order of authority: the record the sea save kept (`yards`), the one the
 * world was seeded with, and a fresh map of `yardsCount`. A save written before conquest has
 * none of them and answers null, which is exactly what the shipped mode needs: no map, one fort,
 * everything as it was.
 */
function normaliseYards(saved, seeded, count) {
  const source = [saved, seeded].find((value) => value && typeof value === "object");
  if (source && source.owners && typeof source.owners === "object" && Object.keys(source.owners).length > 0) {
    return {
      owners: { ...source.owners },
      forts: source.forts && typeof source.forts === "object" ? { ...source.forts } : {},
    };
  }
  return null;
}

/**
 * The yard whose fort the screens should work with (S216): the one the captain is in reach of,
 * else the one whose fort is in the fight, else her own port.
 *
 * Every existing rule reads `state.fortCombat` as "the fort", and this is what decides which
 * one that is. It never invents a fort: a yard the player owns has none to break.
 */
function activeYardId() {
  if (!state.yards) return null;
  // S216: a garrison that is being fought comes FIRST. She may be a few hundred metres off the
  // quay to have it in her broadside — the mooring ring is 140 m — and that yard is still the one
  // whose fort she is shooting at.
  //
  // S231: only a yard that is somebody ELSE's. This branch used to take any fort in enemy hands,
  // and a conquered yard keeps her battered fort as hers to repair (S227), so her own harbour came
  // back as the active yard, the duel panel put her on the hostiles' side, and the squadron fired
  // at her own port. The player reported exactly that (verbatim): "tengo un astillero que puedo
  // entrar, en el seleccionador aparece como mio, pero en el mar, en el panel de combate aparece
  // como enemigo, y mis naves le atacan".
  const forts = state.yards.forts ?? {};
  const fighting = Object.keys(forts).find(
    (yardId) => forts[yardId] && fortHeldByEnemy(forts[yardId]) && state.yards.owners?.[yardId] !== "player",
  );
  if (fighting) return fighting;
  // Else the yard she is tied up at, which is where she is.
  const here = mooredShipyard()?.id;
  if (here && state.yards.owners?.[here]) return here;
  // S226: else the ENEMY yard nearest to her, if it is close enough to fight. This is the case the
  // player reported: she sails up to an enemy port, a few hundred metres off its ring, and the
  // screens kept answering with her own faraway home port — so the garrison was never resolved and
  // the guns had nothing to shoot at.
  const near = nearestEnemyYard();
  if (near) return near;
  // Else her own port, which is the yard the shipped game always meant.
  return playerYards(state.yards)[0] ?? Object.keys(state.yards.owners ?? {})[0] ?? null;
}

/**
 * The enemy yard nearest the captain, when she is close enough to fight her (S226).
 *
 * "Close enough" is the reach of her own guns: a yard further than that is not a target, and
 * answering with it would make every enemy port on the map the active one. `null` when there is
 * none in reach, so the caller falls back to her own water.
 */
function nearestEnemyYard() {
  if (!state.world || !state.yards) return null;
  const ship = state.world.ship;
  if (!ship) return null;
  const reach = playerMaxRangeM() + 200;
  if (!(reach > 0)) return null;
  let best = null;
  for (const yard of shipyardsOf(state.world)) {
    if (state.yards.owners?.[yard.id] !== "enemy") continue;
    const distance = Math.hypot(yard.x - ship.x, yard.y - ship.y);
    if (distance > reach) continue;
    if (!best || distance < best.distance) best = { id: yard.id, distance };
  }
  return best?.id ?? null;
}

/**
 * The fort of one yard, as a COMBATANT the sea can tick and fight (S231).
 *
 * A fort travels in the save as a record of how she stands — condition, crew, status, the guns the
 * player bought, the occupiers — because that is all a save needs. A combatant also needs her
 * battery, her toughness and her timers, and the sea ticks and fires her every frame. Reading the
 * saved record straight into `state.fortCombat` handed the battle clock an object with no `pieces`,
 * which is `combatant.pieces is not iterable` — and it is why the guns of a yard the player had
 * just taken never reloaded.
 *
 * So the record is the STATE and `createFortCombatant` is the HULL: the guns are built from what
 * the yard is worth (her victories and her purchases), and the saved state is laid over them.
 */
function fortCombatantOf(record, { yardId = null } = {}) {
  const built = createFortCombatant({ victories: state.victories, boughtGuns: record?.boughtGuns });
  if (!record || typeof record !== "object") return built;
  if (record.condition) built.condition = { ...built.condition, ...record.condition };
  if (record.crew) built.crew = { ...built.crew, ...record.crew };
  if (record.status) built.status = record.status;
  if (Number.isFinite(Number(record.boughtGuns))) built.boughtGuns = Math.max(0, Math.floor(Number(record.boughtGuns)));
  if (Number.isFinite(Number(record.crewDamagePool))) built.crewDamagePool = Number(record.crewDamagePool);
  if (Number.isFinite(Number(record.initialCrew))) built.initialCrew = Math.max(1, Number(record.initialCrew));
  // A yard the enemy holds carries the men she left in her (S93).
  if (record.occupation && typeof record.occupation === "object") {
    built.occupation = {
      condition: { ...record.occupation.condition },
      crew: { ...record.occupation.crew },
      initialCrew: Math.max(1, Number(record.occupation.initialCrew) || 1),
      crewDamagePool: Number(record.occupation.crewDamagePool) || 0,
    };
  }
  return built;
}

/**
 * Take the fort of the active yard into `state.fortCombat` (S216). Called after anything that
 * can change hands, so the screens always read the fort of the yard that matters.
 */
function syncActiveFort() {
  if (!state.yards) return;
  const yardId = activeYardId();
  if (!yardId) return;
  const existing = state.yards.forts?.[yardId] ?? null;
  // S226: a yard the enemy holds has a garrison, and `fortOf` BUILDS one when the record has
  // none — but it does not write it back. Without this line the fort was a fresh object on every
  // call: the guns hit it, the damage vanished, and no yard ever fell.
  const record = existing ?? fortOf(state.yards, yardId, { victories: state.victories });
  // S231: a yard the player owns and never had to take has NOTHING to break — `fortOf` answers
  // null for her on purpose. Building one anyway (what this did) gave her own harbour a `fighting`
  // fort with a hull and a garrison, so the duel panel put her on the hostiles' side and the
  // squadron fired at their own port. Her port has no fort; her conquests keep theirs (S227) and
  // that one is in the record.
  if (!record) {
    state.fortCombat = null;
    state.activeYardId = yardId;
    return;
  }
  // S231: the record is the state, not the hull. A saved record has no battery to tick.
  const fort = fortCombatantOf(record, { yardId });
  state.yards = withFort(state.yards, yardId, fort);
  state.world = { ...state.world, yards: state.yards };
  state.fortCombat = fort;
  state.activeYardId = yardId;
}

/**
 * Keep the active fort in step with where the squadron is (S216).
 *
 * The fort the screens read is resolved once at boot, and a captain who then sails to another
 * port kept the fort of the one she left: her guns aimed at a garrison that was no longer there.
 * This runs once per frame, cheap and idempotent, so the active fort is always the one she is
 * actually near.
 */
function refreshActiveFort() {
  if (!state.yards) return;
  const yardId = activeYardId();
  if (!yardId || yardId === state.activeYardId) return;
  syncActiveFort();
}

/** The yard the captain is moored at right now, or null at sea (S112). *//** The yard the captain is moored at right now, or null at sea (S112). */
function mooredShipyard() {
  return state.world ? currentShipyard({ x: state.world.ship.x, y: state.world.ship.y }, state.world) : null;
}

/** Quote and repair the actual combatants, not their last saved fleet copies. */
function liveRepairShip(ship) {
  if (!ship) return ship;
  const combat = ship.id === state.runtimeShip?.id
    ? state.playerCombat
    : state.escorts.find((escort) => escort.id === ship.id)?.combat;
  return combat ? { ...ship, condition: combat.condition, crewAlive: combat.crew } : ship;
}

function liveRepairFleet() {
  const yardId = mooredShipyard()?.id;
  // The port panel is the SEA's, not a shipyard screen: here the squadron under way is what
  // the player came to repair, so she is listed beside the hulls tied up at that yard.
  return { ...state.fleet, ships: shipsAvailableAtYard(state.fleet, yardId, yardId).map(liveRepairShip) };
}

function repairFleetShipFromLive(shipId) {
  const ship = (state.fleet?.ships ?? []).find((entry) => entry.id === shipId);
  if (!ship) return repairFleetShip(state.fleet, shipId, state.gold);
  const live = liveRepairShip(ship);
  const source = withShipCondition(state.fleet, shipId, { condition: live.condition, crewAlive: live.crewAlive });
  return repairFleetShip(source, shipId, state.gold);
}

/** Describe a partial offer as a share of the remaining damage, not condition. */
function partialRepairOffer(cost) {
  return state.gold > 0 && state.gold < cost
    ? t("sea.port.partial", { gold: fmtInt.format(state.gold), percent: fmtOne.format(state.gold / cost * 100) })
    : "";
}

function repairResultText(result, name, fullKey) {
  return result.partial
    ? t("sea.port.partialDone", {
        name, gold: fmtInt.format(result.spent), percent: fmtOne.format(result.fraction * 100),
      })
    : t(fullKey, { name, gold: fmtInt.format(result.spent) });
}

/**
 * Repair the captain's hull at the home port (S22). The condition lives on the
 * fleet entry, so the fix has to be written back there and not only in memory.
 */
function repairAtPort() {
  if (!state.world || state.gameOver || !state.playerCombat) return;
  if (!inHomePort()) {
    showBanner(t("sea.banner.repairAway"), "info", 2000);
    return;
  }
  // A yard in enemy hands takes the repairs with her (S74).
  if (portClosed(state.fortCombat)) {
    showBanner(t("sea.banner.portClosed"), "danger", 3000);
    return;
  }

  const result = repairShip(liveRepairShip(state.runtimeShip), state.gold);
  if (!result.repaired) {
    showBanner(
      result.reason === "no-damage"
        ? t("sea.port.repairNoDamage", { name: state.runtimeShip.name })
        : t("sea.port.repairShort", { gold: fmtInt.format(result.missing ?? 0) }),
      result.reason === "no-damage" ? "info" : "danger",
      2600,
    );
    return;
  }

  state.gold = result.gold;
  // The repaired sheet is the new truth: keep the same hull in the fleet, with
  // its condition and surviving crew written into its own entry (S23).
  Object.assign(state.runtimeShip, result.ship);
  state.playerCombat.condition = { ...result.ship.condition };
  state.playerCombat.crew = { ...result.ship.crewAlive };
  state.playerCombat.crewDamagePool = 0;
  state.fleet = withShipCondition(state.fleet, state.runtimeShip.id, {
    condition: result.ship.condition,
    crewAlive: result.ship.crewAlive,
  });

  saveGame();
  showBanner(
    repairResultText(result, state.runtimeShip.name, "sea.port.repairDone"),
    "gold",
    3200,
  );
  updateHud();
}

/**
 * A hull repaired through its fleet entry is also a live combatant at sea (S36). The
 * sea save is written from the combatants and wins on reload (S23), so the fix has to
 * reach the escort too or it would come back damaged on the next boot.
 */
function healEscortFromFleet(shipId) {
  const escort = state.escorts.find((entry) => entry.id === shipId);
  if (!escort?.combat) return;
  const ship = (state.fleet?.ships ?? []).find((entry) => entry.id === shipId);
  if (!ship) return;
  escort.combat.condition = { ...ship.condition };
  escort.combat.crew = { ...ship.crewAlive };
  escort.combat.crewDamagePool = 0;
  refreshStatus(escort.combat);
}

/**
 * Repair one of the fleet's other hulls from the port list (S24). The price and the
 * verdicts are the captain's; what changes is where the result is written: on that
 * ship's own fleet entry, never on the ship the player is sailing.
 */
function repairFleetShipAtPort(shipId) {
  if (!state.world || state.gameOver || !state.playerCombat || !inHomePort()) return;
  if (portClosed(state.fortCombat)) {
    showBanner(t("sea.banner.portClosed"), "danger", 3000);
    return;
  }
  const ship = liveRepairFleet().ships.find((entry) => entry.id === shipId);
  if (!ship) return;

  const result = repairFleetShipFromLive(shipId);
  if (!result.repaired) {
    showBanner(
      result.reason === "no-damage"
        ? t("sea.port.repairNoDamage", { name: ship.name })
        : t("sea.port.repairShort", { gold: fmtInt.format(result.missing ?? 0) }),
      result.reason === "no-damage" ? "info" : "danger",
      2600,
    );
    return;
  }

  state.fleet = result.fleet;
  state.gold = result.gold;
  healEscortFromFleet(shipId);
  saveGame();
  showBanner(
    repairResultText(result, ship.name, "sea.port.fleetDone"),
    "gold",
    3200,
  );
  updatePortPanel();
  updateHud();
}

/* ---------------------------------------------------------------- automatic port repair (S49) */

/**
 * Arriving at the home port opens the shipyard, but it no longer repairs anything
 * (S86): repairing is the player's decision, one hull at a time, with the button each
 * hull carries in the fleet panel. What is left here is the arrival itself — save the
 * voyage and go to the shipyard, where the repair buttons are.
 */
function updatePortArrival() {
  // S207-D: the watcher is not sailing into a port, so arriving cannot take her anywhere.
  if (state.watcher) return false;
  const inPort = inHomePort();
  const arrived = inPort && !state.wasInPort;
  state.wasInPort = inPort;
  // S192: mooring is not an event that opens the yard, it is a fact about where the squadron
  // is. A captain who ties up at any yard brings her squadron in with her, whether the yard
  // opens on screen or she just passes through her mooring ring. The player settled it
  // (verbatim): "Sí: al atracar se amarran allí".
  if (arrived) moorAtQuay();
  // A yard she cannot enter is said so when she crosses her ring, combat or not: the sea used to
  // stay silent on this path, and the captain was left wondering why her ship would not move.
  const crossed = arrived && state.world ? currentShipyard({ x: state.world.ship.x, y: state.world.ship.y }, state.world) : null;
  if (crossed && quayFor(state.yards, crossed.id) === null) {
    showBanner(t("sea.banner.yardClosed", { yard: yardNameOfId(crossed.id) }), "danger", 3000);
    return false;
  }
  if (!arrived || state.gameOver || !state.playerCombat) return false;

  // S230-B, S241: a yard the enemy holds is not a port. The captain can tie up there — the water
  // is the water — but arriving does not open her shop. The player reported it twice (verbatim):
  // "puedo entrar en el astillero, pero no conquistarlo" and "puedo entrar en el astillero aunque
  // todavia no se haya rendido". This guard used to read the FORT alone, so an enemy yard nobody
  // had fought yet — her garrison still `fighting` — opened her shop on arrival.
  const arrivalYard = state.activeYardId;
  if (!yardEnterable(state.yards, arrivalYard)) {
    showBanner(t("sea.banner.yardClosed", { yard: yardNameOfId(arrivalYard) }), "danger", 3000);
    return false;
  }

  // Nothing is spent and no hull is touched: the shop asks, the player answers.
  try {
    localStorage.removeItem(ARRIVAL_NOTICE_KEY);
  } catch {
    /* storage disabled: continue to the shipyard */
  }
  saveGame();
  // Arriving at the yard opens her fleet (S154): the captain comes back to look at her
  // squadron. The hash is the room's name, the same one config.html redirects with.
  window.location.href = "./index.html#flota";
  return true;
}

/**
 * Tie the captain and the hulls that sailed with her up at the yard she has reached (S192).
 *
 * The fleet sheet is what the shipyard reads, so this writes it there and keeps the sea's own
 * copy in step. `state.escorts` is the authority for who came in: it is exactly what the sea
 * held afloat beside her, so a hull the sea never had cannot be moored by this. Returns true
 * when the sheet changed, so a caller can tell "moored" from "already there".
 */
/**
 * Fill the hulls that ran dry, now that the squadron is moored (S302-E).
 *
 * A hull's own provisions are her `days`, the same number a new rig carries (S195-B), so a
 * restocked hull is exactly a hull that has just been fitted out. Only a hull at zero is filled:
 * a squadron that still has supply is not restocked for free on every visit to a quay.
 */
function refillDryHulls() {
  const ships = state.fleet?.ships ?? [];
  const full = {};
  for (const ship of ships) {
    if (!ship || typeof ship.id !== "string") continue;
    if (!ship.yardId) continue;
    if (Number(state.supplyByHull[ship.id]) > 0) continue;
    const days = Number(ship.days);
    if (!Number.isFinite(days) || days <= 0) continue;
    full[ship.id] = supplySeconds(days);
  }
  if (Object.keys(full).length === 0) return;
  state.supplyByHull = { ...state.supplyByHull, ...full };
}

function moorAtQuay() {
  if (state.gameOver) return false;
  // S207-G: watching does not moor anybody. The player came to look at the water, not to tie a
  // squadron up, and the fleet sheet has to come out exactly as the shipyard wrote it.
  if (state.watcher) return false;
  // S204: every squadron that reaches a quay ties up there, not only the one under the helm.
  // `mooredShipyard` reads the helmsman's position, so a parked captain who crossed a port's
  // ring was never moored: she kept `yardId: null`, no shipyard listed her, and she could be
  // neither repaired nor sailed out again. The rule is a fact about each squadron: the hull
  // that is inside a yard's ring is the one that ties up, with her own escorts.
  const moored = [];
  // S450: each line carries the order the squadron is under, because a hull doing what she was told
  // is not a hull waiting to be tied up. The helm's order is the sea's own `activeOrder`; a parked
  // squadron keeps hers in her record (S264-A).
  const lines = [
    { captainId: state.runtimeShip?.id, hull: state.world?.ship, escorts: state.escorts, order: state.activeOrder ?? null },
    ...state.squadrons.map((squadron) => ({
      captainId: squadron.id,
      hull: squadron.ship,
      escorts: squadron.escorts ?? [],
      order: squadron.order?.destination ?? null,
    })),
  ];
  // S410: a merchant on a trade mission is not tied up by the quay. Her order is the mission, and a
  // moored hull waits for the player to tell her to sail: mooring her is what made the round depend
  // on where the player was standing. The player asked for it (verbatim): "si yo estoy en un
  // astillero, y el entra en el astillero, yo no tengo que decirle que zarpe".
  for (const line of moorableSquadrons(lines, state.missions)) {
    const yard = currentShipyard({ x: line.hull.x, y: line.hull.y }, state.world);
    // An enemy yard she cannot enter is no quay: passing her ring must not tie her there.
    if (!yard || quayFor(state.yards, yard.id) === null) continue;
    const next = moorSquadron(state.fleet, yard.id, line.captainId, line.escorts.map((escort) => escort.id));
    if (next.ships.every((ship, index) => ship === (state.fleet?.ships ?? [])[index])) continue;
    state.fleet = next;
    moored.push(line.captainId);
  }
  if (moored.length === 0) return false;
  // S302-E: a dry hull that ties up at a yard of the player's takes on provisions again. The yard
  // is the refuge the recall sails to, so arriving has to mean something. Only the hulls that ran
  // dry are filled: this is not a repair, and a squadron with supply left is not restocked for
  // free on every visit.
  refillDryHulls();
  writeFleetSave();
  return true;
}

/**
 * Time warp (S31): the key cycles the simulation through ×1, ×2, ×4 and ×8 so the
 * long stretch between two objectives does not have to be waited out. The world is
 * advanced in the same small steps as real time, once per multiplier, instead of one
 * step that many times longer, so reloads, drift and pick-up radii behave exactly as
 * they do at normal speed.
 */
function nextTimeScale(current) {
  const index = TIME_SCALES.indexOf(current);
  return TIME_SCALES[(index + 1) % TIME_SCALES.length];
}

/** Redraw the ×N badge and its accessible label for the active multiplier. */
function renderTimeBadge() {
  if (!els.timeBadge) return;
  const scale = state.ui.timeScale;
  els.timeBadge.textContent = t("sea.time.badge", { scale });
  els.timeBadge.setAttribute("aria-label", t("sea.time.now", { scale }));
  els.timeBadge.classList.toggle("is-hidden", scale === 1);
}

/**
 * The fast-forward goes back to x1 when an enemy engages (S43), once per engagement:
 * pressing T again in the middle of the fight is the player's call.
 */
function dropTimeOnEngage() {
  const engaged = state.world.encounters.some(
    (encounter) => encounter.type === "enemy" && encounter.combat?.status === "fighting",
  );
  const next = timeScaleOnEngage(state.ui.timeScale, state.ui.wasEngaged, engaged);
  state.ui.wasEngaged = engaged;
  if (!next.dropped) return;
  state.ui.timeScale = next.timeScale;
  renderTimeBadge();
  showBanner(t("sea.banner.timeEngage"), "danger", 3000);
}

function toggleTimeWarp() {
  state.ui.timeScale = nextTimeScale(state.ui.timeScale);
  renderTimeBadge();
  showBanner(t("sea.banner.timeWarp", { scale: state.ui.timeScale }), "info", 1500);
}

/**
 * Cycle the squadron's formation (S213).
 *
 * The player asked for it (verbatim): "lo que quiero es una tecla que al apretar, la capitana
 * reduzca la velocidad y el resto de la flota le adelante ... esto sera una formacion de
 * combate, implementalo de tal forma que mas adelante podamos tener mas formaciones". The list
 * lives in the model, so a new formation needs no change here: this only moves to the next one
 * and says which.
 *
 * Nothing is moved by hand: the station changes and every hull sails to her new one, exactly as
 * she already sails to the old one when she falls behind (S213-F).
 */
function cycleFormation() {
  if (!state.world) return;
  const next = nextFormation(state.world.formation);
  state.world = { ...state.world, formation: next.id };
  saveGame();
  renderFormationBadge();
  showBanner(t("sea.banner.formation", { name: t(next.nameKey) }), "info", 2200);
}

/**
 * The badge that names the formation in force (S213). It sits with the time badge, because both
 * answer the same question: in what state is the squadron sailing.
 */
function renderFormationBadge() {
  if (!els.formationBadge) return;
  const formation = formationById(state.world?.formation);
  els.formationBadge.textContent = t(formation.nameKey);
  els.formationBadge.title = t("sea.formation.title", { name: t(formation.nameKey) });
  els.formationBadge.classList.toggle("is-battle", formation.id !== FORMATIONS[0].id);
}

/**
 * One tap of the arrows, or of W/S (S183)./**
 * One tap of the arrows, or of W/S (S183). The model decides what the tap means, so the
 * two ladders stay in one place; here we only apply the result and say what changed.
 *
 * The clock moving is the only thing the player needs told, and it is told the same way T
 * tells it (S183-G): the badge repaints and the banner announces the multiplier.
 */
function applyThrottleTap(direction, sailOnly, repeat) {
  const before = state.ui.timeScale;
  const next = throttleOnTap({
    direction,
    throttle: state.ui.throttle,
    timeScale: state.ui.timeScale,
    sailOnly,
    repeat,
  });
  state.ui.throttle = next.throttle;
  if (next.timeScale === before) return;
  state.ui.timeScale = next.timeScale;
  renderTimeBadge();
  showBanner(t("sea.banner.timeWarp", { scale: state.ui.timeScale }), "info", 1500);
}

/**
 * Load the guns with the round a key stands for (S65, S127). The guns that cannot fire it
 * keep the round they already had, and the banner says how many of each, so the player can
 * see that a 32-pounder did not follow the order.
 *
 * The order is the whole squadron's (S127): when the captain changes ammunition every
 * escort that can fire that round changes with her, because the fleet is one command.
 */
function chooseAmmunition(key) {
  const ammoId = ammoKeyAmmoId(key);
  if (!ammoId || !state.playerCombat) return;
  const result = setFleetAmmo(state.playerCombat, state.escorts, ammoId);
  if (result.switched === 0 && result.kept === 0) return;
  const name = localisedAmmo(ammoId, t).name;
  // D3/D4: the banner says what the round is FOR, not just that it was loaded. The player reported
  // that ammunition made no difference to capturing a ship, and nothing in the game ever said that
  // grape is the round that makes her strike and iron the one that sinks her.
  const guidance = ammoGuidance(ammoId);
  const advice = guidance ? t(`ammo.${ammoId}.guide`) : "";
  showBanner(
    result.kept > 0
      ? t("sea.banner.ammoMixed", { ammo: name, switched: result.switched, kept: result.kept })
      : t("sea.banner.ammo", { ammo: name, switched: result.switched }),
    guidance?.captures ? "good" : "info",
    2600,
    advice,
  );
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", "w", "a", "s", "d"].includes(key)) {
    event.preventDefault();
  }
  if (key === "arrowup" || key === "w") {
    // The arrows carry two ladders (S183): sail first, and the clock once the sail is full.
    // W is sail only (S183-F): it stops at the top and never touches the clock.
    applyThrottleTap("up", key === "w", event.repeat);
  } else if (key === "arrowdown" || key === "s") {
    applyThrottleTap("down", key === "s", event.repeat);
  } else if (key === "c") {
    // One key cycles the helm through the squadrons afloat (S155-D/E): the sea shows every
    // captain, and the mouse picks one, but the keyboard has to be able to as well.
    event.preventDefault();
    if (!event.repeat) cycleSquadron();
  } else if (key === "m") {
    // S444: one key for the trade mission. With no mission in force it CREATES one with the
    // configurable budget and the route the model picks (S390); with a trade mission in force it does
    // what it did before (S396, resume); with a fishing mission in force it refuses (S447).
    event.preventDefault();
    if (!event.repeat) missionKey("m");
  } else if (key === "g") {
    // The pick-up order (S155-G): the active captain works the golden buoys by herself.
    event.preventDefault();
    if (!event.repeat) toggleCollectOrder();
  } else if (key === "v") {
    // Back to the captain (S166): looking elsewhere with the chart is a detour, and this is
    // the way home. `v` is free and sits next to `c`, which changes who is steering.
    event.preventDefault();
    if (!event.repeat) recenterOnCaptain();
  } else if (key === "q" || key === "e") {
    event.preventDefault();
    firePlayerBroadside(key === "q" ? "babor" : "estribor");
  } else if (key === "1" || key === "2" || key === "3") {
    event.preventDefault();
    // The middle of a fight is exactly when the round has to change (S65).
    if (!event.repeat) chooseAmmunition(key);
  } else if (key === "f") {
    event.preventDefault();
    // S213: one key cycles the formations the squadron can sail in.
    if (!event.repeat && !state.watcher) cycleFormation();
  } else if (key === "t") {
    event.preventDefault();
    if (!event.repeat) toggleTimeWarp();
  } else if (key === "r") {
    event.preventDefault();
    repairAtPort();
  } else if (key === "b") {
    // S243: walking onto a yard that has struck. Her guns are done, so she is no longer a target
    // and no volley can reach her: the boarding is the action the player takes, with the party she
    // has aboard at that moment.
    event.preventDefault();
    if (!event.repeat) boardStruckYard();
  } else if (key === "p") {
    // S440/S445: P is the whole control of the fishing. With no fishing mission in force it CREATES
    // one, if the hull fits the shoal (S437); with one in force it keeps doing what it did before,
    // which is stopping the manual fishing; with a trade mission in force it refuses (S447).
    event.preventDefault();
    if (!event.repeat) missionKey("p");
  }
  state.ui.keys.add(key);
});

window.addEventListener("keyup", (event) => {
  state.ui.keys.delete(event.key.toLowerCase());
});

function readInput() {
  // S207-D: a watched sea is steered by nobody. The hull on screen is a hull tied up at a yard,
  // and the keys belong to the sea's own controls (time, camera), never to a helm.
  if (state.watcher) return {};
  const left = state.ui.keys.has("arrowleft") || state.ui.keys.has("a");
  const right = state.ui.keys.has("arrowright") || state.ui.keys.has("d");
  // Taking the wheel ends whatever order was live (S155-F): the player is sailing now, and a
  // destination that kept steering under her hands would be a second captain on the same hull.
  const steering = left || right;
  if (steering && state.activeOrder) {
    // S396: a merchant is suspended, not cancelled. The player's rule (verbatim): "con la tecla C
    // o el raton, puedo coger el control de la capitana y operar con ella, luego con otra tecla
    // vuelve a comerciar". Her order stays parked with her mission, and the command key puts it
    // back. Every other order keeps the old rule: the wheel clears it.
    const merchant = missionOf(state.missions, state.runtimeShip?.id);
    if (suspendsOnHelm(state.activeOrder, merchant)) {
      parkedTradeOrders.set(state.runtimeShip.id, state.activeOrder);
      state.activeOrder = clearOrder();
      showBanner(t("sea.banner.tradeSuspended"), "info", 2200);
    } else {
      state.activeOrder = clearOrder();
      showBanner(t("sea.banner.orderCancelled"), "info", 1800);
    }
  }
  // An order sets the helm and the sail; the helm keys still win when they are held.
  if (state.activeOrder && !steering) {
    const steered = steerTowards(state.world.ship, state.activeOrder);
    const sailFactor = state.playerCombat ? speedFactor(state.playerCombat) : 1;
    const helmFactor = state.playerCombat ? maneuverFactor(state.playerCombat) : 1;
    return { turn: steered.turn * helmFactor, throttle: steered.throttle * sailFactor };
  }
  // A shredded rig or a skeleton crew must be felt at the helm, not just in the HUD.
  const sailFactor = state.playerCombat ? speedFactor(state.playerCombat) : 1;
  const helmFactor = state.playerCombat ? maneuverFactor(state.playerCombat) : 1;
  return {
    turn: ((right ? 1 : 0) - (left ? 1 : 0)) * helmFactor,
    throttle: state.ui.throttle * sailFactor,
  };
}

/* ---------------------------------------------------------------- the trade mission (S388-S396) */

const parkedTradeOrders = new Map();

/**
 * The command key of S396: a merchant suspended by the player's own hand goes back to trading.
 *
 * The parked order is the whole trip — the yard and the point — so resuming is putting it back,
 * not guessing where she was going. Without a parked order there is nothing to resume, and the key
 * says so instead of silently doing nothing.
 */
/**
 * S444/S445/S447: the decision the two mission keys share, and what the screen does with it.
 *
 * The decision itself is the model's (`missionKeyPlan`): with no mission in force the key CREATES one
 * — a trade mission with the configurable budget and the route `planTrade` picks, or a fishing mission
 * on the ground she is standing on — with a mission of her own kind in force it keeps today's
 * behaviour (`m` resumes the parked trip, `p` stops the net), and with a mission of the OTHER kind it
 * refuses out loud (S447: one captain, one mission).
 *
 * A refusal is SAID, with the model's own reason: a key that silently does nothing reads as broken.
 */
function missionKey(key) {
  if (!state.world || state.watcher || state.gameOver) return;
  const captainId = state.runtimeShip?.id;
  const mission = missionOf(state.missions, captainId);
  // `canFish` is asked for both keys on purpose: it is the model's verdict about THIS hull in THIS
  // water, and the `p` key needs it while the `m` key simply ignores it. Its verdict is about a
  // PLACE without carrying one, so the hull's own point is what the mission is given to work.
  const verdict = fishingGround();
  const here = state.world.ship ?? {};
  const plan = missionKeyPlan({
    key,
    mission,
    gold: state.gold,
    yards: state.world.yards,
    markets: state.markets,
    world: state.world,
    ground: { ...verdict, x: here.x, y: here.y },
  });

  if (plan.action === MISSION_KEY.refuse) {
    if (plan.reason === MISSION_KEY.reason.busy) {
      showBanner(t(key === "m" ? "sea.banner.missionBusy" : "sea.banner.missionBusyFishing", {
        name: state.runtimeShip?.name ?? "",
      }), "info", 2800);
      return;
    }
    if (plan.reason === MISSION_KEY.reason.noBudget) {
      showBanner(t("sea.banner.missionNoBudget", { gold: fmtInt.format(plan.budget ?? 0) }), "danger", 3200);
      return;
    }
    if (plan.reason === MISSION_KEY.reason.noRoute) {
      showBanner(t("sea.banner.missionNoRoute"), "info", 3200);
      return;
    }
    // Any other reason is `canFish`'s own code: the refusal is said in the model's words.
    showBanner(t(`sea.banner.fishingRefused.${plan.reason}`), "danger", 3200);
    return;
  }

  if (plan.action === MISSION_KEY.resume) {
    resumeTradeMission();
    return;
  }
  if (plan.action === MISSION_KEY.toggleFishing) {
    toggleFishing();
    return;
  }

  if (plan.kind === "trade" && plan.started) {
    // S444: the budget leaves the purse in the same step the mission is born (S388), and the record
    // is the one the sea reads. `goldSynced` is deliberately NOT touched: `saveGame` carries the
    // difference against the stored purse, and swallowing it here would refund the mission on the
    // first autosave.
    state.gold = plan.started.gold;
    state.missions = withMission(state.missions, captainId, plan.started.mission);
    // The trip is hers from this frame: the sea sails her there (S389/S392), and she puts to sea by
    // herself the first frame she is working a round (S410).
    parkedTradeOrders.delete(captainId);
    const order = tradeOrder(missionDestination(plan.started.mission), state.world.ship, state.world);
    if (order) state.activeOrder = order;
    showBanner(
      t("sea.banner.missionCreated", {
        name: state.runtimeShip?.name ?? "",
        budget: fmtInt.format(plan.started.mission.budget),
      }),
      "good",
      2800,
    );
    return;
  }

  if (plan.kind === "fishing" && plan.mission) {
    state.missions = withMission(state.missions, captainId, plan.mission);
    showBanner(
      t("sea.banner.fishingMissionCreated", { name: state.runtimeShip?.name ?? "" }),
      "good",
      2800,
    );
  }
}

function resumeTradeMission() {
  const captainId = state.runtimeShip?.id;
  const mission = missionOf(state.missions, captainId);
  if (!mission) {
    showBanner(t("sea.banner.noMission"), "info", 1800);
    return;
  }
  // S405: the trip is rebuilt from the YARD, not from the saved point. A mission saved before this
  // rule carries the authored coordinate, and a mission whose order was never parked has no point at
  // all — `missionDestination` answers a yard id, not a destination object. Resolving it through the
  // world is what makes the resumed trip land on the quay the sea actually has.
  const parked = parkedTradeOrders.get(captainId) ?? tradeOrder(missionDestination(mission), state.world.ship, state.world);
  const order = resumeTrade(parked);
  if (!order) {
    showBanner(t("sea.banner.noRoute"), "info", 1800);
    return;
  }
  state.activeOrder = order;
  parkedTradeOrders.delete(captainId);
  showBanner(t("sea.banner.tradeResumed"), "good", 2200);
}

/* ---------------------------------------------------------------- the trade mission (S388-S396) */

/**
 * Put one squadron's trip into her record, so the sea sails it without the helm (S264-A, S396).
 *
 * A parked merchant is not steered by the screen: the world already sails every squadron by her
 * own standing orders, and the destination is what tells her where. This writes it and nothing
 * else, so her sail, her formation and her grace are left exactly as they were.
 */
function withSquadronDestination(world, captainId, destination) {
  const base = world && typeof world === "object" ? world : {};
  const list = Array.isArray(base.squadrons) ? base.squadrons : [];
  const index = list.findIndex((squadron) => squadron && squadron.id === captainId);
  if (index < 0) return base;
  const squadron = list[index];
  const order = { ...(squadron.order ?? {}), ...(destination ? { destination } : {}) };
  if (!destination) delete order.destination;
  const next = [...list];
  next[index] = { ...squadron, order };
  return { ...base, squadrons: next };
}

/**
 * How much a squadron can carry, as the sum of the holds of every hull under her (S387).
 *
 * The mission buys for the fleet and not for the captain alone: the player's request was that
 * the commerce belongs to "la flota entera comandada por la capitana". A hull with no declared
 * capacity adds nothing, which is the honest answer for a sheet that never filled one in.
 */
function squadronCapacityKg(captainId) {
  const ships = state.fleet?.ships ?? [];
  const captain = ships.find((ship) => ship.id === captainId) ?? state.runtimeShip ?? null;
  const escorts = (state.escorts ?? []).filter((escort) => (escort.commandId ?? captainId) === captainId);
  return [captain, ...escorts]
    .filter(Boolean)
    .reduce((sum, hull) => sum + Math.max(0, Number(hull.capacityKg) || 0), 0);
}

/**
 * The yard a hull is tied up at right now, or null in open water (S112).
 *
 * The mission reads the WATER and not the order: a merchant that arrived, traded and is waiting
 * for the market is moored at the same yard she is working, and the order she carried may already
 * have been dropped.
 */
function yardAtHull(position) {
  if (!position || !state.world) return null;
  return currentShipyard({ x: position.x, y: position.y }, state.world)?.id ?? null;
}

/* ---------------------------------------------------------------- la misión de pesca (S445-S446) */

/**
 * The hold of the captain of a squadron, as the game's own shape (S114).
 *
 * A mission works the CAPTAIN's hold: she is the hull the voyage is about, and every hold the sea
 * loads is written through `withHoldInFleet` so the sheet and the water agree (S382).
 */
function holdOfCaptain(captainId) {
  const ship = (state.fleet?.ships ?? []).find((entry) => entry.id === captainId) ?? null;
  return shipHold(ship ?? {});
}

/** Write one captain's hold on the fleet sheet and on the water, from the game's own hold shape. */
function writeCaptainHold(captainId, hold) {
  const ships = state.fleet?.ships ?? [];
  const ship = ships.find((entry) => entry.id === captainId) ?? null;
  if (!ship) return;
  const next = withHold(ship, { manifest: hold.manifest });
  // Only a hold the sea really CHANGED is the sea's to write: a mission that merely waits re-applies
  // the manifest it already has every frame, and claiming that would let a stale hold overwrite
  // cargo the yard bought in the meantime.
  if (JSON.stringify(next.manifest) !== JSON.stringify(shipHold(ship).manifest)) seaHoldsChanged.add(captainId);
  state.fleet = { ...state.fleet, ships: ships.map((entry) => (entry.id === captainId ? next : entry)) };
  if (state.runtimeShip?.id === captainId) state.runtimeShip = next;
  if (state.world?.ship?.id === captainId) {
    state.world = { ...state.world, ship: { ...state.world.ship, manifest: next.manifest, cargoKg: next.cargoKg } };
  }
  if ((state.world?.squadrons ?? []).some((squadron) => squadron.ship?.id === captainId)) {
    state.world = {
      ...state.world,
      squadrons: state.world.squadrons.map((squadron) => squadron.ship?.id === captainId
        ? { ...squadron, ship: { ...squadron.ship, manifest: next.manifest, cargoKg: next.cargoKg } }
        : squadron),
    };
  }
}

/**
 * Sail one fishing mission's round (S446).
 *
 * The model owns the phases and the sale (`fishing-mission.js`); the sea owns the two things only it
 * knows: where the hull is, and which quay is under her. A mission of this kind is a LOOP, so every
 * branch ends by putting her back on the next leg of it — the ground, or the port that buys her catch.
 *
 * The trip is real (S392): the destination is an ordinary order, so the wind, the inertia, the
 * supplies and the enemies that bear on her all happen to it unchanged.
 */
function workFishingMission(captainId, mission, position, atHelm) {
  const markets = state.markets ?? {};
  const ground = mission.ground;
  const groundOrder = () => destinationOrder(ground, position);
  const sailTo = (order) => {
    if (!order) return;
    if (atHelm) {
      state.activeOrder = order;
      return;
    }
    const parked = state.squadrons.find((squadron) => squadron.id === captainId) ?? null;
    if (parked) state.world = withSquadronDestination(state.world, captainId, destinationOf(order));
  };

  if (mission.phase === FISHING_MISSION.phase.toGround) {
    const near = Math.hypot(position.x - ground.x, position.y - ground.y) <= Math.max(60, Number(ground.widthM) || 0);
    if (!near) {
      sailTo(groundOrder());
      return;
    }
    // She is on the ground: the net goes in once, and from there the manual control is the player's
    // (S445: `p` still stops the fishing). The mission only turns the page; it does not fight her hand.
    const record = fishingOf(captainId);
    if (!record.active) setFishing({ ...record, active: true }, captainId);
    state.missions = withMission(state.missions, captainId, { ...mission, phase: FISHING_MISSION.phase.fishing });
    return;
  }

  if (mission.phase === FISHING_MISSION.phase.fishing) {
    const hold = holdOfCaptain(captainId);
    const caughtUnits = (hold.manifest.find((entry) => entry.commodityId === FISHING.commodityId)?.units ?? 0);
    const roomKg = freeRoomKg(
      (state.fleet?.ships ?? []).find((entry) => entry.id === captainId) ?? {},
      hold,
    );
    const full = roomKg < unitMassKgOf();
    const trip = { ...mission, caughtUnits };
    if (!fishingMissionNeedsSell(trip, { holdFull: full })) {
      // Still fishing: the net is hers to work, and the manual fishing keeps working exactly as it
      // did (S440). The mission only watches the count.
      state.missions = withMission(state.missions, captainId, trip);
      return;
    }
    // The trip is full: the buyer is the nearest own or neutral port that BUYS the catch (S442).
    const buyer = nearestFishingBuyer({
      yards: state.world?.yards,
      point: position,
      world: state.world,
      shipyards: state.world?.shipyards,
    });
    if (!buyer) {
      // No fishmonger on this map: the trip keeps its catch and waits, and the banner says so once.
      if (atHelm) showBanner(t("sea.banner.fishingNoBuyer"), "info", 3200);
      state.missions = withMission(state.missions, captainId, trip);
      return;
    }
    const heading = { ...trip, phase: FISHING_MISSION.phase.toSell, sellYardId: buyer, caughtUnits };
    setFishing({ ...fishingOf(captainId), active: false, progress: 0 }, captainId);
    state.missions = withMission(state.missions, captainId, heading);
    sailTo(tradeOrder(buyer, position, state.world));
    return;
  }

  if (mission.phase === FISHING_MISSION.phase.toSell) {
    const yardId = yardAtHull(position);
    if (!yardId || yardId !== mission.sellYardId) {
      sailTo(tradeOrder(mission.sellYardId, position, state.world));
      return;
    }
    const hold = holdOfCaptain(captainId);
    const sale = sellFishingMission({ mission, yardId, markets, hold });
    if (!sale) {
      // A quay that takes her in but cannot buy the catch is no buyer: she turns for the ground and
      // the next round finds the port the market really has.
      state.missions = withMission(state.missions, captainId, { ...fishingMissionToGround(mission), sellYardId: null });
      return;
    }
    // S424: the port she sold into is that many units fuller, and the memory is the sea's.
    state.markets = { ...markets, [yardId]: sale.memory };
    state.gold = creditPurse(state, sale.earned).gold;
    writeCaptainHold(captainId, sale.hold);
    state.missions = withMission(state.missions, captainId, sale.mission);
    showBanner(
      t("sea.banner.fishingSold", { units: fmtInt.format(sale.units), gold: fmtInt.format(sale.earned) }),
      "good",
      2600,
    );
    sailTo(destinationOrder(sale.mission.ground, position));
  }
}

/** The kg one unit of the catch weighs, from the model (S113). */
function unitMassKgOf() {
  return unitMassKg();
}

/**
 * Work every fishing mission afloat (S446), the way `workTradeMissions` works the merchant ones.
 *
 * Called once per frame after the world stepped. A mission of one kind never runs the other's loop,
 * which is what makes S447's "one captain, one mission" true in practice and not only on paper.
 */
function workFishingMissions(dt) {
  if (!state.world || state.gameOver || state.watcher) return;
  for (const captainId of Object.keys(state.missions ?? {})) {
    const mission = normaliseFishingMission(missionOf(state.missions, captainId));
    if (!mission) continue;
    const atHelm = captainId === state.runtimeShip?.id;
    const parked = state.squadrons.find((squadron) => squadron.id === captainId) ?? null;
    const position = atHelm ? state.world.ship : parked?.ship;
    if (!position) continue;
    // S410: her mission is her order, so the quay never holds her.
    sailMerchantIfMoored(captainId, position);
    // The net itself: only the captain under the helm fishes by hand today (S440), so only she can
    // fill a hold; a parked squadron's mission waits for the helm. That is the same rule the manual
    // fishing has always had, and inventing a second one here would be a second fishing.
    if (atHelm && mission.phase === FISHING_MISSION.phase.fishing) {
      // The net is the SAME net the manual key works (S440): the mission does not run a second
      // fishing. A player who stopped it with `p` keeps it stopped — the key and the mission share
      // one record, which is what makes S445's "while manually fishing it still stops" true.
      const hold = captainHold();
      const step = fishStep({ world: state.world, hull: state.world.ship, hold, fishing: fishingOf(), dt });
      setFishing(step.fishing);
      if (step.caught) {
        const store = hullByIdOf(state.runtimeShip?.id);
        if (store) {
          const loaded = { ...store.hull, manifest: step.hold.manifest, cargoKg: step.hold.cargoKg };
          store.store(loaded);
          seaHoldsChanged.add(loaded.id);
          if (state.world?.ship?.id === loaded.id) {
            state.world = { ...state.world, ship: { ...state.world.ship, manifest: loaded.manifest, cargoKg: loaded.cargoKg } };
          }
          showBanner(
            t("sea.banner.fishingCaught", {
              units: fmtInt.format(step.caught.units),
              good: t(`commodity.${step.caught.commodityId}`),
              kg: fmtInt.format(step.caught.kg),
            }),
            "gold",
            2600,
          );
        }
      }
      if (step.stopReason === FISHING_REFUSAL.holdFull) {
        // The hold is full: the phase above turns her for port on the next tick.
        setFishing({ ...fishingOf(), active: false, progress: 0 });
      }
    }
    workFishingMission(captainId, mission, position, atHelm);
  }
}

/**
 * Put every merchant afloat back on the business she was about (S389, S393).
 *
 * Called once per frame, after the world stepped. It is the sea and not the model that owns this
 * loop, because only the sea knows where the hulls are, which port each of them is inside, and
 * what the purse and the markets hold at this very moment. The mission itself is pure
 * (`trade-mission.js`): this only decides when to call it and what to do with the answer.
 */
/**
 * Take a merchant off the quay she is tied up at (S410).
 *
 * Mooring is what makes a hull wait for the player, and a merchant working a round has her order
 * already. The departure is the model's own (`departYard`), the same one the shipyard's Zarpar uses,
 * so the hull leaves with her escorts and with the anchor she has to appear at (S183-D).
 *
 * A hull whose yard is unknown is left alone: she is not tied up at a quay this sea can name.
 */
function sailMerchantIfMoored(captainId, position) {
  const hull = (state.fleet?.ships ?? []).find((ship) => ship.id === captainId) ?? null;
  if (!hull) return false;
  // An explicit null is the sea: she is already under way and there is nothing to do.
  if (hull.yardId === null) return false;
  const yardId = currentShipyard({ x: position.x, y: position.y }, state.world)?.id ?? null;
  if (!yardId) return false;
  const departed = departYard(state.fleet, yardId, captainId);
  if (!departed.departure) return false;
  state.fleet = departed;
  writeFleetSave();
  return true;
}

function workTradeMissions() {
  if (!state.world || state.gameOver || state.watcher) return;
  for (const captainId of Object.keys(state.missions ?? {})) {
    // S424: the market is read per captain, not once per frame. A mission that traded this tick has
    // moved the port, and the next merchant to be worked must see the port she left behind, or two
    // sales in the same frame would both be priced against the stock the first one already took.
    const markets = state.markets ?? {};
    const mission = missionOf(state.missions, captainId);
    if (!mission) continue;
    // S447: one captain, one mission — and each kind has its own loop. A fishing mission handed to the
    // merchant loop was re-planned as a trade route and parked as "waiting, no route" on the first
    // frame, which is exactly the kind of second order S447 exists to prevent.
    if (missionKindOf(mission) !== "trade") continue;
    // The squadron of that captain: the one at the helm, or one of the parked ones.
    const atHelm = captainId === state.runtimeShip?.id;
    const parked = state.squadrons.find((squadron) => squadron.id === captainId) ?? null;
    const position = atHelm ? state.world.ship : parked?.ship;
    if (!position) continue;
    // S410: a merchant is never held by the quay. She may carry a mooring written by an older build,
    // by the shipyard or by the boot; the mission is her order, so she puts to sea by herself the
    // first frame she is working a round. The player asked for it (verbatim): "yo no tengo que
    // decirle que zarpe, el zarpara sin que yo tenga que hacer nada".
    sailMerchantIfMoored(captainId, position);
    // A suspended merchant stays under the player's hand even after another captain takes the helm.
    if (parkedTradeOrders.has(captainId)) continue;

    // A mission with no pair in force chooses one (S390), at the yard she is at or on the water.
    let current = mission;
    if (mission.waitingReason === TRADE_MISSION.reason.noRoute || !mission.buyYardId || !mission.sellYardId || !mission.commodityId) {
      const plan = planTrade({
        yards: state.world.yards,
        markets,
        budget: mission.budget,
        // S451/S452: the mission's LIST is the whole input to the choice. The pair she is working
        // (`buyYardId`/`sellYardId`) is the round in force, not a restriction on the next one.
        allowedYards: mission.allowedYards,
        world: state.world,
      });
      if (!plan) {
        // Nothing worth sailing for right now: she waits where she is and the clock brings the
        // markets back (S119, S391).
        state.missions = withMission(state.missions, captainId, {
          ...mission,
          phase: TRADE_MISSION.phase.waiting,
          waitingReason: TRADE_MISSION.reason.noRoute,
        });
        continue;
      }
      current = { ...mission, ...plan, phase: TRADE_MISSION.phase.toBuy, waitingReason: null };
      state.missions = withMission(state.missions, captainId, current);
    }

    const yardId = yardAtHull(position);
    const target = missionDestination(current);
    const phase = current.phase;

    // Buying: only at the port of the phase, and only when she is really there.
    if (phase === TRADE_MISSION.phase.toBuy && yardId && yardId === current.buyYardId) {
      const bought = buyAtYard({ mission: current, yardId, markets, capacityKg: squadronCapacityKg(captainId) });
      if (bought) {
        // S424: the port she bought from is that many units poorer, and the memory is the SEA's: it
        // travels in `markets` with the rest of the save, so the next autosave carries the drained
        // yard and the free mission can find the way back a better plan than the way out.
        state.markets = { ...markets, [yardId]: bought.memory };
        state.missions = withMission(state.missions, captainId, bought.mission);
        applyMissionCargo(captainId, bought.mission);
        if (atHelm) state.activeOrder = tradeOrder(bought.mission.sellYardId, state.world.ship, state.world) ?? clearOrder();
        continue;
      }
    }

    // A no-margin wait retries the same sale without dropping its cargo or capital.
    const retrySale = phase === TRADE_MISSION.phase.waiting && current.waitingReason === TRADE_MISSION.reason.noMargin;
    // Selling: only at the port of the phase, and never at a loss (S391).
    if ((phase === TRADE_MISSION.phase.toSell || retrySale) && yardId && yardId === current.sellYardId) {
      const sold = sellAtYard({ mission: retrySale ? { ...current, phase: TRADE_MISSION.phase.toSell } : current, yardId, markets });
      if (sold) {
        // S424: and the port she sold into is that many units fuller, persisted the same way. A sale
        // that only waited for margin answers the memory she was handed, so this is a no-op then.
        state.markets = { ...markets, [yardId]: sold.memory };
        state.missions = withMission(state.missions, captainId, sold.mission);
        applyMissionCargo(captainId, sold.mission);
        // S414: with the switch on, the margin of the sale goes back to the common purse the moment
        // she sells. The mission's budget is untouched by the model in that mode, so the money is
        // credited here and nowhere else — cancelling still returns only the budget (S388).
        //
        // S418: the sea has no `savePurse` — the purse travels in the sea's own record and
        // `saveGame` writes it, reconciling against the stored figure. Calling a function that does
        // not exist here threw a ReferenceError on the first sale, inside the frame loop and outside
        // the guard of `updateWorld`, which killed `requestAnimationFrame`: the sea froze and a
        // reload brought it back. Leaving `goldSynced` untouched lets the next `saveGame` carry
        // the difference instead of erasing it.
        if (sold.toPurse > 0) {
          state.gold = creditPurse(state, sold.toPurse).gold;
        }
        if (atHelm) state.activeOrder = tradeOrder(sold.mission.buyYardId ?? target ?? null, state.world.ship, state.world) ?? clearOrder();
        if (sold.sold) showBanner(t("sea.banner.tradeSold", { gold: fmtInt.format(sold.earned) }), "good", 2200);
        else if (!retrySale) showBanner(t("sea.banner.tradeWaiting"), "info", 2200);
        continue;
      }
    }

    // Sailing: the order of the phase is what moves her. A squadron the player is steering is
    // suspended (S396) and keeps her mission without obeying it.
    const destination = missionDestination(current);
    if (!destination) continue;
    const wanted = tradeOrder(destination, position, state.world);
    if (!wanted) continue;
    if (atHelm) {
      const live = state.activeOrder;
      if (!live || live.kind !== ORDER.trade || live.yardId !== wanted.yardId) state.activeOrder = wanted;
    } else if (parked) {
      // A parked merchant sails her own trip (S264-A): the destination travels in her record.
      const live = parked.order?.destination;
      if (!live || live.kind !== ORDER.trade || live.yardId !== wanted.yardId) {
        state.world = withSquadronDestination(state.world, captainId, destinationOf(wanted));
      }
    }
  }
}

/**
 * Put the mission's manifest on the hulls of the squadron (S387).
 *
 * The load is the captain's hold (S114): the mission is hers, and every hull of the squadron
 * that is not the captain is an escort whose own hold the shipyard owns. Writing it on the
 * captain keeps the rule that a sinking costs what she carried (S116).
 */
function applyMissionCargo(captainId, mission) {
  writeCaptainHold(captainId, { manifest: mission.manifest });
}

/* ---------------------------------------------------------------- banner */

function showBanner(text, kind = "info", ms = 2200, detail = "") {
  // The detail is the second line: what the round is for (D3). A caller that passes none keeps the
  // banner exactly as it was.
  els.banner.textContent = text;
  if (detail) {
    const line = document.createElement("small");
    line.className = "sea-banner-detail";
    line.textContent = detail;
    els.banner.append(line);
  }
  els.banner.className = `sea-banner is-visible banner-${kind}`;
  state.ui.bannerUntil = performance.now() + ms;
}

function hideBannerIfDue(now) {
  if (state.ui.bannerUntil && now > state.ui.bannerUntil) {
    els.banner.classList.remove("is-visible");
    state.ui.bannerUntil = 0;
  }
}

/* ---------------------------------------------------------------- drawing */

function resizeCanvas() {
  const dpr = window.devicePixelRatio || 1;
  els.canvas.width = Math.round(window.innerWidth * dpr);
  els.canvas.height = Math.round(window.innerHeight * dpr);
  els.canvas.style.width = `${window.innerWidth}px`;
  els.canvas.style.height = `${window.innerHeight}px`;
  const ctx = els.canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // S152-C: a window that shrank must not leave a panel where nobody can reach it.
  clampSeaPanels();
}

/* ---------------------------------------------------------------- floating panels (S152) */

/**
 * The panels of the sea, floating.
 *
 * The player asked for it (verbatim): "haz los paneles que se ven en el mar flotantes", and
 * chose both behaviours (verbatim): "Las dos: arrastrables y plegables". The pure half —which
 * panels exist, where one may sit, what a saved layout means, which are folded— lives in
 * `src/model/sea-panels.js`. This half only touches the DOM.
 *
 * S273 is the rule that keeps this honest: the feature moves panels and hides their bodies. It
 * never touches what they say. Every readout keeps painting into the same element, folded or not.
 */
const seaPanels = {
  layout: {},
  drag: null,
  // S327: whether the PLAYER has taken the duel panel's fold over by hand. Until she does, the
  // fight decides it (unfolded in a fight, folded without one); after, her choice stands.
  duelByPlayer: false,
};

/** The element of each panel of the sea, read once; the screen's own ids decide them. */
function panelElements() {
  const found = {};
  for (const panel of SEA_PANELS) {
    const element = document.querySelector(`[data-panel="${panel.id}"]`);
    if (element) found[panel.id] = element;
  }
  return found;
}

/** The visible area a panel has to stay inside (S152-C). */
function panelView() {
  return { width: window.innerWidth, height: window.innerHeight };
}

/** The measured footprint of every panel, for the clamp. Falls back to the declared size. */
function panelSizes(elements = panelElements()) {
  const sizes = {};
  for (const panel of SEA_PANELS) {
    const element = elements[panel.id];
    if (!element) continue;
    const rect = element.getBoundingClientRect();
    // A panel that is not painted yet (hidden, or folded) has no rect to measure: the declared
    // footprint is the honest answer, and it is what the model clamps against.
    sizes[panel.id] = rect.width > 0 && rect.height > 0 ? { width: rect.width, height: rect.height } : panel.size;
  }
  return sizes;
}

/** Put every panel where the saved layout says, folded or not (S269, S270). */
function applySeaPanels() {
  const elements = panelElements();
  const view = panelView();
  let savedLayout = null;
  try {
    savedLayout = typeof localStorage === "undefined" ? null : localStorage.getItem(LAYOUT_KEY);
  } catch {
    // Unavailable storage leaves panels in their default layout.
  }
  seaPanels.layout = layoutFromRecord(savedLayout, { view, sizes: panelSizes(elements) });

  for (const [id, element] of Object.entries(elements)) {
    const entry = seaPanels.layout[id];
    // S281: only an entry with a real position moves the panel. An entry that carries just the
    // fold flag is a panel the player folded and never moved, so her CSS corner must still answer
    // for her — writing `${entry.x}px` on a missing coordinate is how she jumped to the top-left.
    const placed = entry && Number.isFinite(entry.x) && Number.isFinite(entry.y);
    if (placed) {
      element.style.left = `${entry.x}px`;
      element.style.top = `${entry.y}px`;
      // A panel placed by the player stops answering to its CSS corner on both axes, or the
      // corner it kept would win over the one it was given.
      element.style.right = "auto";
      element.style.bottom = "auto";
    } else {
      for (const property of ["left", "top", "right", "bottom"]) element.style[property] = "";
    }
    setPanelFolded(id, element, entry?.folded === true);
    // S385: a panel the player hid is not on the chart at all. It is a different state from the
    // fold: a folded panel still shows her title, a hidden one is gone, so she cannot be dragged,
    // folded or reached, and the corner she took belongs to the sea again.
    element.classList.toggle("is-panel-hidden", entry?.hidden === true);
  }
}

/** Fold or unfold one panel's body, leaving its handle in sight (S269).
 *
 * S273: the fold is a CSS state on the panel itself, never a change to its children. The game
 * hides and shows parts of these panels with `is-hidden` on every frame; a fold that also
 * wrote that class would be the screen contradicting itself.
 */
function setPanelFolded(id, element, folded) {
  element.classList.toggle("is-folded", folded);
  const button = element.querySelector("[data-panel-fold]");
  if (button) {
    button.setAttribute("aria-expanded", folded ? "false" : "true");
    button.setAttribute("aria-label", t(folded ? "sea.panels.unfold" : "sea.panels.fold"));
  }
}

/** Remember the whole layout, and never let a storage failure break the screen. */
function saveSeaPanels() {
  try {
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(seaPanels.layout));
  } catch {
    // A sea with no storage still sails; the panels just forget where they were.
  }
}

/** Pull every placed panel back into the visible area (S152-C, called on resize). */
function clampSeaPanels() {
  const elements = panelElements();
  const view = panelView();
  const sizes = panelSizes(elements);
  let moved = false;
  for (const [id, entry] of Object.entries(seaPanels.layout)) {
    // S281: an entry with no position is a panel the player folded and never moved. There is
    // nothing to clamp, and clamping her would read as (0,0) — the very defect this rule fixes.
    if (!Number.isFinite(entry.x) || !Number.isFinite(entry.y)) continue;
    const position = clampPanel(entry, sizes[id] ?? { width: 0, height: 0 }, view);
    if (position.x === entry.x && position.y === entry.y) continue;
    seaPanels.layout = withPanelAt(seaPanels.layout, id, position);
    moved = true;
    const element = elements[id];
    if (element) {
      element.style.left = `${position.x}px`;
      element.style.top = `${position.y}px`;
    }
  }
  if (moved) saveSeaPanels();
}

/** The fold button of a panel, added as a child of the panel itself (S269).
 *
 * S273: it must NOT live inside the handle. `applyStaticTranslations` rewrites the `textContent`
 * of every `[data-i18n]` node on boot, and the handles carry that attribute — a button nested in
 * one was erased the first time the language was applied, which is exactly what the smoke caught.
 * As a sibling, positioned in the panel's corner, it survives every translation pass.
 */
function addPanelFoldButton(element) {
  if (element.querySelector("[data-panel-fold]")) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "panel-fold";
  button.setAttribute("data-panel-fold", "");
  button.setAttribute("aria-expanded", "true");
  button.setAttribute("aria-label", t("sea.panels.fold"));
  button.addEventListener("click", (event) => {
    // S268: the title is the handle for dragging, so this click must not start a drag.
    event.stopPropagation();
    const id = element.dataset.panel;
    const folded = !element.classList.contains("is-folded");
    seaPanels.layout = foldPanel(seaPanels.layout, id, folded);
    setPanelFolded(id, element, folded);
    // S327: folding the duel by hand is the player taking over. From here on the fight does not
    // decide it, and the choice survives the fight ending.
    if (id === "duel") seaPanels.duelByPlayer = true;
    saveSeaPanels();
  });
  element.appendChild(button);
}

/** Whether the pointer is over the fold button, which never starts a drag (S268). */
const onFoldButton = (target) => target instanceof Element && target.closest("[data-panel-fold]") !== null;

/** Start dragging a panel by its handle (S152-A, S268). */
function startPanelDrag(event, element) {
  if (event.button !== 0 || onFoldButton(event.target)) return;
  const rect = element.getBoundingClientRect();
  seaPanels.drag = {
    id: element.dataset.panel,
    element,
    offsetX: event.clientX - rect.left,
    offsetY: event.clientY - rect.top,
  };
  element.classList.add("is-dragging");
  event.preventDefault();
}

/** Move the panel under the pointer, and let the model decide where it may sit (S270). */
function movePanelDrag(event) {
  const drag = seaPanels.drag;
  if (!drag) return;
  const rect = drag.element.getBoundingClientRect();
  const position = clampPanel(
    { x: event.clientX - drag.offsetX, y: event.clientY - drag.offsetY },
    { width: rect.width, height: rect.height },
    panelView(),
  );
  drag.element.style.left = `${position.x}px`;
  drag.element.style.top = `${position.y}px`;
  drag.element.style.right = "auto";
  drag.element.style.bottom = "auto";
  drag.position = position;
}

/** Drop the panel: the position it was left at is the one that is remembered. */
function endPanelDrag() {
  const drag = seaPanels.drag;
  if (!drag) return;
  seaPanels.drag = null;
  drag.element.classList.remove("is-dragging");
  if (drag.position) {
    seaPanels.layout = withPanelAt(seaPanels.layout, drag.id, drag.position);
    saveSeaPanels();
  }
}

/** Put every panel back to its corner, unfolded, and forget the saved layout (S272). */
function resetSeaPanels() {
  seaPanels.layout = {};
  // S272 + S327: ordering the panels is a decision of the player, and the player's choice wins over
  // the rule that folds the duel when there is no fight (S326). Without this the reset unfolded the
  // duel and the very next frame folded it again — `onDuelFight(false)` — and, worse, saved that
  // fold over the layout the reset had just deleted, so the button did not even forget it.
  seaPanels.duelByPlayer = true;
  try {
    localStorage.removeItem(LAYOUT_KEY);
  } catch {
    // Same as saving: a sea with no storage still sails.
  }
  applySeaPanels();
  // The unfold has to outlive the frame: `applySeaPanels` paints, and the fold is decided by the
  // duel panel's own update, which runs right after. Writing the layout now is what makes the
  // player's order the record the next boot reads.
  saveSeaPanels();
  showBanner(t("sea.panels.resetDone"), "info", 2400);
}

/** Wire the panels once, at boot: handles, fold buttons and the button that undoes it all. */
function wireSeaPanels() {
  const elements = panelElements();
  for (const element of Object.values(elements)) {
    addPanelFoldButton(element);
    const handle = element.querySelector("[data-panel-handle]");
    if (handle) {
      handle.addEventListener("mousedown", (event) => startPanelDrag(event, element));
    }
  }
  window.addEventListener("mousemove", movePanelDrag);
  window.addEventListener("mouseup", endPanelDrag);
  document.getElementById("panel-reset")?.addEventListener("click", resetSeaPanels);
  applySeaPanels();
}




/**
 * The sea's geography (S337), derived from the world's seed and cached in the state.
 *
 * The map is not saved: it is a pure function of the seed (S338), so a voyage carries her coast in
 * her seed. Rebuilt only when the seed changes, which is what keeps a reload, a new sea and a level
 * change from sharing one island layout.
 */
function terrainFor() {
  if (!state.world) return null;
  const seed = state.world.seed;
  if (state.terrain && state.terrainSeed === seed) return state.terrain;
  state.terrain = createTerrain({ seed });
  state.terrainSeed = seed;
  return state.terrain;
}

function drawSea(ctx) {
  const zone = zoneAtRadius(Math.hypot(state.world.ship.x, state.world.ship.y));
  const paint = ZONE_PAINT[zone.id] ?? ZONE_PAINT.costera;

  const width = window.innerWidth;
  const height = window.innerHeight;
  const gradient = ctx.createRadialGradient(
    width / 2, height / 2, height * 0.1,
    width / 2, height / 2, height * 0.85,
  );
  gradient.addColorStop(0, paint.shallow);
  gradient.addColorStop(1, paint.deep);
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  // S240: overlay the approved open-water pattern in screen-space logical pixels. It is an
  // alpha-only SVG, so the existing zone gradient remains the color and the old gradient is the
  // fallback if the image has not decoded yet.
  // The crests of the open-water tile are perpendicular to the wind (S-waves, the player's request):
  // the tile turns by the wind's direction plus a quarter turn, read from the same wind the sea uses.
  // S369: the sea says how hard it blows as well as which way. The DIRECTION is the tile's turn plus
  // its asymmetric crest (the abrupt edge sits on the downwind side); the STRENGTH is the opacity,
  // so a fresh wind reads at a glance and a calm one barely shows.
  const wind = state.world ? windAt(state.world.seed, state.world.timeS) : null;
  const waveAngle = wind ? waveTileAngle(wind.direction) : 0;
  const swell = waveSwell(wind ? wind.strengthKn : null);
  const oceanPattern = visualPattern(ctx, "ocean", 2, waveAngle);
  if (oceanPattern) {
    ctx.save();
    ctx.globalAlpha = 0.42 * swell;
    ctx.fillStyle = oceanPattern;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
  // The shoal pattern decorates the existing protected-water radius only; it reads the same
  // setting and never adds or changes a boundary. It is painted in screen-space at 2x tile
  // scale so the foam remains a calm map texture at every camera zoom.
  const shoalPattern = visualPattern(ctx, "shallow", 2);
  // This block runs before `view` is declared below, so it asks for the scale directly: reading
  // `view.scale` here was a ReferenceError inside the frame (S430, caught by smoke-sea-zoom).
  const shoalRadius = safeZoneRadiusM() * viewScale();
  if (shoalPattern && shoalRadius > 0) {
    const center = toScreen(0, 0);
    ctx.save();
    ctx.beginPath();
    ctx.arc(center.x, center.y, shoalRadius, 0, Math.PI * 2);
    ctx.clip();
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = shoalPattern;
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }

  ctx.save();
  const view = viewCenter();
  ctx.translate(width / 2, height / 2);
  ctx.scale(view.scale, view.scale);
  ctx.translate(-view.x, -view.y);

  // zone boundary rings and the edge of the known world
  for (const band of ZONE_BANDS) {
    ctx.beginPath();
    ctx.arc(0, 0, band.maxRadiusM, 0, Math.PI * 2);
    ctx.strokeStyle = paint.ring;
    ctx.lineWidth = 14;
    ctx.setLineDash([90, 60]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.beginPath();
  ctx.arc(0, 0, WORLD.radiusM, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(190,80,60,0.4)";
  ctx.lineWidth = 22;
  ctx.stroke();

  // S343, S344: the land, drawn from the model's geography and BEFORE the yards, so a shipyard sits
  // on her beach instead of under it. The shoal is painted as depth bands: the water has to pale
  // before it becomes a wall a hull cannot cross.
  drawTerrain(ctx, terrainFor(), {
    pxPerM: view.scale,
    bounds: {
      minX: view.x - width / (2 * view.scale), maxX: view.x + width / (2 * view.scale),
      minY: view.y - height / (2 * view.scale), maxY: view.y + height / (2 * view.scale),
    },
  });
  // S440: the caladero is marked on the water. The shoal is already painted (B6); what was missing
  // is the signal that it can be FISHED, and without a signal the activity does not exist.
  drawFishingGrounds(ctx, terrainFor());

  // A taken yard flies a warning instead of the anchor (S74).
  if (portClosed(state.fortCombat)) {
    ctx.beginPath();
    ctx.arc(0, 0, 150, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(161,60,44,0.85)";
    ctx.lineWidth = 22;
    ctx.stroke();
  }

  // The safe zone around the shipyard (S66): the water no hostile may enter.
  if (safeZoneRadiusM() > 0) {
    ctx.beginPath();
    ctx.arc(0, 0, safeZoneRadiusM(), 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(143,208,255,0.35)";
    ctx.setLineDash([60, 45]);
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "rgba(143,208,255,0.05)";
    ctx.fill();
  }

  // Every shipyard, from the table (S112): a new yard appears here without touching
  // this function, which is the whole point of the list being data.
  for (const yard of shipyardsOf(state.world)) {
    // A quay she has not lit is not on her sea yet (S167-E). S300: nor is a yard the map does not hold.
    if (!yardKnown(yard) || !yardInPlay(state.world, yard.id)) continue;
    // An anchor under the pointer says it can be entered (S163-G): a ring around the quay
    // and a brighter mark, so the player sees the sea answering her before she clicks.
    if (yard.id === hoveredYardId) {
      ctx.beginPath();
      ctx.arc(yard.x, yard.y, yard.mooringM * 1.25, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(255,226,150,0.9)";
      ctx.lineWidth = 26;
      ctx.stroke();
      ctx.lineWidth = 1;
    }
    // S256: the ring on the WATER says whose the yard is, in the same three colours the chart
    // uses — red enemy, blue neutral, green the player's. The player reported it (verbatim): "el
    // dibujo en el mar del astillero, no muestra los colores rojo, azul y verde". S254 had painted
    // the chart and stopped there, so from the helm every harbour looked the same brown.
    const ring = yardWaterRingColour(state.yards, yard.id);
    ctx.beginPath();
    ctx.arc(yard.x, yard.y, yard.mooringM, 0, Math.PI * 2);
    // The hover still lights her, without losing whose she is: the same colour, brightened.
    ctx.fillStyle = ring;
    ctx.globalAlpha = yard.id === hoveredYardId ? 1 : 0.85;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.arc(yard.x, yard.y, yard.mooringM * 0.64, 0, Math.PI * 2);
    // The inner disc is the same owner, deeper: the ring reads as a harbour, not a dot.
    ctx.fillStyle = ring;
    ctx.globalAlpha = 0.55;
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    // The font family must be a literal canvas understands: an unparsable `ctx.font` is
    // dropped silently and the anchor is painted at whatever size the context carried.
    ctx.font = "600 90px ui-sans-serif, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("⚓", yard.x, yard.y + 32);
    drawYardFlag(ctx, yard);
    // S290/S292: the player's own hulls tied up here are drawn in their berths, bow to the quay.
    drawMooredHulls(ctx, yard);
  }

  // A yard the enemy holds flies her colours over the anchor (S93): the player has to be
  // able to see, from the water, that the harbour she is sailing into is not hers.
  if (state.fortCombat && fortHeldByEnemy(state.fortCombat)) {
    ctx.beginPath();
    ctx.arc(0, 0, 190, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(161,60,44,0.9)";
    ctx.lineWidth = 16;
    ctx.setLineDash([40, 30]);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = "#a13c2c";
    ctx.font = "600 120px ui-sans-serif, system-ui, sans-serif";
    ctx.fillText("⚔", 0, 44);
  }

  drawRangeCircles(ctx);
  drawEncounters(ctx);
  drawWake(ctx);
  drawDestinationMark(ctx);
  drawPlayerShip(ctx);
  drawOtherCaptains(ctx);
  drawFx(ctx);

  ctx.restore();

  // The fog goes over the sea and under the HUD (S167-B): it is a veil on the water, not a
  // panel. It is drawn after the world restore so it can be painted in screen space, cell by
  // cell, and it only covers water the player has not lit.
  drawFog(ctx);

  // The floating bars are drawn in screen space, so a bar stays readable at any
  // camera scale instead of shrinking with the hull it belongs to (S21).
  drawShipBars(ctx);

  // Keep allied hulls visible even when the captain's stern bars overlap their station.
  ctx.save();
  const viewEscorts = viewCenter();
  ctx.translate(width / 2, height / 2);
  ctx.scale(viewEscorts.scale, viewEscorts.scale);
  ctx.translate(-viewEscorts.x, -viewEscorts.y);
  for (const escort of state.escorts) drawEscortShip(ctx, escort);
  for (const squadron of state.squadrons) {
    for (const escort of squadron.escorts ?? []) drawEscortShip(ctx, escort, { active: false });
  }
  ctx.restore();
}

/**
 * The fog of war, painted over the water (S167-B).
 *
 * The player asked for it (verbatim): "todo el mapa tiene niebla y no se ve ningun barco,
 * segun van navegando tus barcos vas descubriendo el mapa". So the sea starts covered and the
 * holes in the veil are exactly the cells the voyage has lit.
 *
 * The veil is drawn in SCREEN space, cell by cell, from the same grid the save uses: the
 * world is 5200 m across and a cell is 200 m, so the whole chart is 52 cells wide and the
 * loop is cheap. Only cells inside the known sea are painted, and the ones the player has
 * discovered are skipped — that is what makes the veil a map of her voyage rather than a
 * rectangle of paint over the screen.
 */
function drawFog(ctx) {
  if (!state.world || !fogEnabled()) return;
  const layer = fogLayer();
  if (!layer.mask.n) return;
  const { mask, canvas } = layer;
  const origin = toScreen(mask.x0 * mask.cellM, mask.y0 * mask.cellM);
  // S462: this function has no `view` of its own — it is called from `drawSea`, and reading that
  // local here was a ReferenceError inside the frame on every fogged sea. The scale is asked for
  // directly, the same way the shoal ring does, because a function that is not the caller cannot see
  // its locals. Caught by `smoke-fog`: the fog never painted and the frame step was skipped.
  const side = mask.n * mask.cellM * viewScale();
  ctx.save();
  // One pixel of the layer is one cell of the grid, and stretching it with smoothing is what
  // turns the staircase of 200 m squares into a soft edge: the browser interpolates between
  // the centres of neighbouring cells instead of repeating each one as a block.
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.globalAlpha = 0.93;
  ctx.drawImage(canvas, origin.x, origin.y, side, side);
  ctx.restore();
}

/** Whether a shipyard lies in water the player has lit (S167-E); always, with the fog off. */
function yardKnown(yard) {
  if (!state.world || !fogEnabled()) return true;
  return isDiscovered(state.world.discovered, yard);
}

/**
 * The fog over the minimap (S167-B). The canvas is already in world metres here, so each
 * undiscovered cell is one rectangle of the same grid the sea veil uses.
 */
function drawMinimapFog(ctx) {
  if (!state.world || !fogEnabled()) return;
  const layer = fogLayer();
  if (!layer.mask.n) return;
  const { mask, canvas } = layer;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.globalAlpha = 0.9;
  // The chart canvas is already in world metres here, so the layer lands where its cells are.
  ctx.drawImage(canvas, mask.x0 * mask.cellM, mask.y0 * mask.cellM, mask.n * mask.cellM, mask.n * mask.cellM);
  ctx.restore();
}

/**
 * Whether a hostile is already in the fight with any of our hulls (S167-G).
 *
 * The fog hides sails, not fights: once a hostile has engaged, she is shooting at the player
 * and disappearing from the panel would be the screen lying about the danger.
 */
function engagedWithFleet(encounter) {
  if (encounter?.combat?.status !== "fighting") return false;
  const hulls = [state.world.ship, ...state.escorts, ...state.squadrons.flatMap((squadron) => [squadron.ship, ...(squadron.escorts ?? [])])];
  return hulls.some((hull) => Math.hypot(hull.x - encounter.x, hull.y - encounter.y) <= COMBAT.engageRadiusM);
}

/**
 * The fog as a small image, one pixel per cell, rebuilt only when it changes (S167).
 *
 * The mask is computed in the model and painted here. It changes when the fleet lights more
 * sea or when a hostile in the fight moves, so the key is the count of lit cells (discovery
 * only grows, so the same count is the same sea) plus where each hostile sits to the nearest
 * 50 m. Everything else, including every frame the camera moves, reuses the same image.
 */
let fogLayerCache = { key: "", canvas: null, mask: { n: 0 } };

function fogLayer() {
  const known = normaliseDiscovered(state.world.discovered);
  const holes = engagedHostiles();
  const key = `${known.cells.length}|${holes.map((hole) => `${Math.round(hole.x / 50)},${Math.round(hole.y / 50)}`).join(";")}`;
  if (fogLayerCache.key === key && fogLayerCache.canvas) return fogLayerCache;
  const mask = fogMask({ known, radiusM: WORLD.radiusM, softness: 2, holes });
  const canvas = fogLayerCache.canvas ?? document.createElement("canvas");
  canvas.width = Math.max(1, mask.n);
  canvas.height = Math.max(1, mask.n);
  const layer = canvas.getContext("2d");
  const image = layer.createImageData(canvas.width, canvas.height);
  for (let at = 0; at < mask.alpha.length; at += 1) {
    image.data[at * 4] = 9;
    image.data[at * 4 + 1] = 14;
    image.data[at * 4 + 2] = 22;
    image.data[at * 4 + 3] = Math.round(mask.alpha[at] * 255);
  }
  layer.putImageData(image, 0, 0);
  fogLayerCache = { key, canvas, mask };
  return fogLayerCache;
}

/** The hostiles already in the fight with the fleet: the fog opens a clearing around each. */
function engagedHostiles() {
  if (!state.world) return [];
  return state.world.encounters.filter((encounter) => encounter.type === "enemy" && engagedWithFleet(encounter));
}

/** The nearest enemy the player can actually see (S167-E), for the proximity warning. */
function nearestVisibleEnemy() {
  if (!state.world) return null;
  let best = null;
  let bestDistance = Infinity;
  for (const encounter of state.world.encounters) {
    if (encounter.type !== "enemy") continue;
    if (!encounterVisible(encounter)) continue;
    const distance = Math.hypot(encounter.x - state.world.ship.x, encounter.y - state.world.ship.y);
    if (distance < bestDistance) {
      best = encounter;
      bestDistance = distance;
    }
  }
  return best ? { encounter: best, distance: bestDistance } : null;
}

/**
 * Whether the player may see this encounter right now (S167-E).
 *
 * With the fog off, always. With it on, a hull in water she has not lit is not hers to see,
 * and in water she has lit it depends on the rule she picked in the settings.
 */
function encounterVisible(encounter) {
  if (!state.world || !fogEnabled()) return true;
  // A hostile already in the fight is never hidden (S167-G). This is the one place that says
  // so, so the sea, the chart, the panel, the warning and the guns cannot disagree: with a
  // small reveal radius the panel listed a sail that was shooting at the player while the
  // water where she lay was painted over.
  if (engagedWithFleet(encounter)) return true;
  const fleet = [state.world.ship, ...state.escorts, ...state.squadrons.flatMap((squadron) => [squadron.ship, ...(squadron.escorts ?? [])])];
  return isVisible({
    enabled: true,
    known: state.world.discovered,
    rule: visibilityRule(),
    hull: encounter,
    fleet,
    contactM: FOG.contactM,
  });
}

/**
 * The mark of the order in force (S155-F): where the active squadron is sailing to, and how
 * far it still is. A crossing on the water, so the player can see the order she gave instead
 * of inferring it from the wake.
 */
function drawDestinationMark(ctx) {
  // S471: while the hand is steering, the mark is not painted.
  //
  // The player's words (verbatim): "cuando muevo la capitana con el raton, no es necesario marcar con
  // una x en un circulo el destino". The pointer already says where the destination is, and a mark
  // chasing it under the cursor is noise on top of the answer.
  if (state.steering) return;
  if (!state.activeOrder || !Number.isFinite(state.activeOrder.x) || !Number.isFinite(state.activeOrder.y)) return;
  const now = performance.now();
  const pulse = 0.6 + 0.4 * Math.sin(now / 320);
  ctx.save();
  ctx.translate(state.activeOrder.x, state.activeOrder.y);
  ctx.strokeStyle = state.activeOrder.kind === ORDER.pickUp
    ? `rgba(224,168,21,${0.5 + 0.5 * pulse})`
    : `rgba(143,208,255,${0.5 + 0.5 * pulse})`;
  ctx.lineWidth = 8;
  // A crossing: two strokes, drawn in world units so it keeps its size relative to the sea.
  const arm = 70;
  ctx.beginPath();
  ctx.moveTo(-arm, -arm);
  ctx.lineTo(arm, arm);
  ctx.moveTo(arm, -arm);
  ctx.lineTo(-arm, arm);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 110, 0, Math.PI * 2);
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();
}

/**
 * Every captain that is not holding the helm (S155-C), drawn with her own hull and colours
 * and marked so the player can tell which command she is looking at.
 *
 * The active captain has her own renderer (`drawPlayerShip`) because she carries the helm
 * indicator. These do not: they are hulls under a standing order, and the ring around them
 * is the only thing that says "this one is a captain too, and you can take her".
 */
function drawOtherCaptains(ctx) {
  const now = performance.now();
  for (const squadron of state.squadrons) {
    const ship = squadron.ship;
    if (!ship || !Number.isFinite(ship.x) || !Number.isFinite(ship.y)) continue;
    const record = (state.fleet?.ships ?? []).find((entry) => entry.id === squadron.id) ?? null;
    drawHullShape(ctx, ship, record?.hullId ?? state.runtimeShip.hullId, { ring: true, now });
  }
}

/**
 * Draw an approved top-down atlas hull inside an already translated/heading-rotated canvas.
 * The sprite points north (-Y); the sea's procedural hull points east (+X), so the constant
 * quarter-turn is presentation-only and the ship's stored heading is untouched.
 */
function drawAtlasHull(ctx, hullId, faction, len, beam, alpha = 1) {
  const source = hullFrame(hullId, faction);
  if (!source) return false;
  // The atlas cell contains transparent padding around the painted hull. Scale the full cell
  // so its visible bounds track the existing length/beam dimensions while staying centred.
  const width = beam * 6;
  const height = len * 2;
  ctx.save();
  ctx.rotate(Math.PI / 2);
  ctx.globalAlpha *= alpha;
  const drawn = drawVisualFrame(ctx, source.key, source, {
    x: -width / 2,
    y: -height / 2,
    width,
    height,
  });
  ctx.restore();
  return drawn;
}

/**
 * The hull of any captain, drawn the same way whoever she is (S155-C). `ring` marks the ones
 * the player can take the helm of, which is every captain she is not already steering.
 */
function drawHullShape(ctx, ship, hullId, { ring = false, now = 0 } = {}) {
  const hull = hullById(hullId);
  // S186: one rule for the whole sea, ours and theirs alike.
  const { length: len, beam } = shipDrawSize(hull);

  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.heading ?? 0);

  if (!drawAtlasHull(ctx, hullId, "ally", len, beam)) {
    ctx.beginPath();
    ctx.moveTo(len * 0.5, 0);
    ctx.lineTo(len * 0.1, -beam * 0.5);
    ctx.lineTo(-len * 0.5, -beam * 0.42);
    ctx.quadraticCurveTo(-len * 0.56, 0, -len * 0.5, beam * 0.42);
    ctx.lineTo(len * 0.1, beam * 0.5);
    ctx.closePath();
    ctx.fillStyle = "#3c5a7a";
    ctx.fill();
    ctx.strokeStyle = "#101c2a";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.strokeStyle = "#d9d2c2";
    ctx.lineWidth = 4;
    for (const t of [-0.2, 0.05, 0.22]) {
      ctx.beginPath();
      ctx.moveTo(len * t, -beam * 0.34);
      ctx.lineTo(len * t, beam * 0.34);
      ctx.stroke();
    }
  }

  // Every hull in the fleet flies the captain's colours (S72).
  const captainHull = captainShip(state.fleet)?.hullId ?? state.runtimeShip.hullId;
  drawFlag(ctx, flagFor({ hullId, isFleet: true, captainHullId: captainHull, country: playerCountry }), {
    x: -len * 0.3,
    size: 22,
  });
  ctx.restore();

  if (!ring) return;
  // A captain the player is not steering: a pulsing ring in the fleet's colour, so a sea with
  // three commands is readable at a glance instead of three identical hulls.
  const pulse = 0.5 + 0.5 * Math.sin(now / 420);
  ctx.save();
  ctx.beginPath();
  ctx.arc(ship.x, ship.y, len * 0.85, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(143,208,255,${0.25 + 0.45 * pulse})`;
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.restore();
}

/* ---------------------------------------------------------------- floating bars (S21) */

const BAR = {
  /** Condition block, above the hull. */
  width: 108,
  /** Per-beam blocks, one on each side of the hull. */
  sideWidth: 54,
  /** Screen px of clear water kept between a hull's centre and the nearest block edge. */
  hullClear: 26,
  /**
   * The "already dealt" backdrop is read in full broadsides of the scale: four of
   * them is what COMBAT.damageScale is calibrated to sink a reference hull with.
   */
  dealtVolleys: 4,
  height: 6,
  gap: 3,
  padding: 5,
  hull: "#a13c2c",
  rigging: "#3d6fa8",
  crew: "#2f6b47",
  ready: "#e0a815",
  dealt: "rgba(224,168,21,0.28)",
  /** The part of a condition bar that was just lost (S52). */
  trail: "#f5e6c8",
  reload: "#9fc7e8",
  track: "rgba(10,18,28,0.62)",
  frame: "rgba(244,239,228,0.22)",
  /** The danger number over the condition block (S142): a calm sand, not a warning red. */
  danger: "#bfe3c9",
  dangerBack: "rgba(8,14,22,0.72)",
};

/** Whether the danger number is painted at all (S142-D): the player's switch, read live. */
function dangerVisible() {
  return Number(DANGER.show) > 0;
}

/**
 * The danger badge of one hull (S142-C): the number, in screen space, centred over the
 * condition block of the hull. It is a label like the bars are, painted with the same
 * scale for every ship, so two hulls can be compared at a glance.
 */
function drawDangerBadge(ctx, centreX, centreY, rowCount, danger) {
  // The badge is a label: an unreadable number paints nothing instead of a NaN (S142).
  const value = dangerLabel(danger);
  if (value === null) return;
  const text = fmtInt.format(value);
  ctx.save();
  // An invalid family is dropped silently and the number inherits the previous font size,
  // which painted the badge far wider than its box.
  ctx.font = "600 11px ui-sans-serif, system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const width = ctx.measureText(text).width + 10;
  const height = 14;
  const blockHeight = rowCount * (BAR.height + BAR.gap) + BAR.padding * 2 - BAR.gap;
  // Just above the block, so it never covers the bars it belongs to.
  const y = centreY - blockHeight / 2 - height / 2 - 2;
  ctx.fillStyle = BAR.dangerBack;
  ctx.fillRect(centreX - width / 2, y - height / 2, width, height);
  ctx.strokeStyle = BAR.frame;
  ctx.lineWidth = 1;
  ctx.strokeRect(centreX - width / 2 + 0.5, y - height / 2 + 0.5, width - 1, height - 1);
  ctx.fillStyle = BAR.danger;
  ctx.fillText(text, centreX, y);
  ctx.restore();
}

/** World metres to screen pixels, without the camera translation. */
function toScreen(x, y) {
  const view = viewCenter();
  return {
    x: window.innerWidth / 2 + (x - view.x) * view.scale,
    y: window.innerHeight / 2 + (y - view.y) * view.scale,
  };
}

/**
 * Screen pixels back to world metres (S155-E). The camera always looks at the squadron under
 * the helm, so this is the inverse of `toScreen` and the only way a click can name a point of
 * the sea.
 */
function toWorld(px, py) {
  const view = viewCenter();
  return {
    x: view.x + (px - window.innerWidth / 2) / view.scale,
    y: view.y + (py - window.innerHeight / 2) / view.scale,
  };
}

/**
 * The mouse picks a captain (S155-E): a click on one of them takes the helm, and a click on
 * open water is not an order, so it leaves the command alone.
 *
 * The radius is generous on purpose. A captain is drawn about 28 px long, and asking the
 * player to hit that on a moving sea is a game of reflexes, not a choice of command.
 */
const CAPTAIN_CLICK_RADIUS_M = 90;

function squadronAtPointer(event) {
  if (!state.world || !els.canvas) return null;
  const rect = els.canvas.getBoundingClientRect();
  const at = toWorld(event.clientX - rect.left, event.clientY - rect.top);
  return nearestSquadron(state.world, at, CAPTAIN_CLICK_RADIUS_M);
}

/**
 * The reach of a click on an anchor, in metres (S163-G).
 *
 * The anchor is drawn 110 m across, which is 44 px at the camera's 0.4 px/m. A yard has no
 * hurry and no helm to take, so the reach is generous on purpose: the player aims at a mark
 * on a moving sea, and the sea has nothing else at an anchor to confuse it with.
 */
const YARD_CLICK_RADIUS_M = 320;

/** The yard the pointer is over right now, so the anchor says it can be entered (S163-G). */
let hoveredYardId = null;

/**
 * The room a shipyard opens on when entered from the water (S163-D).
 *
 * From the sea a captain may well be far from the yard she is looking at, and the only room
 * that works without a hull tied up there is the one that buys one. Opening on the fleet, as
 * the shipyard does when the player walks in, would greet her with a list of actions every
 * one of which is refused.
 */
const SHIPYARD_ENTRY_SCREEN = "flota";

/** The shipyard whose anchor the pointer is over, or null (S163-G). */
function yardAtPointer(event) {
  if (!state.world || !els.canvas) return null;
  const rect = els.canvas.getBoundingClientRect();
  const at = toWorld(event.clientX - rect.left, event.clientY - rect.top);
  const yard = nearestShipyard(at, YARD_CLICK_RADIUS_M, state.world);
  // S300: a yard the conquest map does not hold cannot be sailed to.
  return yard && yardInPlay(state.world, yard.id) ? yard : null;
}

/**
 * Enter a shipyard from the water (S163-A).
 *
 * The player asked for it (verbatim): "cuando estamos en el mar, si cliqueamos en el icono de
 * un astillero, entrar en el". So a click on an anchor is a way into that yard, from wherever
 * the captain happens to be. Whether she is tied up there or merely visiting is the
 * shipyard's business, not this click's: the yard is opened on that id and decides.
 *
 * The voyage is saved first, exactly as the arrival rule does, so the shipyard reads the sea
 * as it stands. Nothing is moved: a visit does not sail the captain anywhere (S163-C).
 */
/**
 * The name of a yard as the player sees it (S133-B).
 *
 * A yard has no `name` of her own: she ships with a `nameKey` and the player may rename her, so
 * reading `yard.name` printed an empty string — every banner that named a shipyard read "el "
 * and stopped. The rule for the name already exists (`yardDisplayName`: the player's, else the
 * shipped one translated), so this asks it instead of reading a field that was never there.
 */
function yardNameOfId(yardId) {
  const yard = yardId ? shipyardById(yardId) : null;
  if (!yard) return String(yardId ?? "");
  let names = {};
  try {
    names = parseYardNames(localStorage.getItem("barcos:yard-names:v1"));
  } catch {
    /* storage disabled: the shipped name is the name */
  }
  return yardDisplayName(yard, names, t);
}

/**
 * Whether a yard can be entered (S226-A, S241).
 *
 * The rule is the model's, so the sea and the shipyard screen cannot drift apart: `yardEnterable`
 * asks the map whose the yard is AND the fort whether her port is open. This used to be written
 * here, and the arrival below and the shipyard screen each wrote their own half of it — which is
 * exactly how an enemy yard nobody had fought yet stayed enterable.
 */
function yardIsOurs(yardId) {
  return yardEnterable(state.yards, yardId);
}

/**
 * Whether the fort of one yard is in enemy hands (S230-B), read from that yard's own record.
 *
 * `state.fortCombat` is the yard the screens are working with, which is not always the one being
 * asked about: the player can click an anchor on the chart while another yard's fort is the
 * active one. So this reads the map, and falls back to the active fort only when the map has no
 * record for that yard at all.
 */
function yardHeldByEnemy(yardId) {
  // The rule is the model's (S230-B), so the two screens cannot drift apart. The active fort is
  // the fallback for a save whose map has no record of that yard yet.
  if (yardPortClosed(state.yards, yardId)) return true;
  const active = yardId && yardId === state.activeYardId ? state.fortCombat : null;
  return portClosed(active);
}

/**
 * The fort record of ONE yard, for the chart (S303).
 *
 * The chart used to ask `state.fortCombat` about every yard, and that is whichever yard is active
 * — the one whose fort is in the fight, or the one the captain is moored at, or the nearest enemy
 * yard in gun reach (`activeYardId`). So while the player bombarded an enemy port, the garrison
 * bar of that port was painted over her own home harbour, and the port actually falling showed
 * nothing at all.
 *
 * With a map, each yard answers with her own record. Without a map there is only the shipped
 * mode's single fort, and that one belongs to the home port, which is the only yard it has.
 */
function yardFortRecord(yard) {
  const own = state.yards?.forts?.[yard.id];
  if (own) return own;
  if (state.yards) return null;
  return yard.home ? state.fortCombat : null;
}

function enterShipyard(yard) {
  if (!state.world || !yard) return false;
  // S226-A: a yard that is not the player's cannot be entered. The player's decision (verbatim):
  // "que no podre entrar en el hasta que despues de combatir, se rindan". Rending the garrison IS
  // taking the yard, so the door opens by itself the moment it changes hands.
  if (!yardIsOurs(yard.id)) {
    showBanner(t("sea.banner.yardClosed", { yard: yardNameOfId(yard.id) }), "danger", 3000);
    return false;
  }
  saveGame();
  // The yard on screen travels in the hash, so the shipyard opens on the one that was
  // clicked instead of falling back to the captain's own water (S163-A).
  window.location.href = `./index.html#${SHIPYARD_ENTRY_SCREEN}:${yard.id}`;
  return true;
}

/**
 * The chart is dragged with the mouse (S378).
 *
 * The player asked for it (verbatim): "para movernos por el mapa... vamos a implementar podernos
 * mover con el raton, si clicando en un punto vacio, y manteniendo el boton presionado, movemos el
 * mapa", and chose what happens on release (verbatim): "si arrastrar, el mapa queda donde quede, pero
 * si luego haces un click simple la capitana va donde des el click".
 *
 * So the gesture is a LOOK: it moves the camera and nothing else. The camera starts from the captain
 * when the view was following her, because a drag that begins from "no camera" would have to invent
 * a point to slide from. The flag `state.chartDrag` is what the click handler reads to know the
 * mouseup that follows was the end of a drag and not a destination.
 */
let chartPress = null;

// S473: the browser's own menu does not belong on the water.
//
// The player reported it (verbatim, with a screenshot of "Save Image As… / Copy Image"): "me sale este
// dialogo cuando le doy al boton derecho". The chart's drag moved to the right button in S469, so the
// right button is now a CONTROL of the sea — and a control that opens "Save Image As" on every press
// is the browser interrupting the game.
//
// It is prevented on the canvas only, not on the page: the menu is still useful over the panels, and
// taking it away from the whole document would be the sea deciding for the rest of the screen.
els.canvas?.addEventListener("contextmenu", (event) => {
  event.preventDefault();
});

els.canvas?.addEventListener("mousedown", (event) => {
  // S378: a new press starts a new gesture, so the flag a previous drag left cannot swallow it.
  state.chartDrag = false;
  // S469: the chart's drag is the RIGHT button now.
  //
  // The player's decision (verbatim): "cambiamos el movimiento del mapa al boton derecho y la
  // capitana al izquierdo". The two gestures are the same physical move, so they cannot be told
  // apart by where the press starts; a button each needs no modifier and no mode.
  if (!state.world || state.gameOver || event.button !== 2) return;
  // A press on a captain or an anchor is not a drag: those are clicks, and they have owners.
  if (yardAtPointer(event) || squadronAtPointer(event)) {
    chartPress = null;
    return;
  }
  const rect = els.canvas.getBoundingClientRect();
  chartPress = {
    px: event.clientX - rect.left,
    py: event.clientY - rect.top,
    // Where the chart is now: the captain's water when the view follows her, the looked-at point
    // when it does not.
    camera: { ...viewCenter() },
    dragged: false,
  };
});

/**
 * Steering the captain with the left button (S469).
 *
 * The player asked for it (verbatim): "si cliqueo y dejo el boton apretado, muevo el lugar de destino
 * de la capitana, con lo que puede dirigir a la capitana con el raton, en vez de con las teclas", and
 * settled which button does what (verbatim): "cambiamos el movimiento del mapa al boton derecho y la
 * capitana al izquierdo".
 *
 * So the left button ORDERS and the right one LOOKS. A press on a captain or an anchor is still a
 * click with an owner, and a press that never travels is the click that already gave a destination:
 * this gesture only takes over once the hand has moved past the threshold the chart's drag uses, so a
 * click stays a click.
 */
let steerPress = null;

els.canvas?.addEventListener("mousedown", (event) => {
  if (event.button !== 0) return;
  if (!state.world || state.gameOver) return;
  // The press that picks a captain or opens a yard belongs to them, not to the steering.
  if (yardAtPointer(event) || squadronAtPointer(event)) {
    steerPress = null;
    return;
  }
  const rect = els.canvas.getBoundingClientRect();
  steerPress = { px: event.clientX - rect.left, py: event.clientY - rect.top, steering: false };
});

els.canvas?.addEventListener("mousemove", (event) => {
  if (!steerPress || !state.world || state.gameOver) return;
  const rect = els.canvas.getBoundingClientRect();
  const pointer = { x: event.clientX - rect.left, y: event.clientY - rect.top };
  const view = viewCenter();
  const next = steerDestination({
    pointer,
    view,
    size: { width: rect.width, height: rect.height },
    sea: { radiusM: WORLD.radiusM },
    press: steerPress,
  });
  if (!next.steering) return;
  steerPress.steering = true;
  // S471: while the hand steers, the marker is not painted — the pointer already says where the
  // destination is. `state.steering` is what the draw reads.
  state.steering = true;
  // S471: published for the browser smoke, the way the zoom and the view box already are. Read-only.
  window.__seaSteering = true;
  if (!next.ok) return;
  // The order is the click's own (S472): same rule, same water, same refusals.
  const order = destinationOrder({ x: next.x, y: next.y }, state.world.ship);
  if (order) state.activeOrder = order;
});

window.addEventListener("mouseup", (event) => {
  if (event.button !== 0) return;
  const press = steerPress;
  steerPress = null;
  state.steering = false;
  window.__seaSteering = false;
  if (!press?.steering) return;
  // A steering gesture does not also fire the click handler: the order is already given.
  state.chartDrag = true;
  const order = state.activeOrder;
  if (order?.kind === ORDER.destination) {
    showBanner(t("sea.banner.destination", { distance: fmtInt.format(Math.round(order.distanceM)) }), "info", 2200);
  }
});

/**
 * The wheel zooms the sea, toward the cursor (S430).
 *
 * The player asked for it (verbatim): "ademas estudiemos como con la rueda del raton poder hacer
 * zoom". Three things this handler must not do, each learned the hard way in this screen:
 *
 *   - let the page scroll: the canvas is fixed, so the body is the scroller and a wheel that is not
 *     prevented scrolls the document out from under the sea. `{ passive: false }` is what makes
 *     `preventDefault` legal at all.
 *   - move the sea during a drag: the press stored the camera it started from, so a wheel mid-drag
 *     would fight the hand and the map would jump. The drag owns the camera until it ends.
 *   - throw before the world exists: the wheel fires on a slow boot, and a throw here reaches the
 *     frame loop's net and fills the screen with failure banners (S418).
 */
els.canvas?.addEventListener("wheel", (event) => {
  if (!state.world || state.gameOver) return;
  event.preventDefault();
  if (chartPress) return;
  const direction = event.deltaY < 0 ? "in" : "out";
  const rect = els.canvas.getBoundingClientRect();
  const next = zoomCamera(
    { camera: viewCenter(), scale: viewScale() },
    {
      pointer: { x: event.clientX - rect.left, y: event.clientY - rect.top },
      view: { width: rect.width, height: rect.height },
      direction,
      radiusM: WORLD.radiusM,
    },
  );
  // The camera becomes explicit even when the view was following the captain: zooming is a look,
  // and a look that is undone by the next frame (because `state.camera` was still null) is a zoom
  // the player cannot keep.
  state.zoomScale = next.scale;
  state.camera = next.camera;
  // S430: the scale is published for the browser smokes. A zoom is invisible to a pixel count (a
  // hull is small on a big sea) and the distance between two points needs the camera, so the honest
  // probe is the number itself. Read-only, and nothing in the game reads it back.
  window.__seaZoom = viewScale();
  // S430: the chart's view box is a rectangle a pixel count cannot see reliably on a 170 px chart,
  // so the screen publishes whether it drew one. Read-only; nothing in the game reads it back.
  window.__seaViewBox = viewBoxRect();
}, { passive: false });

// S430: the scale is readable before the first wheel too, which is what makes "it started here" a
// fact a smoke can assert instead of a guess.
window.__seaZoom = viewScale();

els.canvas?.addEventListener("mousemove", (event) => {
  if (!chartPress || !state.world || !els.canvas) return;
  const rect = els.canvas.getBoundingClientRect();
  const at = { px: event.clientX - rect.left, py: event.clientY - rect.top };
  if (!isDrag({ press: chartPress, at })) return;
  chartPress.dragged = true;
  state.chartDrag = true;
  state.camera = dragCamera(chartPress, at, WORLD.radiusM).camera;
  els.canvas.style.cursor = "grabbing";
});

/**
 * End of a drag: the view stays where it was dropped (S378), which is the player's own choice —
 * "el mapa queda donde quede". The captain is NOT ordered anywhere: dragging looks at the sea, it
 * does not sail it.
 */
function endChartDrag() {
  if (!chartPress) return;
  const dragged = chartPress.dragged;
  chartPress = null;
  if (!dragged) return;
  if (els.canvas) els.canvas.style.cursor = "";
  showBanner(t("sea.banner.cameraDrag"), "info", 1600);
  // S378: the click that follows belongs to the drag, so it must not name a destination. The flag is
  // NOT cleared here: a timer raced the click (measured, the drag moved the sea and the order was
  // written anyway — only the accidental position of the pointer hid it). It is cleared by the click
  // it protects, or by the next press, so the rule is a fact and not a timing.
}

window.addEventListener("mouseup", endChartDrag);

/**
 * The anchor under the pointer lights up, and the cursor says it is a way in (S163-G).
 *
 * Without this the sea gave no sign that an anchor was anything but scenery: the only way
 * into a shipyard was to sail into the home port and let the arrival rule fire.
 */
els.canvas?.addEventListener("mousemove", (event) => {
  if (!state.world || !els.canvas) return;
  const yard = yardAtPointer(event);
  hoveredYardId = yard?.id ?? null;
  els.canvas.style.cursor = yard ? "pointer" : "";
  showYardLabel(yard, event);
});

els.canvas?.addEventListener("mouseleave", () => {
  hoveredYardId = null;
  if (els.canvas) els.canvas.style.cursor = "";
  showYardLabel(null);
});

/**
 * Say the name of the yard under the pointer (S409).
 *
 * The player asked for it (verbatim): "cuando pase el raton por un astillero me tiene que decir el
 * nombre de ese astillero". The sea lit the anchor on hover and said nothing about WHICH harbour it
 * was, so two yards side by side were the same ring.
 *
 * The label follows the pointer instead of the anchor because the pointer is where the player is
 * looking, and it is a DOM element rather than canvas text so it can be read by a screen reader and
 * measured by a test. A yard with no name to give hides the label instead of showing an empty plate.
 */
function showYardLabel(yard, event = null) {
  const label = els.yardLabel;
  if (!label) return;
  const name = yard ? yardNameOfId(yard.id) : "";
  if (!name) {
    label.classList.add("is-hidden");
    label.textContent = "";
    return;
  }
  label.textContent = name;
  label.classList.remove("is-hidden");
  if (!event || !els.canvas) return;
  // Placed above the pointer, and kept inside the window: a label half off the screen is a label
  // the player cannot read.
  const rect = els.canvas.getBoundingClientRect();
  const x = Math.min(window.innerWidth - 16, Math.max(16, event.clientX - rect.left));
  const y = Math.max(16, event.clientY - rect.top - 18);
  label.style.left = `${x}px`;
  label.style.top = `${y}px`;
}

els.canvas?.addEventListener("click", (event) => {
  // S378: a click that ended a drag is the end of a look, never an order. The player chose it
  // plainly (verbatim): "si arrastrar, el mapa queda donde quede, pero si luego haces un click
  // simple la capitana va donde des el click".
  if (state.chartDrag) {
    // This click is the end of a drag, which is a look and not an order. Consumed exactly once.
    state.chartDrag = false;
    return;
  }
  // The anchor wins over a captain standing on it: a hull moored at a yard is not a
  // command to take, and the player aiming at the anchor means the yard.
  const yard = yardAtPointer(event);
  if (yard) {
    enterShipyard(yard);
    return;
  }
  const picked = squadronAtPointer(event);
  if (picked) {
    chooseSquadron(picked.id);
    return;
  }
  // S378: a plain click on open water is a destination. The player said it while choosing how a
  // drag ends (verbatim): "si arrastrar, el mapa queda donde quede, pero si luego haces un click
  // simple la capitana va donde des el click".
  giveDestinationAt(event);
});

/** The destination order under the pointer, if the click names one (S155-F, S378). */
function giveDestinationAt(event) {
  if (!state.world || state.gameOver) return false;
  const rect = els.canvas.getBoundingClientRect();
  const at = toWorld(event.clientX - rect.left, event.clientY - rect.top);
  const order = destinationOrder(at, state.world.ship);
  if (!order) return false;
  state.activeOrder = order;
  showBanner(t("sea.banner.destination", { distance: fmtInt.format(Math.round(order.distanceM)) }), "info", 2200);
  return true;
}

/**
 * A double click gives the active squadron a destination (S155-F).
 *
 * The point is where the player clicked, not the hull nearest to it: an order is a place on
 * the sea. A double click on another captain takes her helm instead, which is why the pick
 * wins over the order when both could fire.
 */
els.canvas?.addEventListener("dblclick", (event) => {
  if (!state.world || state.gameOver) return;
  const picked = squadronAtPointer(event);
  if (picked) {
    chooseSquadron(picked.id);
    return;
  }
  // S378: the plain click already gave this destination, so the double click is the same order
  // said twice. It stays because the habit of it is in the player's fingers.
  giveDestinationAt(event);
});

/**
 * The pick-up order (S155-G): the active captain works the golden buoys by herself. A second
 * press abandons the order, and with no buoy left the sea says so instead of doing nothing.
 */
function toggleCollectOrder() {
  if (!state.world || state.gameOver) return;
  if (state.activeOrder?.kind === ORDER.pickUp) {
    state.activeOrder = clearOrder();
    showBanner(t("sea.banner.collectOff", { name: state.runtimeShip.name }), "info", 2000);
    return;
  }
  const order = pickUpOrder(state.world.ship, state.world.encounters);
  if (!order) {
    showBanner(t("sea.banner.collectNone"), "info", 2000);
    return;
  }
  state.activeOrder = order;
  showBanner(t("sea.banner.collectOn", { name: state.runtimeShip.name }), "info", 2400);
}

/** True when the enemy is close enough to be fought, which is what "a tiro" means (S21). */
function inGunshot(encounter) {
  return Math.hypot(encounter.x - state.world.ship.x, encounter.y - state.world.ship.y) <= COMBAT.engageRadiusM;
}

function drawBar(ctx, x, y, share, color, { backdrop = null, width = BAR.width, trail = null } = {}) {
  ctx.fillStyle = BAR.track;
  ctx.fillRect(x, y, width, BAR.height);
  if (trail) {
    // What the bar just lost stays in view behind the fill (S52), however short the bar
    // and however small the hit. At the very end of a bar it is drawn over the fill's end
    // instead of past the edge.
    const trailPx = Math.min(width, trailWidthPx(trail, width));
    if (trailPx > 0) {
      const start = Math.min(x + width * Math.min(1, Math.max(0, share)), x + width - trailPx);
      ctx.fillStyle = BAR.trail;
      ctx.fillRect(start, y, trailPx, BAR.height);
    }
  }
  if (backdrop !== null && backdrop > 0) {
    // the part of the bar already earned, behind the part that is ready now
    ctx.fillStyle = BAR.dealt;
    ctx.fillRect(x, y, width * Math.min(1, backdrop), BAR.height);
  }
  if (share > 0) {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, width * Math.min(1, share), BAR.height);
  }
  ctx.strokeStyle = BAR.frame;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, width - 1, BAR.height - 1);
}

/** Size in screen px of a block with `rowCount` rows and bars `width` wide. */
function blockSize(rowCount, width) {
  return {
    w: width + BAR.padding * 2,
    h: rowCount * (BAR.height + BAR.gap) + BAR.padding * 2 - BAR.gap,
  };
}

/**
 * Where to centre a block so it sits on `angle` from the hull and just clears her:
 * the shortest distance along that direction at which the rectangle no longer
 * reaches `BAR.hullClear` px from the hull's centre, whatever the heading.
 */
function blockCentre(x, y, angle, size) {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const alongX = Math.abs(dx) > 1e-6 ? (size.w / 2 + BAR.hullClear) / Math.abs(dx) : Infinity;
  const alongY = Math.abs(dy) > 1e-6 ? (size.h / 2 + BAR.hullClear) / Math.abs(dy) : Infinity;
  const reach = Math.min(alongX, alongY);
  return { x: x + dx * reach, y: y + dy * reach };
}

/** Frame and rows of one block, drawn at a rectangle whose centre is given. */
function drawBlock(ctx, rows, centreX, centreY, width) {
  const blockWidth = width + BAR.padding * 2;
  const blockHeight = rows.length * (BAR.height + BAR.gap) + BAR.padding * 2 - BAR.gap;
  const left = centreX - blockWidth / 2;
  const top = centreY - blockHeight / 2;

  ctx.fillStyle = "rgba(8,14,22,0.55)";
  ctx.fillRect(left, top, blockWidth, blockHeight);
  ctx.strokeStyle = BAR.frame;
  ctx.lineWidth = 1;
  ctx.strokeRect(left + 0.5, top + 0.5, blockWidth - 1, blockHeight - 1);

  let cursor = top + BAR.padding;
  for (const row of rows) {
    drawBar(ctx, left + BAR.padding, cursor, row.share, row.color, {
      backdrop: row.backdrop ?? null,
      trail: row.trail ?? null,
      width,
    });
    cursor += BAR.height + BAR.gap;
  }
}

/** One lost-tramo state per condition bar, kept with its combatant (S52). */
const trailStates = new WeakMap();
/** World seconds that passed since the last frame was drawn: the tramo follows the world clock. */
let frameWorldDt = 0;

/** Step and return the lost-tramo state of one condition bar of `combatant`. */
function trailFor(combatant, key, share) {
  let states = trailStates.get(combatant);
  if (!states) {
    states = {};
    trailStates.set(combatant, states);
  }
  states[key] = stepTrail(states[key] ?? createTrail(share), share, frameWorldDt);
  return states[key];
}

/**
 * The bars of one hull (S21): the condition astern along her keel, and each beam's
 * damage and reload on its own side of her, so port and starboard are read where
 * they are instead of as one stack. Every block turns with the hull, because a
 * beam is a place on the ship, not a place on the screen. Condition sits on the
 * keel and the beams on the perpendicular, so the three never overlap.
 *
 * `danger` is the informational danger number of the hull (S142-C): it is painted as a
 * badge on the condition block, next to the bars, so every ship at sea carries it.
 * It is painted, never read back: no rule of the fight sees it (S142-B).
 */
function drawBarsFor(ctx, combatant, x, y, distanceM, heading, scale, widthShare = 1, danger = 0) {
  if (!combatant) return;
  // A tougher hull is drawn with longer condition bars than a light one (S59).
  const conditionWidth = Math.round(BAR.width * widthShare);

  const conditionRows = [
    { share: combatant.condition.hull / 100, color: BAR.hull, key: "hull" },
    { share: combatant.condition.rigging / 100, color: BAR.rigging, key: "rigging" },
    { share: combatant.condition.crew / 100, color: BAR.crew, key: "crew" },
  ].map((row) => ({ ...row, trail: trailFor(combatant, row.key, row.share) }));
  const stern = blockCentre(x, y, heading + Math.PI, blockSize(conditionRows.length, conditionWidth));
  drawBlock(ctx, conditionRows, stern.x, stern.y, conditionWidth);
  if (dangerVisible()) drawDangerBadge(ctx, stern.x, stern.y, conditionRows.length, danger);

  // One scale for every hull on screen (`scale`, in `sideCapacity` units): a bar is a
  // share of the strongest beam in view, not of its own ship, so a patache's
  // broadside reads as small next to a galleon's and the two can be compared.

  for (const side of ["babor", "estribor"]) {
    // Starboard bears at heading + 90°, port at heading - 90°, the same convention
    // sideForBearing uses.
    const sign = side === "estribor" ? 1 : -1;
    const angle = heading + sign * (Math.PI / 2);
    const rows = [
      {
        share: readyDamage(combatant, side, distanceM) / scale,
        backdrop: damageDealt(combatant, side) / (scale * BAR.dealtVolleys),
        color: BAR.ready,
      },
      { share: loadedShare(combatant, side), color: BAR.reload },
    ];
    const at = blockCentre(x, y, angle, blockSize(rows.length, BAR.sideWidth));
    drawBlock(ctx, rows, at.x, at.y, BAR.sideWidth);
  }
}

/**
 * Bars over the player's hull always, and over an enemy only once it is a target.
 * Every ship is measured against the same scale, and the player's guns are read at
 * the range of the nearest target, so both sides of a duel are on the same footing.
 */
function drawShipBars(ctx) {
  if (!state.world) return;

  const targets = [];
  for (const encounter of state.world.encounters) {
    if (!encounterVisible(encounter)) continue;
    if (encounter.type !== "enemy" || !encounter.combat) continue;
    if (encounter.combat.status !== "fighting") continue;
    if (!inGunshot(encounter)) continue;
    targets.push({
      combatant: encounter.combat,
      at: toScreen(encounter.x, encounter.y),
      distance: Math.hypot(encounter.x - state.world.ship.x, encounter.y - state.world.ship.y),
      heading: encounter.heading ?? 0,
      toughness: encounter.combat.hullToughness ?? 1,
    });
  }

  // A yard the enemy holds carries her garrison's bar among the hostiles (S93): the
  // player has to see how much of the occupation is left, because that is the fight.
  //
  // The bar is drawn from the yard itself with the occupiers' crew condition swapped in,
  // not from the bare occupation record: the renderer also reads her beams and the damage
  // they have dealt, and the occupation only records men. A record without `pieces` used
  // to crash the whole animation loop the moment the yard was on screen.
  const occupiedBar = occupiedFortCombatant();
  if (occupiedBar && inGunshot({ x: 0, y: 0 })) {
    targets.push({
      combatant: occupiedBar,
      at: toScreen(0, 0),
      distance: Math.hypot(state.world.ship.x, state.world.ship.y),
      heading: 0,
      toughness: state.fortCombat.hullToughness ?? 1,
    });
  }

  const nearest = targets.reduce((best, t) => Math.min(best, t.distance), Infinity);
  const gunRange = Number.isFinite(nearest) ? nearest : 0;
  const owned = [];
  if (state.playerCombat) {
    owned.push({
      combatant: state.playerCombat,
      at: toScreen(state.world.ship.x, state.world.ship.y),
      distance: gunRange,
      heading: state.world.ship.heading ?? 0,
      toughness: state.playerCombat.hullToughness ?? 1,
    });
  }
  // The escorts carry the same bars as the captain, but only while they are in the
  // fight (S54): in a tight formation their blocks would pile up under the captain's.
  // Only the enemies actually fighting count: combat is raised for the ones the captain
  // has engaged, and an escort answers nothing else (S54).
  const hostiles = state.world.encounters.filter(
    (encounter) => encounter.type === "enemy" && encounter.combat?.status === "fighting",
  );
  for (const escort of state.escorts) {
    if (!escort.combat) continue;
    if (!hasEnemyInGunshot(escort, hostiles, COMBAT.engageRadiusM)) continue;
    owned.push({
      combatant: escort.combat,
      at: toScreen(escort.x, escort.y),
      distance: gunRange,
      heading: escort.heading ?? 0,
      toughness: escort.combat.hullToughness ?? 1,
    });
  }
  // Escorts first, the captain on top of them: her bars are the ones to read.
  const ships = [...owned.slice(1), ...owned.slice(0, 1), ...targets];

  let scale = 1;
  let referenceToughness = 0;
  for (const ship of ships) {
    referenceToughness = Math.max(referenceToughness, ship.toughness);
    for (const side of ["babor", "estribor"]) {
      scale = Math.max(scale, sideCapacity(ship.combatant, side, ship.distance));
    }
  }

  for (const ship of ships) {
    drawBarsFor(
      ctx,
      ship.combatant,
      ship.at.x,
      ship.at.y,
      ship.distance,
      ship.heading,
      scale,
      hullBarShare(ship.toughness, referenceToughness),
      // The danger number is painted over the bars of every hull in view (S142-C),
      // ours and theirs, in the same scale, so two ships read side by side.
      dangerValue(ship.combatant),
    );
  }
}

function drawEncounters(ctx) {
  const now = performance.now();
  for (const encounter of state.world.encounters) {
    // What she has not lit is not hers to see (S167-E).
    if (!encounterVisible(encounter)) continue;
    if (encounter.type === "treasure") {
      const pulse = 14 + Math.sin(now / 350 + encounter.id) * 5;
      ctx.beginPath();
      ctx.arc(encounter.x, encounter.y, 26, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(224,168,21,0.28)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(encounter.x, encounter.y, pulse, 0, Math.PI * 2);
      ctx.fillStyle = "#e0a815";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(encounter.x - 3, encounter.y - 4, pulse * 0.35, 0, Math.PI * 2);
      ctx.fillStyle = "#fff3c4";
      ctx.fill();
    } else if (encounter.type === "wreck") {
      drawWreck(ctx, encounter);
    } else {
      drawEnemySail(ctx, encounter);
    }
  }
}

/** A defeated enemy: a broken hull with its gold still aboard. */
function drawWreck(ctx, encounter) {
  const now = performance.now();
  const pulse = 20 + Math.sin(now / 300 + encounter.id) * 4;
  ctx.save();
  ctx.translate(encounter.x, encounter.y);
  ctx.rotate((encounter.heading ?? 0) + 0.6);
  ctx.beginPath();
  ctx.moveTo(30, 0);
  ctx.lineTo(2, -14);
  ctx.lineTo(-26, -4);
  ctx.lineTo(-18, 12);
  ctx.closePath();
  ctx.fillStyle = "#2b2118";
  ctx.fill();
  ctx.strokeStyle = "rgba(120,90,60,0.9)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  ctx.beginPath();
  ctx.arc(encounter.x, encounter.y, pulse, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(224,168,21,0.22)";
  ctx.fill();
}

/**
 * The colours of one hull, flown from her masthead (S72). The canvas is already
 * translated to the hull and rotated to her heading, so the flag is drawn at her
 * stern-mast and streams aft: the wind is always ahead of a sail in this drawing, which
 * keeps it readable at any heading.
 */
function drawFlag(ctx, countryId, { x = -10, y = 0, size = 26 } = {}) {
  const colours = flagColours(countryId);
  const height = size * 0.62;
  // Three horizontal bands, top to bottom.
  const bandHeight = height / 3;
  for (let i = 0; i < 3; i += 1) {
    ctx.fillStyle = colours.bands[i];
    ctx.fillRect(x - size, y - height / 2 + i * bandHeight, size, bandHeight + 0.5);
  }
  // The cross, when the flag has one: a Latin cross (a vertical bar plus a horizontal one)
  // or a saltire (an X), as the country declares (S72). A saltire is clipped to the flag,
  // so its strokes never leave the cloth.
  if (colours.cross) {
    ctx.fillStyle = colours.cross;
    if (colours.shape === "saltire") {
      ctx.save();
      ctx.beginPath();
      ctx.rect(x - size, y - height / 2, size, height);
      ctx.clip();
      ctx.strokeStyle = colours.cross;
      ctx.lineWidth = height * 0.34;
      ctx.beginPath();
      ctx.moveTo(x - size, y - height / 2);
      ctx.lineTo(x, y + height / 2);
      ctx.moveTo(x - size, y + height / 2);
      ctx.lineTo(x, y - height / 2);
      ctx.stroke();
      ctx.restore();
    } else {
      ctx.fillRect(x - size * 0.58, y - height / 2, size * 0.16, height);
      ctx.fillRect(x - size, y - bandHeight * 0.55, size, bandHeight * 1.1);
    }
  }
  ctx.strokeStyle = "rgba(10,18,28,0.55)";
  ctx.lineWidth = 1;
  ctx.strokeRect(x - size, y - height / 2, size, height);
}

/*
 * S290/S292: the player's own hulls moored at a shipyard, each in her berth.
 *
 * The player asked for it (verbatim): "unos muelles en los astilleros donde los barcos que esten
 * en el astillero se puedan ver amarrados en el mapa", and chose that only her own hulls are
 * drawn moored (an enemy does not dock in sight) and that the surplus goes to a second ring
 * rather than going unseen. The places are `berthsOf`'s, the same list the fleet sheet writes
 * `berth` from (S291), so the hull is drawn exactly where her record says she is.
 *
 * They are drawn with the sea's own hull renderer (`drawEscortShip`), so a moored hull looks like
 * the ones under way: same hull, same colours, same scale. A hull with no berth (`berth: null`,
 * every place taken) is not drawn at all. The heading is the bearing to the yard's centre, so
 * every bow points at the quay.
 */
function drawMooredHulls(ctx, yard) {
  const berths = berthsOf(yard);
  if (berths.length === 0) return;
  const byIndex = new Map(berths.map((berth) => [berth.index, berth]));
  for (const ship of shipsAtYard(state.fleet, yard.id)) {
    if (!Number.isInteger(ship?.berth)) continue;
    const berth = byIndex.get(ship.berth);
    if (!berth) continue;
    // The bow points at the quay: the hull is drawn along +X at heading 0 (see `drawEscortShip`).
    const heading = Math.atan2(yard.y - berth.y, yard.x - berth.x);
    drawEscortShip(ctx, { id: ship.id, x: berth.x, y: berth.y, heading });
  }
}

/**
 * The flag of a shipyard: a mast on the quay with the player's colours streaming from it.
 * A yard the enemy holds flies none, because it is not hers to fly (S93).
 */
function drawYardFlag(ctx, yard) {
  if (yard.home && state.fortCombat && fortHeldByEnemy(state.fortCombat)) return;
  // S225-B: the colours say whose the port is. An enemy yard used to fly the player's own flag,
  // which made it read as home.
  const owner = state.yards?.owners?.[yard.id] ?? (yard.home ? "player" : null);
  // S355: the colours are the yard's NATION, not a colour derived from her owner. Two neutral yards
  // of two different countries must not fly the same flag.
  const nation = nationOfYard(foundingOwnersOf(state.yards), yard.id, playerCountry);
  const x = yard.x + yard.mooringM * 0.42;
  const y = yard.y - yard.mooringM * 0.42;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fillStyle = "#3a4048";
  ctx.fill();
  drawFlag(ctx, yardFlagFor(owner, playerCountry, nation), { x: 0, size: 48 });
  ctx.restore();
}

function drawEnemySail(ctx, encounter) {  // S186: the enemy is drawn with her own hull's size, the same rule as ours. Before, she
  // was a fixed polygon whatever she was, so a patache looked like a ship of the line.
  const { length: len, beam } = shipDrawSize(hullById(encounter.hullId));
  // S186: published for the browser smoke — the size the sea actually hands to the painter for
  // this enemy. A pixel count cannot answer "is she drawn to her own size?" because the sea
  // animates: a canvas diff between two shots measures the waves, not the hull. Read-only.
  window.__seaEnemyDraw = { hullId: encounter.hullId, length: len, beam };
  // The fixed polygon this replaces was 46 px forward, 46 aft and 20 px abeam; those shares
  // of the old 70 x 26 reference keep the silhouette the player already knows.
  const bow = len * 0.657;
  const stern = len * 0.657;
  const side = beam * 0.769;
  const mast = beam * 1;

  ctx.save();
  ctx.translate(encounter.x, encounter.y);
  ctx.rotate(encounter.heading ?? encounter.drift.heading);

  if (!drawAtlasHull(ctx, encounter.hullId, "enemy", len, beam)) {
    ctx.beginPath();
    ctx.moveTo(bow, 0);
    ctx.lineTo(-stern * 0.74, -side);
    ctx.lineTo(-stern, 0);
    ctx.lineTo(-stern * 0.74, side);
    ctx.closePath();
    ctx.fillStyle = "#20242c";
    ctx.fill();
    ctx.strokeStyle = "rgba(161,60,44,0.9)";
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(0, -mast);
    ctx.lineTo(0, mast);
    ctx.strokeStyle = "#3a4048";
    ctx.lineWidth = 5;
    ctx.stroke();
  }

  // An enemy flies her own nation's colours, never the captain's (S72).
  drawFlag(ctx, flagFor({ hullId: encounter.hullId, isFleet: false }), { x: -6, size: 20 });

  ctx.restore();
}

function drawWake(ctx) {
  const trail = state.ui.trail;
  if (trail.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(trail[0].x, trail[0].y);
  for (const point of trail.slice(1)) ctx.lineTo(point.x, point.y);
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 26;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();

  // S240: one static atlas wake cap enriches the existing trail. It is read-only decoration on
  // the trail's last point; `state.ui.trail` and all movement/timing remain unchanged.
  const end = trail[trail.length - 1];
  // Inside the world block, so a pixel size is metres: divide by the scale in force, or the cap
  // grows and shrinks with the zoom (S430).
  const size = 48 / viewScale();
  ctx.save();
  ctx.translate(end.x, end.y);
  ctx.rotate((state.world.ship.heading ?? 0) + Math.PI / 2);
  ctx.globalAlpha *= 0.62;
  drawVisualFrame(ctx, "effects", effectFrame("wake", 3), {
    x: -size / 2,
    y: -size / 2,
    width: size,
    height: size,
  });
  ctx.restore();
}

/**
 * The range of each beam, drawn as an arc on the water (S68). One circle per beam, at the
 * reach of the round that beam is loaded with, so the drawing follows a change of
 * ammunition in the middle of the fight instead of promising the bare gun's range.
 *
 * It is an arc, not a full circle: a broadside cannot fire through its own hull, so a
 * full ring would advertise the stern as a firing bearing. The arc spans the same 120°
 * the guns actually cover, centred on the beam.
 *
 * The whole line draws hers (S107): every hull that sails with the captain shows the
 * reach of her own guns, so the player can see which escort actually covers the enemy
 * instead of guessing from a hull that looks like the others.
 */
function drawRangeCircles(ctx) {
  if (!state.playerCombat || !state.world) return;
  drawRangeArcs(ctx, state.playerCombat, state.world.ship.x, state.world.ship.y, state.world.ship.heading ?? 0, { captain: true });
  for (const escort of state.escorts) {
    if (!escort.combat) continue;
    drawRangeArcs(ctx, escort.combat, escort.x, escort.y, escort.heading ?? 0, { captain: false });
  }
}

/**
 * One combatant's two beams (S68, S107). The captain's arcs are the bright ones: hers are
 * the guns the player is aiming, and an escort's arc must not read as loud as that.
 */
function drawRangeArcs(ctx, combatant, x, y, heading, { captain }) {
  for (const side of ["babor", "estribor"]) {
    const radius = rangeCircleM(combatant, side);
    if (!(radius > 0)) continue;
    // Starboard bears at heading + 90°, port at heading - 90°, as everywhere else.
    const centre = heading + (side === "estribor" ? 1 : -1) * (Math.PI / 2);
    // A beam whose guns are all loaded and ready is drawn solid: that is the beam that
    // can fire right now, so the arcs also say which side is live (S71).
    const ready = loadedShare(combatant, side) >= 1;
    const opening = captain && openingBonus(combatant, side).damage > 1;
    ctx.beginPath();
    ctx.arc(x, y, radius, centre - COMBAT.arcHalf, centre + COMBAT.arcHalf);
    const hue = side === "estribor" ? "143,208,255" : "224,168,21";
    // An escort's reach is thinner and fainter: it is information, not the player's aim.
    const alpha = captain ? (ready ? 0.85 : 0.26) : (ready ? 0.5 : 0.16);
    ctx.strokeStyle = `rgba(${hue},${alpha})`;
    ctx.lineWidth = captain ? (ready ? 9 : 6) : (ready ? 5 : 3.5);
    // The opening volley gets a brighter arc still: the player can see the bonus is live.
    if (opening) ctx.strokeStyle = side === "estribor" ? "rgba(180,235,255,0.95)" : "rgba(255,215,120,0.95)";
    ctx.setLineDash(ready ? [] : [40, 34]);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

/**
 * Whether the hull standing in for the captain is already drawn moored in her berth (S295).
 *
 * The player decided it (verbatim): "Dibujar sólo en su plaza". A watched sea stands on a hull
 * that is tied up at a yard, and the world keeps her where the save wrote her — on the yard's
 * anchor. `drawMooredHulls` paints her in her berth, so painting her again at that world position
 * drew the same captain twice. `drawMooredHulls` walks the yards and paints what `shipsAtYard`
 * lists there, in the berths `berthsOf` names; this asks exactly that question, so the two can
 * never disagree about which hull is already on the water in her place.
 *
 * A captain who is really sailing is never a watcher, and a watcher whose stand-in has no berth
 * (`berth: null`, or a borrowed fallback hull the fleet does not own) is drawn as before: this
 * only silences the second copy.
 */
function captainDrawnMoored() {
  if (!state.watcher) return false;
  const id = state.runtimeShip?.id;
  if (typeof id !== "string") return false;
  for (const yard of shipyardsOf(state.world)) {
    const moored = shipsAtYard(state.fleet, yard.id).find((ship) => ship.id === id);
    if (!moored) continue;
    return Number.isInteger(moored.berth) && berthsOf(yard).some((berth) => berth.index === moored.berth);
  }
  return false;
}

function drawPlayerShip(ctx) {
  // S295: a moored captain in watcher mode is drawn only in her berth, never also at the anchor.
  if (captainDrawnMoored()) return;
  const ship = state.world.ship;
  const hull = hullById(state.runtimeShip.hullId);
  const flag = flagFor({ hullId: state.runtimeShip.hullId, isFleet: true, captainHullId: state.runtimeShip.hullId, country: playerCountry });
  // S186: one rule for the whole sea, ours and theirs alike.
  const { length: len, beam } = shipDrawSize(hull);

  ctx.save();
  ctx.translate(ship.x, ship.y);
  ctx.rotate(ship.heading);

  if (!drawAtlasHull(ctx, state.runtimeShip.hullId, "ally", len, beam)) {
    ctx.beginPath();
    ctx.moveTo(len * 0.5, 0);
    ctx.lineTo(len * 0.1, -beam * 0.5);
    ctx.lineTo(-len * 0.5, -beam * 0.42);
    ctx.quadraticCurveTo(-len * 0.56, 0, -len * 0.5, beam * 0.42);
    ctx.lineTo(len * 0.1, beam * 0.5);
    ctx.closePath();
    ctx.fillStyle = "#3c5a7a";
    ctx.fill();
    ctx.strokeStyle = "#101c2a";
    ctx.lineWidth = 3;
    ctx.stroke();

    // Masts remain the procedural fallback until the atlas is ready.
    ctx.strokeStyle = "#d9d2c2";
    ctx.lineWidth = 4;
    for (const t of [-0.2, 0.05, 0.22]) {
      ctx.beginPath();
      ctx.moveTo(len * t, -beam * 0.34);
      ctx.lineTo(len * t, beam * 0.34);
      ctx.stroke();
    }
  }

  // rudder indicator
  if (readInput().turn !== 0) {
    ctx.strokeStyle = "rgba(224,168,21,0.9)";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-len * 0.5, 0);
    ctx.lineTo(-len * 0.62, readInput().turn * beam * 0.5);
    ctx.stroke();
  }

  // The captain flies her own colours, and the fleet follows them (S72).
  drawFlag(ctx, flag, { x: -len * 0.3, size: 26 });
  ctx.restore();

  // S324: the hull the player is steering wears a golden ring that breathes, so she can never lose
  // sight of which hull is hers among escorts of the same type. Only the ACTIVE captain wears it
  // (S325): the ring says "this one is your helm", not "this one is yours".
  //
  // The colour is the fleet's own gold, the same one the flag and the purse use, and the breathing
  // is the one the other captains already have (S155-C) — slow enough to be read as alive and not
  // as a warning, which is what the red of a danger mark means on this screen.
  const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 620);
  ctx.save();
  ctx.beginPath();
  ctx.arc(ship.x, ship.y, len * 0.62, 0, Math.PI * 2);
  ctx.strokeStyle = `rgba(224,168,21,${0.35 + 0.4 * pulse})`;
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.restore();
}

/** Draw an allied hull at its actual position and heading, without a player rudder. */
function drawEscortShip(ctx, escort, { active = true } = {}) {
  const ship = state.fleet.ships.find((entry) => entry.id === escort.id);
  const hull = hullById(ship?.hullId);
  // S186: one rule for the whole sea, ours and theirs alike.
  const { length: len, beam } = shipDrawSize(hull);

  ctx.save();
  ctx.translate(escort.x, escort.y);
  ctx.rotate(escort.heading);
  if (!drawAtlasHull(ctx, ship?.hullId, "ally", len, beam, active ? 1 : 0.58)) {
    ctx.beginPath();
    ctx.moveTo(len * 0.5, 0);
    ctx.lineTo(len * 0.1, -beam * 0.5);
    ctx.lineTo(-len * 0.5, -beam * 0.42);
    ctx.quadraticCurveTo(-len * 0.56, 0, -len * 0.5, beam * 0.42);
    ctx.lineTo(len * 0.1, beam * 0.5);
    ctx.closePath();
    // A hull under another captain's command is drawn dimmer (S155-C): she is on the sea and
    // she is ours, but she is not the one taking orders from this keyboard.
    ctx.fillStyle = active ? "#3c5a7a" : "#2c4257";
    ctx.fill();
    ctx.strokeStyle = "#101c2a";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = "#d9d2c2";
    ctx.lineWidth = 4;
    for (const t of [-0.2, 0.05, 0.22]) {
      ctx.beginPath();
      ctx.moveTo(len * t, -beam * 0.34);
      ctx.lineTo(len * t, beam * 0.34);
      ctx.stroke();
    }
  }
  // Every hull in the fleet flies the captain's colours (S72).
  const captainHull = captainShip(state.fleet)?.hullId ?? state.runtimeShip.hullId;
  drawFlag(ctx, flagFor({ hullId: ship?.hullId, isFleet: true, captainHullId: captainHull, country: playerCountry }), {
    x: -len * 0.3,
    size: 22,
  });
  ctx.restore();
}

/**
 * The captain a click on the chart names, or null (S164-A).
 *
 * The chart has its own geometry: it is centred on the sea's origin, not on the camera, and
 * it is drawn with its own scale. So the click is converted back through that geometry
 * instead of the screen's `toWorld`, which would read a chart click as a point of the sea
 * near the camera.
 */
function minimapAtPointer(event) {
  if (!state.world || !els.minimap) return null;
  const rect = els.minimap.getBoundingClientRect();
  const size = els.minimap.width;
  const center = size / 2;
  const scale = (MINIMAP_RADIUS - 6) / WORLD.radiusM;
  // The canvas is scaled by CSS to fit its box, so the click is mapped back into the
  // canvas's own pixel space first.
  const px = ((event.clientX - rect.left) / rect.width) * size;
  const py = ((event.clientY - rect.top) / rect.height) * size;
  return { x: (px - center) / scale, y: (py - center) / scale };
}

/**
 * The chart moves the view (S166).
 *
 * The player asked for it (verbatim): "en el mar, tenemos un panel redondo con una miniatura
 * de todo el mapa, cuando en ese panel cliqueas un punto, mostrar esa parte del mapa en
 * pantalla". A click on the chart looks at that piece of sea. It does not give orders, it does
 * not open shipyards, and above all it does not move the captain: the helm keeps steering the
 * same hull, which goes on sailing wherever she was.
 *
 * A click on the captain's own mark brings the view back to her, which is also what the
 * keyboard does (see `recenterOnCaptain`).
 */
els.minimap?.addEventListener("click", (event) => {
  if (!state.world || state.gameOver) return;
  const point = minimapAtPointer(event);
  if (!point) return;
  state.camera = clampCamera(point, WORLD.radiusM);
  showBanner(t("sea.banner.camera"), "info", 1400);
});

/**
 * Back to the captain (S166).
 *
 * Looking elsewhere is a detour, not a mode: one key brings the view home to the hull the
 * player is steering, which is also where it starts after a reload.
 */
function recenterOnCaptain() {
  if (!state.world) return false;
  if (isFollowingCaptain({ camera: state.camera })) return false;
  state.camera = null;
  showBanner(t("sea.banner.cameraBack", { name: state.runtimeShip?.name ?? "" }), "info", 1600);
  return true;
}

/** The chart says it responds: the cursor changes over a captain (S164-E). */
els.minimap?.addEventListener("mousemove", () => {
  if (!state.world || !els.minimap) return;
  // The whole chart is clickable now (S166): it always says so.
  els.minimap.style.cursor = "pointer";
});

els.minimap?.addEventListener("mouseleave", () => {
  if (els.minimap) els.minimap.style.cursor = "";
});

function drawMinimap() {
  const ctx = els.minimap.getContext("2d");
  const size = els.minimap.width;
  const center = size / 2;
  const scale = (MINIMAP_RADIUS - 6) / WORLD.radiusM;

  ctx.clearRect(0, 0, size, size);

  ctx.beginPath();
  ctx.arc(center, center, MINIMAP_RADIUS, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(16,28,42,0.82)";
  ctx.fill();
  ctx.strokeStyle = "rgba(201,189,164,0.6)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.arc(center, center, MINIMAP_RADIUS - 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(center, center);
  ctx.scale(scale, scale);

  for (const band of ZONE_BANDS) {
    ctx.beginPath();
    ctx.arc(0, 0, band.maxRadiusM, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(255,255,255,0.22)";
    ctx.lineWidth = 60;
    ctx.stroke();
  }

  // S343: the islands, on the chart too. The minimap is a geometric projection of the whole sea, so
  // the coast lands here by itself; it goes under the fog so a chart of what the player has seen
  // never shows her land she has not sailed past.
  drawTerrain(ctx, terrainFor(), { pxPerM: scale });

  // The chart is a map of what the player knows (S167-B): the fog covers it too, cell by
  // cell, from the same record the sea uses. It goes under the yards and the sails, which
  // are only drawn when discovered, so nothing she has not seen shows through.
  drawMinimapFog(ctx);

  // Every shipyard on the chart (S118): the market is a place, so the player has to be
  // able to see where the next one lies before deciding to cross for a price.
  //
  // A yard the enemy holds is the one mark on this chart that has to say more than
  // "here" (S123): she is the objective of a siege, and her garrison is what the fight is
  // against. Drawn at real size it would be a single dot, so her mark and her bar are
  // drawn in screen units, after undoing the world scale, or they would shrink with the
  // chart and be unreadable.
  const markPx = 1 / scale;
  for (const yard of shipyardsOf(state.world)) {
    if (!yardKnown(yard) || !yardInPlay(state.world, yard.id)) continue;
    // S303: the record of THIS yard, read once and used for both her ring and her bar. Never
    // `state.fortCombat`, which is another harbour's — whichever yard is active.
    const fort = yardFortRecord(yard);
    // S254: the ring says whose the yard is — red for the enemy, blue for a neutral port, green for
    // the player's. The player asked for exactly that (verbatim): "pongamos los enemigos en rojo,
    // los neutrales azules y los mios verdes". A yard the enemy took is theirs on the chart too
    // (S123), which is also what the shipped mode has instead of a map.
    const owner = state.yards?.owners?.[yard.id] ?? (yard.home ? "player" : null);
    const ring = fortHeldByEnemy(fort) ? "enemy" : owner;
    ctx.beginPath();
    ctx.arc(yard.x, yard.y, 120, 0, Math.PI * 2);
    ctx.fillStyle = yardOwnerColour(ring);
    ctx.fill();

    // S305: a bar is drawn only when there is a fight to show, so a yard in good order is only the
    // ring of her colour (S123: "En pie: la marca es el color del puerto y no hay barra").
    if (!fortShowsBar(fort)) continue;
    // The garrison, as a bar over the yard: how much of her complement is left to break.
    // Sized in screen pixels (46 × 6 on a 170 px chart) and lifted nine pixels over the
    // dot, because the world scale would turn a readable bar into a sliver.
    const w = 46 * markPx;
    const h = 6 * markPx;
    const gap = 3 * markPx;
    const left = yard.x - w / 2;
    const top = yard.y - 9 * markPx - h;
    const share = fortGarrisonShare(fort) / 100;
    ctx.fillStyle = "rgba(12,20,30,0.85)";
    ctx.fillRect(left - gap, top - gap, w + gap * 2, h + gap * 2);
    ctx.fillStyle = "#d0503c";
    ctx.fillRect(left, top, w * share, h);
  }

  for (const encounter of state.world.encounters) {
    // The chart is a map of what the player knows (S167-E): a sail she has not lit is not
    // on it, exactly as she is not on the water.
    if (!encounterVisible(encounter)) continue;
    ctx.beginPath();
    ctx.arc(encounter.x, encounter.y, 90, 0, Math.PI * 2);
    ctx.fillStyle =
      encounter.type === "enemy" ? "#d0503c" : "#e0a815";
    ctx.fill();
  }

  // the escorts, smaller and in their own colour (S42)
  for (const escort of state.escorts) {
    drawMinimapHull(ctx, escort, "#8fd0ff");
  }
  // Every other command on the chart (S155-C): her escorts and her captain, so the player can
  // see where the squadron she is not steering is without leaving the one she has.
  for (const squadron of state.squadrons) {
    for (const escort of squadron.escorts ?? []) drawMinimapHull(ctx, escort, "#6fa8c8");
    if (squadron.ship) drawMinimapHull(ctx, squadron.ship, "#b6e2ff");
  }

  // player arrow
  ctx.save();
  ctx.translate(state.world.ship.x, state.world.ship.y);
  ctx.rotate(state.world.ship.heading);
  ctx.beginPath();
  ctx.moveTo(220, 0);
  ctx.lineTo(-140, -120);
  ctx.lineTo(-140, 140);
  ctx.closePath();
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.restore();

  // S430: the box of sea the main view is showing.
  //
  // The chart is a projection of the WHOLE sea and the main view used to show exactly all of it, so
  // the two always agreed and nothing needed saying. Zoom changed that: at 2.5 px/m the player is
  // looking at a fifth of the water, and a chart with no mark of where she is looking leaves her
  // unable to tell which part she has in front of her. The box is drawn in world metres, inside the
  // chart's own transform, so it follows the camera and the scale by itself.
  //
  // It is a LOOK, not a boundary: nothing is clipped or refused outside it.
  drawViewBox(ctx);

  ctx.restore();
}

/**
 * The rectangle of sea the main view covers, on the chart (S430).
 *
 * Drawn only when it is smaller than the whole sea: at the shipped scale the box IS the chart, and a
 * frame around the whole chart would be noise pretending to be information.
 */
function viewBoxRect() {
  const scale = viewScale();
  const widthM = window.innerWidth / scale;
  const heightM = window.innerHeight / scale;
  // The whole sea in metres across; a box that covers it says nothing.
  if (widthM >= WORLD.radiusM * 2 || heightM >= WORLD.radiusM * 2) return null;
  const view = viewCenter();
  return { x: view.x - widthM / 2, y: view.y - heightM / 2, widthM, heightM };
}

function drawViewBox(ctx) {
  const box = viewBoxRect();
  if (!box) return;
  const scale = viewScale();
  const view = viewCenter();
  ctx.save();
  ctx.beginPath();
  ctx.rect(box.x, box.y, box.widthM, box.heightM);
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  // One pixel of screen, whatever the chart's scale is doing.
  ctx.lineWidth = 2 / ((MINIMAP_RADIUS - 6) / WORLD.radiusM);
  ctx.stroke();
  ctx.restore();
}

/** One hull on the chart, as a small arrow in the colour of her command (S155-C). */
function drawMinimapHull(ctx, hull, colour) {
  if (!hull || !Number.isFinite(hull.x) || !Number.isFinite(hull.y)) return;
  ctx.save();
  ctx.translate(hull.x, hull.y);
  ctx.rotate(hull.heading ?? 0);
  ctx.beginPath();
  ctx.moveTo(150, 0);
  ctx.lineTo(-95, -80);
  ctx.lineTo(-95, 80);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.restore();
}

/* ---------------------------------------------------------------- combat */

/**
 * The fight's dice (S306): one draw out of the world's own cursor, never `Math.random`.
 *
 * `fireBroadside`, `escortFire`, `fortFire`, `occupierFire` and `aiStep` all take a generator as an
 * argument — the model was never the problem, the screen was handing them `Math.random`. A draw
 * taken here advances `state.world.rngState`, which travels in the save (S307), so a fight is
 * reproducible from the seed alone: two clients, or the same test run twice, sink the same ships.
 *
 * It lives on the world instead of on `state` because the world is the one thing that is
 * serialised, and because the sea's own spawns draw from the same cursor: two sequences out of one
 * cursor is what keeps the sea and the fight from spending each other's draws.
 */
function combatRnd() {
  const drawn = advanceRng(state.world.rngState);
  state.world = { ...state.world, rngState: drawn.state };
  return drawn.value;
}

/**
 * A fraction for decoration only — the splash of a missed shot, never a result (S308).
 *
 * It depends on the sea's seed and on a per-shot salt, and it spends no draw, so a splash can never
 * change which shots hit. Drawing the splash from `combatRnd` would have made the fight depend on
 * how many shots had missed before it.
 */
let fxSalt = 0;
function fxRnd() {
  fxSalt += 1;
  return spreadRng(state.world, fxSalt);
}

function currentZone() {
  return zoneAtRadius(Math.hypot(state.world.ship.x, state.world.ship.y));
}

/** Lazily build an enemy's combat entity; keeps its own heading separate from drift. */
function ensureEnemyCombat(encounter) {
  if (!encounter.combat) {
    // The level of the sail decides how tough she is (S140-D): the hull she was seeded
    // with, or the sea's level when she was seeded before levels existed.
    const level = Number.isFinite(encounter.level) ? encounter.level : state.world.level;
    const combat = createEnemyCombatant(
      encounter,
      currentZone(),
      state.world.seed,
      toughnessForLevel(level),
    );
    // S404: `engaged` says the combat AI owns this hull's movement, so it may only be claimed when
    // there is a fight to hand her to. `createEnemyCombatant` answers null for a hull the catalogue
    // does not hold any more (an old save, a renamed hull), and this line used to mark her engaged
    // anyway: the drift step then stepped aside for an AI that did not exist, the combat step owns
    // only the sails that HAVE a fight, and she was never moved again. The player reported exactly
    // that (verbatim): "a veces se quedan dibujos de barcos sobre el mar, que no se mueven ni hacen
    // nada". A hull nobody can build keeps her drift and stays a sail the sea can still move.
    if (!combat) return null;
    encounter.combat = combat;
    encounter.heading = encounter.heading ?? encounter.drift?.heading ?? 0;
    encounter.currentSpeedKn = 0;
    // from now on the combat AI owns this hull's movement, not the drift step
    encounter.engaged = true;
    // A new fight is a new opening: the captain's beams get their first-volley bonus
    // back (S69). It is the enemy's arrival that reopens it, not the player's whim.
    markEngaged(state.playerCombat);
  }
  return encounter.combat;
}

function pushFx(type, x, y, x2, y2, ttl) {
  state.fx.push({ type, x, y, x2, y2, ttl, ttl0: ttl });
}

function playerMaxRangeM() {
  // S206: a helm with no combatant has no guns, and that is a range of zero, not a crash.
  const pieces = state.playerCombat?.pieces ?? [];
  if (pieces.length === 0) return 0;
  return Math.max(0, ...pieces.map((p) => pieceById(p.pieceId)?.rangeM ?? 0));
}

/**
 * The yard as a target for the player's guns (S93). A yard the enemy holds is a fixed
 * hostile at the origin: she is not an encounter, so she never drifts, the safe zone does
 * not shove her and she never becomes a wreck. `null` while she is ours or already
 * retaken, so the guns fall back to the sails they always had.
 */
/**
 * The yard the enemy holds, as a combatant the guns can actually shoot at (S93).
 *
 * The yard's own record is `"surrendered"` — that is what "she is taken" means — and every
 * targeting rule in the game rejects a combatant that is not `"fighting"`. Handing the bare
 * record to the guns is why the player could not aim at her at all: the guns answered "no
 * target" while she sat there firing back. This façade carries the occupiers' condition
 * under a fighting status, so she is a legitimate target without rewriting the saved
 * `status`, which is what closes the port.
 */
/**
 * Whether the yard the screens are working with is a target of the player's guns (S231).
 *
 * The fort alone cannot answer it: a conquered yard keeps her battered fort as hers to repair
 * (S227), and that fort is `fighting` with a hull — exactly what the fort's own rule says yes to.
 * The player reported the consequence (verbatim): "tengo un astillero que puedo entrar, en el
 * seleccionador aparece como mio, pero en el mar, en el panel de combate aparece como enemigo, y
 * mis naves le atacan". The map says whose the yard is, so the map is asked.
 */
function activeYardAttackable() {
  if (!state.fortCombat) return false;
  return yardAttackable(state.yards, state.activeYardId ?? null, state.fortCombat);
}

/**
 * A yard that has struck and is still somebody else's (S243).
 *
 * `activeYardAttackable` answers "can her guns be fought", and a struck yard's cannot: she is not a
 * target any more. That left the hand-over unreachable — the boarding question was asked inside
 * `hitOccupiedFort`, which only runs on a hit — so a captain who could not board her had no way to
 * come back with infantry. This is the other question: she has struck and she is not ours yet, so
 * there is a deck to walk onto.
 */
function activeYardBoardable() {
  if (!state.fortCombat || !state.yards) return false;
  if (ownerOf(state.yards, state.activeYardId ?? null) === "player") return false;
  return state.fortCombat.status === "surrendered";
}

function occupiedFortCombatant() {
  // S226: a yard is a target when it can be attacked at all, not only when the enemy took it
  // from the player. An original enemy shipyard is `fighting` with her own garrison, and she was
  // invisible to the guns: the player could not fight her, which is what she reported.
  if (!activeYardAttackable()) return null;
  // A yard the enemy holds shows the occupiers' men as her condition (S93). A yard with her own
  // garrison shows her own, which is what `condition` already says.
  if (!fortHeldByEnemy(state.fortCombat)) return { ...state.fortCombat, status: "fighting" };
  return {
    ...state.fortCombat,
    status: "fighting",
    condition: { ...state.fortCombat.condition, crew: fortOccupierCondition(state.fortCombat) },
  };
}

/**
 * Where the fort of the active yard stands (S216).
 *
 * A fort was always at the origin because there was only ever one, the home port. With a fort per
 * shipyard each one stands at HER yard, or the guns of a captain fighting at a distant port would
 * be aiming at open water.
 */
function activeFortPosition() {
  const yardId = state.activeYardId ?? null;
  const yard = yardId ? shipyardIn(state.world, yardId) : null;
  return { x: yard?.x ?? 0, y: yard?.y ?? 0 };
}

function deckFireVolley() {
  if (state.gameOver) return;
  const targets = state.world.encounters.filter(
    (encounter) => encounter.type === "enemy" && encounter.combat?.status === "fighting",
  );
  if (targets.length === 0) return;
  const lines = [
    { hulls: allies(), quiet: false },
    ...state.squadrons.map((squadron) => ({ hulls: squadron.escorts ?? [], quiet: true })),
  ];
  // S317: the boarding rule is the model's; this screen paints the events.
  const { events } = fireDeckVolleys({ lines, targets });
  for (const event of events) {
    pushFx("hit", event.at.x, event.at.y, event.at.x, event.at.y, 0.35);
    if (!event.quiet) {
      showBanner(t("sea.banner.deckFire", { name: event.hullName ?? state.runtimeShip.name }), "info", 1200);
    }
  }
}

function occupiedFortTarget() {
  const combat = occupiedFortCombatant();
  if (!combat) return null;
  const at = activeFortPosition();
  return { id: "fort", type: "fort", name: t("sea.fort.name"), x: at.x, y: at.y, combat };
}

/**
 * One hit on the yard the enemy holds (S93): the men holding her take it, never her hull.
 * The recovery itself is the model's rule; the sea only applies it and announces it.
 */
function hitOccupiedFort(damage) {
  if (!activeYardAttackable()) return;
  const yardId = state.activeYardId ?? null;
  // S230-C: the hand-over is a TRANSITION, so it has to be read before the hit lands. Asking "is
  // she still attackable?" after the damage can never be false for a yard that was held.
  const wasHeld = fortHeldByEnemy(state.fortCombat);

  // S322: what the hit decides is the model's (`resolveYardHit`); writing the map, announcing it and
  // saving are the record's business and this screen's.
  const resolved = resolveYardHit({
    fort: state.fortCombat,
    damage,
    wasHeld,
    attackable: (fort) => {
      const previous = state.fortCombat;
      state.fortCombat = fort;
      const answer = activeYardAttackable();
      state.fortCombat = previous;
      return answer;
    },
    boardingParty: boardingParty(),
  });
  state.fortCombat = resolved.fort;
  // The model works on a copy, so the map's own record has to be told: the fort the guns hit is the
  // one `state.yards.forts[yardId]` keeps, and a garrison whose wear lived only in a copy would
  // never be broken (S230-A). The original mutated in place and the map learned by accident.
  if (state.yards && yardId) {
    setYards(withFort(state.yards, yardId, resolved.fort));
  }
  if (resolved.outcome === "none") return;

  // S243: a garrison that struck does not hand the yard over by itself — she is boarded, and the
  // boarding is an ACTION with its own key (`b`), not a side effect of the volley that broke her.
  // A yard whose WALLS went is not boarded: there is nobody to walk onto.
  if (resolved.outcome === "stormed" && resolved.boarding && !resolved.boarding.allowed) {
    const { reason, mine, theirs, needed } = resolved.boarding;
    const key = reason === "no-soldiers" ? "sea.banner.fortNoInfantry" : "sea.banner.fortOutnumbered";
    showBanner(t(key, { yard: yardNameOfId(yardId), mine, theirs, needed }), "danger", 5000);
    return;
  }

  takeTheYard(yardId);
}

/**
 * Hand the yard on screen to the player (S215-A, S230-C, S243).
 *
 * One place, because three rules end here: the occupiers of a yard the enemy took being broken, a
 * garrison striking with a boarding party aboard, and the player walking onto a yard that struck
 * while she had no infantry at the time. Each one arrives by its own road and none of them should
 * write the map its own way.
 */
function takeTheYard(yardId) {
  showBanner(t("sea.banner.fortRetaken"), "gold", 5000);
  // S215-A: in the conquest mode the yard changes hands for good. Her fort stays as hers to
  // repair and arm (S227), and the port becomes one she can use, which is what "conquistar"
  // means here.
  if (state.yards && yardId) {
    setYards(conquerYard(withFort(state.yards, yardId, state.fortCombat), yardId));
    announceConquest(yardId);
  }
  saveGame();
}

/**
 * Every hull that would walk onto a yard (S247).
 *
 * The squadron under the helm: the captain and the escorts sailing with her. The sea holds the
 * escorts' combatants in `state.escorts`, which is exactly the line `allies()` builds — so this is
 * the same list the duel panel shows, and the boarding party is the men aboard those hulls.
 */
function boardingParty() {
  return allies().map((hull) => hull.combat).filter(Boolean);
}

/**
 * Walk onto a yard that has struck (S243), on the player's word.
 *
 * The player asked for the garrison to fight for her (verbatim): "Además, que luchen en el
 * abordaje". A struck yard is not a target any more — her guns are done — so the boarding cannot
 * ride on a volley: it is the action the player takes, with the party she has aboard at that
 * moment. That is also what makes the refusal recoverable: she can leave, take soldiers on at a
 * port, and come back to the same struck yard.
 */
function boardStruckYard() {
  if (state.watcher || state.gameOver || !state.playerCombat) return;
  if (!activeYardBoardable()) return;
  const yardId = state.activeYardId ?? null;
  // S247: the party is the whole squadron under the helm — the captain and every escort sailing
  // with her. The player reported it (verbatim): "cuando abordas un astillero la se suman todos
  // los soldados de toda la flota, no solo la de la capitana", and chose that rule.
  const boarding = fortBoardable(boardingParty(), state.fortCombat);
  if (!boarding.allowed) {
    const key = boarding.reason === "no-soldiers" ? "sea.banner.fortNoInfantry" : "sea.banner.fortOutnumbered";
    showBanner(t(key, { yard: yardNameOfId(yardId), mine: boarding.mine, theirs: boarding.theirs, needed: boarding.needed }), "danger", 5000);
    return;
  }
  takeTheYard(yardId);
}

/**
 * Change the map, in the ONE place that is allowed to (S216).
 *
 * The map lives in `state.yards`, and the save writes it out of `state.world`. Keeping the two
 * apart is what made a conquered yard come back to the enemy after a reload: the screen held the
 * new owner, the world held the old one, and the autosave wrote the world. Every change goes
 * through here, so they can never disagree.
 */
function setYards(nextYards) {
  state.yards = nextYards;
  state.world = { ...state.world, yards: nextYards };
  // S233: a yard that changes hands ends whatever siege was announced on her, so a later siege of
  // the same yard is a new one and is said out loud again. The latch lives in the state, not in a
  // module global, so two voyages never share it.
  state.announcedSiege = null;
  syncActiveFort();
  return nextYards;
}

/**
 * Say that a yard was taken, and that the map is won when it is the last one (S215-B/D)./**
 * Say that a yard was taken, and that the map is won when it is the last one (S215-B/D).
 *
 * The victory is the mode's question, answered by the map record: this only announces it. A
 * conquest is won when every yard is the player's, and losing one takes the victory away, so it
 * is checked on every conquest rather than latched once.
 */
function announceConquest(yardId) {
  showBanner(t("sea.banner.yardTaken", { yard: yardNameOfId(yardId) }), "gold", 5200);
  if (!mapWon(state.yards)) return;
  // S262: taking the last yard is the MAP. The victory is the map AND the water (S260), so this
  // banner says which half is still missing instead of claiming a victory the player does not
  // have yet. Reading `sailsAfloat` here is what keeps the two halves honest.
  const sails = sailsAfloat(state.world);
  showBanner(
    sails === 0
      ? t("sea.banner.conquestWon")
      : t("sea.banner.mapWonSailsLeft", { count: fmtInt.format(sails) }),
    "gold",
    7000,
  );
}

/** Fire one side's guns at the nearest enemy that side bears on. */
function firePlayerBroadside(side, { auto = false } = {}) {
  // S207-D: nobody fires for a hull nobody commands.
  if (state.watcher) return;
  if (!state.playerCombat || state.gameOver) return;

  // S315: the fight is a pure step of the model (`sea-combat.js`). It picks the target the fog
  // lets the player see, fires the beam that bears, applies the damage and answers with the events;
  // this screen only decides how to paint them. That split is what lets the same broadside run
  // headless.
  const seen = state.world.encounters.filter((encounter) => encounterVisible(encounter));
  const fort = occupiedFortTarget();
  const result = fireCaptainBroadside({
    ship: state.world.ship,
    combatant: state.playerCombat,
    encounters: seen,
    extraTargets: fort ? [fort] : [],
    side,
    rangeM: playerMaxRangeM(),
    rnd: combatRnd,
    isTargetOnly: (target) => target.id === "fort",
  });

  if (!result.fired) {
    // The automatic fire looks every tick: it stays silent when nothing bears.
    if (auto) return;
    if (result.reason === "no-target") {
      showBanner(t("sea.banner.noTarget", { side: t(`sea.sides.${side}`) }), "info", 1500);
    } else if (result.reason === "reloading") {
      showBanner(t("sea.banner.reloading", { side: t(`sea.sides.${side}`) }), "info", 1200);
    }
    return;
  }

  // The yard the enemy holds is not a sail: her damage goes through her own rule (S93), and the
  // step reported it as a hit without applying it.
  const isFort = result.events.some((event) => event.targetId === "fort");
  for (const event of result.events) {
    if (event.kind === "tracer") {
      pushFx("tracer", event.from.x, event.from.y, event.to.x, event.to.y, 0.3);
    } else if (event.kind === "splash") {
      pushFx("splash", event.at.x + (fxRnd() - 0.5) * event.spreadM, event.at.y + (fxRnd() - 0.5) * event.spreadM, 0, 0, 0.6);
    } else if (event.kind === "hit") {
      if (isFort) hitOccupiedFort(event.damage);
      pushFx("hit", event.at.x, event.at.y, event.at.x, event.at.y, 0.5);
    }
  }
}

/** With the shipyard check on, the captain's guns answer by themselves, like the escorts' (S47). */
function playerAutoFire() {
  if (!state.ui.autoFire || state.watcher) return;
  for (const side of ["babor", "estribor"]) firePlayerBroadside(side, { auto: true });
}

/** Copy the positions the world computed back onto the escorts that carry combat. */
/**
 * Keep two hulls from sharing a patch of water (S283).
 *
 * The player asked for it (verbatim): "vamos a hacer ahora que no puedan dos barcos estar en la
 * misma posicion, los dibujos de los barcos no se pueden superponer", and chose real collision over
 * a drawing tweak. So the water moves the hulls apart, once every hull has already been moved by
 * her own physics this tick: doing it before would fight the steering, doing it after is what the
 * player sees.
 *
 * Every hull of every command is on the list, ours and theirs: an enemy that sails into a captain
 * is separated exactly as two of our own are. The radius comes from her own hull (`hullById`), so
 * a barge claims 12 m and a gran buque 55, times the factor the settings screen owns (S284).
 *
 * The push writes positions only. Heading and speed are untouched, so a hull shoved aside keeps
 * her way (S286) — braking here is what would jam a squadron in a corner.
 */
/**
 * Push apart every hull that ended the tick in the same patch of water (S283, S311).
 *
 * The rule is the model's (`separateHullsInWorld`, `collision.js`): a headless tick has to be able
 * to separate the same sea without a screen, so the screen may not keep its own copy of it. This is
 * the whole wrapper left: hand the world over with the catalogue's reader for a hull's length, and
 * write the corrected record back. The escorts carry their combatant in `state`, so they are put
 * back in their own shape after the separation.
 */
function separateEveryHull() {
  const separated = separateHullsInWorld(state.world, {
    resolveLength: (entry) => hullById(entry.hullId)?.lengthM,
  });
  if (separated === state.world) return;
  // The escorts ride along in `state`, not in the world, so the world's own list is the stripped
  // one and the screen's copies are the ones holding the combatants.
  const byId = new Map(state.escorts.map((escort) => [escort.id, escort]));
  for (const moved of separated.escorts ?? []) {
    const live = byId.get(moved.id);
    if (!live) continue;
    live.x = moved.x;
    live.y = moved.y;
  }
  for (const squadron of state.squadrons ?? []) {
    const moved = (separated.squadrons ?? []).find((candidate) => candidate.id === squadron.id);
    if (!moved) continue;
    if (squadron.ship && moved.ship) {
      squadron.ship.x = moved.ship.x;
      squadron.ship.y = moved.ship.y;
    }
    for (const escort of squadron.escorts ?? []) {
      const at = (moved.escorts ?? []).find((candidate) => candidate.id === escort.id);
      if (!at) continue;
      escort.x = at.x;
      escort.y = at.y;
    }
  }
  state.world = {
    ...separated,
    escorts: state.escorts.map(({ combat, ...rest }) => rest),
    squadrons: state.squadrons,
  };
}

function syncEscortsFromWorld() {
  for (const escort of state.escorts) {
    const moved = (state.world.escorts ?? []).find((entry) => entry.id === escort.id);
    if (!moved) continue;
    escort.x = moved.x;
    escort.y = moved.y;
    escort.heading = moved.heading;
    escort.currentSpeedKn = moved.currentSpeedKn;
  }
}

/**
 * Copy the positions the world computed back onto every squadron that is not under the helm (S199-A).
 *
 * The model steps every squadron afloat (`stepSquadron`), but only the escorts of the squadron
 * under the helm were copied back into the screen's own list. So a second captain sailed in the
 * model and stood still on the water: the player watched her frozen while the enemies chased and
 * shot at a hull that was not drawn there, and the same stale snapshot was written back into the
 * world on the next helm switch, teleporting her to where she had been a while ago.
 */
function syncSquadronsFromWorld() {
  for (const squadron of state.squadrons) {
    const moved = (state.world.squadrons ?? []).find((entry) => entry.id === squadron.id);
    if (!moved) continue;
    squadron.ship = moved.ship;
    squadron.order = moved.order ?? squadron.order;
    for (const escort of squadron.escorts ?? []) {
      const place = (moved.escorts ?? []).find((entry) => entry.id === escort.id);
      if (!place) continue;
      escort.x = place.x;
      escort.y = place.y;
      escort.heading = place.heading;
      escort.currentSpeedKn = place.currentSpeedKn;
    }
  }
}

/** The whole line: the captain first, then every escort still at sea (S36). */
function allies() {
  if (!state.runtimeShip || !state.world?.ship) return [];
  const line = [{ id: state.runtimeShip.id, name: state.runtimeShip.name, ...state.world.ship, combat: state.playerCombat }];
  for (const escort of state.escorts) {
    // S278: an escort that has not engaged yet has no combatant, and the sea creates it on her
    // first volley. Offering her to the enemy's target search put a `null` combat on the firing
    // line, and a shot that landed on her reached `applyDamage(null)`, which read `.status` off
    // nothing and killed the frame loop. The line is who can be hit, so only a hull with a
    // fight of her own belongs on it. The rule lives in the model so a test can prove it.
    line.push({ id: escort.id, name: escort.name, ...escort, combat: escort.combat });
  }
  return firingLine(line);
}

/**
 * The rounds a saved battery comes back with (S65, S122): the piece the player chose survives
 * a reload, but only when the gun in that slot can actually fire it, because a refit can put a
 * different one there.
 */
function restorePieces(pieces, saved) {
  if (!Array.isArray(saved)) return pieces;
  return pieces.map((piece, index) => {
    const stored = saved[index];
    if (!stored) return piece;
    const samePiece = !stored.pieceId || stored.pieceId === piece.pieceId;
    const carries = samePiece && pieceById(piece.pieceId).ammo.includes(stored.ammoId);
    return {
      ...piece,
      ...(carries ? { ammoId: stored.ammoId } : {}),
      shotsLeft: stored.shotsLeft ?? piece.shotsLeft,
      reloadTimer: stored.reloadTimer ?? 0,
    };
  });
}

/**
 * Every captain afloat, each with her own combatant (S155-C).
 *
 * The active captain is `state.playerCombat`; the others are in `state.captainCombat`. A squadron whose
 * combatant was never built is skipped instead of crashing the sea: the enemies aim at
 * hulls that can take the damage.
 *
 * This is the list every rule about captains reads, and `alliedHulls` is built FROM it rather
 * than beside it (S199-B). Before, the two were separate loops and they drifted: the captains'
 * guns read the hull list, which carries no captain flag, and the second captain never fired.
 */
function captainsAfloat() {
  const line = [];
  if (state.playerCombat) {
    line.push({ id: state.runtimeShip.id, name: state.runtimeShip.name, ...state.world.ship, combat: state.playerCombat, active: true });
  }
  for (const squadron of state.squadrons) {
    const combat = state.captainCombat.get(squadron.id);
    if (!combat) continue;
    line.push({ id: squadron.id, name: squadron.name, ...squadron.ship, combat, active: false });
  }
  return line;
}

/**
 * Every hull of every squadron afloat (S155-C): what the enemies aim at and what fires back.
 *
 * Before this the sea held one line. With several commands on the water a hostile has to be
 * able to shoot at any of them, and each command answers for herself: the player asked to
 * see them all at sea, and a squadron that could be shot at but never fired would be a
 * worse lie than not showing her.
 *
 * The captains come from `captainsAfloat` (S199-B): one list of captains for the whole screen,
 * so a rule about them cannot be written against a list that does not contain them.
 */
function alliedHulls() {
  const line = allies();
  line.push(...captainsAfloat().filter((captain) => !captain.active));
  for (const squadron of state.squadrons) {
    for (const escort of squadron.escorts ?? []) {
      if (escort.combat) line.push({ id: escort.id, name: escort.name, ...escort, combat: escort.combat });
    }
  }
  return line;
}

/** The combatant of one captain afloat, by hull id, active or not (S155-C). */
function captainCombatOf(id) {
  if (id === state.runtimeShip?.id) return state.playerCombat;
  return state.captainCombat.get(id) ?? null;
}

/**
 * S264-C/S265: the margin a captain who loses the helm keeps her speed, in world seconds.
 *
 * Read from the LIVE block, not from the shipped constant: `bootSettings` puts the player's stored
 * value into `ESCORT` at boot, and the settings screen writes it there too, so this is always the
 * number the screen shows. A broken or missing value falls back to the shipped one instead of
 * turning the rule off by accident; a zero is the player switching it off, and it is respected.
 */
function graceSeconds() {
  const live = Number(ESCORT?.handoverGraceS);
  if (!Number.isFinite(live) || live < 0) return 10;
  return live;
}

/**
 * The live order a parked trip stands for, rebuilt when a captain takes the helm again (S264-E).
 *
 * A destination is a point and a pick-up is a point plus the buoys of its round (S181). Both are
 * read out of the squadron's record, so a captain who was left sailing to a point gets the same
 * order back instead of a hull with a wheel and no idea where she was going. A record without a
 * trip yields no order, which is a captain who was only ever under the player's hand.
 */
function orderFromDestination(destination, world) {
  if (!destination || typeof destination !== "object") return null;
  if (!Number.isFinite(destination.x) || !Number.isFinite(destination.y)) return null;
  const from = world?.ship ?? null;
  const base = { x: destination.x, y: destination.y, distanceM: from ? Math.hypot(destination.x - from.x, destination.y - from.y) : 0, arrived: false };
  if (destination.kind === ORDER.pickUp) {
    return {
      ...base,
      kind: ORDER.pickUp,
      ...(Number.isFinite(destination.targetId) ? { targetId: destination.targetId } : {}),
      ...(Array.isArray(destination.ids) && destination.ids.length > 0 ? { ids: [...destination.ids], remaining: destination.ids.length } : {}),
    };
  }
  return {
    ...base,
    kind: destination.kind === ORDER.trade && typeof destination.yardId === "string" ? ORDER.trade : ORDER.destination,
    ...(destination.kind === ORDER.trade && typeof destination.yardId === "string" ? { yardId: destination.yardId } : {}),
  };
}

/**
 * Hand the helm to another captain afloat (S155-D/E), and say who took it.
 *
 * The model does the swap, so nothing is moved and nothing is rebuilt. The screen keeps one
 * invariant: `state.world.ship`/`state.world.escorts`/`state.playerCombat` are the squadron under the helm, and
 * `state.squadrons`/`state.captainCombat` are every other one. Switching is moving a record across that
 * line, which is why no hull can be held twice.
 */
function chooseSquadron(id) {
  // S207-D: a watcher has no helm to take.
  if (state.watcher) return false;
  if (!state.world) return false;
  const chosen = afloatSquadrons(state.world).find((squadron) => squadron.id === id);
  const previousId = state.world.activeId ?? state.runtimeShip?.id;
  if (!chosen || chosen.id === previousId) return false;
  // Taking a captain's helm brings the view to her (S166). The chart can have the player
  // looking at a far corner of the sea, and handing her the wheel of a hull that is thousands
  // of metres off screen would leave her steering something she cannot see.
  state.camera = null;

  // S264-A: the squadron that loses the helm keeps EVERYTHING she is doing — her position, her
  // formation, her sail and her trip. The player chose it (verbatim): "Conserva todo lo que tenía".
  //
  // Before this, the parking wrote `turn: 0` by hand and threw `state.activeOrder` away, so a
  // captain under a destination lost her helm and her point and stopped dead: the exact defect the
  // player reported. The trip travels in her record, because the sea's own order code needs the
  // water's encounters and only this screen has them.
  const previousShip = (state.fleet?.ships ?? []).find((ship) => ship.id === previousId) ?? null;
  const live = state.activeOrder;
  // A captain under an order carries the sail and the helm that order gives her, not the keyboard's.
  const steering = live ? steerTowards(state.world.ship, live) : null;
  const parked = {
    id: previousId,
    name: previousShip?.name ?? state.runtimeShip?.name ?? previousId,
    ship: { ...state.world.ship },
    escorts: state.escorts.map((escort) => ({ ...escort })),
    order: {
      throttle: steering ? steering.throttle : state.ui.throttle,
      turn: steering ? steering.turn : 0,
      // S264-D: the margin starts again every time she loses the helm.
      graceLeftS: graceSeconds(),
      ...(live ? { destination: destinationOf(live) } : {}),
    },
  };
  // Her live order is parked with her, so taking her helm again gives it back as it was.
  if (live) state.captainOrders.set(previousId, live);
  else state.captainOrders.delete(previousId);
  state.captainCombat.set(previousId, state.playerCombat);

  // The incoming squadron leaves the parked list and takes the helm with her own combatant.
  const incoming = state.squadrons.find((squadron) => squadron.id === chosen.id) ?? null;
  state.squadrons = [...state.squadrons.filter((squadron) => squadron.id !== chosen.id), parked];
  state.runtimeShip = (state.fleet?.ships ?? []).find((ship) => ship.id === chosen.id) ?? state.runtimeShip;
  state.playerCombat = state.captainCombat.get(chosen.id) ?? null;
  state.captainCombat.delete(chosen.id);
  state.escorts = (incoming?.escorts ?? []).map((escort) => ({ ...escort }));

  // The model swaps the two records; the sea then carries the parked list it just built.
  state.world = withActiveSquadron(state.world, chosen.id);
  state.world = { ...state.world, squadrons: state.squadrons.map(stripSquadron) };

  // S264-E: the incoming captain takes the helm with HER OWN sail and HER OWN trip, never with the
  // one she inherited from the captain who just left. Her record already holds both, and it is the
  // model that put her there, so the sea reads it back instead of guessing from the keyboard.
  const helm = afloatSquadrons(state.world).find((squadron) => squadron.id === chosen.id) ?? chosen;
  state.ui.throttle = Math.max(0, Math.min(1, Number(helm?.order?.throttle) || 0));
  state.ui.trail = [];
  // The order belongs to the squadron that takes the helm: hers comes back with her. A captain who
  // was never steered has no live order, and a trip parked in her record is rebuilt from it: that
  // is what makes a handover a handover and not a restart.
  state.activeOrder = state.captainOrders.get(chosen.id) ?? orderFromDestination(helm?.order?.destination, state.world);
  state.captainOrders.delete(chosen.id);
  // The helm's own order travels into the world, so a save taken right after the switch knows which
  // captain is sailing where. Without this the record only ever held the sail and the helm.
  state.world = {
    ...state.world,
    order: {
      throttle: state.ui.throttle,
      turn: 0,
      ...(state.activeOrder ? { destination: destinationOf(state.activeOrder) } : {}),
    },
  };
  showBanner(t("sea.banner.squadronActive", { name: state.runtimeShip.name }), "info", 2200);
  return true;
}

/** A squadron as the world model carries it: positions and orders, no live combatant. */
function stripSquadron(squadron) {
  return {
    id: squadron.id,
    ship: squadron.ship,
    escorts: (squadron.escorts ?? []).map(({ combat, ...rest }) => rest),
    order: squadron.order,
  };
}

/** Cycle the helm through the squadrons afloat (S155-E), for the keyboard. */
function cycleSquadron() {
  if (!state.world) return;
  const afloat = afloatSquadrons(state.world);
  if (afloat.length < 2) return;
  const index = afloat.findIndex((squadron) => squadron.id === (state.world.activeId ?? state.runtimeShip?.id));
  const next = afloat[(index + 1) % afloat.length];
  chooseSquadron(next.id);
}

/** Each escort fires on its own when a hostile bears, with its own reloads. */
function escortsFire() {
  if (state.gameOver) return;
  const fortTarget = occupiedFortTarget();
  const sails = state.world.encounters.filter((e) => e.type === "enemy" && e.combat?.status === "fighting");
  const targets = fortTarget ? [...sails, fortTarget] : sails;
  // S333: who fires, command by command. The helm's line is her escorts — her captain fires through
  // her own broadside — and every other command leads with HER CAPTAIN and then her escorts. Without
  // that captain a squadron the player was not steering took fire and never answered it, which the
  // player read as the other captain being "invisible" to the enemy.
  const lines = firingLinesFor({
    escorts: state.escorts,
    squadrons: state.squadrons,
    captainCombatOf: (id) => state.captainCombat.get(id) ?? null,
  }).map((line) => ({ escorts: line.hulls, quiet: line.quiet }));

  // S316: the firing is the model's (`fireEscortBroadside`); this screen paints what it reports.
  const { events } = fireEscortBroadside({
    lines,
    targets,
    rnd: combatRnd,
    mayAttackFort: () => activeYardAttackable(),
  });

  for (const volley of events) {
    for (const shot of volley.shots) {
      if (shot.kind === "hit") {
        if (shot.fortOnly) hitOccupiedFort(shot.damage);
        pushFx("hit", shot.at.x, shot.at.y, shot.at.x, shot.at.y, 0.5);
      } else {
        pushFx("splash", shot.at.x + (fxRnd() - 0.5) * shot.spreadM, shot.at.y + (fxRnd() - 0.5) * shot.spreadM, 0, 0, 0.6);
      }
    }
    pushFx("tracer", volley.from.x, volley.from.y, volley.to.x, volley.to.y, 0.3);
    // Only the squadron under the helm reports her own fire: a banner per hull of every
    // command on the water would bury the screen.
    if (!volley.quiet) {
      showBanner(
        t("sea.banner.escortFire", { name: volley.escortName, side: t(`sea.sides.${volley.side}`) }),
        "info",
        1400,
      );
    }
  }
}

/**
 * Forget the targets that gave up the chase (S58). `updateWorld` releases their combat
 * when they fall past the disengage radius; the UI keeps its own view of the sea, so it
 * drops the stale combatant here instead of reading a fight that is over.
 */
function dropDisengagedTargets() {
  state.world.encounters = state.world.encounters.map((encounter) => {
    // Only a hull the world actually released: an enemy that still has combat for any
    // other reason (a saved voyage, a seeded sea) keeps it.
    if (encounter.type !== "enemy" || !encounter.wasEngaged || encounter.engaged) return encounter;
    if (!encounter.combat) return encounter;
    const { combat, ...rest } = encounter;
    return rest;
  });
}

/**
 * The shipyard's own fight (S74, S126). She is a static hull and a coastal defence as well
 * as a siege objective: she fires at fighting hostiles in range, regardless of birth zone,
 * while abyss squadrons fire back. Enemies carry the zone where they were born, and those
 * born near the port are coastal; gating her fire by assault zone left her silent against
 * them forever. Her damage and her garrison live in the save, like a hull's.
 */
function updateFortCombat(dt) {
  if (!state.fortCombat) return;

  // S320: one tick of the yard's own fight, as a pure step. It walks the occupiers in when she
  // strikes (S93), ticks her guns, and answers the enemy sails in her reach. It hands back the
  // ticked fort and, when a yard changed hands this tick, WHICH yard (S230-B): writing the map is
  // the record's business, so `loseYard` is applied here and not in the model.
  const ticked = tickFortCombat({
    fort: state.fortCombat,
    dt,
    yards: state.yards,
    activeYardId: state.activeYardId,
    ownerOf,
    position: activeFortPosition(),
    // Neutral ports are markets, not either side's battery (S255).
    enemies: state.yards && ownerOf(state.yards, state.activeYardId) === "neutral" ? [] : state.world.encounters,
    rnd: combatRnd,
    damageScale: COMBAT.damageScale,
  });
  state.fortCombat = ticked.fort;

  if (ticked.lostYardId) {
    setYards(loseYard(state.yards, ticked.lostYardId));
    showBanner(t("sea.banner.yardLost", { yard: yardNameOfId(ticked.lostYardId) }), "danger", 5000);
  }

  // A yard the enemy holds is not a shelter: the occupiers answer whoever comes to take her back.
  if (portClosed(state.fortCombat)) return;

  // S244: the yard defends herself against the squadrons that came for her, the player's included.
  defendAgainstTheSquadrons();

  for (const event of ticked.events) {
    const piece = pieceById(event.pieceId);
    const ammo = ammoById(event.ammoId);
    if (!piece || !ammo) continue;
    const target = state.world.encounters.find((encounter) => encounter.id === event.encounterId);
    if (!target?.combat) continue;
    const applied = applyDamage(
      target.combat,
      event.damage ?? fortShotDamage(piece, ammo, event.distance, event.damageScale),
    );
    target.combat = applied.combatant ?? target.combat;
    pushFx("hit", event.at.x, event.at.y, event.at.x, event.at.y, 0.5);
  }
}

/**
 * The yard's guns against the player's squadrons (S244).
 *
 * A shipyard is a coastal battery as well as a siege objective: her guns do not care whose flag
 * the hull in range flies. This is the half that was missing — she fired at every enemy sail the
 * sea carried and at nobody who came to take her — and it is deliberately the same rule the enemy
 * occupation already uses (`occupiedFortFire`): both beams, each at whatever bears, gated by the
 * safe zone and by her own guns' reach.
 *
 * Every allied hull in range takes her fire, not only the one under the helm: a squadron
 * bombarding a fortress is a line of ships, and the fortress shoots at the line.
 */
function defendAgainstTheSquadrons() {
  if (!state.world || !state.fortCombat) return;
  if (!Array.isArray(state.fortCombat.pieces)) return;
  // S246: a yard the player owns does not fire at her own hulls.
  if (!yardDefendsItself(state.yards, state.activeYardId ?? null)) return;
  const hulls = alliedHulls();
  if (hulls.length === 0) return;

  // S318: the yard's own guns, as a pure step. `position` is HER yard (S216), not the origin:
  // measuring from (0,0) put every hull on the wrong side of her reach and she never fired.
  const { events } = fireFortAtSquadrons({
    fort: state.fortCombat,
    position: activeFortPosition(),
    hulls,
    rnd: combatRnd,
    isSafe: (hull) => insideSafeZone(hull),
    damageScale: COMBAT.damageScale,
  });
  for (const event of events) {
    if (event.kind === "splash") {
      pushFx("splash", event.at.x + (fxRnd() - 0.5) * event.spreadM, event.at.y + (fxRnd() - 0.5) * event.spreadM, 0, 0, 0.6);
      continue;
    }
    pushFx("tracer", event.from.x, event.from.y, event.at.x, event.at.y, 0.3);
    pushFx("hit", event.at.x, event.at.y, event.at.x, event.at.y, 0.5);
  }
}

/**
 * The occupiers' counter-attack (S93). A yard the enemy holds is not a shelter: while she
 * is theirs she shoots at whoever comes to take her back, with the yard's own guns.
 *
 * She respects the safe zone like every other hostile (S66). That is not a detail: the
 * player opens the sea inside the port, and a battery firing at point-blank range on a
 * captain who has not yet weighed anchor sinks her before she can even set sail. The zone
 * exists precisely so nobody shoots into the harbour; a taken yard is not the exception.
 */
function occupiedFortFire(dt) {
  if (!state.world || !state.fortCombat || !fortHeldByEnemy(state.fortCombat)) return;
  // S230: a fort read from the map can be the bare record a save carries — condition and
  // occupation, no battery — and the sea cannot tick guns that are not there.
  if (!Array.isArray(state.fortCombat.pieces)) return;
  if (!state.playerCombat || state.playerCombat.status !== "fighting") return;

  // S319: the occupiers' fire, as a pure step. The safe zone and the reload clock are the
  // harbour's rules (S66) and the sea's own clock; the step takes both as inputs and hands the
  // ticked fort back so the caller keeps the clock.
  const { events, fort } = fireOccupiersAtCaptain({
    fort: state.fortCombat,
    position: activeFortPosition(),
    ship: state.world.ship,
    combatant: state.playerCombat,
    dt,
    rnd: combatRnd,
    isSafe: (hull) => insideSafeZone(hull),
    damageScale: COMBAT.damageScale,
  });
  state.fortCombat = fort;
  for (const event of events) {
    if (event.kind === "splash") {
      pushFx("splash", event.at.x + (fxRnd() - 0.5) * event.spreadM, event.at.y + (fxRnd() - 0.5) * event.spreadM, 0, 0, 0.6);
      continue;
    }
    if (event.combatant) state.playerCombat = event.combatant;
    const origin = activeFortPosition();
    pushFx("tracer", origin.x, origin.y, event.at.x, event.at.y, 0.3);
    pushFx("hit", event.at.x, event.at.y, event.at.x, event.at.y, 0.5);
  }
}

/**
 * The yard the fort the sea is fighting belongs to (S233).
 *
 * A sea with a map resolves it through `activeYardId`. A sea with no map is the shipped mode: it
 * has exactly one yard, her own port, and that is the one her fort defends.
 */
function fortYardId() {
  if (state.activeYardId) return state.activeYardId;
  return (shipyardsOf(state.world).find((yard) => yard.home) ?? shipyardsOf(state.world)[0])?.id ?? null;
}

/**
 * Say it out loud when an enemy is firing at one of the player's yards (S233).
 *
 * The player asked (verbatim): "cuando nos esten atacando un astillero, necesitamos un mensaje que
 * nos avise", and decided (verbatim) that the notice is for an enemy ACTUALLY FIRING at a yard of
 * hers — doing damage — not for a sail that happens to be near or in range. The enemy-proximity
 * notice already covers the sail; this one is about her port being hit.
 *
 * `siege` is the fact the siege still stands: a hostile in the fight is assaulting that yard. A
 * yard's guns reload for minutes of game time, so a shot does not land every frame; without the
 * siege fact the same assault would be announced again at every broadside. `firing` is the fact
 * of this frame: the volley that just landed on her, which is what is said out loud. The rule and
 * the once-per-siege latch live in the model (`yard-siege.js`); this only carries the answer to
 * the banner, with the yard's name.
 */
function announceSiege({ siege = false, firing = false } = {}, yardId = fortYardId()) {
  const next = siegeWarning(state.announcedSiege, {
    yards: state.yards,
    yardId,
    fort: state.fortCombat,
    siege,
    firing,
  });
  state.announcedSiege = next.warned;
  if (!next.yardId) return;
  const yard = shipyardById(next.yardId);
  showBanner(t("sea.banner.yardUnderAttack", { yard: yard ? t(yard.nameKey) : next.yardId }), "danger", 5000);
}

/** Enemies inside the engage radius think, move and shoot. */
function processCombat(dt, now) {
  if (state.gameOver) return;
  // S206: the guard is per combatant, not per screen. It used to return outright when the
  // captain under the helm had no combatant built, which froze the fire, the reloads and the
  // fight of EVERY squadron on the water. Taking the helm of a hull whose combatant the sea has
  // not built yet is enough to leave that field null.
  if (state.playerCombat) tickCombatant(state.playerCombat, dt);
  for (const escort of state.escorts) if (escort.combat) tickCombatant(escort.combat, dt);
  // Every other command on the water fights too (S155-C): her captain and her escorts reload
  // on the same clock as ours, because the enemies can shoot at them.
  for (const combat of state.captainCombat.values()) if (combat) tickCombatant(combat, dt);
  for (const squadron of state.squadrons) {
    for (const escort of squadron.escorts ?? []) if (escort.combat) tickCombatant(escort.combat, dt);
  }

  playerAutoFire();

  // The soldiers fire from the deck (S160-C): light arms, short reach, crew damage only.
  // Every hull of the squadron does it, exactly as every hull answers with her guns.
  deckFireVolley();

  // Escorts shoot first: they answer whatever hostile is nearest to them.
  escortsFire();

  // A yard the enemy holds answers the player who came for her (S93).
  occupiedFortFire(dt);

  // The fleet loses a hull for good when it sinks or strikes (S36).
  pruneLostEscorts();

  // The yard fights as a static hull (S74): she fires at whatever hostile is in range and
  // takes the fire of the squadrons that came for her.
  updateFortCombat(dt);

  // S233: is a hostile squadron assaulting the player's yard, and did one of her volleys
  // actually land on it this frame? Only the firing counts, not the range: a squadron that has
  // not fired yet is a threat, not a siege. The siege fact is what keeps a single siege from being
  // announced again at every broadside, because the yard's guns reload for minutes.
  // S321: the hostile sails' own turn — aim, step, fire — is the model's pure step. What stays
  // here is the map's knowledge (is the yard offered as a target, where she stands) and the paint.
  const yardIsTarget = enemyFiresAtYard() && fortIsTarget(state.fortCombat);
  const yardTarget = yardIsTarget
    ? { id: "fort", name: state.fortCombat.name, ...activeFortPosition(), combat: state.fortCombat }
    : null;
  // S321: a sail's combatant is built by the screen, not by the pure step: it needs the sea's seed,
  // the zone she sails in and her level's toughness, which are the world's knowledge.
  //
  // Only the sails that are IN REACH are built. The original guard was
  // `if (distance > COMBAT.engageRadiusM && !encounter.combat) continue`, and dropping it is what
  // made every sail on the sea `fighting` from the first frame: the sea then counted as engaged
  // immediately, `wasEngaged` was true before the player ever closed in, and the time warp never
  // dropped to ×1 on the real engagement (S43).
  const withinReach = (encounter) => {
    const nearest = closestTarget(alliedHulls(), encounter);
    const distance = nearest
      ? Math.hypot(encounter.x - nearest.x, encounter.y - nearest.y)
      : Math.hypot(encounter.x - state.world.ship.x, encounter.y - state.world.ship.y);
    return distance <= COMBAT.engageRadiusM;
  };
  for (const encounter of state.world.encounters) {
    if (encounter.type !== "enemy") continue;
    if (encounter.combat) continue;
    if (!withinReach(encounter)) continue;
    ensureEnemyCombat(encounter);
  }
  const stepped = stepHostileSails({
    encounters: state.world.encounters,
    allies: alliedHulls(),
    ship: state.world.ship,
    combatant: state.playerCombat,
    fort: state.fortCombat,
    yardTarget,
    dt,
    now,
    rnd: combatRnd,
    wind: windAt(state.world.seed, state.world.timeS),
    engageRadiusM: COMBAT.engageRadiusM,
    isSafe: (position) => insideSafeZone(position),
    clampSafe: (position) => clampToSafeZone(position),
    // The same coast the rules obey (S339): a hostile sail is refused the shoal, not just the player.
    terrain: terrainFor(),
  });
  state.world = { ...state.world, encounters: stepped.encounters };
  const yardAssaulted = stepped.assaulted;
  const yardFiredAt = stepped.firedAtYard;

  for (const event of stepped.events) {
    if (event.kind === "tracer") {
      pushFx("tracer", event.from.x, event.from.y, event.to.x, event.to.y, 0.3);
    } else if (event.kind === "splash") {
      pushFx("splash", event.at.x + (fxRnd() - 0.5) * event.spreadM, event.at.y + (fxRnd() - 0.5) * event.spreadM, 0, 0, 0.6);
    } else if (event.kind === "hit" || event.kind === "yard-hit") {
      pushFx("hit", event.at?.x ?? 0, event.at?.y ?? 0, event.at?.x ?? 0, event.at?.y ?? 0, 0.5);
    }
  }

  resolveDefeatedEnemies();
  warnIfDry();
  // S233: the siege is said out loud once, and only while a hostile is firing at her.
  announceSiege({ siege: yardAssaulted, firing: yardFiredAt });

  // The voyage ends when nothing is left to sail (S87): losing the flagship is a blow,
  // not the end, and the next hull in line takes over. Only when every hull of every
  // squadron is gone does the sinking screen come up (S155-C): a captain still afloat on the
  // same sea is still a game.
  // S207-F: watching is not losing. A watched sea has no squadron of the player's, so `over`
  // is true from the first frame — and `showGameOver` erases the fleet sheet. That is how
  // "go to the sea without setting sail" emptied the shipyard's fleet: nobody was sailing, so
  // the sea decided the voyage had been lost.
  if (state.watcher) return;
  const status = squadronStatus(alliedHulls());
  if (status.over && !state.gameOver) {
    state.gameOver = true;
    state.gameOverAt = now;
    state.ui.throttle = 0;
  } else {
    handOverCommand();
  }
}

/**
 * Put a hull that just joined the fleet into the live squadron (S139), with her own guns
 * and crew and her own supply reserve: a prize that fights alongside the captain has to
 * carry what she captured, not a fresh hull's allowance.
 */
function joinSquadron(prize, encounter) {
  const combatant = createPlayerCombatant(prize);
  // Her guns come from the fight she lost, not from a new hull's default battery.
  if (Array.isArray(encounter?.combat?.pieces)) {
    const pieces = encounter.combat.pieces.map((piece) => ({
      ...piece,
      shotsLeft: Math.max(0, Number(piece.shotsLeft) || 0),
      reloadTimer: 0,
    }));
    if (pieces.length > 0) combatant.pieces = pieces;
  }
  refreshStatus(combatant);
  // S280: the whole step is one pure call in the model, so a test can prove that the encounter is
  // handed over as the capture position — the thing that keeps her from joining beside the port.
  const line = lineWithPrize(state.escorts, state.world.ship, prize, encounter, combatant);
  if (!line) return;
  state.escorts = line;
  state.supplyByHull = { ...state.supplyByHull, [prize.id]: supplySeconds(prize.days ?? 0) };
  state.world = { ...state.world, escorts: state.escorts.map(({ combat, ...rest }) => rest) };
  saveGame();
}

/**
 * Promote the first fighting escort without moving her or rebuilding her combatant.
 *
 * S336: who takes the wheel is the model's pure step (`handOverCommand` in `sea-combat.js`). This
 * function writes that decision into the sea and the fleet sheet, says it out loud, and saves. The
 * ORDER of the saves is the original's and must stay: a handover to another squadron saved BEFORE
 * the switch, and the escort promotion saved after the squadron is pruned.
 */
function handOverCommand() {
  const answer = handOverCommandModel({
    line: allies(),
    fleet: state.fleet,
    captainId: state.runtimeShip?.id ?? null,
    // S205-B: the next hull in line is searched on the whole water, not only in the squadron under
    // the helm. `allies()` is the helmsman's line, so a fleet whose active squadron was wiped while
    // another captain still floated found no one to take over: no helm and no game-over screen
    // either, because the sea was not over.
    afloat: state.squadrons
      .filter((squadron) => {
        const combat = state.captainCombat.get(squadron.id);
        return Boolean(combat) && combat.status === "fighting";
      })
      .map((squadron) => ({ id: squadron.id })),
  });

  if (!answer.handed) return false;

  if (answer.reason === "switched-squadron") {
    // The lost captain is buried on the sheet, then the helm goes to the squadron still fighting.
    // `chooseSquadron` moves the records; it refuses an id that is not afloat.
    const lostCaptainId = answer.buried.id;
    state.fleet = loseHull(state.fleet, lostCaptainId, answer.buried.status);
    delete state.supplyByHull[lostCaptainId];
    state.playerCombat = null;
    saveGame();
    return chooseSquadron(answer.helm.id);
  }

  const previousName = state.runtimeShip.name;
  // The captain that was lost follows the same rule as an escort (S117): she is gone, or she waits
  // in a yard as a wreck. Either way the next hull in line takes over.
  const next = allies().find((hull) => hull.id === answer.helm.id);
  const previousCaptainId = state.runtimeShip?.id;
  state.fleet = setCaptain(loseHull(state.fleet, previousCaptainId, answer.buried.status), answer.helm.id);
  state.runtimeShip = captainShip(state.fleet);
  state.playerCombat = next?.combat ?? null;
  state.escorts = state.escorts.filter((escort) => escort.id !== answer.helm.id);
  // The new captain already carries her own reserve in the map (S132): it follows her from the
  // escort's row to the captain's by itself, because the map is keyed by hull id and not by role.
  // Only the lost captain's row goes.
  delete state.supplyByHull[previousCaptainId];
  state.world = {
    ...state.world,
    ship: {
      x: answer.helm.x, y: answer.helm.y, heading: answer.helm.heading,
      currentSpeedKn: answer.helm.currentSpeedKn, speedKn: answer.helm.speedKn,
      turnFactor: shipTurnFactor(state.runtimeShip.hullId, state.runtimeShip.loadFraction),
      // The new captain brings her own hull, her own load and her own crew (S159): carrying the
      // lost one's over would have her rowing with another woman's men.
      id: answer.helm.id,
      ...hullSpec(state.runtimeShip),
    },
    escorts: state.escorts.map(({ combat, ...rest }) => rest),
  };
  state.ui.trail = [];
  pruneLostEscorts();
  state.world = { ...state.world, escorts: state.escorts.map(({ combat, ...rest }) => rest) };
  saveGame();
  showBanner(t("sea.banner.commandHandover", { lost: previousName, name: state.runtimeShip.name }), "danger", 4000);
  return true;
}

/**
 * Drop the escorts that sank or struck and take them out of the fleet, with a
 * warning on screen: losing a hull is meant to hurt (S36).
 */
function pruneLostEscorts() {
  // S205-A: every squadron loses her dead, not only the one under the helm. This pruned
  // `state.escorts` alone, so a hull of a parked command that went down stayed on the fleet
  // sheet and kept being drawn as a ghost: no shipyard listed her and nothing removed her.
  const { survivors, lost } = pruneAllies(state.escorts);
  const parked = state.squadrons.map((squadron) => {
    const split = pruneAllies(squadron.escorts ?? []);
    return { squadron, survivors: split.survivors, lost: split.lost };
  });
  const allLost = [...lost, ...parked.flatMap((entry) => entry.lost)];
  if (allLost.length === 0) return;
  for (const gone of allLost) {
    showBanner(t("sea.banner.escortLost", { name: gone.name }), "danger", 4000);
    // S169-C: a hull that went to the bottom leaves her wreck in the water, and the crew is
    // told where: a prize nobody knows about is a prize nobody collects.
    if (gone.combat?.status === "sunk") {
      showBanner(t("sea.banner.ownWreck", { name: gone.name }), "danger", 5000);
    }
    state.fleet = loseHull(state.fleet, gone.id, gone.combat?.status);
    // A hull that left the squadron carries no reserve any more (S132): keeping hers in
    // the map would let the panel report a hull that is no longer there as the worst.
    delete state.supplyByHull[gone.id];
  }
  state.escorts = survivors;
  for (const entry of parked) entry.squadron.escorts = entry.survivors;
  saveFleetState();
}

/**
 * Take a lost hull out of the fleet (S169).
 *
 * The player's rule (verbatim): "barco nuestro hundido, no aparece en el astillero ... y
 * desaparece en el astillero". So there is no switch and no yard entry any more: a hull that
 * goes to the bottom is gone from the sheet, and the sea keeps a wreck where she went down
 * (S169-C), which any hull of the squadron collects by sailing over it.
 *
 * A hull that struck her colours was not lost to the sea: she can still be taken, so she
 * leaves no wreck behind.
 */
function loseHull(currentFleet, shipId, status) {
  // S400: a loss belongs to the squadron that suffered it. The sheet holds the hulls of every
  // captain, and the ones tied up at a yard never entered this voyage's water — their fate is the
  // shipyard's, so neither a fight of ours nor opening the sea may delete them. Only a hull the
  // sheet has afloat, which is the one this voyage sailed with, leaves the fleet here.
  //
  // S412: but the sea knows which hulls it is really sailing, and that is the authority. Walking into
  // a yard moors the captain AND her escorts (`enterYard`), so an escort that was under way can carry
  // a `yardId`; refusing her loss left her in the yard's list at hull zero for ever. A hull the sea
  // holds in one of its squadrons sailed, whatever the sheet says.
  const sailed = holdsHull(shipId);
  if (!seaMayTakeHull(currentFleet, shipId, { sailed })) return currentFleet;
  const entry = (currentFleet?.ships ?? []).find((ship) => ship.id === shipId);
  if (entry && status === "sunk") leaveWreck(entry);
  // A hull that leaves the fleet for good is the voyage's own doing, so the merge is
  // allowed to drop her from the stored sheet (S151). The register is spent by that write (S402).
  lostHullIds.note(shipId);
  return removeShip(currentFleet, shipId);
}

/**
 * Whether this sea is sailing that hull right now (S412).
 *
 * The helm's squadron and every parked one: the hulls the screen steps, draws and fights with. It is
 * the only record of "she sailed", and it is what lets the sea prune a hull whose sheet still says
 * she is tied up at a yard.
 */
function holdsHull(shipId) {
  if (typeof shipId !== "string" || !shipId) return false;
  if (state.runtimeShip?.id === shipId) return true;
  if ((state.escorts ?? []).some((escort) => escort?.id === shipId)) return true;
  return (state.squadrons ?? []).some(
    (squadron) => squadron?.id === shipId || (squadron?.escorts ?? []).some((escort) => escort?.id === shipId),
  );
}

/**
 * Put the wreck of one of our hulls into the water where she went down (S169-C).
 *
 * The entry is the same shape an enemy's wreck has, so the world model collects and pays it
 * with the rule it already has: any hull of the squadron that sails within `pickupRadiusM`
 * takes the gold. It lives in the sea save, so going back to a yard and sailing out again
 * neither revives it nor duplicates it (S169-D).
 *
 * The position is read from the hull that sank, which is where she was when she went under:
 * the captain from `state.world.ship`, an escort from her own row.
 */
function leaveWreck(entry) {
  // S205-A: a hull of a parked command leaves her wreck where SHE went down, not nowhere. The
  // lookup only knew the helmsman and her escorts, so every other command's dead were lost
  // without a trace, and the prize the sea pays for a wreck was never placed.
  const place = entry.id === state.runtimeShip?.id
    ? state.world.ship
    : (state.world.escorts ?? []).find((escort) => escort.id === entry.id)
      ?? state.squadrons
        .flatMap((squadron) => [squadron.ship, ...(squadron.escorts ?? [])])
        .find((hull) => hull?.id === entry.id);
  if (!place) return;
  // The sea hands out the id, the same counter the spawner uses (S139): a wreck never takes
  // a number another encounter already has.
  const id = Number.isFinite(state.world.nextId) ? state.world.nextId : 1;
  const wreck = ownWreck(entry, place, zoneAtRadius(Math.hypot(place.x, place.y)), id);
  if (!wreck) return;
  state.world = { ...state.world, nextId: id + 1, encounters: [...(state.world.encounters ?? []), wreck] };
}

/**
 * A sunk or surrendered enemy becomes a wreck whose gold the world model pays out.
 *
 * A hull that struck her colours can be taken instead (S63): she joins the fleet as the
 * player's own and leaves no wreck behind, because the player has her. A hull that went
 * to the bottom is only ever a wreck.
 */
function resolveDefeatedEnemies() {
  const zone = currentZone();
  // S335: the rule is the model's pure step. It decides what a beaten enemy leaves behind — a
  // prize, a wreck, the cargo, the victory — and this function only writes the decision down and
  // says it out loud. The ORDER of the saves below is the original's and must stay: the cargo is
  // persisted first, the whole sea next, the fleet sheet last.
  const { world, events } = resolveDefeatedEnemiesModel(state.world, {
    zone,
    boardingParty: state.playerCombat,
    nextId: state.world.nextId,
  });
  state.world = world;

  for (const event of events) {
    if (event.kind === "victory") {
      // Beating a hostile is a victory, and victories grow the yard's battery (S74). This is a
      // different counter from the level's (S150): the model counted that one in the world.
      state.victories += 1;
    } else if (event.kind === "cargo-taken") {
      takeTheCargo(event);
    } else if (event.kind === "boarding-refused") {
      // Say why the prize was not taken, or the player loses a ship and never learns why.
      const reason = event.reason === "no-soldiers" ? "noSoldiers" : "outnumbered";
      showBanner(
        t(`sea.banner.noBoard.${reason}`, { mine: event.mine, theirs: event.theirs, needed: event.needed }),
        "danger",
        4200,
      );
    } else if (event.kind === "captured") {
      const prize = { ...event.prize, yardId: null };
      state.fleet = withPrize(state.fleet, prize);
      // She joins the squadron on the spot (S139): the live escort list is built when the sea
      // loads, so without this she was saved to the fleet and never drawn until the player sailed
      // back to a yard and the sea reloaded. The encounter travels in the event because it is the
      // capture position (S280): without it she would join on her formation station instead of
      // where she was taken.
      joinSquadron(prize, event.encounter);
      saveFleetState();
      showBanner(t("sea.banner.captured", { name: prize.name }), "gold", 4000);
    } else if (event.kind === "enemy-sunk") {
      showBanner(t("sea.banner.sunk"), "gold", 3500);
    } else if (event.kind === "enemy-surrendered") {
      showBanner(t("sea.banner.surrendered"), "gold", 3500);
    }
  }
}

/**
 * Write a prize's hold into the captain's ship (S115), where the market will read it.
 *
 * The model decided what came aboard and what stayed in the water; this is the write, and the
 * reason it is here and not there: the hold lives in the fleet sheet (S118, S151), which is the
 * screen's to save.
 */
/**
 * Put a wreck's hold aboard the hull that found it (S379, S382).
 *
 * The player's two rules. What a wreck carries (verbatim): "cuando rescatas el pecio, recibes todo
 * que que llevaba en la bodega, ya sea nave enemiga o propia". And who keeps it (verbatim, after
 * seeing the first version send everything to the helm): "ahora toda la mercancia va para la
 * capitana, la mercancia se queda en la nave que descubre el pecio".
 *
 * So the finder is the one who loads it, and the captain only when SHE is the finder. Everything
 * that fits goes in; the rest stays in the water, exactly as an enemy's prize left behind works.
 */
function salvageCargo(picked) {
  if (!picked || !(picked.cargoKg > 0)) return;
  const finder = hullByIdOf(picked.hullId);
  const hull = (state.fleet?.ships ?? []).find((ship) => ship.id === picked.hullId);
  if (!finder || !hull) return;
  // The moving hull can be a position-only world record. The fleet sheet owns its real hold and
  // capacity, including merchandise already aboard, so award against that record instead.
  const hadKg = shipHold(hull).cargoKg;
  const awarded = awardHold(hull, { manifest: picked.manifest ?? [], cargoKg: picked.cargoKg });
  writeCaptainHold(hull.id, shipHold(awarded.ship));
  finder.store({ ...finder.hull, manifest: awarded.ship.manifest, cargoKg: awarded.ship.cargoKg });
  saveFleetState();
  const aboard = shipHold(awarded.ship).cargoKg - hadKg;
  if (aboard > 0) {
    showBanner(
      t(picked.isCaptain ? "sea.banner.cargoSalvaged" : "sea.banner.cargoSalvagedBy", {
        kg: fmtInt.format(aboard),
        name: finder.hull.name ?? "",
      }),
      "gold",
      3200,
    );
    // S382: the gold of the same wreck is paid in the same step, and its banner would run over this
    // one. This is the line that says who kept the cargo, so it holds the banner for its duration.
    state.ui.cargoBannerUntil = performance.now() + 3200;
  }
  if (awarded.leftKg > 0) {
    // What did not fit stays in the water where the wreck was: the player comes back for it.
    showBanner(t("sea.banner.cargoLeft", { kg: fmtInt.format(awarded.leftKg) }), "info", 3600);
  }
}

/**
 * The hull with this id as the screen holds it, plus the way to write her back (S382).
 *
 * A salvage can land on the captain, on an escort of the live squadron, or on a hull of a parked
 * command, and each of those lives in a different place. One lookup keeps the three callers from
 * disagreeing about who the player's ship is.
 */
function hullByIdOf(id) {
  if (!id || !state.world) return null;
  if (state.runtimeShip?.id === id) {
    return {
      hull: state.runtimeShip,
      store: (next) => {
        state.runtimeShip = next;
        state.fleet = withHoldInFleet(state.fleet, next);
      },
    };
  }
  const live = (state.escorts ?? []).find((escort) => escort.id === id);
  if (live) {
    return {
      hull: live,
      store: (next) => {
        state.escorts = state.escorts.map((escort) => (escort.id === id ? { ...escort, ...next } : escort));
        state.fleet = withHoldInFleet(state.fleet, next);
      },
    };
  }
  for (const squadron of state.squadrons ?? []) {
    const hulls = [squadron.ship, ...(squadron.escorts ?? [])];
    const found = hulls.find((hull) => hull?.id === id);
    if (found) {
      return {
        hull: found,
        store: (next) => {
          for (const line of state.squadrons ?? []) {
            if (line.ship?.id === id) line.ship = { ...line.ship, ...next };
            line.escorts = (line.escorts ?? []).map((escort) => (escort.id === id ? { ...escort, ...next } : escort));
          }
          state.fleet = withHoldInFleet(state.fleet, next);
        },
      };
    }
  }
  return null;
}

/** The fleet sheet with one hull's hold written to it (S382). */
function withHoldInFleet(fleet, hull) {
  return {
    ...fleet,
    ships: (fleet?.ships ?? []).map((ship) =>
      ship.id === hull.id ? { ...ship, manifest: hull.manifest, cargoKg: hull.cargoKg } : ship,
    ),
  };
}

function takeTheCargo(event) {
  const awarded = awardHold(state.runtimeShip, event.spoils);
  state.runtimeShip = awarded.ship;
  seaHoldsChanged.add(state.runtimeShip.id);
  state.fleet = {
    ...state.fleet,
    ships: state.fleet.ships.map((ship) =>
      ship.id === state.runtimeShip.id
        ? { ...ship, manifest: state.runtimeShip.manifest, cargoKg: state.runtimeShip.cargoKg }
        : ship,
    ),
  };
  saveFleetState();
  showBanner(
    t(event.status === "sunk" ? "sea.banner.cargoSalvaged" : "sea.banner.cargoTaken", {
      kg: fmtInt.format(event.spoils.cargoKg - awarded.leftKg),
    }),
    "gold",
    3500,
  );
  if (awarded.leftKg > 0) {
    showBanner(t("sea.banner.cargoLeft", { kg: fmtInt.format(awarded.leftKg) }), "info", 3500);
  }
}

/**
 * Say it out loud when the captain's guns run dry (S121). Before this the ship simply
 * went silent, which the player read as a broken game rather than as an empty rack: the
 * warning names the cause and where to fix it.
 */
function warnIfDry() {
  if (state.dryWarned || !state.playerCombat) return;
  if (!isOutOfAmmo(state.playerCombat)) return;
  state.dryWarned = true;
  showBanner(t("sea.banner.dry", { name: state.runtimeShip.name }), "danger", 5000);
}

/**
 * Spend every hull's own reserve as the voyage goes, and pay the wages of every whole day
 * the captain's clock gives up (S67, S132).
 *
 * The supply is the shipyard's `days` of provisions turned into the clock the sea runs on,
 * per hull: each one burns only her own. The wages are the fleet's own per-day upkeep,
 * charged once for the whole fleet and off the captain's clock, because the player decided
 * the whole fleet pays (S-F).
 *
 * Running out is reported once per hull, naming her, and it does not sink the ship: it is
 * a warning that she is on short rations and has to go back to a shipyard.
 */
function burnVoyageSupply(dt) {
  // S207-D: nobody is sailing, so nobody eats. The hull on screen is not the player's command.
  if (state.watcher) return;
  const result = burnReserves(state.supplyByHull, dt);
  state.supplyByHull = result.reserves;
  const owed = wagesFor(result.daysSpent, state.runtimeShip?.id, fleetUpkeep(state.fleet));
  if (owed > 0) state.gold = Math.max(0, state.gold - owed);
  if (result.dried.length > 0) {
    showBanner(t("sea.banner.noSupply", { name: hullName(result.dried[0]) }), "danger", 4000);
    // S302: a dry squadron sails back to the nearest shipyard of the player's. The recall replaces
    // whatever order was in force (S302-C), and it travels in `state.activeOrder`, which the save
    // writes with the voyage (S302-D).
    const helmIds = new Set([state.runtimeShip?.id, ...state.escorts.map((escort) => escort.id)]);
    if (result.dried.some((id) => helmIds.has(id))) recallToOwnYard();
  }
}

/**
 * Send the squadron home when she runs dry (S302).
 *
 * The supply is per hull, but an escort never sails on her own (S302-A), so the unit that goes back
 * is the squadron. A squadron already sailing to a yard of hers is not reordered: `recallOrder`
 * answers null for her, which is what keeps this from firing on every frame (S302-F).
 */
function recallToOwnYard() {
  if (!state.world) return;
  const order = recallOrder(state.yards, { x: state.world.ship.x, y: state.world.ship.y }, state.activeOrder, state.world);
  if (!order) return;
  state.activeOrder = order;
  // The helm is handed the order the same way a double click hands it one.
  state.ui.throttle = 1;
  showBanner(t("sea.banner.supplyRecall", { yard: yardNameOfId(order.yardId) }), "gold", 5200);
}

function showGameOver() {
  if (state.gameOverShown) return;
  state.gameOverShown = true;
  // S360: the card is about a CAPTAIN going down, and there may be no captain under the helm at
  // all — the last one sank and the sea is over. Reading `.status` off nothing killed the frame
  // loop and left the player with a frozen sea instead of the card she had earned.
  const status = state.playerCombat?.status ?? null;
  const sunk = status === "sunk";
  els.gameoverTitle.textContent = t(sunk ? "sea.gameOver.sunk" : "sea.gameOver.surrendered", {
    name: state.runtimeShip?.name ?? "",
  });
  els.gameoverGold.textContent = t("sea.gameOver.purse", { gold: fmtInt.format(state.gold) });
  els.gameoverOverlay.classList.remove("is-hidden");
}

/**
 * Say that the conquest is won (S261), on the same card as the sinking screen.
 *
 * The title is the one the markup already carries, so a language change on the spot is still
 * translated; the body is the part that depends on this map, and it is written here.
 */
function showVictory() {
  // S301-A: the card names the level the player goes back to and what that sea brings, read from
  // the same plan the next sea is seeded from (`nextLevelPlan`).
  const next = nextLevelPlan(state.world);
  els.victoryTitle.textContent = t("sea.victory.title");
  els.victoryBody.textContent = t("sea.victory.body", { level: next.level, enemyYards: next.enemyYards, ships: next.shipsPerYard });
  els.victoryOverlay.classList.remove("is-hidden");
}

/**
 * "Volver al astillero" after winning (S261-B): the voyage is over, what was conquered stays.
 *
 * This is NOT the sinking path. That one erases the lost hulls from the fleet sheet, removes the
 * captain's record and keeps only the purse, because there is no ship to go back to. Here the
 * fleet is whole and the map is the prize: the sea record is dropped, the purse and the fleet are
 * written as they stand, and the map goes with the world the shipyard reads.
 */
els.victoryBack.addEventListener("click", () => {
  try {
    // S299: the fleet, the purse and the markets go on as they stand; the sea is the only thing that
    // resets. The next sea is one level harder, with the map back at its starting ownership, and
    // every hull moored at a quay that is no longer hers comes home (`nextConquestSea`).
    const next = nextConquestSea(state.world, {
      fleet: state.fleet,
      ship: state.runtimeShip,
      // S458: the sea knows who was steering, and it is the only thing that does. Without this the
      // new level brings the whole fleet home and a captain who was sailing reappears at a quay she
      // never reached — the bug the player reported.
      helmId: state.runtimeShip?.id ?? state.world?.activeId ?? null,
      seed: (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0,
    });
    state.fleet = next.fleet;
    state.world = next.world;
    // S417: the missions of the voyage that just ended do not travel into the next one, and their
    // budgets go back to the common purse as a cancellation does. `saveGame` writes the whole record,
    // missions included (S395), so without this the finished sea wrote ITS missions into the record
    // of the level just born: the player found missions for captains of a voyage that no longer
    // existed. The player chose the outcome (verbatim): "Terminan y devuelven dinero".
    const handover = missionsForNextVoyage(state.missions);
    state.missions = handover.missions;
    if (handover.gold > 0) {
      // S417: the budget comes back to the purse. It is written into the record the sea saves, and
      // `saveGame` reconciles the purse against the stored one — the difference is what this voyage
      // earned on top of it — so the refund and earlier unsaved movements must both remain in that
      // difference, without advancing `goldSynced`.
      state.gold = creditPurse(state, handover.gold).gold;
    }
    // S261-B: `saveGame` writes the sea, the markets, the purse and the map in ONE record, which is
    // the only way the shipyard reads the new map instead of the one of the last autosave.
    localStorage.setItem(FLEET_KEY, serializeFleet(state.fleet));
    localStorage.removeItem(SHIP_KEY);
    saveGame();
  } catch {
    /* storage disabled: the shipyard opens with whatever it has */
  }
  window.location.href = `./index.html#${SHIPYARD_ENTRY_SCREEN}`;
});

/**
 * "Jugar otra conquista" (S261-C): a fresh map, by the road the game already has.
 *
 * The player chose it in her own words (verbatim): "Volver al astillero o jugar otra conquista".
 * The restart dialog in the shipyard already does exactly this — erase the game, then write the
 * mode for the voyage about to be born (S172/S173) — so this asks for it instead of writing the
 * keys here: a second erase path is a second set of keys to keep in step.
 */
els.victoryAgain.addEventListener("click", () => {
  try {
    // The voyage must not be saved on the way out: the game being erased is this one.
    state.gameOver = true;
    localStorage.setItem(ERASE_REQUEST_KEY, modeOf(state.world).id);
  } catch {
    /* storage disabled: the shipyard still opens, on her own map */
  }
  window.location.href = "./index.html#reiniciar";
});

els.gameoverBack.addEventListener("click", () => {
  try {
    // S175: the player asked for this in her own words — "en el astillero no hay ningun
    // barco hundido". Every hull of the squadron went down, not only the one under the
    // helm, so every lost hull leaves the fleet here.
    //
    // S193: what decides is the COMBAT, not the sheet. The sheet only holds what the last
    // autosave wrote, and the sea stops saving the moment the voyage is over, so the captain
    // who sank was still on it with a hull above zero. She then read as a hull in perfect
    // condition in the shipyard: the Sail button came up enabled on an empty yard and the sea
    // rebuilt her afloat beside it. The statuses are the record of what actually happened.
    const lost = allies()
      .filter((hull) => hull.combat?.status === "sunk" || hull.combat?.status === "surrendered")
      .map((hull) => hull.id);
    // Every hull whose live combat is gone leaves, and so does any the sheet already marks as
    // lost; the union is what the yard must not list.
    const fromSheet = combatLostIds(readGameRecord()?.combat);
    const remaining = withoutLostHulls(state.fleet, [...new Set([...lost, ...fromSheet])]);
    localStorage.setItem(FLEET_KEY, serializeFleet(remaining));
    localStorage.removeItem(SHIP_KEY);
    // S180: the voyage dies, the purse does not. The player reported it (verbatim): "despues
    // de que se hunde la capitana, los doblones desaparecen". Removing the whole record took
    // the gold with it — 50,000 came back as the 12,000 of a new game — because the purse
    // lives in that same record. What a lost voyage erases is the sea; the fort and the
    // markets the player built in the shipyard stay as they were.
    localStorage.setItem(GAME_KEY, JSON.stringify(purseAfterLoss(readGameRecord())));
  } catch {
    /* nothing to remove */
  }
  window.location.href = "./index.html#comprar";
});

function drawFx(ctx) {
  // Every sprite here is sized in PIXELS and drawn inside the metres block, so the scale in force is
  // what keeps a splash the same size on screen at any zoom (S430).
  const pxPerM = viewScale();
  for (const event of state.fx) {
    const life = Math.max(0, event.ttl / event.ttl0);
    if (event.type === "tracer") {
      const frame = Math.min(5, Math.floor((1 - life) * 6));
      const flash = 18 / pxPerM;
      ctx.save();
      ctx.globalAlpha *= life;
      drawVisualFrame(ctx, "effects", effectFrame("muzzle", frame), {
        x: event.x - flash / 2,
        y: event.y - flash / 2,
        width: flash,
        height: flash,
      });
      ctx.restore();
      ctx.strokeStyle = `rgba(224,168,21,${life})`;
      ctx.lineWidth = 2 / pxPerM;
      ctx.beginPath();
      ctx.moveTo(event.x, event.y);
      ctx.lineTo(event.x2, event.y2);
      ctx.stroke();
    } else {
      const spriteKind = event.type === "splash" ? "splash" : "impact";
      const frame = Math.min(5, Math.floor((1 - life) * 6));
      const sizePx = event.type === "splash" ? 20 + (1 - life) * 42 : 18 + (1 - life) * 46;
      const size = sizePx / pxPerM;
      ctx.save();
      ctx.globalAlpha *= Math.max(0.15, life);
      const drawn = drawVisualFrame(ctx, "effects", effectFrame(spriteKind, frame), {
        x: event.x - size / 2,
        y: event.y - size / 2,
        width: size,
        height: size,
      });
      ctx.restore();
      if (drawn) continue;

      // The sprite is optional: keep the original visual if the atlas did not load.
      if (event.type === "splash") {
        ctx.strokeStyle = `rgba(255,255,255,${life})`;
        ctx.lineWidth = 3 / pxPerM;
        ctx.beginPath();
        ctx.arc(event.x, event.y, 10 + (1 - life) * 50, 0, Math.PI * 2);
        ctx.stroke();
      } else {
        const radius = 12 + (1 - life) * 46;
        ctx.fillStyle = `rgba(224,96,32,${life * 0.85})`;
        ctx.beginPath();
        ctx.arc(event.x, event.y, radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(255,220,120,${life})`;
        ctx.beginPath();
        ctx.arc(event.x, event.y, radius * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function tickFx(dt) {
  for (const event of state.fx) event.ttl -= dt;
  for (let i = state.fx.length - 1; i >= 0; i -= 1) {
    if (state.fx[i].ttl <= 0) state.fx.splice(i, 1);
  }
}

/** True when an abyss squadron is close enough to be fighting the yard (S74). */
function fortInFight() {
  if (!state.world || !state.fortCombat) return false;
  return state.world.encounters.some(
    (encounter) =>
      encounter.type === "enemy" &&
      encounter.combat?.status === "fighting" &&
      canAssaultFort(encounter.zoneId ?? currentZone().id) &&
      Math.hypot(encounter.x, encounter.y) <= COMBAT.engageRadiusM,
  );
}

/**
 * Fold or unfold the duel panel as the fight demands, without overriding the player (S326, S327).
 *
 * A fight unfolds it: a player who is being shot at has to see who is shooting. No fight folds it
 * back — but only while the player has not taken the fold over by hand, which is what makes the
 * panel "always visible, minimised without a fight, and expandable by hand".
 */
function onDuelFight(engaged) {
  if (seaPanels.duelByPlayer && !engaged) return;
  const element = els.duelPanel;
  if (!element) return;
  const folded = !engaged;
  if (element.classList.contains("is-folded") === folded) return;
  seaPanels.layout = foldPanel(seaPanels.layout, "duel", folded);
  setPanelFolded("duel", element, folded);
  saveSeaPanels();
}

const duelPanel = createDuelPanel({
  state, els, t, fmtInt, COMBAT, portClosed, fortInFight, activeFortPosition,
  encounterVisible, localisedHull, occupiedFortCombatant, dangerVisible, document,
  onFight: onDuelFight,
});

function updateDuelPanel() {
  duelPanel();
}

/**
 * Signature of the fleet list: the hull ids, their names and their hull condition.
 * The list is rebuilt only when it changes, because rebuilding it every frame would
 * throw away the button the player is about to click (S24).
 */
let portFleetSignature = null;

/** Rebuild the list of damaged fleet ships with one repair button each (S24). */
function renderPortFleet(ships) {
  const container = els.portFleet;
  if (!container) return;
  const signature = ships.map((ship) => `${ship.id}:${ship.name}:${ship.condition?.hull ?? 100}:${repairCost(ship)}`).join("|") + `:${state.gold}`;
  if (signature === portFleetSignature) return;
  portFleetSignature = signature;
  container.textContent = "";

  for (const ship of ships) {
    const row = document.createElement("div");
    row.className = "port-ship";

    const head = document.createElement("div");
    head.className = "port-ship-head";
    const name = document.createElement("span");
    name.textContent = ship.name ?? ship.hullId ?? ship.id;
    const hull = document.createElement("span");
    hull.className = "port-ship-hull";
    hull.textContent = t("sea.port.fleetHull", {
      hull: fmtInt.format(Math.round(Number(ship.condition?.hull ?? 100))),
    });
    head.append(name, hull);

    const button = document.createElement("button");
    button.type = "button";
    button.className = "port-ship-button";
    button.dataset.shipId = ship.id;
    const cost = repairCost(ship);
    button.textContent = t("sea.port.fleetButton", { gold: fmtInt.format(priceWithPurse(cost, state.gold)) });
    const offer = partialRepairOffer(cost);
    if (offer) button.textContent += ` · ${offer}`;
    button.disabled = state.gold <= 0 && cost > 0;
    button.classList.toggle("is-short", button.disabled);
    button.addEventListener("click", () => repairFleetShipAtPort(ship.id));

    row.append(head, button);
    container.append(row);
  }
}

/** The repair offer only exists while the hull is inside the home port (S22, S24). */
function updatePortPanel() {
  if (!els.portPanel) return;
  const docked = inHomePort() && !state.gameOver && state.playerCombat;
  // S230-B: the repair panel is the port's, so it does not open at a yard the enemy holds. The
  // button was there and its handler refused it, which reads as a broken button rather than as
  // a closed port.
  const shut = docked && (portClosed(state.fortCombat) || yardHeldByEnemy(state.activeYardId));
  els.portPanel.classList.toggle("is-hidden", !docked || shut);
  if (!docked || shut) return;
  const cost = repairCost(liveRepairShip(state.runtimeShip));
  els.portCost.textContent =
    cost === 0
      ? t("sea.port.repairNoDamage", { name: state.runtimeShip.name })
      : t("sea.port.repairCost", { gold: fmtInt.format(priceWithPurse(cost, state.gold)) });
  const offer = partialRepairOffer(cost);
  if (offer) els.portCost.textContent += ` · ${offer}`;
  // The price is a share of the hull's value, so the player can see what it follows (S40).
  if (els.portCost && cost > 0) {
    els.portCost.title = t("sea.port.repairShare", {
      share: fmtInt.format(REPAIR.shareOfPrice * 100),
    });
  }
  els.portCost.classList.toggle("is-short", cost > 0 && state.gold <= 0);
  renderPortFleet(damagedFleetShips(liveRepairFleet()));
}

/* ---------------------------------------------------------------- wind rose (S18) */

/**
 * Draw the compass rose with two arrows: the wind now, and the wind 10 s ahead.
 * The arrow points where the wind blows towards; its length is the strength.
 */
function drawWindRose(now) {
  const canvas = els.windCanvas;
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  const size = canvas.width;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size / 2 - 12;

  ctx.clearRect(0, 0, size, size);

  // dial
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(16,28,42,0.5)";
  ctx.fill();
  ctx.strokeStyle = "rgba(201,189,164,0.45)";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // ticks every 45 degrees, longer on the axes
  for (let i = 0; i < 8; i += 1) {
    const angle = (i * Math.PI) / 4;
    const inner = i % 2 === 0 ? radius - 10 : radius - 6;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * (radius - 2), cy + Math.sin(angle) * (radius - 2));
    ctx.strokeStyle = "rgba(201,189,164,0.5)";
    ctx.lineWidth = i % 2 === 0 ? 2 : 1;
    ctx.stroke();
  }

  const timeS = state.world?.timeS ?? 0;
  const seed = state.world?.seed ?? 0;
  const current = windAt(seed, timeS);
  const forecast = windForecast(seed, timeS);

  // The forecast is drawn with an open ring at its tip, so it reads as "later"
  // even when it sits right on top of the current wind.
  drawWindArrow(ctx, cx, cy, current, radius, "#e0a815", 1);
  drawWindArrow(ctx, cx, cy, forecast, radius, "#9fc7e8", 0.82, true);

  // the hull, so the player can read the wind against their own heading
  if (state.world?.ship) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(state.world.ship.heading ?? 0);
    ctx.beginPath();
    ctx.moveTo(11, 0);
    ctx.lineTo(-7, -6);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fill();
    ctx.restore();
  }

  // numeric readout
  if (els.windNow) {
    const compass = t(`sea.wind.compass.${compassPoint(current.direction)}`);
    els.windNow.textContent = t("sea.wind.summary", {
      compass,
      knots: fmtOne.format(current.strengthKn),
    });
  }
}

/** One arrow: direction is where it blows towards, length follows strength. */
function drawWindArrow(ctx, cx, cy, wind, radius, color, scale, ring = false) {
  const length = (radius - 22) * (0.35 + 0.65 * wind.strength) * scale;
  const angle = wind.direction;
  const tipX = cx + Math.cos(angle) * length;
  const tipY = cy + Math.sin(angle) * length;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = ring ? 2.5 : 3;
  ctx.lineCap = "round";

  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  if (ring) {
    // The forecast ends in an open ring instead of a solid head.
    ctx.beginPath();
    ctx.arc(tipX, tipY, 5, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    const head = 9;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - Math.cos(angle - 0.45) * head, tipY - Math.sin(angle - 0.45) * head);
    ctx.lineTo(tipX - Math.cos(angle + 0.45) * head, tipY - Math.sin(angle + 0.45) * head);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/* ---------------------------------------------------------------- HUD */

/** The name of a hull at sea, by her id: the captain's or an escort's (S132). */
function hullName(id) {
  if (id === null || id === undefined) return null;
  if (id === state.runtimeShip?.id) return state.runtimeShip?.name ?? null;
  return state.escorts.find((escort) => escort.id === id)?.name ?? String(id);
}

function updateHud() {
  const zone = zoneAtRadius(Math.hypot(state.world.ship.x, state.world.ship.y));
  // The title names the captain under the helm, and says so when the sea holds more than one
  // command (S155-D): with several squadrons afloat the player has to know whose helm she has.
  const afloatCount = afloatSquadrons(state.world).length;
  els.name.textContent = afloatCount > 1
    ? t("sea.squadron.title", {
        name: `${state.runtimeShip.name} — ${state.runtimeShip.hullName}`,
        count: afloatCount,
      })
    : `${state.runtimeShip.name} — ${state.runtimeShip.hullName}`;
  els.gold.textContent = fmtInt.format(state.gold);
  const helmIds = [state.runtimeShip?.id, ...state.escorts.map((escort) => escort.id)];
  const helmSupply = Object.fromEntries(helmIds.filter((id) => Object.hasOwn(state.supplyByHull, id)).map((id) => [id, state.supplyByHull[id]]));
  const squadron = squadronSupply(helmSupply);
  const voyage = voyageClock({ supplyLeftS: squadron.worstSeconds, upkeep: fleetUpkeep(state.fleet), gold: state.gold });
  els.voyageDays.textContent = fmtInt.format(voyage.daysLeft);
  els.voyageUpkeep.textContent = fmtUpkeep.format(voyage.goldPerDay);
  els.voyageGoldDays.textContent = Number.isFinite(voyage.goldIn) ? fmtInt.format(voyage.goldIn) : "∞";
  // S132: the supply the panel prints is the worst hull's, the same reserve the sea is
  // charging, plus how many hulls are already dry.
  if (els.voyageWorst) {
    els.voyageWorst.textContent = hullName(squadron.worstId) ?? t("sea.voyage.noHulls");
  }
  if (els.voyageDry) {
    els.voyageDry.textContent = fmtInt.format(squadron.dryCount);
  }
  els.zone.textContent = localisedZone(zone, t).name;
  // S209: the level the sea is on, with the victories already won in it. The sea is where the
  // player fights for the next one, so it is where the number has to be readable: it used to
  // live only in the shipyard's title bar.
  if (els.level) {
    const level = Number.isFinite(Number(state.world?.level)) ? Math.floor(Number(state.world.level)) : 1;
    const target = victoriesForLevel(level);
    const won = Number(state.world?.levelVictories);
    const done = Number.isFinite(won) ? Math.min(target, Math.max(0, Math.floor(won))) : 0;
    els.level.textContent = String(level);
    els.level.title = done > 0
      ? t("sea.level.title", { level, done, target })
      : t("sea.level.title.none", { level, target });
  }
  els.zone.style.color = zone.id === "abismo" ? "#c9a9ff" : zone.id === "abierto" ? "#9fc7e8" : "#bfe3c9";
  // S266: the census of a conquest. The player reported a missing fleet (verbatim): "deberia haber
  // 23 barcos enemigos en el mar, pero tengo muchos menos". Measured, the 23 were all there: two of
  // the three squadrons are born more than 2500 m from her port, so the map opens with her looking
  // at a handful of them. The count is the whole sea, and the tooltip says where each zone's sails
  // are, because "23" and "23 within reach" are different facts.
  //
  // Only a mode with a victory of her own shows it: the coast is played by levels, and a census of
  // hostiles there would be a number with no rule behind it.
  if (els.censusRow && els.census) {
    const won = typeof modeOf(state.world).won === "function";
    els.censusRow.classList.toggle("is-hidden", !won);
    if (won) {
      const census = sailCensus(state.world);
      els.census.textContent = census.total > 0
        ? t("sea.census.count", { count: fmtInt.format(census.total) })
        : t("sea.census.none");
      const zones = Object.entries(census.byZone)
        .map(([zoneId, count]) => t("sea.census.zone", { zone: localisedZone(zoneById(zoneId), t).name, count: fmtInt.format(count) }))
        .join(" · ");
      els.census.title = zones === "" ? t("sea.census.none") : t("sea.census.title", { zones });
    }
  }
  // While an order is steering (S155-F/G) the sail on screen is the one the order carries, not
  // the last the player set by hand: a hull making 6 kn under orders with the HUD reading 0 %
  // of sail is the screen lying about the sea.
  const sailShown = state.activeOrder ? 1 : state.ui.throttle;
  els.throttle.textContent = `${fmtInt.format(sailShown * 100)} %`;
  // The oars are automatic (S159-E), so the screen says what they are doing instead of
  // offering a key: how fast they are pulling when they pull, and the effort left in the
  // crew either way. A hull with no banks has no reading and the row stays hidden (S159-H).
  if (els.oarsRow && els.oars) {
    const oars = state.world.oarReading;
    if (!oars) {
      els.oarsRow.classList.add("is-hidden");
    } else {
      els.oarsRow.classList.remove("is-hidden");
      const effort = `${fmtInt.format(Math.round((Number(oars.effort) || 0) * 100))}`;
      els.oars.textContent = oars.rowing
        ? t("sea.oars.rowing", { knots: fmtOne.format(Number(oars.speedKn) || 0), effort })
        : t("sea.oars.resting", { effort });
    }
  }
  els.speed.textContent = `${fmtOne.format(state.world.ship.currentSpeedKn)} kn`;
  // The screen says when it is looking somewhere else (S166), or the player would think her
  // hull had stopped moving: the captain keeps sailing while the view is away.
  if (els.name) els.name.classList.toggle("is-viewing-elsewhere", !isFollowingCaptain({ camera: state.camera }));
  const degrees = ((state.world.ship.heading * 180) / Math.PI + 360) % 360;
  els.heading.textContent = `${String(Math.round(degrees)).padStart(3, "0")}°`;

  // S408: the mission the captain under the helm is on, in one row: the phase, the two ports and
  // what the round has earned. A captain with no mission keeps the row hidden, exactly as the oars
  // and the census do, so the panel never grows a line that says nothing.
  if (els.missionRow && els.mission) {
    const line = missionHud(missionOf(state.missions, state.runtimeShip?.id));
    els.missionRow.classList.toggle("is-hidden", !line.visible);
    if (line.visible) {
      const from = line.fromYardId ? yardNameOfId(line.fromYardId) : t("sea.mission.noRoute");
      const to = line.toYardId ? yardNameOfId(line.toYardId) : t("sea.mission.noRoute");
      els.mission.textContent = t("sea.mission.line", {
        phase: t(`market.mission.phase.${line.phase}`),
        from,
        to,
        earned: fmtInt.format(line.earned),
      });
    }
  }

  // S440: what the fishing is doing, what she has aboard and what is left. The row is created the
  // first time there is something to say, and hidden again for a captain who has never fished: the
  // panel never grows a line that says nothing.
  const fishingLine = fishingHud({
    fishing: fishingOf(),
    hold: captainHold(),
    roomKg: freeRoomKg(state.runtimeShip ?? {}, captainHold()),
    richness: fishingGround().richness ?? 0,
  });
  const row = ensureFishingRow();
  if (row) {
    row.row.classList.toggle("is-hidden", !fishingLine.visible);
    if (fishingLine.visible) {
      row.value.textContent = fishingLine.full
        ? t("sea.fishing.full", { kg: fmtInt.format(fishingLine.kg) })
        : t(fishingLine.active ? "sea.fishing.on" : "sea.fishing.off", {
            kg: fmtInt.format(fishingLine.kg),
            room: fmtInt.format(fishingLine.roomKg),
          });
      row.row.title = t("sea.fishing.ground", { width: fmtInt.format(Math.round(fishingGround().widthM ?? 0)) });
    }
  }

  if (!state.playerCombat) return;
  const { condition } = state.playerCombat;
  els.hull.textContent = `${fmtInt.format(condition.hull)} %`;
  els.rigging.textContent = `${fmtInt.format(condition.rigging)} %`;
  els.crew.textContent = `${fmtInt.format(condition.crew)} %`;
  const swivelRounds = roundsLeft("swivel");
  els.rounds.textContent =
    `${fmtInt.format(roundsLeft("babor"))}/${fmtInt.format(roundsLeft("estribor"))}` +
    (swivelRounds > 0 ? ` · ${t("sea.roundsSwivel", { count: fmtInt.format(swivelRounds) })}` : "");

  // What each beam is loaded with right now (S65), mixed rounds included.
  if (els.ammo) {
    const ammo = describeAmmo(state.playerCombat);
    const label = (side) =>
      ammo[side].id
        ? t(ammo[side].mixed ? "sea.ammo.mixed" : "sea.ammo.name", {
            ammo: localisedAmmo(ammo[side].id, t).name,
          })
        : t("sea.ammo.none");
    els.ammo.textContent = `${label("babor")} · ${label("estribor")}`;
  }
}

/** Men actually aboard, across the combat roles. */
function totalAboard(crew) {
  return ["marino", "artillero", "soldado", "remero"].reduce(
    (sum, role) => sum + (Number(crew?.[role]) || 0),
    0,
  );
}

/** Rounds still in the racks of one side. */
function roundsLeft(side) {
  if (!state.playerCombat) return 0;
  return state.playerCombat.pieces.reduce(
    (sum, piece) => (piece.side === side ? sum + piece.shotsLeft : sum),
    0,
  );
}

/* ---------------------------------------------------------------- la pesca (S437-S440) */

/** Each captain owns her net and its fractional catch, including across reloads. */
const fishingRecords = new Map();

function fishingOf(captainId = state.runtimeShip?.id) {
  return normaliseFishing(fishingRecords.get(captainId));
}

function setFishing(record, captainId = state.runtimeShip?.id) {
  if (typeof captainId === "string" && captainId) fishingRecords.set(captainId, normaliseFishing(record));
}

/** The hold of the captain under the helm, in the game's own shape (S114). */
function captainHold() {
  return shipHold(state.runtimeShip ?? {});
}

/**
 * The fishing row of the ship panel (S440), created the first time it is needed.
 *
 * `sea.html` is not a file this feature may touch, and a row that is always in the markup would show
 * an empty line on every voyage: so the row is built here, once, and then hidden or shown like the
 * oars and the mission rows are. It carries the same class names the rest of the panel uses, so it
 * looks like the panel and folds with it.
 */
function ensureFishingRow() {
  if (els.fishingRow && els.fishing) return { row: els.fishingRow, value: els.fishing };
  const grid = els.name?.parentElement?.querySelector(".hud-grid") ?? document.querySelector(".hud-ship .hud-grid");
  if (!grid) return null;
  const row = document.createElement("div");
  row.id = "hud-fishing-row";
  row.className = "is-hidden";
  const label = document.createElement("dt");
  label.textContent = t("sea.fishing");
  const value = document.createElement("dd");
  value.id = "hud-fishing";
  value.textContent = "—";
  row.append(label, value);
  grid.append(row);
  els.fishingRow = row;
  els.fishing = value;
  return { row, value };
}

/** The water she is on right now: the model's answer, with her hold in it (S437). */
function fishingGround() {
  if (!state.world || state.watcher) return { ok: false, reason: "no-place" };
  return canFish({ world: state.world, hull: state.world.ship, hold: captainHold() });
}

/**
 * P: start or stop fishing on the shoal (S440).
 *
 * The key is the whole control: the captain has to be on a caladero to start, and starting is the
 * model's verdict — the screen never decides that she may fish. A refusal is said out loud with the
 * reason the model gave, because a key that silently does nothing reads as a broken key.
 */
function toggleFishing() {
  if (!state.world || state.watcher) return;
  const record = fishingOf();
  if (record.active) {
    setFishing({ ...record, active: false, progress: 0 });
    showBanner(t("sea.banner.fishingStop", { kg: fmtInt.format(captainHold().cargoKg) }), "info", 2400);
    return;
  }
  const ground = fishingGround();
  if (!ground.ok) {
    showBanner(t(`sea.banner.fishingRefused.${ground.reason}`), "danger", 3200);
    return;
  }
  setFishing({ ...record, active: true });
  const seconds = yieldPerSecond(ground.richness) > 0 ? Math.round(1 / yieldPerSecond(ground.richness)) : 0;
  showBanner(
    t("sea.banner.fishingStart", { good: t(`commodity.${FISHING.commodityId}`), seconds }),
    "good",
    2800,
  );
}

/**
 * One tick of the fishing, in game seconds (S438).
 *
 * `dt` is the same game step the world was advanced by, so the catch follows the clock — and with it
 * the time warp, exactly like the supplies and the reloads. What comes aboard is written on the
 * captain's hold and on the fleet sheet, because the hold is the hull's and the shipyard has to see
 * it (S114).
 */
function workFishing(dt) {
  if (!state.world || state.watcher) return;
  // S446: a fishing mission works the net by itself. The manual key and the mission are the same net,
  // so a captain under a mission is not fished twice per frame.
  if (normaliseFishingMission(missionOf(state.missions, state.runtimeShip?.id))) return;
  const record = fishingOf();
  if (!record.active) return;
  const hull = state.world.ship;
  const step = fishStep({ world: state.world, hull, hold: captainHold(), fishing: record, dt });
  setFishing(step.fishing);
  if (!step.caught) {
    // A refusal is the model's word: the net is in and the reason is said once, by the banner.
    if (step.stopReason && step.stopReason !== "hold-full") {
      showBanner(t(`sea.banner.fishingRefused.${step.stopReason}`), "danger", 3200);
    } else if (step.stopReason === "hold-full") {
      showBanner(t("sea.banner.fishingRefused.hold-full"), "info", 3200);
    }
    return;
  }
  // The catch goes aboard the captain, in the one place a hold lives (S382).
  const store = hullByIdOf(state.runtimeShip?.id);
  if (!store) return;
  const loaded = { ...store.hull, manifest: step.hold.manifest, cargoKg: step.hold.cargoKg };
  store.store(loaded);
  seaHoldsChanged.add(loaded.id);
  // The hull on the water carries the same load, or the next tick would read a stale hold and load it
  // again: measured, that is how a hold ends up over its own capacity.
  if (state.world?.ship?.id === loaded.id) {
    state.world = { ...state.world, ship: { ...state.world.ship, manifest: loaded.manifest, cargoKg: loaded.cargoKg } };
  }
  showBanner(
    t("sea.banner.fishingCaught", {
      units: fmtInt.format(step.caught.units),
      good: t(`commodity.${step.caught.commodityId}`),
      kg: fmtInt.format(step.caught.kg),
    }),
    "gold",
    2600,
  );
  if (step.stopReason === "hold-full") {
    showBanner(t("sea.banner.fishingRefused.hold-full"), "info", 3400);
  }
}

/**
 * The caladero drawn on the water (S440).
 *
 * The marks come from the model (`fishableGrounds`), so the water the sea says can be fished is the
 * water the rule accepts: one question, one answer, no second geography. Each mark is a small ring
 * with a fish in it, and the ground the captain is on right now is lit brighter than the rest.
 *
 * The fog is respected: a ground in water the player has not lit is not painted, exactly like a yard
 * she has not found (S167-E).
 */
function drawFishingGrounds(ctx, terrain) {
  if (!terrain) return;
  const grounds = fishableGrounds(terrain);
  if (grounds.length === 0) return;
  const known = state.world?.discovered;
  const fogOn = fogEnabled();
  const here = state.world?.ship ?? null;
  const active = fishingOf().active;
  ctx.save();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "600 34px ui-sans-serif, system-ui, sans-serif";
  for (const ground of grounds) {
    if (fogOn && !isDiscovered(known, ground)) continue;
    // The ground under her keel is the one she can work, so it is the one that reads brightest.
    const near = here ? Math.hypot(here.x - ground.x, here.y - ground.y) < Math.max(60, ground.widthM * 0.5) : false;
    const glow = near ? (active ? 0.85 : 0.6) : 0.32;
    ctx.beginPath();
    ctx.arc(ground.x, ground.y, 26, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(150,226,214,${glow})`;
    ctx.lineWidth = near ? 4 : 3;
    ctx.stroke();
    ctx.fillStyle = `rgba(150,226,214,${glow * 0.35})`;
    ctx.fill();
    ctx.fillStyle = `rgba(226,248,240,${Math.min(1, glow + 0.25)})`;
    // The mark is a fish: a body and a tail, drawn from the point so it reads at every zoom.
    ctx.beginPath();
    ctx.ellipse(ground.x - 3, ground.y, 11, 6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(ground.x + 7, ground.y);
    ctx.lineTo(ground.x + 16, ground.y - 7);
    ctx.lineTo(ground.x + 16, ground.y + 7);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/* ---------------------------------------------------------------- main loop */

let lastTime = performance.now();

function frame(now) {
  if (!state.world) return;
  // S418: the WHOLE frame runs under the net, not only `updateWorld`. The player reported (verbatim):
  // "cuando hay misiones de comercio cada cierto tiempo se queda bloqueado el mapa y cuando se
  // recarga la pagina vuelve a funcionar". A throw outside the step — the trade loop, the save, the
  // panels — reached `requestAnimationFrame` and stopped it for good: the sea froze and a reload
  // brought it back, because the reload discarded the state that threw. A frozen sea is never the
  // right answer to a bad frame.
  const drew = runGuarded(() => frameOnce(now), (error) => reportFrameFailure(error));
  // The loop goes on even when the frame did not finish: the next one may be fine, and the player
  // must not lose the voyage to a single bad tick. The only frame that ends the loop is the one
  // that hands the player to a port (`frameOnce` answers `false`): the page is leaving.
  if (!drew.ok || drew.value !== false) requestAnimationFrame(frame);
}

/** One frame of the sea (S418): the work `frame` guards, kept separate so the net is one call. */
function frameOnce(now) {
  // `dt` is clamped at both ends: `requestAnimationFrame` hands a timestamp that can be
  // BEHIND `lastTime` (the module loads, the first frame fires with an earlier clock, a tab
  // comes back from the background), and a negative step ran the whole sea backwards. It
  // reached the enemy AI, which placed the hull at NaN, and the despawn filter then dropped
  // her: a sail vanished from the sea on the first frame.
  const dt = Math.min(0.1, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;

  const before = state.goldEarned;
  let advancedSteps = 0;
  for (let step = 0; step < state.ui.timeScale; step += 1) {
    // The captain's combat state rides along, so her shredded rig slows her (S89).
    const previousTime = state.world.timeS;
    // S250: a step that throws must not kill the frame loop. Twice now an exception in here took
    // the whole voyage with it — S235 an unvalidated encounter, S249 a sail with no drift record —
    // and the player saw the same thing both times (verbatim): "se quedan dibujos de barcos sobre
    // el mar, que no se mueven ni hacen nada". The world keeps the value it had, the failure is
    // reported once, and the sea keeps sailing; the throw still has to be found and fixed.
    const stepped = runGuarded(
      () => updateWorld(state.world, state.gameOver ? {} : { ...readInput(), rigging: state.playerCombat }, dt),
      (error) => reportFrameFailure(error),
    );
    // No world time elapsed on a failed step: do not advance its dependent systems.
    if (!stepped.ok) break;
    state.world = stepped.value;
    advancedSteps += 1;
    // S379: a wreck collected under the squadron hands her HOLD over as well as her gold. The sea
    // reports what was fished out; putting it aboard is the screen's, because only here it is known
    // which hull has room. Without this the manifest vanished from the water and was never paid.
    if (stepped.ok && stepped.value.salvaged?.length) {
      for (const picked of stepped.value.salvaged) salvageCargo(picked);
    }
    // S389: every merchant afloat works her mission — she sails to the port of her phase, trades
    // there, and starts the next round. The mission is the model's; this only decides when.
    if (stepped.ok) workTradeMissions();
    // S438: the fishing runs on the same game step the world was advanced by, so the catch follows
    // the clock (and the time warp) and not the frame rate.
    if (stepped.ok) workFishing(dt);
    // S446: a fishing mission is a loop, and the sea sails it — the ground, the port that buys the
    // catch, the sale and back. It runs after the manual fishing so the net a mission works is the
    // same one the key works, on the same game step.
    if (stepped.ok) workFishingMissions(dt);
    // A level was cleared (S140-G): say which level the sea is on now, once. The banner is
    // queued instead of written here, so it never stomps a more specific message of the
    // same moment (a capture, a wreck): it waits for that banner to finish.
    if (Number.isFinite(state.world.level) && state.world.level > state.announcedLevel) {
      state.announcedLevel = state.world.level;
      state.pendingLevel = state.world.level;
    }
    // The order the active squadron is under (S155-F/G): a destination ends on arrival, and a
    // pick-up moves to the next golden buoy or ends when its round is collected (S158).
    if (state.activeOrder && !state.gameOver) {
      if (state.activeOrder.kind === ORDER.pickUp) {
        // A pick-up is re-aimed on every tick, not only when the hull reaches a buoy: the
        // buoy is collected the moment the world pays it, and waiting for the arrival check
        // left the captain stopped on the buoy she had just collected.
        const next = orderProgress(state.world.ship, state.activeOrder, state.world.encounters);
        if (!next) {
          state.activeOrder = clearOrder();
          state.ui.throttle = 0;
          showBanner(t("sea.banner.collectDone", { name: state.runtimeShip.name }), "gold", 3000);
        } else {
          state.activeOrder = next;
        }
      } else if (orderDone(state.world.ship, state.activeOrder)) {
        state.activeOrder = clearOrder();
        state.ui.throttle = 0;
        showBanner(t("sea.banner.destinationDone", { name: state.runtimeShip.name }), "gold", 3000);
      }
    }
    // The ports recover on the world clock; the elapsed time is applied to the record the
    // yard last wrote when the sea saves (S151).
    state.marketElapsedS += Math.max(0, state.world.timeS - previousTime);
    // The voyage eats the crew's reserve (S67). It runs on the world clock, so a
    // fast-forward burns it faster, exactly like everything else the sea does.
    if (!state.gameOver) burnVoyageSupply(dt);
    // Copy the newly calculated positions before synchronizing survivors for the next step.
    syncEscortsFromWorld();
    syncSquadronsFromWorld();
    // S218: the enemy took a yard back. The world reports it once, and the map follows: the
    // fort of that yard is defended again and the player is told, or the map would change
    // silently under her.
    if (state.world.yardTakenBack) {
      const yardId = state.world.yardTakenBack;
      state.yards = { ...state.yards, owners: { ...state.yards?.owners, [yardId]: "enemy" } };
      state.world = { ...state.world, yardTakenBack: null };
      syncActiveFort();
      showBanner(t("sea.banner.yardLost", { yard: yardNameOfId(yardId) }), "danger", 5000);
    }
    // S216: the fort the guns can see is the one of the yard she is at, and she moves.
    refreshActiveFort();
    // An enemy that gave up the chase is no longer a target (S58), so the panel, the bars
    // and the auto-fire stop reading it before this tick's combat pass runs.
    dropDisengagedTargets();
    processCombat(dt, now);
    // S283: every hull has moved this tick, so now two that ended up in the same patch of water are
    // pushed apart. After the physics, never before: pushing first would fight the steering.
    separateEveryHull();
    state.world = { ...state.world, escorts: state.escorts.map(({ combat, ...rest }) => rest) };
    dropTimeOnEngage();
    tickFx(dt);
  }
  state.goldEarned = state.world.gold;
  // The level banner waits its turn, so the capture or the wreck of the same moment is
  // read first (S140-G).
  if (state.pendingLevel !== null && now >= state.ui.bannerUntil) {
    showBanner(t("sea.banner.level", { level: state.pendingLevel }), "gold", 4500);
    state.pendingLevel = null;
  }
  if (state.goldEarned > before) {
    state.gold += state.goldEarned - before;
    // S382: a wreck pays gold AND cargo in the same step, and the cargo banner is the one that says
    // WHO kept it. The gold line used to run over it in the same frame, so the player saw
    // "+150 doblones · tesoro rescatado" and never learned that her escort had taken the hold.
    if (!state.ui.cargoBannerUntil || now >= state.ui.cargoBannerUntil) {
      showBanner(t("sea.banner.treasure", { gold: fmtInt.format(state.goldEarned - before) }), "gold");
    }
  }

  // wake trail, thinned to keep it cheap
  if (state.world.ship.currentSpeedKn > 0.3) {
    const last = state.ui.trail[state.ui.trail.length - 1];
    const moved =
      !last || Math.hypot(state.world.ship.x - last.x, state.world.ship.y - last.y) > 30;
    if (moved) {
      state.ui.trail.push({ x: state.world.ship.x, y: state.world.ship.y });
      if (state.ui.trail.length > 40) state.ui.trail.shift();
    }
  } else if (state.ui.trail.length) {
    state.ui.trail.shift();
  }

  // enemy proximity warning, at most every 6 s
  const nearest = nearestVisibleEnemy();
  if (nearest && nearest.distance < COMBAT.engageRadiusM && now - state.ui.lastEnemyWarning > 6000) {
    state.ui.lastEnemyWarning = now;
    showBanner(
      t("sea.banner.enemyNear", { distance: fmtInt.format(Math.round(nearest.distance)) }),
      "danger",
      3000,
    );
  }

  // S260-C: the conquest is won. It is the mode's own question — a map won, her water clean — so
  // the sea asks and never decides, and a mode with no victory of her own never shows this.
  //
  // The victory is announced ONCE PER GAME, not once per frame: the map stays won, so a latch in
  // memory came back on every sail out. The flag rides in the world, which is what the save keeps.
  if (!state.gameOver && !state.victoryShown && !state.world.victoryAnnounced && modeOf(state.world).won?.(state.world) === true) {
    state.victoryShown = true;
    state.victoryAt = now;
    state.ui.throttle = 0;
    // Written in the same tick that decides it, so a reload right after the win does not
    // announce it again either.
    state.world = { ...state.world, victoryAnnounced: true };
  }
  if (state.victoryShown && els.victoryOverlay?.classList.contains("is-hidden") && now - state.victoryAt > 1400) {
    // The card waits for the banner of the same moment to be read (S262): the player is told the
    // map is hers, and only then is she told the voyage is won.
    showVictory();
  }

  if (state.gameOver && !state.gameOverShown && now - state.gameOverAt > 1400) showGameOver();

  // The lost tramo of the bars runs on the world's clock, so it follows the fast-forward (S52).
  frameWorldDt = dt * advancedSteps;

  const ctx = els.canvas.getContext("2d");
  drawSea(ctx);
  drawMinimap();
  drawWindRose(now);
  updateHud();
  updateDuelPanel();
  updatePortPanel();
  // Arriving at a port hands the player to the yard: that frame answers `false` so `frame` does not
  // schedule another one (the behaviour the early `return` had before S418 moved the schedule).
  if (updatePortArrival()) return false;
  hideBannerIfDue(now);
  return true;
}

/**
 * Report a frame step that threw (S250), once per kind of failure.
 *
 * The point is not to hide the bug but to stop it from killing the voyage: the sea keeps sailing
 * with the world it had, and the player is told the sea had a bad moment instead of watching a
 * frozen picture. It is said once per message so a failure that repeats every frame does not turn
 * the banner into a stutter, and it goes to the console so a developer still sees the stack.
 */
let reportedFrameFailure = null;

function reportFrameFailure(error) {
  const message = error?.message ?? String(error);
  if (reportedFrameFailure === message) return;
  reportedFrameFailure = message;
  console.error("sea: a frame step failed and was skipped", error);
  showBanner(t("sea.banner.frameFailure"), "danger", 4000);
}

/**
 * Take the captain out of the yard her sheet names, and into the voyage (S192).
 *
 * Mooring is what the shipyard writes when she ties up (S192). The sea is the other half of
 * that rule: opening the water means she has left that quay, so her sheet is departed exactly
 * as the set-sail button departs it — she and the hulls marked to sail with her, anchored at
 * the yard she left. A captain already under way has no yard on her sheet and nothing moves,
 * so reloading a voyage in progress is untouched.
 *
 * The sea save's position decides whether she is really at that quay. A sheet that names a
 * yard while she floats in open water is a stale sheet, not an arrival: reconciling against
 * the position first is what stops this from teleporting a captain who is genuinely at sea
 * back to the yard the sheet remembers.
 *
 * This has to run before the world is built, because the world reads the fleet to decide who
 * is afloat.
 */
/**
 * S192: the squadron tied up at a quay is moored there, from the first frame.
 *
 * Mooring is a fact about where the squadron is, not an event that only fires when the hull
 * crosses the ring. A sea that opens with the captain already inside a port radius is a
 * squadron at that quay, so her sheet says so and the shipyard can list her. Without this a
 * save seeded (or left) inside the port radius had her afloat and moored nowhere: no yard
 * listed her, and she could not be repaired or refitted.
 *
 * Only a captain the sheet does not already place is touched, so a squadron already moored
 * somewhere else is never moved by opening the water.
 */
function moorSavedYard(fleet, position) {
  const reconciled = reconcileCaptainPosition(fleet, position, { yards: shipyardsOf(state.world) });
  // S407: the reconciled captain is the FLEET's own, and the saved position is the helm's. With one
  // captain tied up and another one under way they are different hulls, so the saved position said
  // nothing about the first one and this erased her mooring. The rule is a fact about the helm: she
  // is the hull the position is about, and she is the one that comes in.
  const captain = captainShip(reconciled);
  if (!captain || captain.yardId !== null) return reconciled;
  const helm = captainAtHelm(reconciled, state.world?.activeId ?? null);
  if (!helm || helm.id !== captain.id || helm.yardId !== null) return reconciled;
  const yard = position && Number.isFinite(position.x) && Number.isFinite(position.y)
    ? currentShipyard({ x: position.x, y: position.y }, state.world)
    : null;
  if (!yard) return reconciled;
  return moorSquadron(reconciled, yard.id, captain.id);
}

function departSavedYard(fleet, position) {
  // An explicit `null` is the sea (S163-E); a missing or real yard is a quay she may be at.
  const reconciled = reconcileCaptainPosition(fleet, position, { yards: shipyardsOf(state.world) });
  // S407: same as `moorSavedYard`: only the captain the saved position is about is taken off her
  // quay. Departing the fleet's own captain because the helm was another one is how a captain the
  // player had just tied up came back to the water on her own.
  const captain = captainShip(reconciled);
  if (!captain || captain.yardId === null) return reconciled;
  const helm = captainAtHelm(reconciled, state.world?.activeId ?? null);
  if (!helm || helm.id !== captain.id) return reconciled;
  const yardId = captainYardId(reconciled);
  if (!yardId) return reconciled;
  const departed = departYard(reconciled, yardId, captain.id);
  return departed.departure ? departed : reconciled;
}

/**
 * The hull a watched sea stands on when the fleet has nothing to lend (S207).
 *
 * The world is written over a `world.ship` and cannot be built without one, so an empty fleet
 * still needs a shape. It is the catalogue's cheapest class, marked so nobody can mistake her for
 * the player's command: she carries no combatant, and the HUD says the sea is being watched.
 */
function watcherHullFallback() {
  const hull = [...HULLS].sort((a, b) => (a.priceGold ?? 0) - (b.priceGold ?? 0))[0] ?? null;
  if (!hull) return null;
  return {
    id: "watcher-hull",
    name: hull.name ?? hull.id,
    hullId: hull.id,
    hullName: hull.name,
    country: hull.country,
    speedKn: 0,
    loadFraction: 0,
    capacityKg: Math.max(0, (hull.displacementKg ?? 0) - (hull.lightMassKg ?? 0)),
    paidGold: hull.priceGold ?? 0,
    sails: false,
    yardId: (shipyardsOf(state.world).find((yard) => yard.home) ?? shipyardsOf(state.world)[0])?.id ?? null,
    condition: { hull: 100, rigging: 100, crew: 100, morale: 100 },
    crew: {}, crewAlive: {}, batteries: [],
    days: 0, cargoKg: 0, ballastKg: 0, equipmentKg: 0, reserveKg: 0,
  };
}

function boot() {
  // S238: request the approved local SVG sheets in the background. Draw functions keep their
  // procedural fallback until each image has decoded; never await a resource from the frame loop.
  preloadVisualAssets();
  // The tuning settings are applied before anything reads a constant (S33): the
  // world, the wind and the combat model all read them live from here on. The catalogue
  // comes with them, so a saved fleet can resolve a hull the player created (S83).
  bootSettings();
  bindGameTime(GAME_TIME);
  bootCatalogue();

  // The shipyard's automatic-fire check (S47): on unless the player turned it off.
  // The automatic-fire switch is a setting now (S88), so it arrives with the other
  // settings. The old key is still honoured for a save written before the move.
  let legacyAutoFire = null;
  try {
    legacyAutoFire = localStorage.getItem("barcos:autofire:v1");
  } catch {
    legacyAutoFire = null;
  }
  state.ui.autoFire = legacyAutoFire === null ? Boolean(AUTOFIRE.enabled) : normaliseAutoFire(legacyAutoFire);

  const savedGame = loadSavedGame();
  state.markets = normaliseMarkets(savedGame?.markets);
  // S424: the market the sea last agreed with the record is the one it opened on, so the settle step
  // can tell the moves the missions make from the stock the record already holds.
  state.marketsSynced = state.markets;
  // S395: a save written before the trade missions has none, and opens with every squadron free.
  state.missions = normaliseMissions(savedGame?.missions);
  const savedFishing = savedGame?.fishingByCaptain;
  if (savedFishing && typeof savedFishing === "object" && !Array.isArray(savedFishing)) {
    for (const [id, record] of Object.entries(savedFishing)) setFishing(record, id);
  }
  for (const [id, mission] of Object.entries(state.missions)) {
    const fishingMission = normaliseFishingMission(mission);
    if (!fishingMission) continue;
    if (!fishingRecords.has(id)) {
      setFishing({ ...fishingMission, active: fishingMission.phase === FISHING_MISSION.phase.fishing }, id);
    } else if (fishingMission.phase !== FISHING_MISSION.phase.fishing) {
      setFishing({ ...fishingOf(id), active: false }, id);
    }
  }
  const savedWorld = savedGame?.world ? deserializeWorld(savedGame.world) : null;
  // S314: the fight moved from a block beside the world into the world itself. A voyage saved by
  // an older build still carries the old block, so both are read here and the world's copy wins:
  // it is the one a headless tick can see.
  const savedCombatBlock = savedWorld?.combat ?? savedGame?.combat?.player ?? null;

  const worldSeed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
  // S192: the sea is the voyage, so a sheet that still says the captain is moored is a
  // squadron that has not departed yet. Mooring is what the shipyard writes when she ties up,
  // and this is the other half of that rule: the sea takes her out of that yard and puts her
  // on the water with the hulls she sails with. Without it a hull moored by the new rule could
  // never reach the sea again, and the escort who sailed with her would stay behind.
  //
  // A captain who is genuinely under way has no yard here and nothing is departed, so an
  // ordinary reload of a voyage in progress is untouched.
  // S192: a sea that opens inside a port radius is a squadron at that quay, so she is moored
  // there before the world is built and the shipyard can list her.
  // S207-G: watching does not depart anybody. `departSavedYard` takes the captain off the quay
  // she is tied up at, which is the one thing "go to the sea without setting sail" must not do.
  // The decision is taken first, from the sheet as the shipyard wrote it, and the water is only
  // rearranged when the player is really sailing.
  const stand = watcherStand(state.fleet, {
    hullFallback: watcherHullFallback(),
    activeId: savedWorld?.activeId ?? null,
  });
  state.watcher = stand.watcher;
  if (!state.watcher) {
    state.fleet = moorSavedYard(state.fleet, savedWorld?.ship ?? savedGame?.ship ?? null);
    state.fleet = departSavedYard(state.fleet, savedWorld?.ship ?? savedGame?.ship ?? null);
  }
  // Her own live record follows the sheet, and the sea save says which captain was holding
  // the helm (S201-A). Taking another captain's helm and reloading used to open on the fleet's
  // own captain: she appeared on the other one's water and the real one was gone from the sea.
  // A save written before the sea held several commands names nobody, and that voyage was the
  // fleet captain's, so `captainAtHelm` falls back to her exactly as before.
  state.runtimeShip = captainAtHelm(state.fleet, savedWorld?.activeId ?? null);
  // S207: the player asked for a way to the water that is not an order (verbatim):
  // "necesitamos un boton en el astillero para ir al mar sin tener que zarpar", and settled the
  // reading: the sea opens even with nobody afloat. The sea is written over a `world.ship`, so a
  // watched sea still carries one — a hull the fleet owns, tied up at a yard, steered by nobody.
  // `watcherStand` answered both halves above: whether this is a watch, and which hull stands in.
  if (state.watcher) state.runtimeShip = stand.ship;
  // A saved sea carries her own mode (S172); a brand new one is born in the mode the player
  // picked at the restart button, or the shipped one when she picked nothing.
  state.world = savedWorld ?? createWorld(worldSeed, state.runtimeShip, 0, state.fleet, readChosenMode());
  // S348: where the yards stand, before anybody reads them. A fresh sea carries the placement from
  // `createWorld`; a sea restored from a save carries ids and ownership but no coordinates, so it is
  // rebuilt from the seed here. It has to happen BEFORE `withAfloatSquadrons`, which anchors every
  // command at the yard she sailed from, and before the fort is resolved by her position.
  state.world = withPlacedYards(state.world);
  // S376: gold an older voyage left on the island comes back afloat. The rule of S375 is about where
  // a treasure is born; a save written before it can still carry a buoy on the sand, where nobody can
  // reach it. It is moved, never deleted: it is the player's gold.
  state.world = withFloatingTreasures(state.world);
  // A command that has just put to sea is placed at the yard it sailed from (S183-D), and a
  // command the sea has never held is added instead of staying invisible until a reload. The
  // fleet sheet is the authority here: a `stationYardId` left on a hull by her departure is
  // spent by this placement, and `writeFleetSave` drops it on the way back.
  state.world = withAfloatSquadrons(state.world, state.fleet);
  // S342: an old save opens on a map that changed shape under her. A hull written where there is now
  // LAND is lifted to the nearest water once, instead of sailing across the island: measured, a
  // captain opened at the middle spent 19.6 s of play over the sand before reaching the sea.
  state.world = withHullsOnWater(state.world);
  // Old game records can have a position but no serialized world.
  if (!savedWorld && Number.isFinite(savedGame?.ship?.x) && Number.isFinite(savedGame?.ship?.y)) {
    state.world = { ...state.world, ship: { ...state.world.ship, ...savedGame.ship } };
  }

  // A new captain keeps the sea's location, but sails at her own speed and turn rate.
  // Her identity comes with that too (S159): a save written before the oars existed carries
  // no `id` and no `hullId`, so the captain who loaded it would never row a stroke. The
  // fleet sheet knows who she is, and it is the authority for her hull and her crew.
  state.world = {
    ...state.world,
    // S407: the helm the sea carries is the one the fleet says is sailing, not the name the old
    // save held. A voyage written by the captain the player has since tied up at a yard still
    // names HER, and the sea then kept a hull that is not on the water as its helm: the world's
    // `activeId` stayed on a moored captain, `afloatSquadrons` listed her as the first command and
    // the other captains were steered by nobody.
    activeId: state.runtimeShip.id,
    ship: {
      ...state.world.ship,
      speedKn: state.runtimeShip.speedKn,
      turnFactor: shipTurnFactor(state.runtimeShip.hullId, state.runtimeShip.loadFraction),
      id: state.runtimeShip.id,
      ...hullSpec(state.runtimeShip),
    },
  };

  // A saved helm order belongs to that captain, not a different captain chosen at boot.
  if (!state.watcher && savedWorld && (!savedWorld.activeId || savedWorld.activeId === state.runtimeShip.id)) {
    state.ui.throttle = Math.max(0, Math.min(1, Number(savedWorld.order?.throttle) || 0));
    state.activeOrder = orderFromDestination(savedWorld.order?.destination, state.world);
  }

  state.gold = normaliseGold(savedGame?.gold);
  state.goldSynced = state.gold;
  // The reserves are seeded once the squadron is built, below (S132): each hull needs her
  // own id before her own `days` can be read.

  // The yard (S74). Her damage, garrison and the player's victories come from the save,
  // so a captured or battered yard is still that after a reload.
  state.victories = Math.max(0, Math.floor(Number(savedGame?.victories) || 0));
  const savedFort = savedGame?.fort;
  // Bought guns travel with the fort state (S100): a reinforced yard stays reinforced.
  // S216: the map's shipyards, each with its owner and its garrison. In the conquest mode every
  // yard has one; the shipped mode keeps the single fort it always had, because its record has
  // no map at all and `yards` answers null.
  state.yards = normaliseYards(savedGame?.yards, state.world?.yards, savedGame?.yardsCount);
  // The fort the screens work with: the one of the yard that matters right now. In the shipped
  // mode that is the home port, exactly as before; in conquest it is the yard in reach, so every
  // existing call site keeps reading ONE fort.
  state.fortCombat = createFortCombatant({ victories: state.victories, boughtGuns: savedFort?.boughtGuns });
  if (savedFort && typeof savedFort === "object") {
    state.fortCombat.condition = { ...state.fortCombat.condition, ...savedFort.condition };
    state.fortCombat.crew = { ...state.fortCombat.crew, ...savedFort.crew };
    if (savedFort.status) state.fortCombat.status = savedFort.status;
    if (Number.isFinite(Number(savedFort.boughtGuns))) {
      state.fortCombat.boughtGuns = Math.max(0, Math.floor(Number(savedFort.boughtGuns)));
    }
    // A yard the enemy held when the player left is still theirs (S93).
    if (savedFort.occupation && typeof savedFort.occupation === "object") {
      state.fortCombat.occupation = {
        condition: { ...savedFort.occupation.condition },
        crew: { ...savedFort.occupation.crew },
        initialCrew: Math.max(1, Number(savedFort.occupation.initialCrew) || 1),
        crewDamagePool: Number(savedFort.occupation.crewDamagePool) || 0,
      };
    }
    refreshStatus(state.fortCombat);
  }
  // S216: in the conquest mode the fort is the one of the yard that matters, and it is resolved
  // AFTER the single-fort block above, which rebuilds a fresh one. Resolving it before was the
  // bug: the rebuilt fort overwrote the one with the garrison, so `fortHeldByEnemy` answered
  // false and the guns had nothing to aim at.
  // S226: through `syncActiveFort`, which also WRITES the garrison into the map. The boot used to
  // resolve the fort on its own, building one without keeping it: the guns hit a fresh object and
  // the damage vanished, so no enemy yard could ever fall.
  if (state.yards) syncActiveFort();
  state.goldEarned = normaliseGold(state.world.gold);

  // The hulls that put to sea with the captain (S35, S36): her own command, afloat. Another
  // captain's hulls are on the water too, and they are not hers to form up (S201-B) — the same
  // rule the world writes when it builds the squadron under the helm.
  // S372: the whole line is spaced once, from the captain and the hulls that sail with her, so an
  // escort is born on the station her squadron actually keeps.
  const sailing = commandSailingWith(state.fleet, state.runtimeShip?.id);
  const helmExtents = formationExtents(state.world.ship, sailing, (entry) => hullById(entry?.hullId));
  state.escorts = sailing
    .map((ship, index) => {
    const combatant = createPlayerCombatant(ship);
    const saved = savedWorld?.combat?.[ship.id] ?? savedGame?.combat?.escorts?.[ship.id];
    if (saved) {
      // The sea save is fresher than the fleet sheet (S23): the damage from the last
      // voyage wins, or an escort would come back whole after being shot to pieces.
      combatant.condition = { ...combatant.condition, ...saved.condition };
      combatant.crew = { ...combatant.crew, ...saved.crew };
      // Her rounds too (S122): the guns are rebuilt from the fleet sheet, which knows the
      // allowance she was built with and nothing about what the last fight spent.
      if (Array.isArray(saved.pieces)) {
        combatant.pieces = combatant.pieces.map((piece, index) => {
          const stored = saved.pieces[index];
          if (!stored) return piece;
          // A refit can put a different gun in that slot, and the round the player chose
          // only comes back when the gun can actually fire it (S65).
          const samePiece = !stored.pieceId || stored.pieceId === piece.pieceId;
          const carries = samePiece && pieceById(piece.pieceId).ammo.includes(stored.ammoId);
          return {
            ...piece,
            ...(carries ? { ammoId: stored.ammoId } : {}),
            shotsLeft: stored.shotsLeft ?? piece.shotsLeft,
            reloadTimer: stored.reloadTimer ?? 0,
          };
        });
      }
    }
    // Neither a saved sea nor the fleet sheet may bring a lost hull back fighting.
    refreshStatus(combatant);
    const place = (state.world.escorts ?? []).find((entry) => entry.id === ship.id);
    const escort = createEscort(
      {
        id: ship.id,
        speedKn: ship.speedKn,
        turnFactor: shipTurnFactor(ship.hullId, ship.loadFraction),
        // Her own oars are read from the hull, the load and the crew actually aboard (S159).
        ...hullSpec(ship),
      },
      state.world.ship,
      index,
      helmExtents,
    );
    return {
      ...escort,
      ...(place ? { x: place.x, y: place.y, heading: place.heading, currentSpeedKn: place.currentSpeedKn } : {}),
      name: ship.name,
      combat: combatant,
    };
  });
  state.world = { ...state.world, escorts: state.escorts.map(({ combat, ...rest }) => rest) };

  // The other commands on the water (S155-C): each captain builds her own combatant and her
  // own escorts from the fleet sheet, and their damage comes back from the sea save, exactly
  // as the active squadron's does. A save written before this rule has none of them.
  //
  // The captain under the helm is never one of them (S201-A): she is `state.world.ship`,
  // `state.escorts` and `state.playerCombat`, so a record of her here as well would be a
  // second hull of the same captain fighting for a helm she already holds. The old boot got
  // away with it only because `runtimeShip` was always the fleet's captain, which is exactly
  // what broke when the player steered another one.
  state.captainCombat = new Map();
  const savedOthers = savedWorld?.combat ?? savedGame?.combat?.squadrons;
  state.squadrons = (Array.isArray(state.world.squadrons) ? state.world.squadrons : [])
    .filter((squadron) => squadron && typeof squadron.id === "string" && squadron.ship)
    .filter((squadron) => squadron.id !== state.runtimeShip?.id)
    .map((squadron) => {
      const record = (state.fleet?.ships ?? []).find((ship) => ship.id === squadron.id) ?? null;
      const saved = savedOthers?.[squadron.id];
      if (record) {
        const combatant = createPlayerCombatant(record);
        if (saved && typeof saved === "object") {
          combatant.condition = { ...combatant.condition, ...saved.condition };
          combatant.crew = { ...combatant.crew, ...saved.crew };
          combatant.pieces = restorePieces(combatant.pieces, saved.pieces);
        }
        // S401: her status is derived only when she is the sea's to derive. A hull the sheet has
        // moored at a yard did not sail, and opening the water must not sink her (S400-S403): her
        // fate is the shipyard's. A record of this voyage's water is what makes her the sea's.
        if (derivesStatusAtBoot(state.fleet, squadron.id, saved)) refreshStatus(combatant);
        state.captainCombat.set(squadron.id, combatant);
      }
      return {
        ...squadron,
        name: record?.name ?? squadron.id,
        escorts: (squadron.escorts ?? [])
          .filter((escort) => escort && typeof escort.id === "string")
          .map((escort) => {
            const hull = (state.fleet?.ships ?? []).find((ship) => ship.id === escort.id) ?? null;
            const combatant = hull ? createPlayerCombatant(hull) : null;
            // S202: a parked command's escorts live in `squadrons.escorts`, which is where the sea
            // writes them. The boot used to read them from `squadrons[escort.id]`, a key the save
            // never holds, so their damage, crew and spent rounds were silently dropped on every
            // reload and the hull came back whole.
            const stored = savedOthers?.escorts?.[escort.id] ?? savedOthers?.[escort.id];
            if (combatant && stored && typeof stored === "object") {
              combatant.condition = { ...combatant.condition, ...stored.condition };
              combatant.crew = { ...combatant.crew, ...stored.crew };
              combatant.pieces = restorePieces(combatant.pieces, stored.pieces);
            }
            // S205-A: her status is derived, and a hull that comes back at zero hull or with
            // her crew below the surrender line is already lost. Refreshing only when the save
            // carried a record left a dead hull of a parked command `fighting` forever, so the
            // prune never saw her and she stayed on the fleet sheet as a ghost.
            //
            // S401 narrows it: this is the sea's hull to judge only when she actually sailed.
            // The boot used to resolve every parked escort against the WHOLE sheet and derive her
            // status from it, so a hull of the OTHER captain, tied up at a yard with a damaged
            // sheet, came back `sunk` and was pruned on the first frame — the fleet that vanished
            // (S400). Her own record in the sea save is the evidence she was in the water.
            if (combatant && derivesStatusAtBoot(state.fleet, escort.id, stored)) refreshStatus(combatant);
            return { ...escort, name: hull?.name ?? escort.name ?? escort.id, combat: combatant };
          }),
        order: { throttle: Number(squadron.order?.throttle) || 0, turn: Number(squadron.order?.turn) || 0 },
      };
    });

  // The squadron's reserves (S132), one per hull that actually sailed: the captain first
  // and then every escort, each seeded from her own `days` of provisions. The sea save is
  // fresher than the fleet sheet, as it is for damage and crew: a per-hull map wins, and an
  // old save's single `supplyLeftS` lands on the captain and leaves the escorts to their
  // own days.
  const remoteAfloat = state.squadrons.flatMap((squadron) => [squadron, ...(squadron.escorts ?? [])])
    .map(({ id }) => (state.fleet?.ships ?? []).find((ship) => ship.id === id))
    .filter((ship) => ship && !ship.yardId);
  state.supplyByHull = buildReserves(
    [{ id: state.runtimeShip?.id, days: state.runtimeShip?.days }, ...state.escorts.map((escort) => ({ id: escort.id, days: shipDays(escort.id) })), ...remoteAfloat],
    { byHull: savedGame?.supplyByHull, legacy: savedGame?.supplyLeftS },
  );

  // Restore the guns from the autosave, or rig the ship out of the shipyard sheet.
  // S207: a watched sea has no combatant. The hull on screen is nobody's command, so she does not
  // fire, does not take damage and does not need guns; `processCombat` already guards per
  // combatant, so a null here does not freeze the rest of the sea.
  state.playerCombat = state.watcher ? null : createPlayerCombatant(state.runtimeShip);
  // S206: a save can carry `player: null` — the shipyard writes the combat record by slot, and a
  // helm with no combatant leaves that field empty. Reading it as an object threw on the first
  // `savedCombat.condition` and took the whole sea down with it.
  const savedCombat = savedWorld?.combat?.[state.runtimeShip?.id] ?? savedGame?.combat?.player;
  // S237: the merge lives in the model and never writes onto a null combatant. A watched sea has
  // none on purpose (S207), and a save from an earlier SAILING voyage still carries one — writing
  // it here threw before the canvas was painted, which was the blank sea with no way back.
  if (savedCombat && typeof savedCombat === "object") {
    // The sea save is the fresher of the two, because the fleet sheet is written
    // every three seconds and the sea save right after combat (S23). Her damage and crew
    // count even when the guns state is gone: a refit drops the saved pieces (the new
    // guns are rebuilt from the fleet sheet) but keeps her damage (S50).
    state.playerCombat = restoredCombat(state.playerCombat, savedCombat);
  }
  if (savedCombat && Array.isArray(savedCombat.pieces) && state.playerCombat) {
    state.playerCombat.pieces = (state.playerCombat.pieces ?? []).map((piece, index) => {
      const saved = savedCombat.pieces[index];
      if (!saved) return piece;
      // The round the player chose in the fight comes back with the guns (S65), but only
      // when the piece is the same one and she can actually fire it: a refit can put a
      // different gun in that slot.
      const samePiece = !saved.pieceId || saved.pieceId === piece.pieceId;
      const carries = samePiece && pieceById(piece.pieceId).ammo.includes(saved.ammoId);
      return {
        ...piece,
        ...(carries ? { ammoId: saved.ammoId } : {}),
        shotsLeft: saved.shotsLeft ?? piece.shotsLeft,
        reloadTimer: saved.reloadTimer ?? 0,
      };
    });
  }
  // Preserve a fractional repair only when it still agrees with the men aboard.
  // S207: a watched sea has no combatant at all, so there is no crew to reconcile.
  if (!state.playerCombat) {
    applyStaticTranslations();
    renderTimeBadge();
    state.wasInPort = inHomePort();
    setInterval(saveGame, 3000);
    window.addEventListener("beforeunload", saveGame);
    window.addEventListener("resize", resizeCanvas);
    resizeCanvas();
    updateHud();
    state.announcedLevel = Number.isFinite(state.world.level) ? state.world.level : 1;
    state.pendingLevel = null;
    requestAnimationFrame(frame);
    return;
  }
  const crewFromMen = Math.min(
    100,
    Math.round((100 * totalAboard(state.playerCombat.crew)) / state.playerCombat.initialCrew),
  );
  const savedCrewCondition = savedCombat && typeof savedCombat === "object"
    ? savedCombat.condition?.crew
    : state.runtimeShip.condition?.crew;
  state.playerCombat.condition.crew = Number.isFinite(savedCrewCondition) &&
    savedCrewCondition >= 0 && savedCrewCondition <= 100 && Math.round(savedCrewCondition) === crewFromMen
    ? savedCrewCondition
    : crewFromMen;
  if (state.playerCombat.condition.hull <= 0 || state.playerCombat.condition.crew <= COMBAT.surrenderCrewPct) {
    state.playerCombat.status = state.playerCombat.condition.hull <= 0 ? "sunk" : "surrendered";
  }

  applyStaticTranslations();
  // S207-F: watching is not losing. With nobody afloat there is no squadron to lose, so the
  // voyage is not declared over and no helm is handed over.
  const handedOver = state.watcher ? true : handOverCommand();
  if (!state.watcher && !handedOver && squadronStatus(alliedHulls()).over) {
    state.gameOver = true;
    state.gameOverAt = 0;
  }
  renderTimeBadge();
  renderFormationBadge();
  // Opening inside is not an arrival; leaving and returning arms the next one.
  state.wasInPort = inHomePort();
  setInterval(saveGame, 3000);
  window.addEventListener("beforeunload", saveGame);
  window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  updateHud();
  state.announcedLevel = Number.isFinite(state.world.level) ? state.world.level : 1;
  state.pendingLevel = null;
  if (!handedOver && !state.watcher) showBanner(t("sea.banner.depart", { name: state.runtimeShip.name }), "info", 2800);
  requestAnimationFrame(frame);
}

// S207: the sea opens even when nobody is afloat. This used to bounce the player back to the
// shipyard, which is why "go to the sea" could not exist: every way in was an order to sail. A
// watched sea builds a real world around a hull nobody steers (`watcherStand`).
// S152: the panels are wired before the first frame, so a saved layout is already in place.
wireSeaPanels();
boot();

/**
 * Put every hull of a sea that opens on LAND back on the water (S342).
 *
 * The map changed shape under the old saves. A hull written where there is now an island would open
 * the game standing on the sand, and the depth gate cannot walk her out: from the middle of an island
 * every direction is "less land", so she would sail across it. `strandedHull` lifts her in one step.
 *
 * Runs once, when a world is taken in — never per frame — so a hull that goes aground while playing
 * still has to be sailed out, which is the rule the player asked for.
 */
function withHullsOnWater(world) {
  const terrain = terrainFor();
  if (!terrain) return world;
  const rescue = (hull) => (hull && typeof hull === "object" ? strandedHull(terrain, hull) : hull);
  return {
    ...world,
    ship: rescue(world.ship),
    escorts: (world.escorts ?? []).map(rescue),
    squadrons: (world.squadrons ?? []).map((squadron) => ({
      ...squadron,
      ship: rescue(squadron.ship),
      escorts: (squadron.escorts ?? []).map(rescue),
    })),
  };
}
