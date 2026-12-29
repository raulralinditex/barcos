/**
 * S437-S439: la pesca. The shoal is a place, and a place where something happens.
 *
 * The spec (`odd/tasks/la-pesca.md`, from A1-A4 of `bajio-junto-a-las-islas.md`) asks three things
 * of this module, and each one is a rule with a reason:
 *
 * 1. **She fishes the shoal, and only the shoal** (S437). The caladero is the band of shallow water
 *    the sea already draws and measures (`shoalWidthAt`, `depthAt`), and a hull that does not float
 *    there cannot fish there: the draft decides, through `runsAgroundAt` and `shoreDepthAt`, which
 *    are the game's own rule (S339). No second geography is invented here — this module only asks.
 * 2. **The catch costs game time and it is CARGO** (S438). What comes aboard is a manifest line with
 *    mass and a price, never gold that appears; it stops when the hold is full, because a full hold
 *    sinks the boat, and "full" is `computeBudget`'s own answer and not a number written here.
 * 3. **No dice** (S439). What a ground yields is decided by POSITION (how much shallow water is
 *    around her) and TIME (game seconds), so the world's draw cursor is never spent: the combat's
 *    sequence (S338) is exactly where it was. Pure model: no DOM, no clock, no `Math.random`.
 *
 * The yield is deliberately not a random draw. Two clients with the same seed, the same hull at the
 * same point and the same seconds fish the same catch, which is what makes the activity testable and
 * what keeps a fishing trip from moving which shot hits.
 */

import { commodityById, hullById } from "../data/naval-data.js";
import { holdOf } from "./commerce.js";
import { draftForHull, runsAgroundAt, shoreDepthAt, terrainFor } from "./depth-rule.js";
import { computeBudget } from "./ship-model.js";
import { TERRAIN, depthAt, shoalWidthAt, shoreRadiusAt, terrainIslands } from "./terrain.js";

/**
 * The tuning of the activity, in one declared place (S79: every design number is data).
 *
 * `secondsPerUnit` is the time a FULL ground takes to land one unit of the good: a bay is a rich
 * ground and a cape is a poor one, and `minShare` is the floor that keeps a poor ground from being a
 * ground that yields nothing at all.
 */
export const FISHING = {
  /**
   * What comes out of the water (S441). A coastal good of her own, cheap where she is fished and
   * dear away from the coast: the catch is meant to be carried to a market that lacks it (S113),
   * which is what makes the activity worth the time. It is perecedero in the story and not in the
   * mechanics: no freshness rule exists, and this module adds none.
   */
  commodityId: "pescado",
  /** Game seconds a full ground needs to land one unit of the good. */
  secondsPerUnit: 10,
  /**
   * The share of a full ground a poor ground still yields. Not zero: a cape is a worse caladero, not
   * a place where the fish do not exist, and a rule that answered "nothing" would read as a bug.
   */
  minShare: 0.25,
  /**
   * How far around the hull the ground is measured, in metres, and how many bearings it is probed on.
   * Small radii on purpose: what makes a bay a caladero is the shallow water RIGHT THERE, and a probe
   * that reached the open sea would call every ground equally rich.
   */
  probeRadiiM: [15, 30],
  probeBearings: 12,
  /**
   * The shallowest draft in the catalogue (S437). It is the draft a caladero has to float, so it is
   * what the drawing marks as fishable water: the same number the rule answers with, declared here
   * once so the signal and the rule cannot disagree (S440).
   */
  shallowestDraftM: 1.6,
  /**
   * How wide a band has to be before the sea marks it as a caladero, in metres. A cape keeps a
   * hairline of shallow water against the sand, and painting a fish on it would promise a ground the
   * rule then refuses for room rather than for depth.
   */
  minBandM: 60,
  /** How many bearings each island is marked on, and how far apart the marks are, in metres. */
  markBearings: 48,
  markSpacingM: 45,
};

/** The reasons a hull may not fish where she is. They are codes: the text lives in the catalogue. */
export const FISHING_REFUSAL = {
  noSea: "no-sea",
  noPlace: "no-place",
  onLand: "on-land",
  aground: "aground",
  tooDeep: "too-deep",
  holdFull: "hold-full",
};

const REFUSAL_TEXT = {
  [FISHING_REFUSAL.noSea]: "there is no sea to fish",
  [FISHING_REFUSAL.noPlace]: "the hull has no place",
  [FISHING_REFUSAL.onLand]: "that is the land",
  [FISHING_REFUSAL.aground]: "her draft does not fit the shoal",
  [FISHING_REFUSAL.tooDeep]: "that is not shoal water",
  [FISHING_REFUSAL.holdFull]: "the hold is full",
};

/** A number that can be used, or a fallback: a broken record is not `NaN` in the water. */
const num = (value, fallback = 0) => (Number.isFinite(Number(value)) ? Number(value) : fallback);

/** A whole, non-negative count. */
const whole = (value) => Math.max(0, Math.floor(num(value)));

/**
 * A float allowance, so twenty seconds of a one-second step and one step of twenty seconds land the
 * SAME catch. `0.1` added twenty times is `1.9999999999999998`, and without this the two halves of
 * "the time is game seconds" would disagree by one unit of fish.
 */
const EPSILON = 1e-9;

/**
 * The fishing record of a captain, whatever shape it was saved in.
 *
 * `{ active, seconds, progress }`: whether she is fishing, how many game seconds she has spent, and
 * the fraction of the next unit that is already in the water. A save written before this feature has
 * none of it, and opens as a captain who is not fishing — which is exactly what an old voyage was.
 */
export function normaliseFishing(raw) {
  const source = raw && typeof raw === "object" ? raw : {};
  const progress = num(source.progress, 0);
  return {
    active: source.active === true,
    seconds: Math.max(0, num(source.seconds, 0)),
    // The fraction never reaches a whole unit: a whole one is a catch, and it goes to the hold.
    progress: progress > 0 && progress < 1 ? progress : 0,
  };
}

/**
 * The room left in a hold, in kg, by the game's own mass model (S438).
 *
 * This is `computeBudget`'s `cargoMaxKg` minus what the hold already carries, so the fishing can
 * never load a hull past the point the shipyard itself calls an error (`no-cargo-room`). A hull with
 * no catalogue record answers zero: a hull nobody can weigh is not a hull to fill.
 */
export function freeRoomKg(hull, hold) {
  const record = catalogueHullOf(hull);
  if (!record) return 0;
  const cargoKg = whole(hold?.cargoKg ?? hull?.cargoKg);
  const budget = computeBudget({
    hull: record,
    batteries: Array.isArray(hull?.batteries) ? hull.batteries : [],
    crew: hull?.crew && typeof hull.crew === "object" ? hull.crew : {},
    days: whole(hull?.days),
    cargoKg,
    ballastKg: whole(hull?.ballastKg),
    equipmentKg: whole(hull?.equipmentKg),
    reserveKg: whole(hull?.reserveKg),
  });
  const room = budget.cargoMaxKg - cargoKg;
  return Number.isFinite(room) ? Math.max(0, Math.round(room)) : 0;
}

/**
 * The catalogue record of a hull, which is what `computeBudget` weighs.
 *
 * A catalogue hull IS the record (she declares her own displacement and waterplane); a runtime hull
 * carries her `hullId`, and the catalogue is asked for it — so a hull the player created (S83) is
 * weighed exactly like a shipped one.
 */
function catalogueHullOf(hull) {
  if (!hull || typeof hull !== "object") return null;
  if (Number.isFinite(Number(hull.displacementKg)) && Number.isFinite(Number(hull.lightMassKg))) return hull;
  return typeof hull.hullId === "string" ? hullById(hull.hullId) : null;
}

/** The kg one unit of the catch weighs, from the catalogue: the model's own number (S113). */
export function unitMassKg() {
  const kg = Number(commodityById(FISHING.commodityId)?.kgPerUnit);
  return Number.isFinite(kg) && kg > 0 ? kg : 0;
}

/** What one unit of the catch is worth, from the catalogue: the model's own number (S113). */
export function unitValueGold() {
  const gold = Number(commodityById(FISHING.commodityId)?.baseGold);
  return Number.isFinite(gold) && gold > 0 ? gold : 0;
}

/**
 * How much shallow water there is around a point, in [0, 1] (S438).
 *
 * This is what makes a bay a better caladero than a cape, and it is measured with the model's own
 * geography: the share of a small ring around the hull that is shoal water (positive, and no deeper
 * than `TERRAIN.shoalDepthM`). A wide band fills the ring; a hairline at a headland only partly does.
 *
 * Deterministic by construction: fixed radii, fixed bearings, `depthAt` and nothing else.
 */
export function groundRichness(terrain, x, y) {
  const radii = (Array.isArray(FISHING.probeRadiiM) ? FISHING.probeRadiiM : [])
    .map((radius) => Number(radius))
    .filter((radius) => radius > 0);
  const bearings = Math.max(4, Math.round(num(FISHING.probeBearings, 12)));
  if (radii.length === 0) return 0;
  let shallow = 0;
  let total = 0;
  for (const radius of radii) {
    for (let index = 0; index < bearings; index += 1) {
      const angle = (index / bearings) * Math.PI * 2;
      const depth = depthAt(terrain, x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
      total += 1;
      if (depth > 0 && depth <= TERRAIN.shoalDepthM) shallow += 1;
    }
  }
  return total > 0 ? shallow / total : 0;
}

/** The shoal the point belongs to: her island, and the width of the band at her bearing (B1-B3). */
function shoalAt(terrain, x, y) {
  let best = { widthM: 0, island: null, angle: null, distance: Infinity };
  for (const island of terrainIslands(terrain)) {
    const islandX = Number(island?.x);
    const islandY = Number(island?.y);
    if (!Number.isFinite(islandX) || !Number.isFinite(islandY)) continue;
    const distance = Math.hypot(x - islandX, y - islandY);
    if (distance >= best.distance) continue;
    const angle = Math.atan2(y - islandY, x - islandX);
    best = { widthM: shoalWidthAt(island, angle), island, angle, distance };
  }
  return best;
}

/**
 * May this hull fish where she is? (S437)
 *
 * Answers `{ ok, reason, depth, widthM, richness }`: the verdict, the code of the refusal (or null),
 * the water under her keel, the width of the shoal at her bearing and how rich the ground is. Every
 * number is the model's own — nothing here is a second geography.
 *
 * The order of the refusals is the order a captain would ask them: is there a sea at all, does she
 * have a place, is that place land, does her hull float there, and is that water shallow enough to be
 * a caladero. A deep hull is therefore refused for her DRAFT (`aground`, S339) and not for the water
 * being deep: the reason has to name what she would have to change.
 */
export function groundAt({ world, hull } = {}) {
  const no = (reason, extra = {}) => ({
    ok: false,
    reason,
    text: REFUSAL_TEXT[reason],
    depth: null,
    widthM: 0,
    richness: 0,
    ...extra,
  });
  const terrain = terrainFor(world);
  if (!terrain) return no(FISHING_REFUSAL.noSea);
  const x = Number(hull?.x);
  const y = Number(hull?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return no(FISHING_REFUSAL.noPlace);

  const depth = depthAt(terrain, x, y);
  if (!(depth > 0)) return no(FISHING_REFUSAL.onLand, { depth });
  // The draft decides, and it decides with the rule that already exists (S339/S340): a hull that
  // runs aground in this water is a hull that does not fish here.
  if (runsAgroundAt(terrain, hull, { x, y })) {
    return no(FISHING_REFUSAL.aground, { depth, neededM: shoreDepthAt(draftForHull(hull)) });
  }
  // The caladero is the SHOAL: shallow water next to the coast, not the open sea (S437).
  if (depth > TERRAIN.shoalDepthM) return no(FISHING_REFUSAL.tooDeep, { depth });

  const shoal = shoalAt(terrain, x, y);
  return {
    ok: true,
    reason: null,
    text: null,
    depth,
    widthM: shoal.widthM,
    richness: groundRichness(terrain, x, y),
  };
}

/**
 * May this hull fish here AND take what comes aboard? (S437 + S438)
 *
 * `groundAt` plus the one question the hold answers: a full hold is not a caladero either, because a
 * full hold sinks the boat. `hold` is `{ manifest, cargoKg }`, the game's own hold shape (S114).
 */
export function canFish({ world, hull, hold } = {}) {
  const ground = groundAt({ world, hull });
  if (!ground.ok) return ground;
  const roomKg = freeRoomKg(hull, hold ?? { manifest: [], cargoKg: hull?.cargoKg });
  if (roomKg < unitMassKg()) {
    return { ...ground, ok: false, reason: FISHING_REFUSAL.holdFull, text: REFUSAL_TEXT[FISHING_REFUSAL.holdFull], roomKg };
  }
  return { ...ground, roomKg };
}

/**
 * The units per game second a ground yields (S438).
 *
 * `secondsPerUnit` is the time a FULL ground needs; the richness of the place scales it, with
 * `minShare` as the floor. Nothing here draws: the rate is a function of the position alone.
 */
export function yieldPerSecond(richness) {
  const seconds = Math.max(0.1, num(FISHING.secondsPerUnit, 10));
  const share = Math.max(0, Math.min(1, num(richness, 0)));
  const floor = Math.max(0, Math.min(1, num(FISHING.minShare, 0)));
  return (floor + (1 - floor) * share) / seconds;
}

/** The units of one commodity already in a hold. */
function unitsIn(hold, commodityId) {
  return (Array.isArray(hold?.manifest) ? hold.manifest : [])
    .filter((entry) => entry?.commodityId === commodityId)
    .reduce((sum, entry) => sum + whole(entry.units), 0);
}

/**
 * A hold with one more line of the catch in it, in the game's own shape (S114).
 *
 * `cargoKg` stays the sum of the manifest plus whatever loose cargo the caller's hold already
 * carried: the same convention `withHold` uses in `commerce.js`, so the mass the hull carries — and
 * with it her draught — follows the load by itself and nothing is written twice.
 */
function withCatchIn(hold, units) {
  const current = Array.isArray(hold?.manifest) ? hold.manifest : [];
  const manifestKg = holdOf(current).cargoKg;
  const genericKg = Math.max(0, num(hold?.cargoKg, 0) - manifestKg);
  const next = holdOf(
    current
      .filter((entry) => entry?.commodityId !== FISHING.commodityId)
      .concat([{ commodityId: FISHING.commodityId, units: unitsIn(hold, FISHING.commodityId) + units }]),
  );
  return { ...next, cargoKg: genericKg + next.cargoKg };
}

/** A hold as the game's own shape, from whatever a caller passed. */
function normaliseHold(hold, hull) {
  if (hold && Array.isArray(hold.manifest)) {
    const clean = holdOf(hold.manifest);
    const genericKg = Math.max(0, num(hold.cargoKg, 0) - clean.cargoKg);
    return { ...clean, cargoKg: genericKg + clean.cargoKg };
  }
  return withCatchIn(holdOf(hull?.manifest ?? []), 0);
}

/**
 * Advance the fishing by `dt` game seconds (S438).
 *
 * The captain must be ON a ground and her hold must have room: otherwise the fishing stops and says
 * why, and nothing comes aboard. Time is what lands the catch — the fraction of the next unit is kept
 * in the record, so twenty seconds in one step and twenty seconds in twenty steps land the same
 * catch, to the kilo. That is the property that makes "seconds of game time, not frames" testable.
 *
 * Returns `{ fishing, hold, caught, stopReason }`. `caught` is `{ commodityId, units, kg, valueGold }`
 * or null; `hold` is the game's own hold shape, so `cargoKg` and the manifest can never disagree.
 */
export function fishStep({ world, hull, hold, fishing, dt } = {}) {
  const record = normaliseFishing(fishing);
  const current = normaliseHold(hold, hull);
  // Not fishing: the step is a no-op, and the record says so. A save with no fishing state opens
  // here, which is what keeps an old voyage exactly as it was.
  if (!record.active) return { fishing: record, hold: current, caught: null, stopReason: null };

  const seconds = Math.max(0, num(dt, 0));
  const verdict = canFish({ world, hull, hold: current });
  if (!verdict.ok) {
    // A full hold is the end of the trip (S438); any other refusal means she is not on a ground.
    return {
      fishing: { ...record, active: false, progress: 0 },
      hold: current,
      caught: null,
      stopReason: verdict.reason,
    };
  }

  const raw = record.progress + yieldPerSecond(verdict.richness) * seconds;
  const wanted = Math.floor(raw + EPSILON);
  const leftOver = Math.max(0, raw - wanted);
  const next = { ...record, seconds: record.seconds + seconds, progress: leftOver };
  if (wanted <= 0) return { fishing: next, hold: current, caught: null, stopReason: null };

  // Only what fits comes aboard, and "fits" is the budget's own room: the hold is never loaded past
  // the point the shipyard calls an error.
  const unitKg = unitMassKg();
  const roomKg = freeRoomKg(hull, current);
  const fits = unitKg > 0 ? Math.min(wanted, Math.floor(roomKg / unitKg)) : 0;
  if (fits <= 0) {
    return {
      fishing: { ...next, active: false, progress: 0 },
      hold: current,
      caught: null,
      stopReason: FISHING_REFUSAL.holdFull,
    };
  }

  const nextHold = withCatchIn(current, fits);
  const caught = {
    commodityId: FISHING.commodityId,
    units: fits,
    kg: fits * unitKg,
    valueGold: fits * unitValueGold(),
  };
  // The hold is full now: the trip ends where it is, instead of pretending there is room (S438).
  const stop = freeRoomKg(hull, nextHold) < unitKg ? FISHING_REFUSAL.holdFull : null;
  return {
    fishing: { ...next, active: stop === null, progress: stop === null ? leftOver : 0 },
    hold: nextHold,
    caught,
    stopReason: stop,
  };
}

/**
 * The water the sea marks as a caladero (S440): the fishable band of every island, as points.
 *
 * The signal on the water and the rule have to be the same fact, so the marks are derived from the
 * rule's own geography: each one sits in the middle of the shallow band at its bearing, deep enough
 * for the shallowest hull in the catalogue to float there. Cached per terrain, because the grounds
 * are a pure function of the seed (S337) and the screen asks every frame.
 *
 * A cape is not marked: its band is a hairline, and a mark there would promise a ground nobody can
 * use.
 */
const groundsPerTerrain = new WeakMap();

export function fishableGrounds(terrain) {
  if (!terrain || typeof terrain !== "object") return [];
  const cached = groundsPerTerrain.get(terrain);
  if (cached) return cached;
  const needed = shoreDepthAt(FISHING.shallowestDraftM);
  const bearings = Math.max(8, Math.round(num(FISHING.markBearings, 48)));
  const spacing = Math.max(10, num(FISHING.markSpacingM, 45));
  const minBandM = Math.max(0, num(FISHING.minBandM, 60));
  const grounds = [];
  for (const island of terrainIslands(terrain)) {
    const islandX = Number(island?.x);
    const islandY = Number(island?.y);
    if (!Number.isFinite(islandX) || !Number.isFinite(islandY)) continue;
    for (let index = 0; index < bearings; index += 1) {
      const angle = (index / bearings) * Math.PI * 2;
      const width = shoalWidthAt(island, angle);
      if (width < minBandM) continue;
      const shore = shoreRadiusAt(island, angle);
      // The middle of the band: inside the shallow water, past the sand the shallowest hull needs.
      for (let step = spacing; step <= width; step += spacing) {
        const x = islandX + Math.cos(angle) * (shore + step);
        const y = islandY + Math.sin(angle) * (shore + step);
        const depth = depthAt(terrain, x, y);
        if (depth < needed) continue;
        if (depth > TERRAIN.shoalDepthM) break;
        grounds.push({ x, y, angle, widthM: width, depth });
        break;
      }
    }
  }
  groundsPerTerrain.set(terrain, grounds);
  return grounds;
}

/**
 * What the sea's HUD says about the fishing (S440).
 *
 * `visible` is false for a captain who has never fished, so the panel does not grow a row that says
 * nothing — the same rule the oars and the census follow. `kg` is what she carries, `roomKg` is what
 * is left and `secondsToUnit` is how long the next unit takes on this ground.
 */
export function fishingHud({ fishing, hold, roomKg, richness } = {}) {
  const record = normaliseFishing(fishing);
  const kg = Math.max(0, num(hold?.cargoKg, 0));
  const room = Math.max(0, num(roomKg, 0));
  const unitKg = unitMassKg();
  const rate = yieldPerSecond(richness ?? 0);
  return {
    visible: record.active || record.seconds > 0,
    active: record.active,
    seconds: record.seconds,
    kg,
    roomKg: room,
    full: unitKg > 0 && room < unitKg,
    progress: record.progress,
    secondsToUnit: rate > 0 ? Math.max(0, (1 - record.progress) / rate) : 0,
  };
}
