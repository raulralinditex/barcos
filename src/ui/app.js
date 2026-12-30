/**
 * Astillero UI. Spanish labels (S10), English identifiers (S10).
 *
 * The canvas is not decoration: it draws one gun port per piece, split by side, so
 * the player sees the consequence of a battery on the hull instead of reading a number.
 */

import { BUILD, buildLabel } from "../build-info.js";
import {
  AMMO,
  COUNTRIES,
  CREW_ROLES,
  DEFAULT_COUNTRY,
  HULLS,
  PIECES,
  START,
  ammoById,
  crewRoleById,
  hullById,
  pieceById,
} from "../data/naval-data.js";
import { applyLanguage, createAppTranslator } from "../i18n/index.js";
import {
  defaultShipNameFor,
  issueMessage,
  localisedAmmo,
  localisedCrewRole,
  localisedHull,
  localisedHulls,
  localisedPiece,
  localisedPieces,
  familyLabel,
} from "../i18n/terms.js";
import {
  availableHulls,
  availablePieces,
  canChangeCountry,
  normaliseCountry,
  reconcileLoadout,
} from "../model/country.js";
import { nationOfYard, foundingOwnersOf } from "../model/yard-nation.js";
import { minimumShipPrice, normaliseGold } from "../model/economy.js";
import { bootSettings } from "../model/settings-storage.js";
import { bootCatalogue } from "../model/catalogue-storage.js";
import { canSailOutOf, withShipSailing, withShipYard } from "../model/fleet.js";
import { nextImageIndex, shipImagePaths } from "../model/ship-image.js";
import { captainsToAssign, captainsTrading } from "../model/trade-lists.js";
import {
  addCaptain,
  captainShip,
  captainYardId,
  captains,
  departYard,
  enterYard,
  isEmptyFleet,
  moorSquadron,
  reconcileCaptainPosition,
  shipsAtYard,
  setCaptain,
  squadrons,
  tradingShip,
  handoverTargets,
  demoteCaptain,
  withShipCommand,
  yardSailingCaptain,
} from "../model/fleet.js";
import { conditionOf, damagedShips, priceWithPurse, repairCost, repairFleetShip, repairReport } from "../model/repair.js";
import { applyGunners, applySeaworthy, gunnerPlan, seaworthyPlan } from "../model/seaworthy.js";
import { buildShip, toRuntimeShip } from "../model/shipyard.js";
import { escapeHtml } from "./escape.js";
import { repaintSettingsForLanguage } from "./settings-tab.js";
import { drawShip as drawShipCanvas } from "./ship-canvas.js";
import { showsBuilderPanels } from "../model/fleet-panels.js";
import { applyRefit, configFromShip, quoteRefit, REFIT } from "../model/refit.js";
import { yardPicture } from "../model/yard-pictures.js";
import { combatRecordOf, withCombatRecord } from "../model/sea-combat-record.js";
import { canSellShip, salePrice, sellShip } from "../model/sale.js";
import { FORT, FORT_GARRISON_ROLES, buyFortCrew, buyFortGun, fortBoughtGuns, fortCrewHeadroom, fortGunCost, fortGunHeadroom, fortGunsPerSide, fortGarrison, fortRepair, fortRepairQuote } from "../model/fort.js";
import { ARRIVAL_NOTICE_KEY, parseArrivalNotice } from "../model/arrival-notice.js";
import { yardEnterable, yardPortClosed } from "../model/yards.js";
import {
  affordableUnits,
  bindGameTime,
  buyCargo,
  holdBuyTotal,
  holdBuyUnits,
  marketBoardNow,
  priceStanding,
  sellStanding,
  tradedHere,
  normaliseMarkets,
  sellCargo,
  shipHold,
  withHold,
  withStock,
} from "../model/commerce.js";
import { GAME_TIME, daysOfSupply } from "../model/game-time.js";
import { missionBudgetGold, missionKindOf, missionOf, normaliseMissions } from "../model/mission-store.js";
import { cancelFishingMission } from "../model/fishing-mission.js";
// S426: the sea's record and the fleet sheet have ONE writer, and it is this module.
import { FLEET_KEY, GAME_KEY, INTENT, applyIntent, readFleet, readGame } from "../model/records.js";
import {
  TRADE_MISSION,
  cancelMission,
  missionDestination,
  normaliseMission,
  startMission,
  tradeableYardIds,
} from "../model/trade-mission.js";
import { currentShipyard, deserializeWorld, shipyardIn, shipyardsOf, shipyardZone, withPlacedYards } from "../model/world.js";
// S171: the progress the shipyard shows is the mode's answer, not a rule of its own. The
// saved record names its mode; a record with none plays the shipped one, as it always did.
import { allModes, DEFAULT_MODE_ID, modeById } from "../model/modes/index.js";
import { COMMODITIES, SHIPYARDS, shipyardById } from "../data/naval-data.js";
import { conquestLevelOf } from "../model/modes/conquest.js";
// S133: the yard selector of the title bar, the editable names and the automatic voyage.
import {
  parseYardNames,
  serialiseYardNames,
  withYardName,
  yardDisplayName,
} from "../model/shipyard-names.js";
import { rearmQuote, rearmShip } from "../model/rearm.js";
import { REARM } from "../model/rearm.js";
// S193: a hull the combat says went down is not in the fleet, whatever the sheet still holds.
import { lostHullIds, withoutLostHulls } from "../model/loss.js";
// S195-B: a refit that changes the days of provisions moves the sea's reserve with them.
// S159-H: a hull with no banks of oars is offered no rowers at all.
import { crewRolesForHull, withoutUnseatableRowers } from "../model/oars.js";

const STORAGE_KEY = "barcos:config:v1";
const SHIP_KEY = "barcos:current-ship:v1";
const COUNTRY_KEY = "barcos:country:v1";
/** The game picked at the restart button, for the voyage about to be born (S172/S173). */
const MODE_KEY = "barcos:mode:v1";
/** The player's own names for the yards (S133), kept apart from the fleet and the sea. */
const YARD_NAMES_KEY = "barcos:yard-names:v1";
/** Automatic fire (S47): a preference, so erasing the game does not touch it. */

/**
 * The shipyard opens with a ship the 12,000 budget actually buys, so the player can
 * see a working example and then tear it apart, instead of staring at an empty hull.
 */
const DEFAULT_LOADOUT = {
  hullId: "galeon-pequeno",
  batteries: [
    { pieceId: "minion", qty: 3, side: "babor", shotsPerPiece: 25, ammoId: "bala-hierro" },
    { pieceId: "minion", qty: 3, side: "estribor", shotsPerPiece: 25, ammoId: "bala-hierro" },
    { pieceId: "falcon", qty: 2, side: "babor", shotsPerPiece: 30, ammoId: "metralla" },
    { pieceId: "falcon", qty: 2, side: "estribor", shotsPerPiece: 30, ammoId: "metralla" },
  ],
  crew: { marino: 34, artillero: 10, soldado: 26 },
  days: 45,
  cargoKg: 6_000,
  ballastKg: 3_000,
  equipmentKg: 2_500,
  reserveKg: 1_500,
};

const state = {
  gold: START.gold,
  country: DEFAULT_COUNTRY,
  hullId: DEFAULT_LOADOUT.hullId,
  batteries: DEFAULT_LOADOUT.batteries.map((entry) => ({ ...entry })),
  crew: { ...DEFAULT_LOADOUT.crew },
  days: DEFAULT_LOADOUT.days,
  cargoKg: DEFAULT_LOADOUT.cargoKg,
  ballastKg: DEFAULT_LOADOUT.ballastKg,
  equipmentKg: DEFAULT_LOADOUT.equipmentKg,
  reserveKg: DEFAULT_LOADOUT.reserveKg,
  shipName: "",
};

const MASS_SEGMENTS = [
  { key: "light", i18n: "mass.light", color: "#8c9aa8" },
  { key: "crew", i18n: "mass.crew", color: "#3d6fa8" },
  { key: "arms", i18n: "mass.ordnance", color: "#a13c2c" },
  { key: "provisions", i18n: "mass.provisions", color: "#2f6b47" },
  { key: "equipment", i18n: "mass.equipment", color: "#6b5b95" },
  { key: "ballast", i18n: "mass.ballast", color: "#7a6a52" },
  { key: "cargo", i18n: "mass.cargo", color: "#b8860b" },
  { key: "reserve", i18n: "mass.reserve", color: "#c9bda4" },
];

const $ = (selector) => document.querySelector(selector);

/* ---------------------------------------------------------------- i18n (S11-S13) */

/** One translator for the whole screen; the sea screen builds its own. Shared with the
 * settings tab so both repaints read the same language (S101). */
window.__barcosTranslator = createAppTranslator(
  typeof localStorage === "undefined" ? null : localStorage,
  typeof navigator === "undefined" ? undefined : navigator.language,
);
const translator = window.__barcosTranslator;
const t = translator.t;

/**
 * Translate the static markup: textContent, placeholders and aria labels.
 * Runs on boot and on every language change (S13), so no reload is needed.
 */
function applyStaticTranslations() {
  document.documentElement.lang = translator.language;
  for (const node of document.querySelectorAll("[data-i18n]")) {
    node.textContent = t(node.dataset.i18n);
  }
  for (const node of document.querySelectorAll("[data-i18n-placeholder]")) {
    node.placeholder = t(node.dataset.i18nPlaceholder);
  }
  for (const node of document.querySelectorAll("[data-i18n-aria]")) {
    node.setAttribute("aria-label", t(node.dataset.i18nAria));
  }
  // Keys whose value carries inline markup (the sea help line).
  for (const node of document.querySelectorAll("[data-i18n-html]")) {
    node.innerHTML = t(node.dataset.i18nHtml);
  }
}

const els = {
  goldValue: $("#gold-value"),
  goldDelta: $("#gold-delta"),
  hullList: $("#hull-list"),
  countrySelect: $("#country-select"),
  countryNote: $("#country-note"),
  shipName: $("#ship-name"),
  canvas: $("#ship-canvas"),
  shipFigure: $("#ship-figure"),
  shipPhoto: $("#ship-photo"),
  shipPhotoCaption: $("#ship-photo-caption"),
  // S228-B: the yard's picture has her own frame, inside #fort-panel. Reusing the hull's
  // figure put it in a panel the yard room hides, so it measured 0×0.
  fortFigure: $("#fort-figure"),
  fortPhoto: $("#fort-photo"),
  fortPhotoCaption: $("#fort-photo-caption"),
  gunsBabor: $("#guns-babor"),
  gunsEstribor: $("#guns-estribor"),
  gunsTotal: $("#guns-total"),
  gunsBaborMax: $("#guns-babor-max"),
  gunsEstriborMax: $("#guns-estribor-max"),
  massBar: $("#mass-bar"),
  massLegend: $("#mass-legend"),
  massReadout: $("#mass-readout"),
  statDraft: $("#stat-draft"),
  statSpeed: $("#stat-speed"),
  statLoad: $("#stat-load"),
  statCargoRoom: $("#stat-cargo-room"),
  statPeople: $("#stat-people"),
  statUpkeep: $("#stat-upkeep"),
  // S141: the hull's own sheet, back on the panel of the ship.
  hullSheet: $("#hull-sheet"),
  sheetHull: $("#sheet-hull"),
  sheetCountry: $("#sheet-country"),
  sheetLength: $("#sheet-length"),
  sheetDisplacement: $("#sheet-displacement"),
  sheetSupply: $("#sheet-supply"),
  sheetCargo: $("#sheet-cargo"),
  pieceSelect: $("#piece-select"),
  addBattery: $("#add-battery"),
  batteryList: $("#battery-list"),
  crewList: $("#crew-list"),
  supplyList: $("#supply-list"),
  verdictIssues: $("#verdict-issues"),
  priceTotal: $("#price-total"),
  priceLabel: $("#price-label"),
  priceStrip: $("#price-strip"),
  refitBanner: $("#refit-banner"),
  refitMode: $("#refit-mode"),
  newShipBtn: $("#new-ship-btn"),
  launchBtn: $("#launch-btn"),
  setSailBtn: $("#set-sail-btn"),
  goToSeaBtn: $("#go-to-sea-btn"),
  fortState: $("#fort-state"),
  fortHull: $("#fort-hull"),
  fortCrew: $("#fort-crew"),
  fortDetail: $("#fort-detail"),
  fortRepairBtn: $("#fort-repair-btn"),
  fortGunBtn: $("#fort-gun-btn"),
  fortUpgradeNote: $("#fort-upgrade-note"),
  fortGarrisonTotal: $("#fort-garrison-total"),
  fortGarrisonList: $("#fort-garrison-list"),
  fortGunsBabor: $("#fort-guns-babor"),
  fortGunsEstribor: $("#fort-guns-estribor"),
  fortGunsTotal: $("#fort-guns-total"),
  fortGunsBaborMax: $("#fort-guns-babor-max"),
  fortGunsEstriborMax: $("#fort-guns-estribor-max"),
  marketYard: $("#market-yard"),
  marketZone: $("#market-zone"),
  marketHold: $("#market-hold"),
  marketShip: $("#market-ship"),
  marketBoard: $("#market-board"),
  marketStatus: $("#market-status"),
  missionCaptain: $("#mission-captain"),
  missionBudget: $("#mission-budget"),
  // S451: one list of yards to mark, instead of a mode selector and two port pickers.
  missionYards: $("#mission-yards"),
  missionYardsCount: $("#mission-yards-count"),
  missionStart: $("#mission-start"),
  missionCancel: $("#mission-cancel"),
  // S415: the missions in force, of every captain, wherever she is.
  missionActive: $("#mission-active"),
  missionActiveCount: $("#mission-active-count"),
  missionActiveNotice: $("#mission-active-notice"),
  missionState: $("#mission-state"),
  missionDetail: $("#mission-detail"),
  missionNotice: $("#mission-notice"),
  purchaseNotice: $("#purchase-notice"),
  fleetList: $("#fleet-list"),
  fleetPanel: $("#fleet-panel"),
  fleetTitle: $("#fleet-h2-title"),
  fleetCount: $("#fleet-count"),
  fleetDetail: $("#fleet-detail"),
  fleetDetailName: $("#fleet-detail-name"),
  fleetDetailHull: $("#fleet-detail-hull"),
  fleetBars: $("#fleet-bars"),
  fleetHold: $("#fleet-hold"),
  fleetRepairBtn: $("#fleet-repair-btn"),
  fleetRearmBtn: $("#fleet-rearm-btn"),
  fleetSellBtn: $("#fleet-sell-btn"),
  fleetEmptyHint: $("#fleet-empty-hint"),
  eraseBtn: $("#erase-btn"),
  eraseDialog: $("#erase-dialog"),
  eraseCancel: $("#erase-cancel"),
  eraseConfirm: $("#erase-confirm"),
  modeOptions: $("#mode-options"),
  langSelect: $("#lang-select"),
  yardSelect: $("#yard-select"),
  brandYard: $("#brand-yard"),
  brandLevel: $("#brand-level"),
  brandVersion: $("#brand-version"),
  brandWater: $("#brand-water"),
  yardRenameBtn: $("#yard-rename-btn"),
  yardNameInput: $("#yard-name-input"),
  dockDialog: $("#dock-dialog"),
  dockList: $("#dock-list"),
  dockNote: $("#dock-note"),
  dockLater: $("#dock-later"),
  gunsSwivel: $("#guns-swivel"),
};

const fmtInt = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 0 });
const fmtOne = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 1 });
const fmtTwo = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });

const kg = (value) => `${fmtInt.format(Math.round(value))} kg`;
const gold = (value) => `${fmtInt.format(Math.round(value))}`;

/* ---------------------------------------------------------------- persistence */

function saveConfig() {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        country: state.country,
        hullId: state.hullId,
        batteries: state.batteries,
        crew: state.crew,
        days: state.days,
        cargoKg: state.cargoKg,
        ballastKg: state.ballastKg,
        equipmentKg: state.equipmentKg,
        reserveKg: state.reserveKg,
        shipName: state.shipName,
      }),
    );
    // The country has its own key (S26), so it survives even if the config is lost.
    localStorage.setItem(COUNTRY_KEY, state.country);
  } catch {
    /* storage disabled: the game still works for this session */
  }
}

/** The country the player chose, from its own key and then from the saved config. */
function loadCountry(saved) {
  try {
    const stored = localStorage.getItem(COUNTRY_KEY);
    if (stored) return normaliseCountry(stored);
  } catch {
    /* storage disabled */
  }
  return normaliseCountry(saved?.country);
}

function loadConfig() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      state.country = loadCountry(null);
      return;
    }
    const saved = JSON.parse(raw);
    state.country = loadCountry(saved);
    if (saved.hullId && hullById(saved.hullId)) state.hullId = saved.hullId;
    if (Array.isArray(saved.batteries)) state.batteries = saved.batteries;
    if (saved.crew && typeof saved.crew === "object") state.crew = saved.crew;
    for (const key of ["days", "cargoKg", "ballastKg", "equipmentKg", "reserveKg"]) {
      if (Number.isFinite(saved[key])) state[key] = saved[key];
    }
    if (typeof saved.shipName === "string") state.shipName = saved.shipName;
    // A save written under another country must not leave an illegal loadout.
    applyCountryToLoadout();
    // Nor may it seat men the hull cannot carry (S159-H): a galleon has no banks of oars.
    state.crew = withoutUnseatableRowers(hullById(state.hullId), state.crew);
  } catch {
    /* a corrupted save must never block the shipyard */
  }
}

/** The purse is shared with the sea screen: treasure earned out there buys here. */
function loadGold() {
  // A corrupted or hand-edited save must not open the shop with a debt (S32): the owner already
  // put the purse through `normaliseGold`, so this only has to keep the starting one when there
  // is no purse at all.
  const game = readGame(localStorage);
  if (game && game.gold !== undefined) state.gold = game.gold;
}

/* ---------------------------------------------------------------- rendering */

function currentConfig() {
  return {
    hullId: state.hullId,
    batteries: state.batteries,
    crew: state.crew,
    days: state.days,
    cargoKg: state.cargoKg,
    ballastKg: state.ballastKg,
    equipmentKg: state.equipmentKg,
    reserveKg: state.reserveKg,
  };
}

/* ---------------------------------------------------------------- country (S26) */

/**
 * Bring the half-built loadout into the active country's catalogue. Called on boot
 * and on every country change, so no illegal hull or piece can stay on screen.
 * When the country changes the hull, the rig is that hull's defaults, not the old rig.
 */
function applyCountryToLoadout() {
  const previousHull = state.hullId;
  // S357: the loadout is reconciled against the nation of the yard on screen, not against the
  // player's country: a hull the shop in front of her does not sell cannot stay in the config.
  const reconciled = reconcileLoadout(currentConfig(), screenYardNation());
  state.hullId = reconciled.hullId;
  state.batteries = reconciled.batteries;
  const hull = hullById(state.hullId);
  if (hull && state.hullId !== previousHull) applyHullDefaults(hull);
  return reconciled;
}

/**
 * Selecting a hull loads its own default loadout (naval-data.js defaultLoadout), which is
 * valid for that hull. Nothing of the previous hull's rig is carried over.
 */
function applyHullDefaults(hull) {
  const defaults = hull.defaultLoadout;
  state.hullId = hull.id;
  state.batteries = defaults.batteries.map((entry) => ({ ...entry }));
  state.crew = { ...defaults.crew };
  state.days = defaults.days;
  state.cargoKg = defaults.cargoKg;
  state.ballastKg = defaults.ballastKg;
  state.equipmentKg = defaults.equipmentKg;
  state.reserveKg = defaults.reserveKg;
}

/**
 * The nation of the yard on screen (S353).
 *
 * The catalogue is the SHOP's, not the player's: her own yard sells her country, a neutral yard sells
 * hers, and a yard she took from the enemy keeps selling the enemy's — which is the whole point of
 * the feature (S354). `readYardOwners` answers null on a save with no map, and then the only yard is
 * the player's own, so her country is the right answer.
 */
function screenYardNation() {
  const yard = screenShipyard();
  // S358: the nation is the PLACE's, so it is asked of the map as it was DRAWN, not as it stands
  // now. A yard the player took from the enemy keeps selling the enemy's country, which is the
  // promise the feature makes ("si consigo un astillero enemigo, entonces podre comprar barcos del
  // pais enemigo"). The key order of `owners` is stable across a conquest, so the founding map is
  // reconstructed from it and no save needs migrating.
  const owners = readYardOwners();
  const founding = owners ? foundingOwnersOf({ owners }) : null;
  return nationOfYard(founding, yard?.id ?? null, state.country);
}

/** The catalogue of the yard on screen: what THIS shop is allowed to sell right now. */
const countryHulls = () => availableHulls(screenYardNation());
const countryPieces = () => availablePieces(screenYardNation());

/**
 * The country selector. It is only usable while the fleet is empty (S26): a player
 * who already owns a ship keeps the country they bought it in.
 */
function renderCountry() {
  if (!els.countrySelect) return;
  const editable = canChangeCountry(fleet);

  els.countrySelect.innerHTML = COUNTRIES.map(
    (id) => `<option value="${id}">${t(`shipyard.country.${id}`)}</option>`,
  ).join("");
  els.countrySelect.value = state.country;
  els.countrySelect.disabled = !editable;

  if (els.countryNote) {
    els.countryNote.textContent = editable
      ? t("shipyard.country.hint")
      : t("shipyard.country.locked", { country: t(`shipyard.country.${state.country}`) });
    els.countryNote.classList.toggle("is-locked", !editable);
  }
}

function changeCountry(next) {
  const country = normaliseCountry(next);
  if (country === state.country) return;
  if (!canChangeCountry(fleet)) return;
  state.country = country;
  applyCountryToLoadout();
  renderHulls();
  renderPieceSelect();
  render();
  renderCountry();
}

if (els.countrySelect) {
  els.countrySelect.addEventListener("change", (event) => changeCountry(event.target.value));
}

function renderHulls() {
  els.hullList.innerHTML = "";
  for (const hull of countryHulls()) {
    const min = minimumShipPrice(hull.id);
    const card = document.createElement("button");
    card.type = "button";
    card.className = `hull-card${hull.id === state.hullId ? " is-active" : ""}`;
    card.setAttribute("role", "option");
    card.setAttribute("aria-selected", String(hull.id === state.hullId));
    card.dataset.hullId = hull.id;
    card.disabled = refitId !== null;
    card.innerHTML = `
      <span class="hull-card-name">${escapeHtml(localisedHull(hull, t).name)}</span>
      <span class="hull-card-meta">${escapeHtml(t("shipyard.hullMeta", { country: localisedHull(hull, t).country, min: hull.arqueo[0], max: hull.arqueo[1] }))}</span>
      <span class="hull-card-price">${t("shipyard.hullPrice", { price: gold(min) })}</span>
    `;
    card.addEventListener("click", () => {
      if (state.hullId === hull.id) return;
      // The rig of the hull she picks: her own defaults, never the previous hull's rig.
      draftOfCaptainId = null;
      // The rig of the hull she picks: her own defaults, never the previous hull's rig, crew
      // included (the crew is the hull's own default, so a bigger hull starts with her full crew).
      applyHullDefaults(hull);
      render();
    });
    els.hullList.appendChild(card);
  }
}

function renderPieceSelect() {
  const current = els.pieceSelect.value;
  els.pieceSelect.innerHTML = "";
  for (const piece of countryPieces()) {
    const option = document.createElement("option");
    option.value = piece.id;
    option.textContent = `${localisedPiece(piece, t).name} · ${fmtOne.format(piece.shotKg)} kg · ${piece.rangeM} m`;
    els.pieceSelect.appendChild(option);
  }
  if (current && pieceById(current)) els.pieceSelect.value = current;
}

function renderBatteries() {
  els.batteryList.innerHTML = "";

  if (state.batteries.length === 0) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = t("shipyard.noGuns");
    els.batteryList.appendChild(empty);
    return;
  }

  state.batteries.forEach((entry, index) => {
    const piece = pieceById(entry.pieceId);
    if (!piece) return;

    const card = document.createElement("div");
    card.className = "battery";
    const pieceText = localisedPiece(piece, t);
    const sideOptions = piece.swivel
      ? `<option value="swivel" selected>${t("shipyard.battery.swivel")}</option>`
      : `<option value="babor"${entry.side === "babor" ? " selected" : ""}>${t("shipyard.babor")}</option>
         <option value="estribor"${entry.side === "estribor" ? " selected" : ""}>${t("shipyard.estribor")}</option>`;
    const source = piece.provenance === "R6" ? t("shipyard.battery.source.R6") : piece.provenance;
    card.innerHTML = `
      <div class="battery-top">
        <div>
          <div class="battery-name">${escapeHtml(pieceText.name)}</div>
          <div class="battery-family">${escapeHtml(t("shipyard.battery.family", { family: familyLabel(piece.family, t), kg: fmtOne.format(piece.shotKg), reload: piece.reloadS }))}</div>
        </div>
        <button class="battery-remove" type="button" aria-label="${escapeHtml(t("shipyard.battery.remove", { name: pieceText.name }))}">×</button>
      </div>
      <div class="battery-fields">
        <label><span>${t("shipyard.battery.side")}</span>
          <select data-field="side"${piece.swivel ? " disabled" : ""}>
            ${sideOptions}
          </select>
        </label>
        <label><span>${t("shipyard.battery.qty")}</span>
          <input type="number" min="0" max="40" step="1" value="${escapeHtml(entry.qty)}" data-field="qty" />
        </label>
        <label><span>${t("shipyard.battery.shots")}</span>
          <input type="number" min="0" max="${REARM.maxRoundsPerGun}" step="5" value="${escapeHtml(entry.shotsPerPiece)}" data-field="shotsPerPiece" />
        </label>
        <label><span>${t("shipyard.battery.ammo")}</span>
          <select data-field="ammoId">
            ${piece.ammo
              .map(
                (ammoId) =>
                  `<option value="${escapeHtml(ammoId)}"${entry.ammoId === ammoId ? " selected" : ""}>${escapeHtml(localisedAmmo(ammoId, t).name)}</option>`,
              )
              .join("")}
          </select>
        </label>
      </div>
      <div class="battery-meta">
        <span>${escapeHtml(t("shipyard.battery.meta", { source, range: piece.rangeM }))}</span>
        <span>${t("shipyard.battery.rounds", { value: fmtInt.format(entry.qty * entry.shotsPerPiece) })}</span>
      </div>
    `;

    card.querySelector(".battery-remove").addEventListener("click", () => {
      state.batteries.splice(index, 1);
      render();
    });

    card.querySelectorAll("[data-field]").forEach((input) => {
      input.addEventListener("change", () => {
        const field = input.dataset.field;
        if (field === "side" || field === "ammoId") {
          entry[field] = input.value;
        } else {
          const value = Math.max(0, Math.floor(Number(input.value) || 0));
          entry[field] = value;
          input.value = String(value);
        }
        render();
      });
    });

    els.batteryList.appendChild(card);
  });
}

/**
 * The crew editor of the Aparejo panel (S159-H).
 *
 * A hull that declares no banks of oars is offered every role but the rower's: the player
 * asked for it (verbatim): "los cascos que no tienen remos no aparecen en la interface esa
 * posibilidad". The list comes from the hull, so choosing another hull changes what the panel
 * offers without any other rule.
 */
function renderCrew() {
  els.crewList.innerHTML = "";
  const hull = hullById(state.hullId);
  const offered = crewRolesForHull(hull, CREW_ROLES.map((role) => role.id));
  for (const role of CREW_ROLES) {
    if (!offered.includes(role.id)) continue;
    const qty = state.crew[role.id] ?? 0;
    const row = document.createElement("div");
    row.className = "crew-row";
    const roleText = localisedCrewRole(role, t);
    row.innerHTML = `
      <div>
        <h4>${roleText.name}</h4>
        <p>${roleText.description}</p>
        <p>${t("shipyard.crewTerms", { hire: gold(role.hireGold), wage: fmtOne.format(role.wageGoldPerDay) })}</p>
      </div>
      <label>
        <span>${t("shipyard.battery.qty")}</span>
        <input type="number" min="0" max="400" step="1" value="${escapeHtml(qty)}" data-role="${role.id}" />
      </label>
    `;
    row.querySelector("input").addEventListener("change", (event) => {
      const value = Math.max(0, Math.floor(Number(event.target.value) || 0));
      event.target.value = String(value);
      if (value === 0) delete state.crew[role.id];
      else state.crew[role.id] = value;
      render();
    });
    els.crewList.appendChild(row);
  }
}

/**
 * The days a ship in the fleet has left at sea, as the sea shows them (S132): her reserve in
 * the sea save, rounded up like the sea's own supplies line. Null when the sea holds no
 * reserve for her yet (she has not sailed), so her purchase days stand.
 */
function liveSupplyDays(shipId) {
  const seconds = readGame(localStorage)?.supplyByHull?.[shipId];
  if (seconds === null || seconds === undefined || !Number.isFinite(Number(seconds))) return null;
  return Math.ceil(daysOfSupply(Number(seconds)));
}

function renderSupply(ship) {
  const hull = ship?.hull ?? hullById(state.hullId);
  const cargoMax = ship?.budget.cargoMaxKg ?? 0;
  // S195-A: a hull in the fleet shows what the sea left her as the STARTING value, and the
  // player can raise it. It used to be read-only, which left no way at all to add provisions:
  // the Repair button only tops up to SEAWORTHY.supplyDays and only from below, so a hull
  // with 36 days could never reach 45. The player reported it (verbatim): "no puedo añadir
  // dias de suministro en aparejo/carga".
  const afloat = refitId !== null ? liveSupplyDays(refitId) : null;
  const fields = [
    {
      key: "days",
      label: t("shipyard.days"),
      value: afloat ?? state.days,
      step: 5,
      max: 180,
      note: afloat === null ? t("supply.daysNote", { kg: fmtOne.format(4.5) }) : t("supply.daysAfloatNote"),
    },
    {
      key: "cargoKg",
      label: t("shipyard.cargo"),
      value: state.cargoKg,
      step: 1000,
      max: Math.max(0, Math.floor(Math.max(cargoMax, 0))),
      note: t("supply.cargoNote", { room: kg(Math.max(cargoMax, 0)) }),
    },
    {
      key: "ballastKg",
      label: t("shipyard.ballast"),
      value: state.ballastKg,
      step: 1000,
      max: 200_000,
      note: t("supply.ballastNote"),
    },
    {
      key: "equipmentKg",
      label: t("shipyard.equipment"),
      value: state.equipmentKg,
      step: 500,
      max: 100_000,
      note: t("supply.equipmentNote"),
    },
    {
      key: "reserveKg",
      label: t("shipyard.reserveCapacity"),
      value: state.reserveKg,
      step: 500,
      max: 100_000,
      note: t("supply.reserveNote"),
    },
  ];

  els.supplyList.innerHTML = "";
  for (const field of fields) {
    const wrapper = document.createElement("div");
    wrapper.className = "supply-field";
    wrapper.innerHTML = `
      <div class="row">
        <strong>${field.label}</strong>
        <input type="number" min="0" max="${field.max}" step="${field.step}" value="${escapeHtml(field.value)}" data-supply="${field.key}"${field.readOnly ? " disabled" : ""} />
      </div>
      <small>${field.note}</small>
    `;
    wrapper.querySelector("input").addEventListener("change", (event) => {
      const value = Math.max(0, Math.floor(Number(event.target.value) || 0));
      event.target.value = String(value);
      state[field.key] = value;
      render();
    });
    els.supplyList.appendChild(wrapper);
  }

  if (hull) {
    const note = document.createElement("p");
    note.className = "hint";
    note.textContent =
      hull.draftSource === "verified"
        ? `Calado de referencia verificado en el modelo: ${hull.draftRefM} m. ${hull.draftNote ?? ""}`
        : `Calado de referencia derivado (el modelo no lo da para este tipo): ${hull.draftRefM} m.`;
    els.supplyList.appendChild(note);
  }
}

function renderMassBar(ship) {
  const hull = ship.hull;
  const capacity = ship.budget.capacityKg;
  const denominator = Math.max(hull.displacementKg, ship.budget.realMassKg);

  const values = {
    light: hull.lightMassKg,
    crew: ship.budget.crewKg,
    arms: ship.budget.armsKg,
    provisions: ship.budget.provisionsKg,
    equipment: state.equipmentKg,
    ballast: state.ballastKg,
    cargo: state.cargoKg,
    reserve: state.reserveKg,
  };

  const addedMass = ship.budget.realMassKg - hull.lightMassKg;
  const overBy = addedMass - capacity;

  els.massBar.innerHTML = "";
  for (const segment of MASS_SEGMENTS) {
    const value = values[segment.key];
    if (!value || value <= 0) continue;
    const part = document.createElement("div");
    part.className = "mass-seg";
    part.style.width = `${(value / denominator) * 100}%`;
    part.style.background = segment.color;
    part.title = `${t(segment.i18n)}: ${kg(value)}`;
    els.massBar.appendChild(part);
  }

  if (overBy > 0) {
    const over = document.createElement("div");
    over.className = "mass-seg is-over";
    over.style.width = `${(Math.min(overBy, capacity * 0.25) / denominator) * 100}%`;
    over.style.background = "#7d2b1f";
    over.title = t("mass.over", { value: kg(overBy) });
    els.massBar.appendChild(over);
  }

  els.massReadout.textContent = t("mass.readout", { real: kg(ship.budget.realMassKg), max: kg(hull.displacementKg) });
  els.massReadout.classList.toggle("bad", overBy > 0);

  els.massLegend.innerHTML = MASS_SEGMENTS.filter((segment) => values[segment.key] > 0)
    .map(
      (segment) =>
        `<span><i class="mass-swatch" style="background:${segment.color}"></i>${t(segment.i18n)} <b>${kg(values[segment.key])}</b></span>`,
    )
    .join("");
}

function renderStats(ship) {
  const { budget, hull } = ship;
  els.statDraft.textContent = `${fmtTwo.format(budget.draftM)} m`;
  els.statDraft.classList.toggle("bad", budget.draftM > hull.draftRefM + 0.9);
  els.statSpeed.textContent = t("shipyard.knots", { value: fmtTwo.format(budget.speedKn) });
  els.statLoad.textContent = `${fmtOne.format(budget.loadFraction * 100)} %`;
  els.statCargoRoom.textContent = kg(Math.max(budget.cargoMaxKg, 0));
  els.statCargoRoom.classList.toggle("bad", budget.cargoMaxKg < 0);
  els.statPeople.textContent = t("shipyard.peopleCount", { value: fmtInt.format(budget.people) });
  els.statUpkeep.textContent = t("shipyard.upkeepPerDay", { value: fmtOne.format(ship.upkeep) });
}

/**
 * S141: the hull's own sheet, back on screen after S46 removed the launch dialog that
 * used to hold it. Only the six facts nothing else on this panel shows, so the sheet
 * completes the screen instead of repeating it.
 *
 * The numbers come from the hull being built or refitted, and the supply and cargo come
 * from the editor's own state: the sheet is a live read of what the ship would be, not a
 * snapshot taken at boot. The hull is read through `localisedHull`, so the country is
 * named in the active language like every other label of the shipyard.
 */
function renderHullSheet(ship) {
  const hull = localisedHull(ship.hull, t);
  els.sheetHull.textContent = hull.name ?? "—";
  els.sheetCountry.textContent = hull.country ?? "—";
  els.sheetLength.textContent = t("shipyard.metres", { value: fmtOne.format(ship.hull.lengthM) });
  els.sheetDisplacement.textContent = kg(ship.hull.displacementKg);
  els.sheetSupply.textContent = t("shipyard.daysAboard", { value: fmtInt.format(state.days) });
  els.sheetCargo.textContent = kg(state.cargoKg);
}

function renderGuns(ship) {
  els.gunsBabor.textContent = String(ship.guns.sides.babor);
  els.gunsEstribor.textContent = String(ship.guns.sides.estribor);
  els.gunsTotal.textContent = String(ship.guns.total);
  const swivels = ship.guns.sides.swivel;
  els.gunsSwivel.textContent = swivels > 0 ? t("shipyard.swivels", { count: swivels }) : "";
  els.gunsBaborMax.textContent = `/ ${ship.hull.maxPiecesPerSide}`;
  els.gunsEstriborMax.textContent = `/ ${ship.hull.maxPiecesPerSide}`;
}

function renderVerdict(ship) {
  const issues = ship.issues.length
    ? ship.issues
    : [
        {
          level: "ok",
          code: "ready",
          message: t("shipyard.viable"),
        },
      ];

  els.verdictIssues.innerHTML = "";
  for (const issue of issues) {
    const row = document.createElement("div");
    row.className = `issue issue-${issue.level}`;
    const mark = issue.level === "error" ? "!" : issue.level === "warn" ? "▲" : "✓";
    // The "ready" row carries its own translated message; model issues carry a code.
    const text = refitId !== null && issue.code === "unaffordable"
      ? t("shipyard.refit.unaffordable", issue.params)
      : issue.message ?? issueMessage(issue, t);
    row.innerHTML = `<span class="issue-mark">${mark}</span><span>${escapeHtml(text)}</span>`;
    els.verdictIssues.appendChild(row);
  }
}

function renderPrice(ship, quote = null) {
  const cost = quote ? quote.net : ship.price.total;
  els.priceLabel.textContent = quote
    ? t(cost < 0 ? "shipyard.refit.refund" : "shipyard.refit.cost")
    : t("shipyard.total");
  els.priceTotal.textContent = gold(quote ? Math.abs(cost) : cost);
  els.priceStrip.classList.toggle("over", cost > state.gold);

  const diff = state.gold - cost;
  if (diff >= 0) {
    els.goldDelta.textContent = quote ? t("shipyard.refit.remaining", { gold: gold(diff) }) : `restan ${gold(diff)}`;
    els.goldDelta.className = "purse-delta pos";
  } else {
    els.goldDelta.textContent = quote ? t("shipyard.refit.missing", { gold: gold(-diff) }) : `faltan ${gold(-diff)}`;
    els.goldDelta.className = "purse-delta neg";
  }
}

/* ---------------------------------------------------------------- ship drawing */

function drawShip(ship) {
  drawShipCanvas(ship, { canvas: els.canvas, t, fmtTwo, view: window });
}

/* ---------------------------------------------------------------- render */

let lastShip = null;
let lastAddedName = null;
let lastNoticeKey = "shipyard.added";
let arrivalNotice = null;
let refitId = null;

/**
 * The captain the player can SAIL from the yard on screen (S467).
 *
 * It is not `refitId`: that one is the REFIT editor's switch, and having it set puts the hull cards
 * in "Save refit" mode (S129) so the buying screen cannot be used. The two answer different
 * questions — "which hull am I editing" and "which captain would sail" — and they were the same
 * variable, which is why keeping a captain selected broke the shop.
 *
 * The player's rule (verbatim): "si una capitana entra en el astillero, queda seleccionada por
 * defecto, si la creo, queda seleccionada por defecto". It is set on entry and after a launch, and
 * the sail button reads it.
 */
let selectedCaptainId = null;
/** The entry draft is the captain's copy until the player changes it (S129): her id, or null. */
let draftOfCaptainId = null;

function renderArrivalNotice() {
  if (!arrivalNotice) return;
  els.purchaseNotice.textContent = t(arrivalNotice.short ? "sea.banner.autoRepairShort" : "sea.banner.autoRepair", {
    count: gold(arrivalNotice.count), gold: gold(arrivalNotice.gold),
  });
}

/**
 * The historical picture of the selected hull (S34).
 *
 * A missing or broken image is normal: the figure hides itself and the silhouette
 * below keeps doing the work. The credit is shown whenever a picture is shown,
 * because these are other people's work.
 */
let credits = null;

async function loadCredits() {
  // The pictures are an optional extra: no bundle means no pictures, silently, because
  // a missing optional asset is not an error the player should see (S34).
  try {
    const response = await fetch("./assets/ships/credits.json", { cache: "no-cache" });
    if (!response.ok) return;
    const parsed = await response.json();
    credits = parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    credits = null;
  }
  // S229-B: the port paintings carry their own credits, loaded the same optional way.
  try {
    const response = await fetch("./assets/yards/credits.json", { cache: "no-cache" });
    if (!response.ok) return;
    const parsed = await response.json();
    credits = { ...(credits ?? {}), yards: parsed && typeof parsed === "object" ? parsed : null };
  } catch {
    /* no port credits: the pictures still show, without a line of text */
  }
}

/**
 * The hull picture opens whole on a click and closes on another click, on Escape or on
 * a click anywhere else (S41). It is plain state on the figure, so the CSS does the rest.
 */
function setPictureZoom(open) {
  if (!els.shipFigure) return;
  els.shipFigure.classList.toggle("is-zoomed", open);
}

if (els.shipPhoto && els.shipFigure) {
  document.addEventListener("click", (event) => {
    const zoomed = els.shipFigure.classList.contains("is-zoomed");
    if (event.target !== els.shipPhoto) {
      if (zoomed) setPictureZoom(false);
      return;
    }
    // The first click opens the picture full size, which is what the player expects. Once
    // it is open, a click turns the page to the hull's next picture (S76): a hull with one
    // picture simply stays where it is.
    if (!zoomed) {
      setPictureZoom(true);
      return;
    }
    const count = shipImagePaths(credits, pictureHullId).length;
    pictureIndex = nextImageIndex(pictureIndex, count);
    const hull = lastShip?.hull;
    if (hull) renderHullPicture(hull);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") setPictureZoom(false);
  });
}

/** Which of a hull's pictures is on screen (S76). Reset when the hull changes. */
let pictureIndex = 0;
/** The hull whose picture is showing, so a redraw does not reset the rotation. */
let pictureHullId = null;

/**
 * The port painting in the yard's own detail panel (S228-B).
 *
 * It has her own figure, image and caption inside `#fort-panel`: the hull's figure lives in
 * "El buque", a panel this room hides, so writing the port there measured 0×0. The rules are
 * the hull picture's: the same `yardPicture` choice, the same empty frame for a port with no
 * painting (S228-E), the same visible credit (S229-B) and the same fallback on a broken file.
 */
function renderYardPicture() {
  if (!els.fortPhoto || !els.fortFigure) return;
  const yard = screenShipyard();
  const order = SHIPYARDS.map((entry) => entry.id);
  const picture = yardPicture(yard?.id, order);
  if (!picture || !yard) {
    // S228-E: a port with no painting shows an empty frame, never a broken image.
    els.fortFigure.classList.add("is-hidden");
    els.fortPhoto.removeAttribute("src");
    delete els.fortPhoto.dataset.pictureKey;
    if (els.fortPhotoCaption) els.fortPhotoCaption.classList.add("is-hidden");
    return;
  }
  const key = `yard:${yard.id}`;
  if (els.fortPhoto.dataset.pictureKey !== key) {
    els.fortPhoto.dataset.pictureKey = key;
    els.fortPhoto.alt = t("shipyard.yardPhoto", { yard: yardName(yard) });
    els.fortPhoto.onerror = () => {
      els.fortFigure.classList.add("is-hidden");
      els.fortPhoto.removeAttribute("src");
    };
    els.fortPhoto.src = picture.file;
    els.fortFigure.classList.remove("is-hidden");
  }
  const credit = credits?.yards?.[picture.id] ?? null;
  if (els.fortPhotoCaption) {
    // S229-B: the credit is shown whenever a picture is shown: these are other people's work.
    els.fortPhotoCaption.textContent = credit
      ? t("shipyard.yardPhotoCredit", { author: credit.author, license: credit.license })
      : "";
    els.fortPhotoCaption.classList.toggle("is-hidden", !credit);
  }
}

/**
 * S228-F: the port painting opens whole on a click and closes on another click, on Esc or on a
 * click outside — exactly the rules of the hull picture (S34/S76).
 *
 * The player asked for it (verbatim): "la imagen de cada astillero en el bat de astillero de la
 * pantalla de astillero, si le clecla el raton se hace grande". The zoom was wired to the hull's
 * photo only, so the port's painting was the one picture of the screen that could not be opened.
 *
 * It is a separate listener rather than the hull's own: the two figures live in different panels
 * (the hull's in "El buque", the port's in her detail panel), and the hull's handler closes on any
 * click that is not on the hull photo, which would have closed the port's zoom on its first frame.
 */
if (els.fortPhoto && els.fortFigure) {
  document.addEventListener("click", (event) => {
    const zoomed = els.fortFigure.classList.contains("is-zoomed");
    if (event.target !== els.fortPhoto) {
      if (zoomed) els.fortFigure.classList.remove("is-zoomed");
      return;
    }
    // S228-E: a port with no painting shows no frame, so there is nothing to open either.
    if (els.fortFigure.classList.contains("is-hidden")) return;
    els.fortFigure.classList.toggle("is-zoomed", !zoomed);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") els.fortFigure.classList.remove("is-zoomed");
  });
}

function renderHullPicture(hull) {
  if (!els.shipPhoto || !els.shipFigure) return;

  const hide = () => {
    setPictureZoom(false);
    els.shipFigure.classList.add("is-hidden");
    els.shipPhoto.removeAttribute("src");
  };

  const pictures = shipImagePaths(credits, hull?.id);
  if (pictures.length === 0) {
    // No picture, or one whose licence was never recorded: show nothing rather than an
    // unattributed image. The silhouette below carries the hull.
    hide();
    return;
  }

  // A different hull starts from her first picture (S76).
  if (pictureHullId !== hull.id) {
    pictureHullId = hull.id;
    pictureIndex = 0;
  }
  const at = Math.min(pictureIndex, pictures.length - 1);
  const picture = pictures[at];

  // Reloading the same picture on every keystroke would flicker: keep the src.
  const key = `${hull.id}:${at}`;
  if (els.shipPhoto.dataset.pictureKey !== key) {
    els.shipPhoto.dataset.pictureKey = key;
    els.shipPhoto.dataset.hullId = hull.id;
    els.shipPhoto.alt = t("shipyard.hullPhoto", { name: localisedHull(hull, t).name });
    els.shipPhoto.onerror = hide;
    els.shipPhoto.src = picture.path;
    els.shipFigure.classList.remove("is-hidden");
  }

  if (els.shipPhotoCaption) {
    els.shipPhotoCaption.textContent = t("shipyard.hullPhotoCredit", {
      author: picture.author,
      license: picture.license,
    });
    els.shipPhotoCaption.classList.remove("is-hidden");
  }
}

function render() {
  autoSaveRefit();
  const refitShip = fleet.ships.find((entry) => entry.id === refitId);
  const quote = refitShip ? quoteRefit(refitShip, currentConfig(), state.gold) : null;
  const ship = quote
    ? { ...quote.built, issues: quote.issues, errors: quote.errors, warnings: quote.warnings, feasible: quote.feasible }
    : buildShip(currentConfig(), state.gold);
  if (!ship) return;
  lastShip = ship;
  els.refitBanner.classList.toggle("is-hidden", !refitShip);
  els.refitMode.textContent = refitShip ? t("shipyard.refit.mode", { name: refitShip.name }) : "";
  els.launchBtn.textContent = t(refitShip ? "shipyard.refit.save" : "shipyard.launch");

  // S228-B: in the shipyard's own tab the picture is the PORT, not the hull. The player asked
  // for it (verbatim): "el panel de 'El buque' sera igual, pero mostrando imagenes de ciudades
  // portuarias". Every other room keeps showing the hull she is building or refitting.
  if (activeScreen === "astillero") renderYardPicture();
  else renderHullPicture(ship.hull);
  renderGuns(ship);
  renderMassBar(ship);
  renderStats(ship);
  renderHullSheet(ship);
  renderVerdict(ship);
  renderPrice(ship, quote);
  renderBatteries();
  renderCrew();
  renderSupply(ship);
  drawShip(ship);

  els.goldValue.textContent = gold(state.gold);
  els.launchBtn.disabled = !ship.feasible;
  syncLaunchButton();

  for (const card of els.hullList.children) {
    const isActive =
      card.querySelector(".hull-card-name")?.textContent === localisedHull(ship.hull, t).name;
    card.classList.toggle("is-active", isActive);
    card.setAttribute("aria-selected", String(isActive));
    card.disabled = Boolean(refitShip);
  }

  saveConfig();
}

/* ---------------------------------------------------------------- launch */

/**
 * Save the refit editor into the selected hull. The button saves and leaves the mode
 * (`leave`); the automatic refit saves in place and keeps her selected, so the next
 * change is a refit of the same hull.
 */
function saveRefit({ leave }) {
  const target = localFleet().ships.find((entry) => entry.id === refitId);
  if (!target) return false;
  const name = state.shipName.trim() || target.name;
  const result = applyRefit(target, { ...currentConfig(), name }, state.gold);
  if (!result.applied) return false;
  fleet = { ...fleet, ships: fleet.ships.map((entry) => entry.id === target.id ? result.ship : entry) };
  state.gold = result.gold;
  saveFleet();
  savePurse(result.ship, target.id === fleet.captainId, { refit: true });
  arrivalNotice = null;
  lastAddedName = name;
  lastNoticeKey = "shipyard.refit.saved";
  els.purchaseNotice.textContent = t(lastNoticeKey, { name });
  els.goldValue.textContent = gold(state.gold);
  if (leave) {
    refitId = null;
    renderFleet();
    // The refitted hull is fleet business (S98): her strip and her sail checks are what
    // the player wants to see next; the builder stays where the mode put it.
    showScreen("flota");
  } else {
    renderFleet();
  }
  return true;
}

/** A loadout as a string that does not depend on key order. */
function stableJson(value) {
  return JSON.stringify(value, (_key, node) =>
    node && typeof node === "object" && !Array.isArray(node)
      ? Object.fromEntries(Object.entries(node).sort(([a], [b]) => (a < b ? -1 : 1)))
      : node);
}

/**
 * The automatic refit (setting `refit.autoSave`, on by default): every change the editor
 * holds that differs from the selected hull is saved at once. A change that cannot be
 * saved (it does not fit, or the purse is short) stays in the editor with its verdict on
 * screen, and is saved the moment it can be. Returns whether something was saved.
 */
function autoSaveRefit() {
  if (!(REFIT.autoSave > 0) || !refitId) return false;
  const target = localFleet().ships.find((entry) => entry.id === refitId);
  if (!target) return false;
  const quote = quoteRefit(target, currentConfig(), state.gold);
  const before = buildShip(configFromShip(target))?.config;
  if (!quote?.feasible || !before) {
    // An infeasible loadout is not saved, but the name is not part of the loadout: it is
    // saved on its own, so a new name never disappears with a loadout that cannot sail.
    return renameFleetShip(target, state.shipName.trim() || target.name);
  }
  const loadoutChanged = stableJson(quote.built.config) !== stableJson(before);
  const renamed = (state.shipName.trim() || target.name) !== target.name;
  if (!loadoutChanged && !renamed) return false;
  return saveRefit({ leave: false });
}

/** Save a new name on the fleet entry alone (the loadout is left as it was). */
function renameFleetShip(target, name) {
  if (name === target.name) return false;
  fleet = { ...fleet, ships: fleet.ships.map((ship) => (ship.id === target.id ? { ...ship, name } : ship)) };
  saveFleet();
  renderFleet();
  return true;
}

/** The save button belongs to buying, and to refitting only when it is not automatic. */
function syncLaunchButton() {
  const buying = activeScreen === "comprar";
  const refitting = activeScreen === "flota" && Boolean(refitId);
  els.launchBtn.style.display = buying || (refitting && !(REFIT.autoSave > 0)) ? "" : "none";
}

function launch() {
  const ship = lastShip;
  if (!ship || !ship.feasible) return;

  // The afford check is against the purse in hand, not the one the builder quoted
  // with: a second click after a purchase must not go into debt.
  if (!refitId && ship.price.total > state.gold) return;

  const target = fleet.ships.find((entry) => entry.id === refitId);
  if (target) {
    saveRefit({ leave: true });
    return;
  }

  const name = state.shipName.trim() || defaultShipName(ship.hull);
  const runtime = { ...toRuntimeShip(ship, { name }), yardId: screenShipyard()?.id ?? null };
  freshlyBoughtId = runtime.id;
  draftOfCaptainId = null;

  // The new captain is built here; preserve the voyage location and the old captain's
  // combat record rather than replacing the sea save with a home-port start.
  state.gold -= ship.price.total;
  const previousCaptainId = fleet.captainId;
  // S179: one captain per shipyard. `addCaptain` gives the new hull to the captain of this
  // yard when there is one, and takes the yard's command when there is none. `addShip` used
  // to be called here, and it stole the helm of the whole fleet on every purchase: two hulls
  // bought in the same yard left only one captain and no captain blocks on screen.
  fleet = addCaptain(fleet, runtime);
  const previous = fleet.ships.find((entry) => entry.id === previousCaptainId);
  if (previous?.sails === false && previous.yardId === null) {
    fleet = withShipYard(fleet, previous.id, runtime.yardId);
  }
  saveFleet();
  // S332: the combat record moves ONLY when the new hull really took the helm.
  //
  // `addCaptain` gives a new hull to the yard's captain, so a purchase at a yard that already has
  // one makes an ESCORT, not a captain: the fleet's captain does not change. The `promoteTo` was
  // passed anyway, so `savePurse` moved the old captain's `combat.player` onto the new hull and left
  // the real captain with no combatant at all. The player reported it (verbatim): "si tengo dos
  // capitanas en el mar y creo otra, cuando la fleto, desaparece una de las que estaban en el mar".
  const promoted = fleet.captainId === runtime.id && previousCaptainId !== runtime.id;
  savePurse(
    null,
    false,
    promoted ? { promoteFrom: previousCaptainId, promoteTo: runtime.id } : {},
  );
  try {
    localStorage.removeItem(SHIP_KEY);
  } catch {
    /* the ship still exists in memory for this session */
  }

  // S467: the purchase leaves a CAPTAIN of this yard selected, so the player can sail.
  //
  // The player's rule (verbatim): "cuando se crea un barco y hay una capitana, se asigna a esa y si
  // no la hay se hace ella capitana, en los dos casos queda una capitana seleccionada para poder
  // zarpar". The first two halves are `addCaptain`'s and already held; the third is this screen's
  // and it was missing: after a launch nothing was selected and the sail button was dead (S461
  // disables it without a pick), so the player had to go and click a row before she could put to sea.
  //
  // It is the yard's commander — the one the new hull answers to, or the new hull herself when the
  // yard had none — read from the fleet as it now stands rather than assumed.
  // The buy screen reads like the old one (S105): the purchase answers in her notice
  // and the player stays where she was building.
  showScreen("comprar");
  // S467: the pick is made AFTER the room is settled, because `showScreen` re-lays the panels and
  // `renderFleet` decides whether the sail button is usable from the pick. Selecting first left the
  // captain highlighted but the button dead, which is half of what the player asked for.
  const commanderHere = captains(fleet).find((captain) => (captain.yardId ?? null) === (screenShipyard()?.id ?? null)) ?? null;
  // S467: the captain of this yard is the one the player can sail, so the sail button is usable the
  // moment the purchase lands. Without it the row was highlighted and the button dead, which is half
  // of what the player asked for — and the second half is the one she needs to put to sea.
  if (commanderHere) selectedCaptainId = commanderHere.id;
  renderFleet();
  arrivalNotice = null;
  lastAddedName = name;
  lastNoticeKey = "shipyard.added";
  els.purchaseNotice.textContent = t(lastNoticeKey, { name });
}

function defaultShipName(hull) {
  return defaultShipNameFor(hull.id, t);
}

/* ---------------------------------------------------------------- events */

els.addBattery.addEventListener("click", () => {
  const pieceId = els.pieceSelect.value;
  const piece = pieceById(pieceId);
  // The shop only sells the active country's ordnance (S26), whatever the picker says.
  if (!piece || !countryPieces().some((entry) => entry.id === piece.id)) return;
  const side = piece.swivel
    ? "swivel"
    : state.batteries.filter((b) => b.side === "babor").length
        <= state.batteries.filter((b) => b.side === "estribor").length
      ? "babor"
      : "estribor";
  state.batteries.push({
    pieceId,
    qty: 2,
    side,
    shotsPerPiece: 20,
    ammoId: piece.ammo[0],
  });
  render();
});

els.shipName.addEventListener("input", (event) => {
  state.shipName = event.target.value;
  saveConfig();
});
// A rename is a change too: with the automatic refit on it is saved when the box is left.
els.shipName.addEventListener("change", () => {
  if (autoSaveRefit()) render();
});

document.querySelectorAll(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((t) => t.classList.toggle("is-active", t === tab));
    document.querySelectorAll(".tab-panel").forEach((panel) => {
      panel.classList.toggle("is-active", panel.dataset.panel === tab.dataset.tab);
    });
  });
});

/* ---------------------------------------------------------------- screen tabs (S97, S105) */

/** The screen's four rooms. The ship+rig panels are one DOM (S99): re-parented, not cloned. */
// S413: `comercio` is the tab of the trade missions, its own room beside the market.
const SCREENS = ["flota", "comprar", "astillero", "mercado", "comercio", "configuracion"];

/**
 * Read the hash the sea hands over when it enters a shipyard (S163-A).
 *
 * Two forms are accepted. `#comprar` is the room alone, which is what the arrival rule has
 * always written. `#comprar:cala-del-abismo` names the yard as well, so a click on an anchor
 * opens THAT yard instead of falling back to the captain's own water. A yard id that is not
 * a real yard is no pick: the room still opens, on the captain's water.
 */
function parseEntryHash(hash) {
  const raw = String(hash ?? "").replace(/^#/, "");
  const [room, yardId] = raw.split(":");
  return {
    screen: SCREENS.includes(room) ? room : null,
    yardId: shipyardById(yardId)?.id ?? null,
  };
}
let activeScreen = "flota";
/** Where the ship+rig column lives while nobody is building (user S105). */
let builderScreen = "comprar";

const $shipAndRig = () => [document.querySelector(".panel-ship"), document.querySelector(".panel-build")];

/**
 * Make the room read like the original build screen (user S105). Buying shows the hull
 * shelf; the fleet and the yard rooms show their own column instead, and the shared
 * ship+rig panels move in behind it so every room keeps the same three-column shape.
 * Only the room's own foot actions show: no refit banner while buying, no price while
 * reading the fort.
 */
/**
 * Put the ship+rig panels where the room and the selection say (S165).
 *
 * `showsBuilderPanels` owns the rule; this only applies it, because the panels are moved
 * between parking slots and the slot has to be visible for its children to be.
 */
function layoutBuilderPanels(screen) {
  const standIn = showsBuilderPanels({ screen, hasSelection: Boolean(refitId) });
  for (const node of $shipAndRig()) node.toggleAttribute("hidden", !standIn);
  if (!standIn) return;
  const slot = document.getElementById(`${screen}-builder-slot`);
  if (!slot) return;
  // The parking slots ship hidden so an empty room shows no gap; a slot that holds
  // the ship+rig panels must be visible, or her children inherit the hidden state.
  slot.removeAttribute("hidden");
  for (const node of $shipAndRig()) slot.appendChild(node);
}

/**
 * Park the fleet panel in its own room.
 *
 * S228-A used to move `#fleet-panel` into the Astillero tab. The player changed that
 * (verbatim): "no necesita un panel con la flota porque eso es otro tab", so the list now
 * belongs to the Flota room alone and the yard keeps her own detail panel. The function stays
 * because the panel is still moved between rooms by the same layout pass, and leaving the yard
 * has to put her back where she lives.
 */
function parkFleetPanel() {
  const panel = els.fleetPanel;
  if (!panel) return;
  const home = document.querySelector(".fleet-column");
  if (home && panel.parentElement !== home) home.appendChild(panel);
  // The title is the fleet's own again: the panel no longer travels to the yard room.
  if (els.fleetTitle) els.fleetTitle.textContent = t("fleet.title");
}

function showScreen(next) {
  if (!SCREENS.includes(next)) return;
  // S192: the position decides where she is, so the reconciliation runs first and the mooring
  // reads the sheet it just settled: a captain who has tied up is moored there from now on.
  const moved = reconcileSavedCaptain();
  const moored = moorSavedSquadron();
  if (moved || moored) renderFleet();
  const previousScreen = activeScreen;
  activeScreen = next;
  for (const tab of document.querySelectorAll(".screen-tab")) {
    const on = tab.dataset.screen === next;
    tab.classList.toggle("is-active", on);
    tab.setAttribute("aria-selected", String(on));
  }
  for (const panel of document.querySelectorAll(".screen-panel")) {
    panel.classList.toggle("is-active", panel.dataset.screenPanel === next);
  }
  // The hull shelf belongs to the buy room alone: the fleet and the yard rooms hold
  // their own column in its place (S105).
  document.querySelector(".panel-hulls").toggleAttribute("hidden", next !== "comprar");
  // The ship+rig panels stand in every build-like room (S105): buying, refitting and the
  // fleet room all read like the original three-column screen, with only the left column
  // swapped. In pure-reading rooms they still render.
  // Two rooms are reading rooms and do not take them (S145/S147): the yard, where the
  // player reads her fort and her repairs, and the market, which trades goods and has no
  // business showing a shipbuilder beside the board.
  //
  // The fleet room takes them only for the hull the player picked (S165): with nothing
  // selected they belong to nobody, and the room greeted her with the captain's rig and
  // guns before she had chosen anything.
  layoutBuilderPanels(next);

  // The footer shows only what the room needs (S98/S99, S105): buying shows the price
  // and the add button; refitting shows the price and the save button; the fleet shows
  // setting sail; the yard and the settings own none of them. In the fleet and yard
  // rooms the ship+rig panels render read-only: their foot actions stay hidden.
  const buying = next === "comprar";
  const refitting = next === "flota" && Boolean(refitId);
  const editing = buying || refitting;
  els.priceStrip.style.display = editing ? "" : "none";
  syncLaunchButton();
  els.setSailBtn.style.display = next === "flota" ? "" : "none";
  // S207-A: the way to the water is always there. Setting sail belongs to the fleet room, but
  // going to look at the sea is not a fleet action.
  els.goToSeaBtn.style.display = "";
  els.verdictIssues.style.display = editing ? "" : "none";
  // The ship+rig panels stand in read-only rooms too (S105): her banner, her verdict
  // chips and her button states must not leak the mode the room came from, so the
  // render runs here as well with the refit target already cleared.
  // The market trades with the selected hull, and the rig beside it is that hull's rig:
  // entering with nobody selected selects the captain first.
  if (next === "mercado") ensureMarketSelection();
  // The title bar's selector and the voyage offer belong to every room (S133-A).
  renderYardSelector();
  if (next !== "configuracion") render();
  // The yard's room repaints on entry: her state may have changed at sea since the
  // last look (S100).
  parkFleetPanel();
  if (next === "astillero") renderFort();
  // S228-B: the picture belongs to the room. Entering the yard shows the port; leaving it puts
  // the hull back, or the fleet would keep a port it is not looking at.
  if (next === "astillero" || previousScreen === "astillero") render();
  // The market belongs to the yard she is moored at (S118), so it repaints on entry.
  if (next === "mercado") renderMarket();
  // S413: the trade room repaints on entry: which captains are tied up here and which missions are
  // in force both depend on the yard on screen and on what the sea wrote since the last look.
  if (next === "comercio") {
    renderMission();
    renderMissionActive();
  }
  if (next === "configuracion") repaintSettingsForLanguage();
}


/* ---------------------------------------------------------------- market (S118) */

/**
 * Which yard the astillero screen is trading with (S118).
 *
 * The screen is a place, so it trades with the yard the captain is moored at. When the
 * save carries no voyage — the player is ashore, between voyages — it trades with the
 * home port, which is where she would walk to. Anything unreadable resolves to the home
 * port as well, so a broken save opens the market instead of an empty screen.
 */
let markets = {};
let marketQuotes = new Map();
let quotedYardId = null;

function savedCaptainPosition() {
  const game = readFortSave();
  return (game?.world ? deserializeWorld(game.world)?.ship : null) ?? game?.ship;
}

/** The yard the captain's hull is moored at right now (S133-C). */
/**
 * The yard the captain's hull is tied up at, or null when she is under way (S163-E).
 *
 * Two records can answer, and they have to agree. The fleet sheet says whether she is
 * moored at all (`captainYardId`: an explicit `null` is the sea, a missing one is an older
 * save and means home). The sea save says where she actually floats. The sea is the fresher
 * record while a voyage is on, so a captain whose fleet entry claims a yard but who is
 * floating in open water is at sea, and the screen must not pretend otherwise: it was
 * falling back to the home port, and every presence action was enabled on a hull that was
 * not there.
 */
function captainYard() {
  const mooredAt = captainYardId(fleet);
  if (mooredAt === null) return null;
  const ship = savedCaptainPosition();
  // S348/S362: the yards of THIS sea. The screen holds no `world` object — it reads the sea save,
  // which carries a seed — so `state.world` is undefined here and `placedYards()` rebuilds the
  // placement from that seed. Reading `state.world` answered the AUTHORED table, whose coordinates
  // predate the islands, so a captain tied up at a placed yard matched no ring, read as afloat, and
  // the yard listed nobody. The player reported it (verbatim): "acabo de entrar por primera vez a
  // un astillero conquistado, y no veo mis naves en el" and then "si salgo y vuelvo a entrar ya
  // aparece" — the second entry worked because by then the fleet had been written with her mooring.
  const yards = placedYards();
  const at = ship && Number.isFinite(ship.x) && Number.isFinite(ship.y)
    ? currentShipyard({ x: ship.x, y: ship.y }, { shipyards: yards })
    : null;
  // The sea save knows a position the fleet sheet does not: if she is floating, she sails.
  if (ship && !at) return null;
  const found = (id) => yards.find((yard) => yard?.id === id) ?? null;
  return found(at?.id) ?? found(mooredAt);
}

/* ---------------------------------------------------------------- yard selector (S133) */

/**
 * Which yard the screen is showing (S133-A). It is the yard the player picked in the title
 * bar's selector; with nobody picked it is the yard the captain is moored at, which is the
 * yard the screen has always shown (S118). A pick that is not a real yard is no pick, so a
 * broken save opens on the captain's own water.
 */
let viewedYardId = null;

/** The player's own names for the yards, per yard id (S133-B). */
let yardNames = loadYardNames();

function loadYardNames() {
  try {
    return parseYardNames(localStorage.getItem(YARD_NAMES_KEY));
  } catch {
    return {};
  }
}

function saveYardNames() {
  try {
    localStorage.setItem(YARD_NAMES_KEY, serialiseYardNames(yardNames));
  } catch {
    /* storage disabled: the names still live for this session */
  }
}

function screenShipyard() {
  // The picked yard wins; with none picked the screen shows the captain's own water, or the
  // home port when she is at sea and therefore has none (S163-E). The fallback is what keeps
  // a screen with no pick showing a real yard instead of nothing.
  //
  // S362: the yards of THIS sea, rebuilt from the save's seed. The screen holds no `world` object,
  // so `shipyardsOf(state.world)` and `shipyardIn(state.world, …)` both answered the AUTHORED table,
  // whose coordinates predate the islands. A yard the map placed on a beach was then resolved
  // against the place the disc gave her, and the screen talked about the wrong port — which read
  // to the player as "apunta a puerto de casa en vez de al astillero que acabo de conquistar".
  const yards = placedYards();
  const found = (id) => (id ? yards.find((yard) => yard?.id === id) ?? null : null);
  return found(viewedYardId) ?? captainYard() ?? yards.find((entry) => entry.home) ?? yards[0] ?? null;
}

/** The name the selector shows: the player's own, else the one the yard shipped with. */
function yardName(yard) {
  return yardDisplayName(yard, yardNames, t);
}

/**
 * Who owns each yard, read out of the sea save (S217).
 *
 * The map lives in the world the sea saves, and the shipyard has no world of its own: this reads
 * the record the same way the level chip does. A save with no map — the shipped mode, or one
 * written before conquest — answers null and every yard reads as it always did.
 */
function readYardOwners() {
  const game = readFortSave();
  let world = game?.world;
  if (typeof world === "string") {
    try {
      world = JSON.parse(world);
    } catch {
      return null;
    }
  }
  const owners = world?.yards?.owners;
  return owners && typeof owners === "object" ? owners : null;
}

/** The list of yards in the title bar, with the yard on screen selected (S133-A). *//** The list of yards in the title bar, with the yard on screen selected (S133-A). */
function renderYardSelector() {
  if (!els.yardSelect) return;
  const shown = screenShipyard();
  els.yardSelect.textContent = "";
  // S217: in the conquest mode every yard has an owner, and the selector says whose it is. A
  // port the player took reads as hers, which is what makes taking one worth anything: before
  // this, a conquered yard looked exactly like an enemy one.
  // S226: only the player's own ports are listed. The player asked for it (verbatim): "los
  // astilleros enemigos tampoco aparecen en el selector de astilleros dentro del panel de
  // astillero" ... "no tienen que aparecer". A port she cannot enter is not a place she can go,
  // and offering it in a list of destinations was the screen lying about what she owns.
  //
  // A save with no map — the shipped mode — still lists every yard, which is what it always did.
  const owners = readYardOwners();
  const yards = placedYards();
  const ownYards = owners
    ? yards.filter((yard) => owners[yard.id] === "player")
    : yards;
  for (const yard of ownYards) {
    const option = document.createElement("option");
    option.value = yard.id;
    option.textContent = owners
      ? t("shipyard.owner.player", { yard: yardName(yard) })
      : yardName(yard);
    els.yardSelect.append(option);
  }
  els.yardSelect.value = shown?.id ?? "";
  els.yardSelect.title = shown ? yardName(shown) : "";
  if (els.yardRenameBtn) els.yardRenameBtn.disabled = !shown;
  renderYardTitle(shown);
}

/**
 * The title bar names the yard on screen and her water (S134). The app's own name is not
 * the answer here: this screen is that yard's, so it reads her name, and the line under
 * it says which water she is in.
 */
function renderYardTitle(yard) {
  if (!yard) return;
  const zone = shipyardZone(yard);
  if (els.brandYard) els.brandYard.textContent = yardName(yard);
  if (els.brandWater) {
    els.brandWater.textContent = zone
      ? t("shipyard.yard.water", { zone: t(`zone.${zone.id}.name`) })
      : t("app.brandSub");
  }
  renderLevelChip();
  renderVersionChip();
}

/**
 * The level the sea is on, in the title bar (S140-E). The shipyard does not run the levels:
 * it reads the sea save, and no save means level 1, which is also what a restart shows
 * because Reiniciar clears the saves. The chip lives next to the yard's name, so it is on
 * screen in every tab.
 *
 * Since S150 the level is cleared by victories, so the tooltip names the count instead of
 * asking for every sail afloat: that instruction stopped being the rule.
 */
/** The mode a stored record is playing, read from the world it carries (S219). */
function modeOfSavedRecord(record) {
  let world = record?.world;
  if (typeof world === "string") {
    try {
      world = JSON.parse(world);
    } catch {
      world = null;
    }
  }
  return world?.mode ?? record?.mode ?? null;
}

/** The world a stored record carries, parsed when it is still the serialised string (S301-B). */
function savedWorldOf(record) {
  let world = record?.world;
  if (typeof world === "string") {
    try {
      world = JSON.parse(world);
    } catch {
      world = null;
    }
  }
  return world && typeof world === "object" ? world : null;
}

/**
 * Say which build this is in the header (S323).
 *
 * The package version alone cannot answer "which build am I playing?" — every commit of a branch
 * carries the same number — so the chip shows the version and the running commit, and marks a dirty
 * tree as `local`. That is the difference between a number and a number that can be looked up.
 */
function renderVersionChip() {
  if (!els.brandVersion) return;
  const label = buildLabel();
  els.brandVersion.textContent = label;
  els.brandVersion.title = t("app.build.title", { label, branch: BUILD.branch ?? "", commit: BUILD.commit ?? "" });
}

function renderLevelChip() {
  if (!els.brandLevel) return;
  const record = readFortSave();
  // S171: the chip asks the mode the save is playing. A record with no mode — every save
  // written before the refactor — asks "batalla por nivel", which is what it was played as.
  // S219: the mode rides INSIDE the saved world, not on the record's root. Reading it from the
  // root made a conquest save look like a level game, and the chip said "Nivel 1" while the
  // player held two of three yards.
  const mode = modeById(modeOfSavedRecord(record));
  const progress = mode.progressFromSave(record);
  // S301-B: a conquest shows the level it is played at, read from the saved world itself.
  const conquestLevel = conquestLevelOf(savedWorldOf(record));
  // A mode with no level of her own has no chip to show.
  if (!progress) {
    els.brandLevel.hidden = true;
    return;
  }
  els.brandLevel.hidden = false;
  const { level, done, target } = progress;
  // S219: each mode says what its progress IS. A level is a number to reach; a conquest is a
  // map to hold, so the chip counts yards instead of naming a level. Without this the player
  // could not tell how close she was to winning without counting the ports herself.
  els.brandLevel.textContent = mode.id === "conquista"
    ? t("shipyard.conquest.chip", { level: conquestLevel, done, target })
    : t("shipyard.level", { level });
  els.brandLevel.title = mode.id === "conquista"
    ? t("shipyard.conquest.title", { level: conquestLevel, done, target })
    : done > 0
      ? t("shipyard.level.title", { level, done, target })
      : t("shipyard.level.title.none", { level, target });
}

/**
 * Repaint every room that reads a yard (S134): the title, the selector, the fleet list and
 * her panel, the yard's own room, the market and the refit editor. Changing the selector
 * used to repaint them one by one, which left whichever room was not listed showing the
 * previous yard's numbers.
 */
function renderYardRooms() {
  renderYardSelector();
  renderFleet();
  renderFort();
  renderMarket();
  render();
}

if (els.yardSelect) {
  els.yardSelect.addEventListener("change", (event) => {
    const yard = shipyardById(event.target.value);
    viewedYardId = yard?.id ?? null;
    els.purchaseNotice.classList.remove("is-error");
    els.purchaseNotice.textContent = "";
    // The refit editor is a room of the yard on screen: a hull of another yard must not
    // stay selected, or the panel would edit her from the wrong water.
    const leftRefit = refitId && !localFleet().ships.some((ship) => ship.id === refitId);
    if (leftRefit) refitId = null;
    // The draft that came from the captain is hers, not this yard's: it goes with her.
    const captainLeft = draftOfCaptainId !== null && !localFleet().ships.some((ship) => ship.id === draftOfCaptainId);
    if (captainLeft) draftOfCaptainId = null;
    if (leftRefit || captainLeft) {
      state.shipName = "";
      els.shipName.value = "";
      const first = countryHulls()[0];
      if (first) applyHullDefaults(first);
    }
    renderYardRooms();
  });
}

/** The pencil opens the inline rename, which is the only way a name is edited (S133-B). */
function openYardRename() {
  const yard = screenShipyard();
  if (!yard || !els.yardNameInput) return;
  els.yardNameInput.value = yardName(yard);
  els.yardNameInput.classList.remove("is-hidden");
  els.yardNameInput.focus();
  els.yardNameInput.select();
}

/** Store the typed name; an empty or whitespace name brings the shipped one back. */
function commitYardRename() {
  const yard = screenShipyard();
  if (!yard || !els.yardNameInput) return;
  yardNames = withYardName(yardNames, yard.id, els.yardNameInput.value);
  saveYardNames();
  els.yardNameInput.value = "";
  els.yardNameInput.classList.add("is-hidden");
  els.purchaseNotice.classList.remove("is-error");
  els.purchaseNotice.textContent = t("shipyard.yard.renamed", { name: yardName(yard) });
  renderYardSelector();
  renderMarket();
}

if (els.yardRenameBtn) {
  els.yardRenameBtn.addEventListener("click", openYardRename);
}

if (els.yardNameInput) {
  els.yardNameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      commitYardRename();
    } else if (event.key === "Escape") {
      event.preventDefault();
      els.yardNameInput.value = "";
      els.yardNameInput.classList.add("is-hidden");
    }
  });
  // Leaving the field saves too, so the control is usable without the keyboard shortcut.
  els.yardNameInput.addEventListener("blur", () => {
    if (els.yardNameInput.classList.contains("is-hidden")) return;
    commitYardRename();
  });
}


/** Persist only a real change, before any room reads its local fleet. */
/**
 * The hull bought a moment ago (S163-D), so the reconciliation leaves her mooring alone.
 *
 * `launch` makes her the fleet's captain, and the sea save still holds the previous
 * captain's position out on the water. Without this the next `showScreen` reconciled her
 * against that position and wiped the yard she was bought at.
 */
let freshlyBoughtId = null;

/**
 * The shipyards of THIS sea, as the shipyard screen must read them (S348).
 *
 * The screen never holds a live `world` object: it reads the sea save, which carries a seed and no
 * placed table (a save stores ids and ownership, not coordinates). So the placement is rebuilt from
 * that seed here, exactly as the sea does on boot. Without this the screen answered the AUTHORED
 * table, whose coordinates predate the islands — and a captain tied up at a yard the map had placed
 * on a beach matched no authored ring, read as afloat, and lost her mooring on the next boot.
 *
 * A save with no sea at all (a player who never sailed) answers the authored table, which is the
 * only table there is in that case.
 */
function placedYards() {
  const world = readWorldOfSave();
  if (!world || !Number.isFinite(Number(world.seed))) return shipyardsOf(null);
  return shipyardsOf(withPlacedYards({ seed: world.seed }));
}

function reconcileSavedCaptain() {
  const next = reconcileCaptainPosition(fleet, savedCaptainPosition(), {
    freshlyBought: freshlyBoughtId,
    yards: placedYards(),
    // S419: the position in the save is the helm's, so the rule has to settle THAT hull. Reading it
    // as the fleet's own captain unmoorred the captain the player had left in the yard.
    helmId: readWorldOfSave()?.activeId ?? null,
  });
  if (next === fleet) return false;
  fleet = next;
  if (refitId && !localFleet().ships.some((ship) => ship.id === refitId)) refitId = null;
  saveFleet();
  return true;
}

/**
 * Tie the captain and her squadron up at the yard the sea says she has reached (S192).
 *
 * The sea moors her on arrival, but the shipyard can be opened without a frame of the sea
 * ever running (a reload straight into `index.html`), and it is the shipyard that reads the
 * sheet. So the same model rule runs here, from the same two records: the sea save's position
 * names the yard, and `state.escorts`-equivalent is the fleet's own squadron, which is who
 * sailed with her. The player settled it (verbatim): "Sí: al atracar se amarran allí".
 *
 * Only her own squadron moves: the model leaves every hull already moored somewhere, and
 * every hull still at sea, exactly where she was.
 */
function dropLostHulls() {
  const lost = lostHullIds(readFortSave()?.combat);
  if (lost.length === 0) return false;
  // S361: a hull the SEA says was lost is only erased if the sheet agrees she is gone.
  //
  // The sea's combat record is the record of ONE voyage, and it is never rewritten for a hull that
  // is not in the water: a captain who sank stays `sunk` in that record forever. The boot read it
  // as "this hull is gone" and erased her from the fleet on EVERY entry to a shipyard — so a hull
  // that had come home, or one bought again, silently disappeared. The player reported it
  // (verbatim): "me estan desapareciendo, cuando entro y salgo de los astilleros".
  //
  // The sheet is the authority for who the player owns. What the sea can say is that a hull which
  // the sheet still lists has no live fight left — and that only means something while she is
  // afloat. A hull moored at a yard is a hull she has, whatever an old voyage says about her.
  const gone = lost.filter((id) => {
    const ship = fleet.ships.find((entry) => entry.id === id);
    // Not on the sheet: nothing to erase.
    if (!ship) return false;
    // Tied up at a quay: she came home, so the voyage that sank her is over and does not own her.
    return ship.yardId === null;
  });
  if (gone.length === 0) return false;
  const next = withoutLostHulls(fleet, gone);
  if (next.ships.length === fleet.ships.length) return false;
  fleet = next;
  saveFleet();
  return true;
}

function moorSavedSquadron() {
  const captain = captainShip(fleet);
  if (!captain) return false;
  // S459: a captain under orders is not tied up by opening a port.
  //
  // The player reported it (verbatim): "un barco que se le ha asignado una mision, se ha quedado
  // bloqueado en la playa". Measured in the traced browser: three captains with missions sat moored
  // at a shipyard — one trade mission waiting for margin with 4160 kg aboard, two fishing missions
  // still in `toGround` — and a moored hull waits for the player to tell her to sail, so their
  // orders could never run.
  //
  // The rule already existed for the AUTOMATIC mooring (`moorableSquadrons`, S410/S447); this boot
  // simply never asked it. A mission is her order, and the port has no business ending it.
  if (missionOf(readMissions(), captain.id)) return false;
  // The yard is the one her own sheet names (S196-B): `reconcileCaptainPosition` has already
  // settled it against the sea save, and a hull moored at a real yard is tied up there. The
  // position used to win outright, so a squadron moored at a visited yard was dragged to
  // whatever port the stale sea save remembered, right after a repair or a promotion wrote it.
  const yardId = captainYardId(fleet);
  if (!yardId) return false;
  const next = moorSquadron(fleet, yardId, captain.id);
  if (next === fleet) return false;
  fleet = next;
  if (refitId && !localFleet().ships.some((ship) => ship.id === refitId)) refitId = null;
  saveFleet();
  return true;
}

/**
 * The selected hull, which is the one whose hold the market reads and writes. The
 * selection is the fleet's own (`refitId`), so the market, the fleet list and the rig
 * panel always talk about the same hull; with no usable selection it is the captain.
 */
/**
 * The hulls of the yard on screen, and no others (S192-A).
 *
 * The player asked for it in those words (verbatim): "la flota que esta en un astillero, solo
 * se vera en ese astillero, si vas de visita no se vera ni habra flotas estacionadas en otros
 * astilleros, en ningun panel del astillero de visita". The window is the yard on screen, so
 * the list, the market picker, the rig editor and every captain's block read exactly the
 * hulls moored there: another yard's fleet is not hers to show, and the squadron under way is
 * not moored anywhere, so no yard lists her.
 *
 * It used to widen that window with the captain's own squadron whenever the yard on screen
 * was her own, which is what made a visit read as a list of somebody else's hulls.
 */
function localFleet() {
  const yard = screenShipyard();
  return yard ? { ...fleet, ships: shipsAtYard(fleet, yard.id) } : fleet;
}

function marketShip() {
  return tradingShip(localFleet(), refitId);
}

/** Make the selection a hull that can trade, so the rig panel stands for her too. */
function ensureMarketSelection() {
  const ship = marketShip();
  if (ship && ship.id !== refitId) selectRefitShip(ship, { openRoom: false });
}

/**
 * Buy one unit at the yard (S118). The hold is written back to the captain's fleet entry
 * and the purse to the shared game save, which is the only record of gold (S32).
 */
function marketBuy(commodityId, units = 1) {
  const ship = marketShip();
  const yard = screenShipyard();
  const zone = yard ? shipyardZone(yard) : null;
  const quote = yard?.id === quotedYardId ? marketQuotes.get(commodityId) : null;
  if (!ship || !zone || !quote) return;
  const hold = shipHold(ship);
  const trade = buyCargo(
    { manifest: hold.manifest, capacityKg: ship.capacityKg, cargoKg: ship.cargoKg, gold: state.gold },
    commodityId,
    units,
    yard.id,
    { unitPrice: quote.buy, availableStock: quote.stock },
  );
  if (!trade) {
    els.marketStatus.textContent = t("market.refused");
    return;
  }
  applyMarketTrade(ship, trade.hold, trade.gold, yard.id, commodityId, -trade.units);
  els.marketStatus.textContent = t("market.paid", {
    gold: gold(trade.paid),
    units: trade.units,
    name: t(commodityNameKey(commodityId)),
  });
}

/** Sell every unit of one commodity the captain is carrying (S118). */
function marketSell(commodityId) {
  const ship = marketShip();
  const yard = screenShipyard();
  const zone = yard ? shipyardZone(yard) : null;
  if (!ship || !zone) return;
  const quote = yard?.id === quotedYardId ? marketQuotes.get(commodityId) : null;
  if (!quote) return;
  const hold = shipHold(ship);
  const units = hold.manifest.filter((entry) => entry.commodityId === commodityId)
    .reduce((sum, entry) => sum + entry.units, 0);
  if (!units) {
    els.marketStatus.textContent = t("market.nothing");
    return;
  }
  // The yard pays unit by unit from her own stock (S125): quoting one price for the whole
  // load let a single sale of 500 silver pay 288000 into a market holding 60.
  const trade = sellCargo(
    { manifest: hold.manifest, gold: state.gold },
    commodityId,
    units,
    yard.id,
    // A yard with no memory yet is a yard at rest, not a yard without prices (S125):
    // passing `undefined` would fall back to the flat quote and the first sale of the
    // game would be the one that escapes the curve.
    { unitPrice: quote.sell, memory: markets[yard.id] ?? {} },
  );
  if (!trade) {
    els.marketStatus.textContent = t("market.nothing");
    return;
  }
  applyMarketTrade(ship, trade.hold, trade.gold, yard.id, commodityId, trade.units);
  els.marketStatus.textContent = t("market.earned", {
    gold: gold(trade.earned),
    units: trade.units,
    name: t(commodityNameKey(commodityId)),
  });
}

/** Write a trade where it belongs: the hold on the hull, the purse in the save. */
function applyMarketTrade(ship, hold, nextGold, yardId, commodityId, delta) {
  fleet = {
    ...fleet,
    ships: fleet.ships.map((entry) => (entry.id === ship.id ? withHold(entry, hold) : entry)),
  };
  saveFleet();
  // The rig panel shows this hull's cargo (Aparejo / Carga): it follows the trade.
  const traded = fleet.ships.find((entry) => entry.id === ship.id);
  if (traded && traded.id === refitId) state.cargoKg = traded.cargoKg;
  state.gold = normaliseGold(nextGold);
  markets = { ...markets, [yardId]: withStock(markets[yardId], commodityId, delta) };
  // Gold and markets belong to the same sea save, not to the fort's nested state.
  writeFortSave({}, { gold: state.gold, markets });
  els.goldValue.textContent = gold(state.gold);
  render();
  renderMarket();
  renderFleet();
}

const commodityNameKey = (commodityId) =>
  COMMODITIES.find((entry) => entry.id === commodityId)?.nameKey ?? commodityId;

/** The hulls that can take goods aboard, with the selected one chosen. */
function renderMarketShipPicker(ship) {
  if (!els.marketShip) return;
  els.marketShip.textContent = "";
  for (const entry of localFleet().ships) {
    const option = document.createElement("option");
    option.value = entry.id;
    option.textContent = entry.name ?? entry.hullName ?? entry.id;
    els.marketShip.append(option);
  }
  els.marketShip.value = ship?.id ?? "";
  els.marketShip.disabled = els.marketShip.options.length < 2;
}

els.marketShip?.addEventListener("change", () => {
  const ship = tradingShip(localFleet(), els.marketShip.value);
  if (!ship) return;
  selectRefitShip(ship, { openRoom: false });
  renderFleet();
  render();
  renderMarket();
});

/** The market board of the yard the screen is in (S118). */
function renderMarket() {
  if (!els.marketBoard) return;
  const yard = screenShipyard();
  const zone = yard ? shipyardZone(yard) : null;
  const ship = marketShip();
  els.marketYard.textContent = yard ? yardName(yard) : t("market.noYard");
  // The line names the water and the goods this yard trades: her market is her own.
  els.marketZone.textContent = zone
    ? t("market.zone", {
        zone: t(`zone.${zone.id}.name`),
        goods: COMMODITIES.filter((entry) => tradedHere(yard.id, entry.id)).map((entry) => t(entry.nameKey)).join(", "),
      })
    : t("market.noYard");

  renderMarketShipPicker(ship);
  // S394/S413: the mission panels are redrawn with the screen they belong to.
  renderMission();
  renderMissionActive();
  const hold = ship ? shipHold(ship) : { manifest: [], cargoKg: 0 };
  els.marketHold.textContent = ship
    ? t("market.hold", { used: gold(hold.cargoKg), capacity: gold(ship.capacityKg ?? 0) })
    : t("market.noYard");

  const board = zone ? marketBoardNow(yard.id, markets[yard.id]) : [];
  quotedYardId = yard?.id ?? null;
  marketQuotes = new Map(board.map((row) => [row.id, row]));
  // S192-B: the board trades for the hulls moored at this yard, own or visited. Nothing here
  // is gated by whose yard it is any more, so the buttons answer to stock and room alone.
  const disabled = "";
  // Where this yard stands on each good, against the rest of her own markets (S135).
  const standing = (commodityId) => priceStanding(commodityId, yard.id, markets);
  const standingTitle = (commodityId) => {
    const state = standing(commodityId);
    if (state === "even") return "";
    return t(state === "cheaper" ? "market.standingCheaper" : "market.standingDearer", {
      name: t(commodityNameKey(commodityId)),
    });
  };
  // The sale side has its own question: where do they pay the most (S136).
  const saleStanding = (commodityId) => sellStanding(commodityId, yard.id, markets);
  const saleTitle = (commodityId) => {
    const state = saleStanding(commodityId);
    if (state === "even") return "";
    return t(state === "best" ? "market.saleBest" : "market.saleWorst", {
      name: t(commodityNameKey(commodityId)),
    });
  };
  els.marketBoard.innerHTML = board
    .map((row) => {
      const stock = hold.manifest.filter((entry) => entry.commodityId === row.id).reduce((sum, entry) => sum + entry.units, 0);
      const room = ship && zone
        ? affordableUnits({ capacityKg: ship.capacityKg, cargoKg: ship.cargoKg, gold: state.gold }, row.id, yard.id, { unitPrice: row.buy, availableStock: row.stock })
        : 0;
      return `
        <li class="market-row" data-commodity="${row.id}">
          <span class="market-name">${t(row.nameKey)}</span>
          <span class="market-kg">${gold(row.kgPerUnit)} kg</span>
          <span class="market-price is-${standing(row.id)}" title="${standingTitle(row.id)}">${t("market.buy")} ${gold(row.buy)}</span>
          <span class="market-price is-${saleStanding(row.id)}" title="${saleTitle(row.id)}">${t("market.sell")} ${gold(row.sell)}</span>
          <span class="market-stock">${gold(stock)}</span>
          <span class="market-yard-stock">${t("market.yardStock", { units: gold(Math.floor(row.stock)) })}</span>
          <span class="market-actions">
            <button class="btn market-buy" type="button" data-buy="${row.id}" ${room > 0 ? "" : "disabled"}${disabled}>${t("market.buyOne")}</button>
            <button class="btn market-sell" type="button" data-sell="${row.id}" ${stock > 0 ? "" : "disabled"}${disabled}>${t("market.sellAll")}</button>
          </span>
        </li>`;
    })
    .join("");
  if (board.length === 0) els.marketBoard.innerHTML = `<li class="market-empty">${t("market.noYard")}</li>`;
}

/** Where the ship+rig column currently lives, for the boot decision and the tests. */
function moveBuilder(toScreen) {
  builderScreen = toScreen;
}

for (const tab of document.querySelectorAll(".screen-tab")) {
  tab.addEventListener("click", () => {
    const next = tab.dataset.screen;
    // Buying always rebuilds from nothing (S99): entering Comprar exits the refit mode.
    if (next === "comprar" && refitId) {
      refitId = null;
      renderFleet();
    }
    showScreen(next);
  });
}

// Buying a hull does NOT need the captain's presence (S163-D). The player asked for it in
// those words: from the sea, clicking a yard's anchor should let her do "todo menos lo que
// necesitemos un barco como mercado etc." A hull is bought FOR that yard and is built with
// her id, so it is tied up there the moment it exists; nothing about it needs a hull already
// floating at the quay.
//
// Refitting is the other half of this same button and DOES need presence: she is the hull
// that would be taken apart, and she is not at that quay. The guard is here because
// `saveRefit` does not check it.
els.launchBtn.addEventListener("click", () => {
  launch();
});

// The market board is redrawn on every trade, so its actions are delegated (S118).
els.marketBoard?.addEventListener("click", (event) => {
  const buy = event.target.closest("[data-buy]");
  if (buy) return marketBuy(buy.dataset.buy);
  const sell = event.target.closest("[data-sell]");
  if (sell) return marketSell(sell.dataset.sell);
});

/* ---------------------------------------------------------------- trade missions (S394) */

/**
 * The missions the sea carries, one per captain (S395), read from the same record the water
 * writes. The shipyard only ever assigns and cancels them: what a mission does once she sails
 * is the sea's, and this screen must not invent a second engine for it.
 */
function readMissions() {
  return normaliseMissions(readGame(localStorage)?.missions);
}

/** S426: the mission store is one of the sea record's kinds, so the owner writes it. */
function writeMissions(missions) {
  applyIntent(localStorage, { kind: INTENT.missions, missions });
}

/** The captain the mission panel is about: the picked one, or the fleet's own. */
function missionCaptain() {
  const id = els.missionCaptain?.value || null;
  const ships = localFleet().ships;
  return ships.find((ship) => ship.id === id) ?? captains(localFleet())[0] ?? ships[0] ?? null;
}

/**
 * The yards a mission may work from this screen (S389): mine and the neutral ones.
 *
 * The shipyard has no world of its own (S362): the map lives in the sea save, and this screen
 * rebuilds it from that seed with `placedYards()`. Reading `state.world` here answered nothing —
 * `state.world` is the SEA's field and the shipyard never sets it — so both pickers came up empty
 * and a mission could not be given a route at all. The owners come from the same record, and a save
 * with no map lists every yard, exactly as the title-bar selector does (S226).
 */
function missionYardOptions() {
  const owners = readYardOwners();
  const yards = placedYards();
  const map = owners ? { owners } : null;
  // A sea with no map has no owners to filter by: every yard is a candidate, which is what the
  // shipped mode has always meant.
  return map ? tradeableYardIds(map, null) : yards.map((yard) => yard?.id).filter(Boolean);
}

/**
 * S451: the yards the player has marked for the mission she is about to assign.
 *
 * It lives outside the DOM because the panel is redrawn on every change of captain, of fleet, of
 * the yard on screen — and a rebuild that started from an empty list would silently erase what the
 * player just ticked, which is exactly the defect S431 names. A `Set` and not an array: marking a
 * yard is a yes/no, and the order she ticked them in is not a decision (S452: no port is "the buy
 * port" because it came first).
 */
let pendingMissionYards = new Set();

/**
 * S451: the list of yards of the mission panel, one checkbox each, in place of the old mode
 * selector and the two port pickers.
 *
 * Every marked yard is a port where this mission may BUY and SELL (S452), so the list says nothing
 * about direction and nothing is disabled: the player marks a set of ports, the model picks the
 * round inside it. The count under the list says what the empty list means, because "no yard
 * marked" is not "no mission": it is every tradeable yard, which is what the old free mode was.
 */
function renderMissionYards(captain) {
  const container = els.missionYards;
  if (!container) return;
  // A captain already under orders shows HER list, read-only: the mission in force is the sea's and
  // this panel only assigns and cancels (S395).
  const mission = captain ? readMissions()[captain.id] ?? null : null;
  const assigned = missionKindOf(mission) === "trade" ? mission.allowedYards ?? [] : null;
  const options = missionYardOptions();
  // A yard that left the map (a conquest changed the sea) is no longer offered, and it must not stay
  // marked either: a mark the player cannot see is a mark she cannot undo.
  pendingMissionYards = new Set([...pendingMissionYards].filter((yardId) => options.includes(yardId)));
  const marked = assigned === null ? pendingMissionYards : new Set(assigned);

  container.textContent = "";
  for (const yardId of options) {
    const yard = shipyardById(yardId);
    const row = document.createElement("li");
    row.className = "market-row mission-yard-row";
    const label = document.createElement("label");
    label.className = "mission-yard";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.value = yardId;
    box.dataset.missionYard = yardId;
    box.checked = marked.has(yardId);
    box.disabled = assigned !== null;
    const name = document.createElement("span");
    name.textContent = yard ? yardName(yard) : yardId;
    label.append(box, name);
    row.append(label);
    container.append(row);
  }
  if (options.length === 0) {
    const empty = document.createElement("li");
    empty.className = "market-empty";
    empty.textContent = t("market.mission.yardsEmpty");
    container.append(empty);
  }
  if (els.missionYardsCount) {
    els.missionYardsCount.textContent = assigned !== null
      ? t("market.mission.yardsAssigned", { count: assigned.length })
      : assigned === null && marked.size === 0
        ? t("market.mission.yardsAll")
        : t("market.mission.yardsCount", { count: marked.size });
  }
}

function renderMission() {
  if (!els.missionCaptain) return;
  // S413: assigning is for the captains tied up at the yard on screen, and the player chose that
  // scope (verbatim): "Asignar solo amarradas". A captain already trading is not offered a second
  // mission: she has one.
  const ships = captainsToAssign(localFleet(), screenShipyard()?.id ?? null, readMissions());
  // S431: the player's choice is read BEFORE the list is rebuilt, and put back after.
  //
  // The player reported it (verbatim): "si tengo varias capitanas y voy al tab de comercio, no puede
  // elegir la que yo quiera". Choosing a captain fires `change`, the handler called this function,
  // and this function emptied the `<select>` and rebuilt it: a rebuilt select puts its value back on
  // the FIRST option, so every pick was replaced by the first captain of the list. The control looked
  // stuck, and the mission was assigned to a captain the player had not chosen.
  //
  // The rule is the one the in-force list already follows (S24): a rebuild must not throw away what
  // the player just picked. The previous value is kept when the list still offers it; when it does
  // not — the captain started trading, or left the yard — the first of the list is the honest answer.
  const previousCaptainId = els.missionCaptain.value || null;
  els.missionCaptain.textContent = "";
  for (const ship of ships) {
    const option = document.createElement("option");
    option.value = ship.id;
    option.textContent = ship.name ?? ship.hullName ?? ship.id;
    els.missionCaptain.append(option);
  }
  const kept = previousCaptainId && ships.some((ship) => ship.id === previousCaptainId)
    ? previousCaptainId
    : null;
  if (kept) els.missionCaptain.value = kept;
  const captain = kept
    ? ships.find((ship) => ship.id === kept) ?? null
    : missionCaptain();

  // S451: the list of yards the mission may work. A rebuild must not throw away the boxes the player
  // just ticked (S431), so the marked set is read first and painted back after.
  renderMissionYards(captain);

  const mission = captain ? readMissions()[captain.id] ?? null : null;
  const kind = missionKindOf(mission);
  if (els.missionState) {
    els.missionState.textContent = mission
      ? t(kind === "fishing" ? `market.mission.fishingPhase.${mission.phase}` : `market.mission.phase.${mission.phase}`)
      : t("market.mission.none");
  }
  if (els.missionDetail) {
    els.missionDetail.textContent = mission
      ? missionDetailText(mission)
      : t("market.mission.noneDetail");
  }
  // S413: with no captain to assign there is nothing to press, and the panel says so instead of
  // leaving a button that does nothing.
  if (els.missionStart) els.missionStart.hidden = Boolean(mission) || ships.length === 0;
  if (els.missionBudget) {
    els.missionBudget.disabled = Boolean(mission);
    // S444: the box opens on the CONFIGURABLE budget, not on the whole purse. The key `m` and this
    // box are the same number, so a mission the player assigns here and one she starts at sea are the
    // same mission.
    if (!els.missionBudget.value) els.missionBudget.value = String(Math.max(0, Math.floor(missionBudgetGold())));
  }
}

/**
 * S415: every captain with a mission in force, wherever she is, each with the way to end it.
 *
 * The player asked for it (verbatim): "otra una con todas las capitanas que tienen acciones de
 * comercio, independientemente que este en el astillero o no, en esta parte, podemos acabar con la
 * accion de comercio de cualquier capitana recuperando el dinero".
 *
 * The list is rebuilt only when its signature changes: a rebuild on every frame would throw away the
 * button the player is about to press (the same rule the fleet list follows, S24).
 */
let missionActiveSignature = null;

function renderMissionActive() {
  const container = els.missionActive;
  if (!container) return;
  const missions = readMissions();
  // S415: the whole fleet, not the hulls of the yard on screen. `localFleet` narrows to the quay
  // being shown, and a merchant under way would never appear in the list that exists to cancel her.
  const list = captainsTrading(fleet, missions);
  if (els.missionActiveCount) {
    els.missionActiveCount.textContent = list.length === 0
      ? t("market.mission.activeNone")
      : t(list.length === 1 ? "market.mission.activeOne" : "market.mission.activeMany", { count: list.length });
  }
  // S447: the signature covers both kinds, or a fishing mission that fished one more basket would not
  // repaint its row.
  const signature = list
    .map(({ captain, mission, kind }) => `${captain.id}:${kind}:${mission.phase}:${mission.budget ?? 0}:${mission.earned}:${mission.caughtUnits ?? 0}`)
    .join("|");
  if (signature === missionActiveSignature) return;
  missionActiveSignature = signature;
  container.textContent = "";
  if (list.length === 0) {
    const empty = document.createElement("li");
    empty.className = "market-empty";
    empty.textContent = t("market.mission.activeEmpty");
    container.append(empty);
    return;
  }
  for (const { captain, mission, kind } of list) {
    const row = document.createElement("li");
    row.className = "market-row";
    const head = document.createElement("div");
    head.className = "market-row-head";
    const name = document.createElement("span");
    name.className = "market-row-name";
    name.textContent = captain.name ?? captain.id;
    const state = document.createElement("span");
    state.className = "market-row-stock";
    state.textContent = t(
      kind === "fishing" ? `market.mission.fishingPhase.${mission.phase}` : `market.mission.phase.${mission.phase}`,
    );
    head.append(name, state);
    const detail = document.createElement("p");
    detail.className = "market-row-note";
    detail.textContent = missionDetailText(mission);
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.className = "market-action";
    cancel.dataset.cancelMission = captain.id;
    cancel.textContent = t("market.mission.cancel");
    row.append(head, detail, cancel);
    container.append(row);
  }
}

/**
 * The detail line of either kind of mission (S447).
 *
 * A trade mission owns a purse and two ports; a fishing mission owns a net, a ground and the port
 * that buys the catch. One line each, painted from what the record really holds.
 */
function missionDetailText(mission) {
  if (missionKindOf(mission) === "fishing") {
    return t("market.mission.fishingDetail", {
      units: gold(Number(mission.caughtUnits) || 0),
      cap: gold(Number(mission.capUnits) || 0),
      earned: gold(Number(mission.earned) || 0),
      kg: gold(Number(mission.cargoKg) || 0),
      route: missionRouteText(mission),
    });
  }
  return t("market.mission.detail", {
    budget: gold(Number(mission.budget) || 0),
    earned: gold(Number(mission.earned) || 0),
    kg: gold(Number(mission.cargoKg) || 0),
    route: missionRouteText(mission),
  });
}

/** The ports a mission works, named, or the word for a free route (S390, S446). */
function missionRouteText(mission) {
  const name = (yardId) => {
    const yard = shipyardById(yardId);
    return yard ? yardName(yard) : t("market.mission.anywhere");
  };
  // S446: a fishing mission's route is the ground she works and the port that buys her catch.
  if (missionKindOf(mission) === "fishing") {
    const ground = mission.ground ?? {};
    return t("market.mission.ground", {
      x: gold(Math.round(Number(ground.x) || 0)),
      y: gold(Math.round(Number(ground.y) || 0)),
    }) + " → " + name(mission.sellYardId);
  }
  // S451/S452: the round in force names its two ports; between rounds the mission has a LIST, not a
  // direction, so the line names the list instead of guessing which way she will sail next.
  if (mission.buyYardId && mission.sellYardId) {
    return `${name(mission.buyYardId)} → ${name(mission.sellYardId)}`;
  }
  const allowed = Array.isArray(mission.allowedYards) ? mission.allowedYards : [];
  if (allowed.length > 0) return allowed.map(name).join(" · ");
  return t("market.mission.anywhere");
}

function missionNotice(key, params = null, isError = false) {
  if (!els.missionNotice) return;
  els.missionNotice.textContent = t(key, params ?? undefined);
  els.missionNotice.classList.toggle("is-error", Boolean(isError));
}

// S431: a change of captain repaints the panel from the choice, and must not rebuild the picker
// itself — that is what swallowed the pick. `renderMission` reads the value first, so this is safe
// either way; keeping the handler explicit documents why it is called here at all.
els.missionCaptain?.addEventListener("change", () => renderMission());

// S451: ticking a yard only moves the count, so the list is not rebuilt under the player's finger:
// the boxes ARE the state, and a re-render would throw away the focus and the box she just clicked.
els.missionYards?.addEventListener("change", (event) => {
  const box = event.target.closest("[data-mission-yard]");
  if (!box) return;
  const yardId = box.dataset.missionYard;
  if (box.checked) pendingMissionYards.add(yardId);
  else pendingMissionYards.delete(yardId);
  if (els.missionYardsCount) {
    els.missionYardsCount.textContent = pendingMissionYards.size === 0
      ? t("market.mission.yardsAll")
      : t("market.mission.yardsCount", { count: pendingMissionYards.size });
  }
});

els.missionStart?.addEventListener("click", () => {
  const captain = missionCaptain();
  if (!captain) return missionNotice("market.mission.noCaptain", null, true);
  const budget = Math.floor(Number(els.missionBudget?.value) || 0);
  // S451: the marked yards are the whole decision. No marks is not "no route": it is every
  // tradeable yard, which is the free mode the list replaced.
  const started = startMission({
    gold: state.gold,
    budget,
    allowedYards: [...pendingMissionYards],
  });
  if (!started) return missionNotice("market.mission.refused", null, true);
  // The budget leaves the purse in the same step (S388), and the record is the one the sea reads.
  state.gold = started.gold;
  savePurse();
  const missions = readMissions();
  missions[captain.id] = started.mission;
  writeMissions(missions);
  // The list belonged to the mission that was just given: the next one starts from scratch.
  pendingMissionYards = new Set();
  missionNotice("market.mission.started", { name: captain.name ?? captain.id });
  renderMission();
  renderMissionActive();
  render();
});

/** The name of a captain of the fleet, or her id: the notice names who she is talking about. */
function captainNameOf(captainId) {
  const ship = (fleet?.ships ?? []).find((entry) => entry.id === captainId) ?? null;
  return ship?.name ?? captainId;
}

/**
 * S415: end one captain's mission from the list of missions in force.
 *
 * The list is redrawn on every change, so the buttons are delegated (the same rule the market board
 * follows, S118): a per-row listener would be thrown away with the row.
 *
 * S388: cancelling gives the budget and what she earned back to the purse, once — for any captain,
 * whether she is tied up in this yard or under way on the other side of the sea.
 */
els.missionActive?.addEventListener("click", (event) => {
  const button = event.target.closest("[data-cancel-mission]");
  if (!button) return;
  const captainId = button.dataset.cancelMission;
  const missions = readMissions();
  const mission = missions[captainId] ?? null;
  if (!mission) {
    if (els.missionActiveNotice) els.missionActiveNotice.textContent = t("market.mission.noMission");
    return;
  }
  const { gold: returned } = missionKindOf(mission) === "fishing" ? cancelFishingMission(mission) : cancelMission(mission);
  state.gold = normaliseGold(state.gold + returned);
  delete missions[captainId];
  writeMissions(missions);
  savePurse();
  if (els.missionActiveNotice) {
    els.missionActiveNotice.textContent = missionKindOf(mission) === "fishing"
      ? t("market.mission.fishingCancelled", { name: captainNameOf(captainId) })
      : t("market.mission.cancelled", { gold: gold(returned) });
  }
  renderMissionActive();
  renderMission();
  render();
});

/* ------------------------------------------------- holding the buy button (S138) */

/**
 * Holding the buy button keeps buying (S138): the press buys one unit, and while the
 * button stays down the purchase repeats ten at a time until the purse, the hold or the
 * yard's stock stops it. One click stays one unit, because that is what the button has
 * always done and what the player expects from a single press.
 *
 * The repeat runs on a timer, not on every frame: the market board is redrawn after each
 * purchase, so the held element disappears and the pointer's target changes under us. The
 * timer holds the commodity id, which is what actually has to survive.
 */
const HOLD_REPEAT_MS = 120;
let holdTimer = null;
let holdCommodityId = null;
let holdRepeats = 0;

function stopHolding() {
  if (holdTimer) clearInterval(holdTimer);
  holdTimer = null;
  holdCommodityId = null;
  holdRepeats = 0;
}

/** How many units the next repeat may buy, given what the yard and the purse allow now. */
function holdBatch(commodityId) {
  const ship = marketShip();
  const yard = screenShipyard();
  const quote = yard?.id === quotedYardId ? marketQuotes.get(commodityId) : null;
  if (!ship || !yard || !quote) return 0;
  const hold = shipHold(ship);
  return holdBuyTotal({
    unitPrice: quote.buy,
    gold: state.gold,
    room: (Number(ship.capacityKg) || 0) - (Number(hold.cargoKg) || 0),
    stock: quote.stock,
  });
}

function startHolding(commodityId) {
  stopHolding();
  holdCommodityId = commodityId;
  holdTimer = setInterval(() => {
    if (!holdCommodityId) return stopHolding();
    holdRepeats += 1;
    const units = holdBuyUnits(holdRepeats);
    const allowed = holdBatch(holdCommodityId);
    if (allowed <= 0 || units > allowed) {
      // Nothing more fits or nothing more is affordable: the hold ends on its own.
      stopHolding();
      return;
    }
    marketBuy(holdCommodityId, units);
  }, HOLD_REPEAT_MS);
}

for (const type of ["pointerup", "pointercancel", "pointerleave", "blur"]) {
  window.addEventListener(type, stopHolding);
}

els.marketBoard?.addEventListener("pointerdown", (event) => {
  const buy = event.target.closest("[data-buy]");
  if (!buy || buy.disabled) return;
  startHolding(buy.dataset.buy);
});

// The automatic-fire switch moved to the settings screen (S88), where every other
// design number lives. Nothing on this screen owns it any more.

/**
 * Put to sea from the shipyard: the one way out of the yard to the water.
 *
 * The button and the Escape key both call this, so they cannot drift apart. It keeps every
 * guard the button had: a visit does not sail (S133-C), and a yard in enemy hands closes the
 * repairs but not the sailing (S92), because from inside the shipyard there was no other way
 * out and blocking it locked the whole save.
 */
/**
 * Whether the captain is already under way (S163-F).
 *
 * She has no yard, and the sea save still holds her position. Going back to the water is
 * then not "sail from this yard": it is returning to the voyage she was on, untouched.
 */
function captainIsUnderWay() {
  return captainYard() === null;
}

function sailOut() {
  // The captain who sails is the one the player picked on this yard (S183-C). When she is
  // moored here she sails from here, even while the fleet's own captain is under way.
  const sailingId = sailingCaptainId();
  const sailing = fleet.ships.find((ship) => ship.id === sailingId) ?? null;
  const sailsFromHere = Boolean(sailing) && (sailing.yardId ?? null) === (screenShipyard()?.id ?? null);
  // Under way, Escape is simply the way back to the sea (S163-F): the player entered a
  // shipyard to look at it, and leaving must not be refused just because every yard is a
  // visit to a captain who is sailing. Nothing is departed and nothing is moved.
  if (!sailsFromHere && captainIsUnderWay()) {
    window.location.href = "./sea.html";
    return true;
  }
  // S192-C: a yard sails the commander moored at her, whatever yard she is and whoever the
  // fleet's own captain is. The player asked for it in those words (verbatim): "podran zarpar
  // los barcos que esten estacionados en ese astillero". What is still refused is a yard with
  // nobody moored at it: there is no commander there to take to sea.
  if (!sailsFromHere) {
    els.purchaseNotice.classList.add("is-error");
    els.purchaseNotice.textContent = t("fleet.yardEmpty");
    return false;
  }
  const fort = readFortSave()?.fort;
  const heldByEnemy = Boolean(fort && (fort.status === "surrendered" || fort.status === "sunk"));
  if (heldByEnemy) {
    // Sailing is allowed; the notice is a warning, not a refusal (S91: it reads as an error).
    els.purchaseNotice.classList.add("is-error");
    els.purchaseNotice.textContent = t("shipyard.fort.closed");
  } else {
    els.purchaseNotice.classList.remove("is-error");
    els.purchaseNotice.textContent = "";
  }
  // The captain of the yard on screen is the one who sails (S183-C): the player picked her
  // hull, so the departure is her command's business. Without a pick of this yard the fleet's
  // own captain sails, which is the rule S182 wrote.
  const departed = departYard(fleet, screenShipyard()?.id, sailingCaptainId());
  fleet = departed.fleet ?? departed;
  // S331/S426: the sea's own record has to learn who is steering, or the boot puts the old captain
  // back. The helm rides in the SAME operation as the sheet (T2b): one intent, no window between
  // the departure and the record that names her at the helm.
  saveFleet({ helm: departed.departure?.captainId });
  saveConfig();
  window.location.href = "./sea.html";
  return true;
}

/**
 * The commander the set-sail button sails (S183-C, S192-C).
 *
 * The hull the player picked, when she commands a squadron moored at the yard on screen;
 * otherwise the yard's own commander, and otherwise the fleet's. The model refuses a hull that
 * is not a commander of that yard, so this only has to answer who the player means: the
 * selection when it is a commander of this yard, else whoever commands here.
 *
 * S192-D: a yard can hold more than one commander, and each one is hers to sail. The pick is
 * what tells them apart; without a pick the fleet's own commander sails when she is moored
 * here, and otherwise the first of this yard's, which is the only order the fleet has.
 *
 * S432: and a VISIT sails nobody. The rule is the model's (`yardSailingCaptain`), because the
 * screen was answering "the first commander moored here" even when the fleet's captain was under
 * way and the yard was only being looked at. That turned Escape into a departure: the hull bought
 * at the visited yard was put to sea and took the helm, so the captain who was really sailing
 * appeared at that yard's anchor, which is exactly what S163-F forbids.
 */
function sailingCaptainId() {
  return yardSailingCaptain(fleet, screenShipyard()?.id ?? null, {
    underWay: captainIsUnderWay(),
    // S432: the pick is the player choosing a hull to SAIL, which is a click on her row in the
    // fleet room. `refitId` is also what the market board and the boot fill in so the rig panel
    // has a hull to show, and reading those as a sail order is what turned a visit into a
    // departure: the player opened the market of a yard she was only visiting, the board picked
    // the hull tied up there, and Escape sailed her.
    pickedId: activeScreen === "flota" ? refitId : null,
  });
}

/**
 * Whether the yard can put to sea right now: the same condition the button is enabled by.
 * Escape must not do what the button would refuse, so both read this one rule.
 */
function canSailOut() {
  const captain = captainShip(fleet);
  // With no fleet there is nobody to sail (S189). `captainYard` reads a missing captain as
  // "not moored", which made the empty fleet look like a captain already under way.
  if (!captain) return false;
  // Under way there is nothing to refuse: she goes back to the voyage she was on (S163-F).
  if (captainIsUnderWay()) return true;
  const local = localFleet();
  // S192-C: what the button needs is a commander of THIS yard to sail, not the fleet's captain
  // standing on this quay, and not this yard being the captain's own. The player asked for it
  // in those words (verbatim): "podran zarpar los barcos que esten estacionados en ese
  // astillero". A yard with nobody moored at her still has nothing to sail.
  const sailing = sailingCaptainId();
  return local.ships.some((ship) => ship.id === sailing);
}

els.setSailBtn.addEventListener("click", () => {
  sailOut();
});

/**
 * Go to the sea without setting sail (S207).
 *
 * The player asked for it (verbatim): "necesitamos un boton en el astillero para ir al mar sin
 * tener que zarpar". Setting sail is an ORDER: it departs the captain from the yard, spends her
 * `stationYardId` and leaves the squadron afloat. Looking at the water is not an order, so this
 * writes the sheet exactly as it is and opens the sea.
 *
 * Nothing here touches the fleet: no `departYard`, no `withShipYard`, no mooring. The only thing
 * it writes is the shared figures the sea reads on boot (`savePurse`), because the sea has always
 * been opened through it and a stale purse would show the player a different gold than the yard.
 *
 * The sea opens in watcher mode when nobody is afloat: `sea.js` decides that from the fleet it
 * reads, so this button does not have to know.
 */
els.goToSeaBtn?.addEventListener("click", () => {
  saveFleet();
  saveConfig();
  savePurse();
  window.location.href = "./sea.html";
});


/**
 * Escape in the shipyard (S157).
 *
 * The player asked for it in those words (verbatim): "si estas en el astillero y le das a la
 * tecla esc vuelves al mar". Escape is the way back to the sea, with the same guards the
 * Sail button has, so the key can never do what the button would refuse.
 *
 * It is also the key that dismisses whatever is open in front of the player, and that has to
 * win: the zoomed hull picture, the yard's rename field, and the two dialogs. Without this
 * order, Escape would sail the player out in the middle of closing a dialog.
 */
document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape") return;
  if (event.defaultPrevented) return;
  // A field being typed in owns the key: Escape there is the field's, not the screen's.
  const active = document.activeElement;
  if (active && (active.tagName === "INPUT" || active.tagName === "TEXTAREA" || active.tagName === "SELECT")) return;
  // A dialog on top is dismissed by Escape, and dismissing it is not sailing.
  if (els.eraseDialog?.open) return;
  if (els.dockDialog && !els.dockDialog.classList.contains("is-hidden")) return;
  // The zoomed picture is closed by its own handler, which runs before this one.
  if (els.shipFigure?.classList.contains("is-zoomed")) return;
  if (!canSailOut()) return;
  sailOut();
});

/* ---------------------------------------------------------------- fleet (S7) */

/** Load the owned ships, adopting the single-ship save written before fleets. */
function loadFleetState() {
  try {
    const legacy = JSON.parse(localStorage.getItem(SHIP_KEY) ?? "null");
    const legacyShip = legacy && Number.isFinite(legacy.speedKn) ? legacy : null;
    // S426: the sheet is read through its owner, which already answers `{ships: [], captainId: null}`
    // for a corrupt or missing save. The screen does not parse the shared keys itself.
    return readFleet(localStorage, legacyShip);
  } catch {
    return { ships: [], captainId: null };
  }
}

let fleet = loadFleetState();

/**
 * The shipyard's own state (S74), read from the sea save: her hull, her garrison and the
 * guns her victories have earned. The shipyard does not run the fight; it only reports it,
 * so there is one source of truth and it is the sea's.
 */
function readFortSave() {
  return readGame(localStorage);
}

/**
 * Patch the fort save in `barcos:game:v1` (S100). The sea save is the fort's only record,
 * so a repair or a purchase must land there, or the next voyage would wash it away.
 *
 * S426: the record has one owner now. The screen says WHAT to patch and the owner writes it.
 */
function writeFortSave(patch, recordPatch = {}) {
  applyIntent(localStorage, { kind: INTENT.fort, patch, recordPatch });
}

/**
 * The fort of the yard on screen, read from the map (S227).
 *
 * `null` when the save carries no map — the shipped mode, which uses `game.fort` — or when this
 * yard has none (the player's own starting port, which was never battered).
 */
function fortOfViewedYard() {
  const yard = screenShipyard();
  if (!yard) return null;
  const owners = readYardOwners();
  if (!owners) return null;
  const world = readWorldOfSave();
  const fort = world?.yards?.forts?.[yard.id] ?? null;
  return fort && typeof fort === "object" ? fort : null;
}

/**
 * Whether the yard on screen is in enemy hands (S230-B), read from her fort.
 *
 * The owner of the map is not the question. The player reported (verbatim): "si el astillero es
 * del enemigo, no deberia poder entrar en el hasta haberlo recuperado" — and the owner record
 * can disagree with the fort that is actually holding the yard, because a fort can strike in an
 * assault the map never saw. The fort is what the sea fights, so the fort is what closes the
 * door: a yard whose garrison is still hers is not a port, whatever the map says.
 */
function yardHeldByEnemy() {
  // The rule is the model's (S230-B), so the two screens cannot drift apart: the shipyard reads
  // the same record the sea writes, through the same function.
  const world = readWorldOfSave();
  return yardPortClosed(world?.yards, screenShipyard()?.id ?? null);
}

/** The world the sea save carries, parsed. Null when there is none. */
function readWorldOfSave() {
  let world = readFortSave()?.world;
  if (typeof world === "string") {
    try {
      world = JSON.parse(world);
    } catch {
      return null;
    }
  }
  return world && typeof world === "object" ? world : null;
}

function renderFort() {
  if (!els.fortState) return;
  const game = readFortSave();
  // S227: in the conquest mode the fort on screen is the one of THIS yard, and it lives in the
  // map. Reading `game.fort` — the single fort of S74 — found nothing for a conquered port, so
  // there was nothing to repair and no guns to buy: the player took a yard and could not put her
  // back in order.
  const fort = readViewedFort();
  const victories = Math.max(0, Math.floor(Number(game?.victories) || 0));
  const condition = fort?.condition ?? { hull: 100, crew: 100 };
  const status = fort?.status ?? "fighting";
  const taken = status === "surrendered" || status === "sunk";
  const bought = fortBoughtGuns(fort ?? {});

  els.fortState.textContent = taken ? t("shipyard.fort.taken") : t("shipyard.fort.ours");
  els.fortState.className = `fort-state${taken ? " is-taken" : ""}`;
  els.fortHull.style.width = `${Math.max(0, Math.min(100, Math.round(Number(condition.hull) || 0)))}%`;
  els.fortCrew.style.width = `${Math.max(0, Math.min(100, Math.round(Number(condition.crew) || 0)))}%`;
  const perSide = fortGunsPerSide({ victories, boughtGuns: bought });
  // S228-C: the yard's ordnance, read like a hull's. Same three figures and the same shape: what
  // each beam carries, the total, and the cap she is under. A conquered yard shows what the fight
  // left her, which is the point of S227.
  if (els.fortGunsBabor) els.fortGunsBabor.textContent = String(perSide);
  if (els.fortGunsEstribor) els.fortGunsEstribor.textContent = String(perSide);
  if (els.fortGunsTotal) els.fortGunsTotal.textContent = String(perSide * 2);
  const capPerSide = perSide + fortGunHeadroom(fort ?? {}, { victories });
  if (els.fortGunsBaborMax) els.fortGunsBaborMax.textContent = `/ ${capPerSide}`;
  if (els.fortGunsEstriborMax) els.fortGunsEstriborMax.textContent = `/ ${capPerSide}`;
  els.fortDetail.textContent = t("shipyard.fort.detail", {
    guns: perSide * 2,
    victories,
    needed: FORT.gunsPerVictories - (victories % FORT.gunsPerVictories),
  });

  // The yard's own room (S100): a taken yard sells nothing; a whole one offers nothing
  // to fix, and a capped battery offers nothing to buy. S192-B dropped the yard-presence
  // gate: the fort on screen is that yard's, so her own room answers for her.
  const quote = fortRepairQuote({ condition: { hull: condition.hull, crew: condition.crew }, status });
  const headroom = fortGunHeadroom(fort ?? {}, { victories });
  els.fortRepairBtn.disabled = taken || !quote.repairable || state.gold < quote.cost;
  els.fortGunBtn.disabled = taken || headroom <= 0 || state.gold < fortGunCost();
  els.fortGunBtn.textContent = headroom <= 0
    ? t("shipyard.fort.gunsCapped")
    : t("shipyard.fort.buyGunPlain", { gold: gold(fortGunCost()) });
  els.fortRepairBtn.textContent = quote.repairable
    ? t("shipyard.fort.repair", { gold: gold(priceWithPurse(quote.cost, state.gold)) })
    : t("shipyard.fort.repairPlain");
  // S242: the yard's garrison, one row per role, on every render. A taken yard sells nothing
  // and a capped role has nothing left to hire, so the rows answer that themselves.
  renderFortGarrison(fort, { taken });
  els.fortUpgradeNote.textContent = taken
    ? t("shipyard.fort.takenNote")
    : bought > 0
      ? t(bought === 1 ? "shipyard.fort.bought.one" : "shipyard.fort.bought.many", { count: bought })
      : "";
}

/**
 * The fort of the yard on screen, wherever her record lives (S242).
 *
 * The same route `renderFort` reads, so the panel and the purchase can never disagree about
 * which yard they are talking about: the map's fort when there is one, the single fort of the
 * shipped mode otherwise.
 */
function readViewedFort() {
  return fortOfViewedYard() ?? (readFortSave()?.fort ?? null);
}

/**
 * Write a patch into the fort the panel is showing (S242).
 *
 * This is the half that `syncActiveFort` exists for: in the conquest mode a yard's fort lives in
 * the map (`world.yards.forts[yardId]`), so a purchase written into `game.fort` would vanish with
 * the next voyage — the yard would read the old garrison again.
 *
 * S426: which of the two homes that fort has is a rule about the RECORD, not about the screen, so
 * it moved into the owner with the write. The screen only says which yard the panel is showing and
 * what changed; `withFort` is still the one rule for writing a yard's fort, and the module calls it.
 */
function writeViewedFort(patch) {
  applyIntent(localStorage, { kind: INTENT.viewedFort, yardId: screenShipyard()?.id ?? null, patch });
}

/**
 * The garrison list of the yard's own room (S242).
 *
 * The player asked for it in the shape of the Aparejo crew list (verbatim): "si tubiera un panel
 * como el de aparejos, pero para el astillero". So each row reads like a crew row — the role, what
 * the yard has, the cap she can be brought up to, the price per man — and adds the one thing the
 * shipyard's list does not need: a buy button, because this list is a shop.
 *
 * The rows are rebuilt only when a figure moves. The language, `taken` and the yard's own record
 * are part of that signature, so a purchase, a yard changing hands or a change of language
 * repaints the controls, while a quantity being typed in does not lose what the player wrote.
 */
let fortGarrisonSignature = null;

function renderFortGarrison(fort, { taken = false } = {}) {
  if (!els.fortGarrisonList) return;
  const garrison = fortGarrison(fort ?? {});
  if (els.fortGarrisonTotal) {
    els.fortGarrisonTotal.textContent = t("shipyard.fort.garrisonTotal", { count: fmtInt.format(garrison.total) });
  }
  const rows = FORT_GARRISON_ROLES.map((role) => {
    const room = fortCrewHeadroom(fort ?? {}, role);
    return {
      role,
      have: garrison[role],
      // The cap she can be brought up to: what she holds plus the room the model answers. At or
      // over the cap there is no room, and the figure reads as what she has, which is the truth.
      cap: garrison[role] + room,
      room,
      hire: Math.max(0, Math.floor(Number(crewRoleById(role)?.hireGold) || 0)),
    };
  });
  // The language is part of the signature: the rows are built from translated words, so a
  // language change has to rebuild them even when no figure moved (S13). The purse is not: no
  // row prints it, and a trade elsewhere must not wipe a quantity the player is typing.
  const signature = [translator.language, taken, fort ? 1 : 0, ...rows.map((row) => `${row.role}:${row.have}:${row.cap}:${row.hire}`)].join("|");
  if (signature === fortGarrisonSignature) return;
  fortGarrisonSignature = signature;

  els.fortGarrisonList.innerHTML = "";
  for (const row of rows) {
    const roleText = localisedCrewRole(row.role, t);
    const closed = taken || !fort || row.room <= 0;
    const node = document.createElement("div");
    node.className = "crew-row fort-garrison-row";
    node.innerHTML = `
      <div>
        <h4>${roleText.name}</h4>
        <p>${t("shipyard.fort.garrisonHave", { have: fmtInt.format(row.have), cap: fmtInt.format(row.cap) })}</p>
        <p>${t("shipyard.fort.garrisonHire", { hire: gold(row.hire) })}</p>
      </div>
      <div class="fort-garrison-buy">
        <label>
          <span>${t("shipyard.battery.qty")}</span>
          <input type="number" min="1" max="${Math.max(1, row.room)}" step="1" value="1" data-role="${row.role}" />
        </label>
        <button class="btn fort-hire-btn" type="button" data-role="${row.role}">${
          row.room <= 0 ? t("shipyard.fort.garrisonCapped") : t("shipyard.fort.hire")
        }</button>
      </div>
    `;
    const input = node.querySelector("input");
    const button = node.querySelector("button");
    input.disabled = closed;
    button.disabled = closed;
    button.addEventListener("click", () => {
      // S242: the fort that is bought from is the fort that is written back. Read fresh here,
      // because the row may be older than the last save, and write it through `writeViewedFort`,
      // which knows whether that fort lives in the map.
      const current = readViewedFort();
      if (!current) return;
      const qty = Math.max(0, Math.floor(Number(input.value) || 0));
      const result = buyFortCrew(current, row.role, qty, state.gold);
      if (!result.applied) return;
      state.gold = result.gold;
      savePurse();
      writeViewedFort({ crew: { ...result.fort.crew }, initialCrew: result.fort.initialCrew });
      els.goldValue.textContent = gold(state.gold);
      lastNoticeKey = "shipyard.fort.crewBought";
      lastAddedName = null;
      els.purchaseNotice.textContent = t(lastNoticeKey, {
        role: localisedCrewRole(row.role, t).name,
        count: fmtInt.format(result.hired),
        gold: gold(result.cost),
      });
      renderFort();
    });
    els.fortGarrisonList.appendChild(node);
  }
}

/**
 * Write the topped-up racks back into the sea save (S121). The rearm is useless if only
 * the fleet sheet learns about it: the sea rebuilds every gun from `combat`, so that is
 * where the rounds have to land or the next voyage sails with empty racks again.
 */
function writeRackedRounds(shipId, live) {
  if (!live || !Array.isArray(live.pieces)) return;
  const record = readFortSave();
  if (!record?.combat) return;
  // S202: which slot of the save holds her is one rule, and it is not `fleet.captainId ===
  // shipId`. A captain the player took the helm of and left parked is under `squadrons`, so the
  // old answer looked her up as an escort, found nothing, and the rearm was lost.
  const patched = withCombatRecord(record.combat, shipId, { pieces: live.pieces }, seaCombatContext());
  // The first argument of `writeFortSave` is the FORT patch; a top-level field of the
  // sea save goes in the second one, or the racks would be written under `fort.combat`.
  writeFortSave({}, { combat: patched });
}

/**
 * The ids that decide which slot of the sea save belongs to a hull (S202).
 *
 * The fleet's own captain and the captain under the helm are two different questions, and the
 * save is keyed by the second. The helm is read from the sea save itself: the shipyard may be
 * open while another captain is the one afloat, and `fleet.captainId` cannot answer that.
 */
function seaCombatContext() {
  let activeId = null;
  try {
    const game = readFortSave();
    const saved = game?.world ? deserializeWorld(game.world) : null;
    activeId = typeof saved?.activeId === "string" ? saved.activeId : null;
  } catch {
    activeId = null;
  }
  return { captainId: fleet?.captainId ?? null, activeId, ships: fleet?.ships ?? [] };
}

/**
 * What the sea save says is left in one hull's racks (S121). The fleet sheet carries the
 * bought loadout, not the rounds: only the sea knows what a battle spent, so the quote
 * has to read it from there or the yard would always think the racks are full.
 *
 * A hull with nothing saved (never sailed, or a save written before this feature) comes
 * back null, which the quote reads as "nothing owed" — the safe direction, because it can
 * never charge for rounds that were never spent.
 */
function readLiveCombat(shipId) {
  const game = readFortSave();
  const combat = game?.combat;
  if (!combat) return null;
  const saved = combatRecordOf(combat, shipId, seaCombatContext());
  if (!saved || !Array.isArray(saved.pieces)) return null;
  return { pieces: saved.pieces };
}

function saveFleet({ helm = null } = {}) {
  // S426 (T2b): the sheet and the sea's position are ONE operation, and it belongs to the owner.
  // `saveFleet` used to compose the `barcos:fleet:v1` write and then call `syncSeaMooring`, which
  // patched `game.world.ship` — two `setItem`s for one player action. That logic now lives in
  // `records.js` as the `fleet` intent, so this screen asks for the write instead of composing it.
  applyIntent(localStorage, {
    kind: INTENT.fleet,
    fleet,
    yards: placedYards(),
    helm,
  });
}

/** Redraw the fleet strip: every owned hull, with the captain marked. */
function renderFleet() {
  const captain = captainShip(fleet);
  const local = localFleet();
  // S192-C: the hull that would sail is the commander of THIS yard (S183-C), not the fleet's
  // own captain, and a yard she is not moored at is no longer a reason to refuse it.
  const underWay = captainIsUnderWay();
  // S461: the button is dead until the player picks a captain of this yard.
  //
  // The player's decision (verbatim): "lo dejamos como esta, pero si no hay ninguna capitana
  // seleccionada el boton zarpar esta desactivado". Without it, "Zarpar" with nothing picked sailed
  // nobody and took the player to the water with the captain who was already sailing — a hull with
  // nothing to do with the yard she had opened.
  //
  // Escape keeps its own rule (`canSailOut`): leaving a visit moves nobody, which is a different
  // question from pressing a button.
  // S467: the pick counts on the rooms where the player chooses a hull, not only in the fleet room.
  //
  // It used to be `activeScreen === "flota"` because S432 found the MARKET selecting a hull on its
  // own (`ensureMarketSelection`) and that selection sailing her on Escape. The market is the one
  // room that picks without the player asking, so it is the one room that must not count: everywhere
  // else the highlight is the player's own click. Without this, buying a hull left a captain
  // highlighted and the sail button dead, which is half of what S467 asks for.
  const pickedHere = activeScreen === "mercado" ? null : selectedCaptainId;
  els.setSailBtn.disabled = !canSailOutOf(fleet, screenShipyard()?.id ?? null, { pickedId: pickedHere });
  // S467: published for the browser smoke, the way the zoom and the steering flag already are. A
  // "selected" row is a CSS class the shop also uses, so the honest probe is the captain the button
  // would sail. Read-only; nothing in the game reads it back.
  window.__sailingCaptain = pickedHere;
  els.setSailBtn.title = "";
  renderFort();
  // Country remains locked by the whole fleet, not just this yard.
  renderCountry();
  els.fleetCount.textContent = isEmptyFleet(local)
    ? t("fleet.count.none")
    : t(local.ships.length === 1 ? "fleet.count.one" : "fleet.count.many", {
        count: local.ships.length,
      });

  if (isEmptyFleet(local)) {
    // The fleet exists but nothing is moored at this yard: say so, instead of the first-ship hint.
    const message = fleet.ships.length > 0 ? t("fleet.yardEmpty") : t("fleet.empty");
    els.fleetList.innerHTML = `<li class="fleet-empty">${message}</li>`;
    renderFleetDetail();
    return;
  }

  // More than one captain in this yard groups the list by command (S155-H); a single one
  // keeps the flat list the room always had (S155-I).
  if (squadrons(local).length > 1) {
    renderFleetByCaptain(local);
    renderFleetDetail();
    return;
  }

  els.fleetList.innerHTML = local.ships
    .map((ship) => fleetRow(ship, captain))
    .join("");

  renderFleetDetail();
}

/**
 * One hull's row in the fleet list (S108), with her sailing check, her name and her actions.
 *
 * It is a function of its own because the list is now drawn twice: flat when one captain
 * holds the whole yard, and grouped by captain when there is more than one (S155-H).
 */
function fleetRow(ship, captain, otherCaptains = []) {
  // A hull that commands herself is a capitana of her own command, whether or not she is the
  // hull the player sails (S183-B). The tag and the promote button used to key off
  // `fleet.captainId` alone, so the captain of the yard on screen read as a plain hull and was
  // offered a promotion she already had.
  const commands = ship.id === ship.commandId || (ship.commandId == null && ship.id === captain?.id);
  const isCaptain = commands;
  // The captain always sails; every other hull sails if its check is on (S35).
  const sails = isCaptain || ship.sails !== false;
  // A hull can be handed to another captain of this same yard (S155-B/H): only one that is
  // here, and never herself. With nobody to hand her to, there is no control at all.
  // S178: only the captains this hull can really be handed to. The model refuses a move
  // across the sea, and offering it left the player with a select that reset itself and no
  // explanation — which is what she reported as "no funciona".
  const targets = handoverTargets(localFleet(), ship.id, ship.yardId ?? null);
  // Handing a hull over is a drag (S187): the player picks the row up and drops it on the
  // captain she wants it to answer to. The old select is gone, so the row carries the ids the
  // drop needs and nothing else: `draggable` only when there is somewhere to hand her to.
  // S210: a captain can be dragged too. Dropping her on another captain demotes her and brings
  // her squadron over; the model still decides whether the move is legal.
  const canMove = targets.length > 0;
  const drop = canMove
    ? ` draggable="true" data-handover="${escapeHtml(ship.id)}" title="${escapeHtml(t("fleet.move", { name: ship.name }))}"`
    : "";
  return `
        <li class="fleet-item${isCaptain ? " is-captain" : ""}${sails ? " is-sailing" : ""}${ship.id === refitId ? " is-refitting" : ""}${canMove ? " is-movable" : ""}" data-ship-id="${escapeHtml(ship.id)}"${drop}>
          <input class="fleet-check" type="checkbox" data-sail="${escapeHtml(ship.id)}"
            ${sails ? "checked" : ""} ${isCaptain ? "disabled" : ""}
            aria-label="${escapeHtml(t("fleet.sails", { name: ship.name }))}"
            title="${escapeHtml(isCaptain ? t("fleet.sailsCaptain") : t("fleet.sails", { name: ship.name }))}" />
          <button class="fleet-ship" type="button" data-refit="${escapeHtml(ship.id)}" title="${t("shipyard.refit.select")}">
            <span class="fleet-name">${escapeHtml(ship.name)}</span>
          </button>
          ${isCaptain ? `<span class="fleet-tag" title="${t("fleet.isCaptain")}">${t("fleet.captain")}</span>` : `<button class="fleet-captain-button" type="button" data-captain="${escapeHtml(ship.id)}" title="${t("fleet.promote")}" aria-label="${t("fleet.promote")}">★</button>`}
        </li>`;
}

/**
 * The fleet of a yard that holds more than one captain, grouped by command (S155-H).
 *
 * The player asked for it in those words (verbatim): "un panel de \"tu flota\" por capitana,
 * puedes mover los barcos entre los paneles". Each captain gets her own block and her own
 * hulls; a hull that is not her own can be handed to another captain of this same yard, and
 * only to one of them, because a hull does not cross the sea by herself (S155-B).
 *
 * With a single captain the room keeps the flat list it always had (S155-I).
 */
function renderFleetByCaptain(local) {
  const blocks = squadrons(local);
  // The captains of this yard, which is the only place a hull can be handed over to.
  const here = blocks.map((squadron) => squadron.captain).filter(Boolean);
  // The fleet's own captain is who the player sails, and that is not the same thing as the
  // captain of a squadron (S155-A): a yard can hold several captains, and any of them can be
  // the one the player takes to sea. The rows read `captain` as "the fleet's captain", so
  // every other captain keeps the control that makes her the fleet's.
  const leading = captainShip(fleet);
  els.fleetList.innerHTML = blocks
    .map((squadron) => {
      const own = new Set(squadron.ships.map((ship) => ship.id));
      const rows = local.ships
        .filter((ship) => own.has(ship.id))
        .map((ship) => fleetRow(ship, leading, here))
        .join("");
      return `
        <li class="fleet-captain-block" data-captain-block="${escapeHtml(squadron.captain.id)}" data-drop-captain="${escapeHtml(squadron.captain.id)}">
          <div class="fleet-captain-head">
            <span class="fleet-captain-mark">⚓</span>
            <span class="fleet-captain-name">${escapeHtml(squadron.captain.name)}</span>
            <span class="fleet-captain-count">${t("fleet.captain.hulls", { count: squadron.ships.length })}</span>
          </div>
          <ul class="fleet-captain-hulls">${rows}</ul>
        </li>`;
    })
    .join("");
}

/**
 * The selected hull's panel (S108): her condition bars and the repair and sell actions
 * that used to sit on every row. They live here once, so the list reads as a list and
 * the actions belong to whoever is selected — which is also who the refit editor holds.
 */
function renderFleetDetail() {
  const local = localFleet();
  const ship = local.ships.find((entry) => entry.id === refitId) ?? null;
  if (!els.fleetDetail) return;
  const hasFleet = !isEmptyFleet(local);
  els.fleetDetail.hidden = !ship;
  els.fleetEmptyHint.hidden = !hasFleet || Boolean(ship);
  if (!ship) return;

  els.fleetDetailName.textContent = ship.name ?? "";
  els.fleetDetailHull.textContent = ship.hullName ?? "";
  renderFleetHold(ship);

  // The same segments the sea paints (S21), in the dock's order, with the dock's words.
  const condition = conditionOf(ship);
  els.fleetBars.textContent = "";
  for (const segment of ["hull", "rigging", "crew", "morale"]) {
    const value = Math.max(0, Math.min(100, Math.round(Number(condition[segment]) || 0)));
    const row = document.createElement("div");
    row.className = `fleet-bar-row is-${segment}`;
    const label = document.createElement("span");
    label.textContent = t(DOCK_SEGMENT_KEY[segment]);
    const track = document.createElement("div");
    track.className = "fleet-bar-track";
    const fill = document.createElement("div");
    fill.className = `fleet-bar-fill is-${segment}`;
    fill.style.width = `${value}%`;
    track.append(fill);
    const pct = document.createElement("span");
    pct.className = "fleet-bar-pct";
    pct.textContent = `${value}%`;
    row.append(label, track, pct);
    els.fleetBars.append(row);
  }

  // Repair and sell, priced and gated exactly as they were on the row. S192-B: the hull on
  // show is moored at this yard, so the yard serves her whoever owns her.
  const cost = repairCost(ship);
  // S174: the button also makes her seaworthy — the minimum crew, 25 days of provisions and
  // the ballast she needs to stop floating high. It is one service with one price, so the
  // player sees the whole bill before paying it.
  const seaworthy = seaworthyPlan(ship);
  const total = cost + seaworthy.cost;
  els.fleetRepairBtn.disabled = !(total > 0);
  els.fleetRepairBtn.textContent = total > 0
    ? t("fleet.repair", { gold: gold(priceWithPurse(total, state.gold)) })
    : t("fleet.repairNone");
  els.fleetRepairBtn.title = total > 0
    ? t("fleet.repairTitle", { name: ship.name, gold: gold(priceWithPurse(total, state.gold)) })
    : t("fleet.repairSound", { name: ship.name });

  // S121: what the yard charges to put the rounds back. A hull in port has no live racks
  // to measure, so the button reads her loadout and offers nothing to top up until the
  // sea save says how much she actually spent.
  const liveCombat = readLiveCombat(ship.id);
  const rearm = rearmQuote(ship, liveCombat);
  if (els.fleetRearmBtn) {
    els.fleetRearmBtn.hidden = !rearm.rearmable;
    els.fleetRearmBtn.disabled = !rearm.rearmable || state.gold < rearm.cost;
    els.fleetRearmBtn.textContent = rearm.rearmable
      ? t("fleet.rearm", { gold: gold(priceWithPurse(rearm.cost, state.gold)), rounds: fmtInt.format(rearm.rounds) })
      : "";
    els.fleetRearmBtn.title = rearm.rearmable
      ? t("fleet.rearmTitle", { name: ship.name, rounds: fmtInt.format(rearm.rounds) })
      : "";
  }

  const canSell = canSellShip(fleet, ship.id) &&
    (ship.id !== fleet.captainId || local.ships.some((entry) => entry.id !== ship.id));
  els.fleetSellBtn.disabled = !canSell;
  els.fleetSellBtn.textContent = t("shipyard.sell", { gold: gold(salePrice(ship)) });
  els.fleetSellBtn.title = canSell
    ? t("shipyard.sellTitle", { name: ship.name, gold: gold(salePrice(ship)) })
    : t("shipyard.sellLast");
}

/**
 * What the selected hull is carrying (S124). The market loads her hold and the sea saves
 * it, but the fleet panel used to show her condition and nothing else: a player who bought
 * a cargo could not see it anywhere without sailing back to a yard.
 *
 * The manifest is the merchandise, and `cargoKg` is that plus whatever loose cargo the
 * builder loaded. The two are shown apart, because only the manifest can be sold and only
 * the loose part explains a hold that reads heavier than her manifest.
 */
function renderFleetHold(ship) {
  if (!els.fleetHold) return;
  const hold = shipHold(ship);
  const capacity = Math.max(0, Number(ship.capacityKg) || 0);
  // A hull with no hold at all (nothing aboard, no room recorded) says nothing: an empty
  // line on every hull would be noise, and this panel is a summary, not a manifest book.
  if (capacity === 0 && hold.cargoKg === 0) {
    els.fleetHold.hidden = true;
    els.fleetHold.textContent = "";
    return;
  }
  els.fleetHold.hidden = false;
  els.fleetHold.textContent = "";

  const full = capacity > 0 && hold.cargoKg >= capacity;
  const sum = document.createElement("div");
  sum.className = `fleet-hold-line is-sum${full ? " is-full" : ""}`;
  const used = document.createElement("span");
  used.className = "fleet-hold-used";
  used.textContent = hold.cargoKg > 0
    ? t("fleet.hold", { used: fmtInt.format(hold.cargoKg), capacity: fmtInt.format(capacity) })
    : t("fleet.holdEmpty");
  const tag = document.createElement("span");
  tag.textContent = full ? t("fleet.holdFull") : `${fmtInt.format(Math.max(0, capacity - hold.cargoKg))} kg`;
  sum.append(used, tag);
  els.fleetHold.append(sum);

  for (const entry of hold.manifest) {
    if (!entry.units) continue;
    const row = document.createElement("div");
    row.className = "fleet-hold-line";
    const name = document.createElement("span");
    name.textContent = t("fleet.holdRow", {
      units: fmtInt.format(entry.units),
      name: t(commodityNameKey(entry.commodityId)),
      kg: fmtInt.format(entry.kg),
    });
    row.append(name);
    els.fleetHold.append(row);
  }

  // Loose cargo is the builder's hand-typed weight: it is not merchandise and cannot be
  // sold, but it still weighs and it is why a hold can read heavier than her manifest.
  const loose = Math.max(0, hold.cargoKg - hold.manifest.reduce((total, entry) => total + entry.kg, 0));
  if (loose > 0) {
    const row = document.createElement("div");
    row.className = "fleet-hold-line";
    const name = document.createElement("span");
    name.textContent = `${t("fleet.holdGeneric")} · ${fmtInt.format(loose)} kg`;
    row.append(name);
    els.fleetHold.append(row);
  }
}

/** Select an owned ship and copy her bought configuration into the refit editor. */
function selectRefitShip(ship, { openRoom = true } = {}) {
  if (!localFleet().ships.some((entry) => entry.id === ship?.id)) return;
  const config = configFromShip(ship);
  refitId = ship.id;
  for (const key of ["hullId", "batteries", "crew", "days", "cargoKg", "ballastKg", "equipmentKg", "reserveKg"]) {
    state[key] = config[key];
  }
  state.shipName = config.name ?? "";
  els.shipName.value = state.shipName;
  // The refit editor is the Flota tab's business (S98, S105): the ship+rig panels move
  // into the fleet room, which now reads like the old build screen in refit mode.
  // The boot picks the captain only to fill the editor, so it must not choose the room
  // the player lands in (S109).
  if (openRoom) {
    showScreen("flota");
  } else {
    // The room is not changing, but the selection is: the fleet room's panels follow it
    // (S165), so they have to be re-laid out even when the player stays where she is.
    layoutBuilderPanels(activeScreen);
  }
}

els.fleetList.addEventListener("click", (event) => {
  const promote = event.target.closest("[data-captain]");
  if (promote) {
    if (!localFleet().ships.some((entry) => entry.id === promote.dataset.captain)) return;
    const previousCaptainId = fleet.captainId;
    fleet = setCaptain(fleet, promote.dataset.captain);
    const previous = fleet.ships.find((entry) => entry.id === previousCaptainId);
    if (previous?.sails === false && previous.yardId === null) {
      fleet = withShipYard(fleet, previous.id, screenShipyard()?.id);
    }
    saveFleet();
    // S331: promoting her with the ★ makes her the captain the sea must find at the helm, and it
    // rides in the SAME write as the purse (S426): one `setItem`, no window between the two.
    savePurse(null, false, { promoteFrom: previousCaptainId, promoteTo: fleet.captainId, helm: fleet.captainId });
    renderFleet();
    return;
  }
  // Any click on a row selects that hull (S108): her bars and her actions live in the
  // panel below the list, so picking her is what fills it. The row's own button is the
  // refit editor's door as it always was.
  const select = event.target.closest("[data-refit]");
  const ship = localFleet().ships.find((entry) => entry.id === select?.dataset.refit);
  if (!ship) return;
  // S467: clicking a row is the player CHOOSING a hull, and choosing is also how she picks the
  // captain to sail. `selectedCaptainId` and `refitId` are separate variables now (the second one
  // turns the shop into "Save refit"), so the click has to set both or the sail button never wakes.
  selectedCaptainId = ship.id;
  selectRefitShip(ship);
  renderFleet();
  render();
});

/* ---------------------------------------------------------------- fleet actions (S108) */

// Repairing is the player's decision, one hull at a time (S86): the sea no longer repairs
// on arrival, so this button is where a damaged hull is put right. It acts on the hull
// the fleet list has selected.
els.fleetRearmBtn?.addEventListener("click", () => {
  const target = localFleet().ships.find((entry) => entry.id === refitId);
  if (!target) return;
  const live = readLiveCombat(target.id);
  let spent = 0;
  let done = false;

  // S211: the same button does both services, exactly as repair does (S174). The player asked
  // for it (verbatim): "cuando das al boton rearmar, tambien añede los artilleros que falten".
  // A battery with no men to serve it is the same silent ship for another reason, so the yard
  // sells the powder and the gunners together. The rounds come first: a hull with empty racks
  // is the one that cannot speak at all, and the men are bought whole with what is left.
  const result = rearmShip(target, live, state.gold);
  if (result) {
    fleet = { ...fleet, ships: fleet.ships.map((entry) => (entry.id === target.id ? result.ship : entry)) };
    state.gold = result.gold;
    spent += result.quote.cost;
    done = true;
  }

  const hull = fleet.ships.find((entry) => entry.id === target.id) ?? null;
  const gunners = hull ? gunnerPlan(hull) : null;
  if (hull && gunners && gunners.count > 0 && state.gold >= gunners.cost) {
    const manned = applyGunners(hull, gunners);
    fleet = { ...fleet, ships: fleet.ships.map((entry) => (entry.id === hull.id ? manned : entry)) };
    state.gold -= gunners.cost;
    spent += gunners.cost;
    done = true;
  }

  if (!done) {
    els.purchaseNotice.textContent = t("fleet.rearmNone");
    return;
  }
  saveFleet();
  // The gunners hired are aboard, so the sea save's crew follows the sheet (S23).
  const after = fleet.ships.find((entry) => entry.id === target.id) ?? null;
  if (after) savePurse(after, target.id === captainShip(fleet)?.id, { refit: true });
  // The rounds live in the sea save's racks, so the rearm is written there too (S121). It goes
  // AFTER the refit save above: that save drops a hull's saved guns on purpose (S50), so writing
  // the racks first would let the rearm erase the very rounds it just sold.
  writeRackedRounds(target.id, result?.live);
  writeFortSave({}, { gold: state.gold });
  els.goldValue.textContent = gold(state.gold);
  const hired = gunners?.count ?? 0;
  els.purchaseNotice.textContent = hired > 0
    ? t("fleet.rearmedCrew", {
      name: target.name,
      rounds: fmtInt.format(result?.quote.rounds ?? 0),
      count: fmtInt.format(hired),
      gold: gold(spent),
    })
    : t("fleet.rearmed", {
      name: target.name,
      rounds: fmtInt.format(result?.quote.rounds ?? 0),
      gold: gold(spent),
    });
  renderFleet();
  render();
});

els.fleetRepairBtn.addEventListener("click", () => {
  const target = localFleet().ships.find((entry) => entry.id === refitId);
  if (!target) return;
  const captain = captainShip(fleet);
  let spent = 0;
  let done = false;

  // S174: the same button does both services. The hull is put right first, because a hull
  // at the bottom takes no crew aboard; then what she is missing to be seaworthy is bought
  // with what the purse has left. A short purse still buys a part of the repair, exactly as
  // it always did, and the men and stores are only bought whole.
  const repaired = repairFleetShip(fleet, target.id, state.gold, { allowCaptain: true });
  if (repaired.repaired) {
    fleet = repaired.fleet;
    state.gold = repaired.gold;
    spent += repaired.spent ?? 0;
    done = true;
  }

  const hull = fleet.ships.find((ship) => ship.id === target.id) ?? null;
  const plan = hull ? seaworthyPlan(hull) : null;
  if (hull && plan && plan.cost > 0 && state.gold >= plan.cost) {
    const ready = applySeaworthy(hull, plan);
    fleet = { ...fleet, ships: fleet.ships.map((ship) => (ship.id === hull.id ? ready : ship)) };
    state.gold -= plan.cost;
    spent += plan.cost;
    done = true;
  }

  if (!done) return;
  saveFleet();
  const after = fleet.ships.find((ship) => ship.id === target.id) ?? null;
  savePurse(after, target.id === captain?.id);
  els.goldValue.textContent = gold(state.gold);
  lastNoticeKey = "fleet.repaired";
  lastAddedName = after?.name ?? null;
  els.purchaseNotice.textContent = t("fleet.repaired", {
    name: after?.name ?? "",
    gold: gold(spent),
  });
  dockSignature = null;
  // The avisos are read from the refit editor, which still held her pre-repair loadout:
  // copy the repaired ship back into it, so the chips and the autosave see what she is now.
  if (after && refitId === after.id) selectRefitShip(after, { openRoom: false });
  renderFleet();
  render();
});

// Selling pays a share of the hull's value and takes her out of the fleet (S62). The last
// hull is refused by the model, and the button is already disabled in that case.
els.fleetSellBtn.addEventListener("click", () => {
  const local = localFleet();
  const target = local.ships.find((entry) => entry.id === refitId);
  if (!target) return;
  const successor = local.ships.find((entry) => entry.id !== target.id);
  if (target.id === fleet.captainId && !successor) return;
  const result = sellShip(fleet, target.id, state.gold);
  if (!result) return;
  fleet = target.id === fleet.captainId ? setCaptain(result.fleet, successor.id) : result.fleet;
  state.gold = result.gold;
  // A hull being refitted cannot be sold under the player's feet.
  if (refitId && !fleet.ships.some((entry) => entry.id === refitId)) refitId = null;
  saveFleet();
  savePurse();
  els.goldValue.textContent = gold(state.gold);
  lastNoticeKey = null;
  els.purchaseNotice.textContent = t("shipyard.sold", { name: result.ship.name, gold: gold(result.price) });
  renderFleet();
  render();
});

els.newShipBtn.addEventListener("click", () => {
  refitId = null;
  // Dropping the selection takes the fleet room's panels with it (S165).
  layoutBuilderPanels(activeScreen);
  renderFleet();
  render();
});

/* ---------------------------------------------------------------- the yard's room (S100) */

// Repairing the fort charges her quote against the purse and writes both back to the
// sea save, her only record.
els.fortRepairBtn.addEventListener("click", () => {
  // S334: the fort this button repairs is the one the PANEL is showing, read and written through the
  // same route as `renderFort` — `readViewedFort`/`writeViewedFort`.
  //
  // It used to read `record.fort`, the single fort of the shipped mode. In the conquest mode a
  // yard's fort lives in the map (`world.yards.forts[yardId]`), so `record.fort` was null, the guard
  // below returned, and the repair did NOTHING — silently: the bars stayed where they were, no gold
  // was taken, and the player reported exactly that (verbatim): "las barras no funcionan ni se
  // actualiza".
  const fort = readViewedFort();
  if (!fort || typeof fort !== "object") return;
  const result = fortRepair({ ...fort }, state.gold);
  if (!result.applied) return;
  state.gold = result.gold;
  savePurse();
  writeViewedFort({ condition: { ...result.fort.condition } });
  els.goldValue.textContent = gold(state.gold);
  lastNoticeKey = "shipyard.fort.repaired";
  lastAddedName = null;
  els.purchaseNotice.textContent = t(lastNoticeKey, { gold: gold(result.cost) });
  renderFort();
});

// One purchase arms both sides (S100): the count rides with the fort save, and the sea
// rebuilds her battery from it on the next boot.
els.fortGunBtn.addEventListener("click", () => {
  // S334: the same route as Reparar and `renderFort`. Reading `record.fort` found nothing in the
  // conquest mode — where the yard's fort lives in the map — so buying a gun there did nothing.
  const fort = readViewedFort() ?? {};
  const result = buyFortGun({ ...fort }, state.gold);
  if (!result.applied) return;
  state.gold = result.gold;
  savePurse();
  // S335: the whole battery patch travels, not only the count: `buyFortGun` also mans the new gun,
  // and writing only `boughtGuns` left the men behind — the yard bought a cannon nobody served.
  writeViewedFort({
    boughtGuns: result.fort.boughtGuns,
    ...(result.fort.crew ? { crew: { ...result.fort.crew } } : {}),
    ...(Number.isFinite(Number(result.fort.initialCrew)) ? { initialCrew: result.fort.initialCrew } : {}),
  });
  els.goldValue.textContent = gold(state.gold);
  lastNoticeKey = "shipyard.fort.gunBought";
  lastAddedName = null;
  els.purchaseNotice.textContent = t(lastNoticeKey, { gold: gold(result.cost) });
  renderFort();
});

/**
 * Mark a hull to sail with the captain (S35). The choice lives on the fleet entry, so
 * it is saved with the fleet: a new ship is born marked, and a save written before the
 * checks existed sails with everything, which is what it used to do.
 */
els.fleetList.addEventListener("change", (event) => {
  const check = event.target.closest("[data-sail]");
  if (!check) return;
  const shipId = check.dataset.sail;
  if (!localFleet().ships.some((entry) => entry.id === shipId)) return;
  const captain = captainShip(fleet);
  if (shipId === captain?.id) {
    // The captain cannot stay ashore: she is the ship the player sails.
    check.checked = true;
    return;
  }
  fleet = withShipSailing(fleet, shipId, check.checked);
  if (!check.checked) fleet = withShipYard(fleet, shipId, screenShipyard()?.id);
  saveFleet();
  renderFleet();
});

/* ---------------------------------------------------------------- handover by drag (S187) */

/**
 * Handing a hull to another captain, with the mouse (S187). The player asked (verbatim):
 * "vamos a hacer que la funcionalidad la podamos hacer con el raton, cogiendo un barco (con
 * el boton presionado) y pasandolo al panel de la otra capitana elimina el boton 'pasar a'".
 *
 * A row is picked up and dropped on another captain's block. The model still decides:
 * `withShipCommand` refuses a move between hulls that are not in the same yard, and here the
 * refusal is silent on purpose — the row simply goes back where it was, because the drag
 * never promised anything the fleet could not do (`handoverTargets` only made it draggable
 * when there was somewhere to go).
 */
let draggingShipId = null;

els.fleetList.addEventListener("dragstart", (event) => {
  const row = event.target.closest("[data-handover]");
  if (!row) return;
  draggingShipId = row.dataset.handover;
  row.classList.add("is-dragging");
  // Firefox refuses a drag with no data on it; the id is the data.
  event.dataTransfer?.setData("text/plain", draggingShipId);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
});

els.fleetList.addEventListener("dragend", () => {
  draggingShipId = null;
  for (const row of els.fleetList.querySelectorAll(".is-dragging, .is-drop-target")) {
    row.classList.remove("is-dragging", "is-drop-target");
  }
});

/* The block of the captain under the pointer is the target. Marking it as the drag moves is
   what tells the player where the hull would land. */
els.fleetList.addEventListener("dragover", (event) => {
  if (!draggingShipId) return;
  const block = event.target.closest("[data-drop-captain]");
  if (!block) return;
  // Only a captain that can actually receive her lights up: the model refuses the rest.
  const targets = handoverTargets(localFleet(), draggingShipId, localFleet().ships.find((s) => s.id === draggingShipId)?.yardId ?? null);
  if (!targets.some((captain) => captain.id === block.dataset.dropCaptain)) return;
  event.preventDefault();
  if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
  for (const other of els.fleetList.querySelectorAll(".is-drop-target")) {
    if (other !== block) other.classList.remove("is-drop-target");
  }
  block.classList.add("is-drop-target");
});

els.fleetList.addEventListener("drop", (event) => {
  const block = event.target.closest("[data-drop-captain]");
  if (!block || !draggingShipId) return;
  event.preventDefault();
  const shipId = draggingShipId;
  const captainId = block.dataset.dropCaptain;
  draggingShipId = null;
  const before = fleet;
  // S210: a captain is not transferred, she is DEMOTED — and her squadron goes with her, which
  // `withShipCommand` would never do. Two rules, one gesture: the model decides which one this
  // hull is by whether she commands herself.
  const dragged = (fleet?.ships ?? []).find((entry) => entry.id === shipId) ?? null;
  const isCaptain = Boolean(dragged) && dragged.commandId === dragged.id;
  fleet = isCaptain
    ? demoteCaptain(fleet, shipId, captainId)
    : withShipCommand(fleet, shipId, captainId);
  // The model refused it: nothing moves and the panel stays as it was.
  if (fleet === before) return;
  saveFleet();
  renderFleet();
});

/* ---------------------------------------------------------------- dock dialog (S25) */

/**
 * The shipyard asks the same question as the port (S25), with the shop's purse. The
 * captain is repaired through her fleet entry here because nobody sails in the
 * shipyard, and the sea save is patched too: `barcos:game:v1` keeps the condition
 * and crew of the last voyage, and the sea prefers it on boot (see `boot()`), so
 * leaving it behind would undo the repair the next time the player puts to sea.
 */
const DOCK_SEGMENT_KEY = {
  hull: "shipyard.dock.hull",
  rigging: "shipyard.dock.rigging",
  crew: "shipyard.dock.crew",
  morale: "shipyard.dock.morale",
};

function damageSummary(damaged) {
  if (damaged.length === 0) return t("shipyard.dock.sound");
  return damaged.map((segment) => t(DOCK_SEGMENT_KEY[segment])).join(", ");
}

/**
 * The purse the shipyard shows and the sea save that carries it, kept in step. A hull
 * repaired here is patched in the sea save too (S23): the sea prefers that save to the
 * fleet sheet on boot, so the captain's part and each escort's part both have to move,
 * or the repair is undone the next time the player puts to sea.
 *
 * S426: the record has ONE writer and it is `src/model/records.js`. This function no longer
 * composes a payload of its own: it says which figures moved, and the owner decides where in
 * `combat` each hull's slot lives. The routing it used to do by hand (S202-B, S232, S50,
 * S195-B, the promotion swap) lives in the module, intact and tested there.
 *
 * `helm` rides in the SAME write (S331): a promotion writes the purse and the sea's `activeId`
 * in one `setItem`, which is what lets `writeHelmAfloat` disappear.
 */
function savePurse(patchedShip = null, isCaptain = false, { refit = false, promoteFrom = null, promoteTo = null, helm = null } = {}) {
  applyIntent(localStorage, {
    kind: INTENT.purse,
    gold: state.gold,
    patchedShip,
    refit,
    promoteFrom,
    promoteTo,
    helm,
    // S432: the fleet travels with the intent so the owner can tell a helm that is sailing from one
    // that is tied up at a quay. Without it the rule has nothing to decide with, and a rule that
    // cannot decide is not enforced.
    fleet,
    context: seaCombatContext(),
  });
}

/** A refit picked from the fleet opens the builder inside the Flota tab (S98). */
document.addEventListener("click", (event) => {
  const select = event.target.closest("[data-refit]");
  if (!select || !event.target.closest("#fleet-list")) return;
  moveBuilder("flota");
  showScreen("flota");
});

let dockSignature = null;

/** One row per damaged hull, rebuilt only when what it shows changes. */
function renderDockList() {
  const container = els.dockList;
  if (!container) return;
  const ships = damagedShips(localFleet());
  const signature = ships
    .map((ship) => {
      const report = repairReport(ship);
      return [ship.id, ship.name, report.hull, report.rigging, report.crew, report.morale, report.crewAlive, report.cost].join(":");
    })
    .join("|") + `:${state.gold}`;
  if (signature === dockSignature) return;
  dockSignature = signature;
  container.textContent = "";

  for (const ship of ships) {
    const report = repairReport(ship);
    const row = document.createElement("div");
    row.className = "dock-ship";
    row.dataset.shipId = ship.id;

    const head = document.createElement("div");
    head.className = "dock-ship-head";
    const name = document.createElement("span");
    name.className = "dock-ship-name";
    name.textContent = ship.name ?? ship.hullId ?? ship.id;
    const hull = document.createElement("span");
    hull.className = "dock-ship-hull";
    hull.textContent = t("shipyard.dock.hullPct", { hull: gold(report.hull) });
    head.append(name, hull);

    const detail = document.createElement("div");
    detail.className = "dock-ship-detail";
    const rigging = document.createElement("span");
    rigging.textContent = t("shipyard.dock.riggingPct", { rigging: gold(report.rigging) });
    const crew = document.createElement("span");
    crew.textContent = t("shipyard.dock.crewMen", {
      alive: gold(report.crewAlive),
      bought: gold(report.crewBought),
      crew: gold(report.crew),
    });
    detail.append(rigging, crew);

    const needs = document.createElement("p");
    needs.className = "dock-ship-needs";
    needs.textContent = t("shipyard.dock.needs", { segments: damageSummary(report.damaged) });
    if (state.gold > 0 && state.gold < report.cost) {
      needs.textContent += ` · ${t("shipyard.dock.partial", {
        gold: gold(state.gold), percent: (100 * state.gold / report.cost).toFixed(1),
      })}`;
    }

    const button = document.createElement("button");
    button.type = "button";
    button.className = "dock-ship-button";
    button.dataset.shipId = ship.id;
    button.textContent = t("shipyard.dock.button", { gold: gold(priceWithPurse(report.cost, state.gold)) });
    button.disabled = state.gold <= 0 && report.cost > 0;
    button.classList.toggle("is-short", button.disabled);
    button.addEventListener("click", () => repairFromDock(ship.id));

    row.append(head, detail, needs, button);
    container.append(row);
  }
}

/** The missing gold for the cheapest damaged hull, or zero when the purse covers all. */
function dockShortfall() {
  const costs = damagedShips(localFleet()).map((ship) => repairCost(ship));
  if (costs.length === 0) return 0;
  return Math.max(0, Math.min(...costs) - state.gold);
}

function updateDockNote() {
  if (!els.dockNote) return;
  const missing = dockShortfall();
  els.dockNote.textContent = missing > 0 ? t("shipyard.dock.missing", { gold: gold(missing) }) : "";
  els.dockNote.classList.toggle("is-hidden", missing === 0);
}

function closeDockDialog() {
  if (!els.dockDialog) return;
  if (els.dockDialog.open) els.dockDialog.close();
  els.dockDialog.classList.add("is-hidden");
}

/** Ask on opening the screen when the fleet has something to repair (S25). */
function openDockDialog() {
  if (!els.dockDialog) return;
  if (damagedShips(localFleet()).length === 0) return;
  dockSignature = null;
  renderDockList();
  updateDockNote();
  els.dockDialog.classList.remove("is-hidden");
  // Opened non-modally on purpose: it asks, it does not trap. The port panel and
  // the S24 buttons behind it must keep taking clicks (S25: they coexist).
  if (typeof els.dockDialog.show === "function" && !els.dockDialog.open) {
    els.dockDialog.show();
  }
}

/**
 * Repair one hull with the shop's purse. Every hull, the captain included, goes
 * through the fleet entry (S23); the captain's saved combat is patched as well, so
 * the sea does not undo the repair on boot.
 */
function repairFromDock(shipId) {
  if (!localFleet().ships.some((ship) => ship.id === shipId)) return;
  const captain = captainShip(fleet);
  const result = repairFleetShip(fleet, shipId, state.gold, { allowCaptain: true });
  if (!result.repaired) {
    updateDockNote();
    renderDockList();
    return;
  }

  fleet = result.fleet;
  state.gold = result.gold;
  saveFleet();
  const repaired = fleet.ships.find((ship) => ship.id === shipId) ?? null;
  savePurse(repaired, shipId === captain?.id);

  els.goldValue.textContent = gold(state.gold);
  renderFleet();
  renderDockList();
  updateDockNote();
  if (damagedShips(localFleet()).length === 0) closeDockDialog();
}

if (els.dockLater) els.dockLater.addEventListener("click", closeDockDialog);

/* ---------------------------------------------------------------- erase save (S8) */

/* ------------------------------------------------- S173: pick the game at the restart */

/**
 * The game the player is about to start, as the restart dialog shows it (S173).
 *
 * Drawn from the registry and nowhere else: a mode added to `MODES` appears here with her own
 * name and description, and this file does not learn her id. A single mode still draws, which
 * is what makes the screen ready for the second one instead of waiting for it.
 */
let chosenMode = DEFAULT_MODE_ID;

function renderModePicker() {
  if (!els.modeOptions) return;
  const modes = allModes();
  // One mode is not a choice, but it is still the truth about what will be played: the
  // player sees which game she is starting, and the list grows on her own when there are two.
  els.modeOptions.textContent = "";
  for (const mode of modes) {
    const label = document.createElement("label");
    label.className = "mode-option";
    const input = document.createElement("input");
    input.type = "radio";
    input.name = "game-mode";
    input.value = mode.id;
    input.checked = mode.id === chosenMode;
    input.addEventListener("change", () => {
      if (input.checked) chosenMode = mode.id;
    });
    const text = document.createElement("span");
    text.className = "mode-option-text";
    const name = document.createElement("strong");
    name.textContent = t(mode.labelKey);
    const description = document.createElement("span");
    description.className = "mode-option-description";
    description.textContent = t(mode.descriptionKey);
    text.append(name, description);
    label.append(input, text);
    els.modeOptions.append(label);
  }
}

/**
 * S261-C: the sea asking for a fresh conquest.
 *
 * A conquest won offers "jugar otra conquista", and the restart dialog in this screen is already
 * the one road that erases the game and writes the mode for the voyage about to be born
 * (S172/S173). So the sea leaves this request and lands here, and this screen opens her own
 * dialog with the mode already picked: a second erase path would be a second set of keys to keep
 * in step, and the first one is the one the player knows.
 *
 * The request is read once and removed, so a reload of the shipyard does not erase a game the
 * player has already started.
 */
const ERASE_REQUEST_KEY = "barcos:erase-request:v1";

function takeEraseRequest() {
  try {
    const asked = localStorage.getItem(ERASE_REQUEST_KEY);
    if (asked !== null) localStorage.removeItem(ERASE_REQUEST_KEY);
    return asked;
  } catch {
    return null;
  }
}

els.eraseBtn.addEventListener("click", () => {
  renderModePicker();
  els.eraseDialog.showModal();
});
els.eraseCancel.addEventListener("click", () => els.eraseDialog.close());
els.eraseConfirm.addEventListener("click", () => {
  try {
    for (const key of [STORAGE_KEY, GAME_KEY, SHIP_KEY, FLEET_KEY, COUNTRY_KEY]) {
      localStorage.removeItem(key);
    }
    // The game picked here is for the voyage about to be born (S172/S173). It is written
    // after the erase so nothing above can take it away, and `createWorld` reads it back.
    localStorage.setItem(MODE_KEY, chosenMode);
  } catch {
    /* storage disabled: nothing to erase */
  }
  window.location.reload();
});

window.addEventListener("resize", () => {
  if (lastShip) drawShip(lastShip);
});


/* ---------------------------------------------------------------- language (S13) */

/** Repaint everything after a language change, without reloading the page. */
function repaintForLanguage() {
  applyStaticTranslations();
  if (lastAddedName !== null) {
    els.purchaseNotice.textContent = t(lastNoticeKey, { name: lastAddedName });
  } else {
    renderArrivalNotice();
  }
  renderCountry();
  renderHulls();
  renderPieceSelect();
  // The title bar speaks the new language too (S133-F).
  renderYardSelector();
  renderMarket();
  renderFleet();
  render();
  if (els.dockDialog && !els.dockDialog.classList.contains("is-hidden")) {
    dockSignature = null;
    renderDockList();
    updateDockNote();
  }
  if (lastShip) {
    els.launchBtn.disabled = !lastShip.feasible;
  }
}

if (els.langSelect) {
  els.langSelect.value = translator.language;
  els.langSelect.addEventListener("change", (event) => {
    applyLanguage(translator, localStorage, event.target.value);
    // Every room speaks when the language changes (S13, S101): the settings tab keeps
    // her own DOM, so she paints herself too.
    repaintSettingsForLanguage();
    repaintForLanguage();
  });
}

/* ---------------------------------------------------------------- boot */

// The tuning settings are applied before the shipyard prices anything (S33), and the
// stored catalogue before the shipyard lists a single hull (S83).
bootSettings();
bindGameTime(GAME_TIME);
markets = normaliseMarkets(readFortSave()?.markets);
bootCatalogue();
// A new game opens with the configured purse (S77). The state above was built before the
// settings were applied, so it is set again here; `loadGold` then replaces it with the
// saved purse, which is what a game in progress must keep.
state.gold = normaliseGold(START.gold);
// The hull pictures' credits are fetched once; the pictures themselves load lazily.
await loadCredits();
applyStaticTranslations();
if (els.langSelect) els.langSelect.value = translator.language;
loadConfig();
loadGold();
dropLostHulls();
reconcileSavedCaptain();
// S192: the same rule the sea applies on arrival. A reload that opens the shipyard without
// a frame of the sea ever running still has to find the squadron tied up where the sea left
// her, or the yard would list nobody.
moorSavedSquadron();
const captain = captainShip(fleet);
// The boot fills the editor with the captain but leaves the room to the entry rule
// below (S109): landing on the fleet was the boot's side effect, not a decision.
//
// It also does not enter refit mode (S129). Doing so left `refitId` pointing at the
// captain while the entry screen is Comprar, and that screen disables every hull card
// and turns the button into "Save refit": the player could not choose a hull at all and
// the click silently refitted the captain, which reads as "it always buys the same ship".
if (captain) selectRefitShip(captain, { openRoom: false });
// S467: the captain of the yard is the SELECTED captain, and "selected" must stop meaning "in the
// refit editor".
//
// The player's rule (verbatim): "si una capitana entra en el astillero, queda seleccionada por
// defecto, si la creo, queda seleccionada por defecto". `refitId` is doing two jobs at once here:
// it is the pick the sail button reads (S461) and the switch that puts the hull cards in "Save
// refit" mode (S129, line 539: `card.disabled = refitId !== null`). Clearing it kept the buying
// screen usable and left nothing selected, which is half of what the player asked for.
//
// So the two are separated: `refitId` stays the REFIT editor's switch and is cleared here as S129
// demands, and the pick the player can sail is its own thing.
selectedCaptainId = captain?.id ?? null;
refitId = null;
draftOfCaptainId = captain?.id ?? null;
// The entered yard is on screen before the first draw (S183-A). The assignment lives here
// and not only below, because every render between this point and the hash read used to
// draw the captain's own water.
const enteredYard = parseEntryHash(window.location.hash).yardId;
if (enteredYard) viewedYardId = enteredYard;
// S359: entering a port is mooring. A captain who was sailing FROM this yard carries
// `stationYardId` for it, which the sea reads as "placed at the anchor she sailed from" and not as
// a mooring (S255). That is right at sea and wrong here: the player walked in, so the yard must
// list her squadron from the FIRST entry. Without this the list was empty until a second boot, and
// a hull bought meanwhile became a second captain instead of an escort.
//
// It runs before the yard is resolved below, so the fleet the screens draw is the moored one.
if (enteredYard) {
  const sea = readWorldOfSave();
  const here = sea && Number.isFinite(Number(sea.ship?.x)) && Number.isFinite(Number(sea.ship?.y)) ? sea.ship : null;
  const moored = enterYard(fleet, enteredYard, null, {
    at: here,
    yard: shipyardsOf(sea && Number.isFinite(Number(sea.seed)) ? withPlacedYards({ seed: sea.seed }) : null)
      .find((yard) => yard.id === enteredYard) ?? null,
    // S448: the hull the sea is steering right now. If that is her, she is on the water and walking
    // into the yard is a visit, not an arrival — her sheet still naming this port is the stale
    // record, which is how a captain who had just sailed reappeared tied up at the quay.
    afloatId: sea?.activeId ?? sea?.ship?.id ?? null,
  });
  if (moored !== fleet) {
    fleet = moored;
    saveFleet();
  }
}
// S230-B, S241: a yard that is not the player's does not open, whatever the URL says. The sea
// refuses the click already; this is the second door — a link, a reload of a page opened before
// the yard fell, an entry hash left behind by a save from before this rule, or the yard a saved
// mooring put the captain in. The player is put back on her own water instead of being shown a
// port that is not hers.
//
// S241: this used to ask only whether the garrison had struck, so `#flota:<enemy yard>` and the
// reload after an arrival at an enemy quay both opened her shop. `yardEnterable` asks the map AND
// the fort, which is the rule the sea's own click already used.
const openedYard = screenShipyard();
if (openedYard && !yardEnterable(readWorldOfSave()?.yards, openedYard.id)) {
  viewedYardId = null;
  // The player is sent to her own water, exactly as the sea refuses the click (S230-B). This is
  // the second door: the click is the first, and a link or a reload of a page opened before the
  // yard fell is the other.
  window.location.href = "./sea.html";
}
renderFleet();
renderCountry();
renderHulls();
renderPieceSelect();
if (state.shipName) els.shipName.value = state.shipName;
render();
// The yard opens on the fleet (S97, restored by S154): a captain with hulls comes back
// to look at her squadron, not at the shelf she buys from. Only a brand-new save, which
// has no fleet to show, opens on Comprar. An explicit room in the URL always wins, which
// is what the sea relies on when she lands the player back on the buy room (S109).
// Old settings links land on their room too: config.html now redirects with the hash.
const entryScreen = captain ? "flota" : "comprar";
const entry = parseEntryHash(window.location.hash);
// A yard named in the hash is the yard on screen (S163-A): the player clicked her anchor. It
// is set BEFORE the fleet is drawn (S183-A): the list used to be rendered for the captain's
// own yard, so entering another yard from the sea showed that yard's hulls (or none at all)
// until the player picked it in the selector.
if (entry.yardId) viewedYardId = entry.yardId;
const targetScreen = entry.screen ?? entryScreen;
showScreen(targetScreen);
// S261-C: the sea asked for a fresh conquest. The dialog is this screen's own, opened with the
// mode already picked, so the player only confirms the erase she just asked for.
const eraseRequest = takeEraseRequest();
if (eraseRequest !== null) {
  const wanted = modeById(eraseRequest);
  if (allModes().some((mode) => mode.id === wanted.id)) chosenMode = wanted.id;
  renderModePicker();
  els.eraseDialog?.showModal();
}
try {
  arrivalNotice = parseArrivalNotice(localStorage.getItem(ARRIVAL_NOTICE_KEY));
  localStorage.removeItem(ARRIVAL_NOTICE_KEY);
} catch {
  /* storage disabled: the shipyard still opens */
}
renderArrivalNotice();
// Repairing is the player's decision (S86): the shipyard no longer opens the repair
// dialog on its own. The button on each fleet entry is the way in, and the dialog stays
// reachable from there for the fleet-wide view.
