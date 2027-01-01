/**
 * S339-S340: the water has a draft, and the draft decides who comes in.
 *
 * The player's decision (L2b, `odd/tasks/mapa-de-islas.md`): a hull whose draft is deeper than the
 * water does NOT enter. The shallow water is a WALL, not a graze. Her helm may turn, her sails may
 * fill, and she stays where she is — because a hull that slid along the shore and a hull that stopped
 * are two different games, and the one the player chose is the one where the wall is a wall.
 *
 * Two things make this rule cheap, and both are constraints rather than conveniences (S340):
 *
 * 1. **The draft already exists.** `draftM` is computed by `computeBudget` (`ship-model.js`) and
 *    travels in every fleet hull; `draftRefM` is on every catalogue hull. This module reads those
 *    numbers and never invents a second draft.
 * 2. **The geography is a pure question.** `depthAt(terrain, x, y)` answers a signed depth in metres,
 *    so "may I enter?" is one comparison, not a sweep along the hull.
 *
 * The rule is ADDITIVE on purpose: a hull with no draft, a sea with no terrain, and a caller that
 * passes nothing at all all behave exactly as the game did before this rule existed. That is what
 * keeps the solo mode (S345) and every old save on the water.
 */

import { SHIPYARDS, hullById } from "../data/naval-data.js";
import { TERRAIN, createTerrain, depthAt, isBeach, shoreRadiusAt, terrainIslands } from "./terrain.js";

/**
 * The numbers of the rule. They live here so the physics and the screen read the same source: the
 * water the screen paints as too shallow is the water a hull is refused by (S343).
 */
export const DRAFT = {
  /**
   * How much deeper than her own draft a hull needs the water to be, in metres.
   *
   * Not zero: a hull stopped exactly at her own draft would touch the sand at the first ripple and
   * read as a bug. A small margin is a hull that stops with her keel just clear.
   */
  marginM: 0.3,
  /**
   * The deepest draft in the catalogue, in metres, kept here so a caller can ask the one question the
   * shipyards care about (S341) without walking the catalogue itself. `gran-mercante` draws 5.1.
   */
  deepestM: 5.1,
};

/** The deepest hull in the catalogue, which is what a shipyard beach has to take (S341). */
const DEEPEST_HULL_ID = "gran-mercante";

/** The terrain a world carries, built from its seed the first time it is asked (S337). */
const terrains = new WeakMap();

/**
 * The geography of a world, cached.
 *
 * `createTerrain` is cheap but not free, and the rule asks once per hull per tick: at sixty ticks a
 * second with a squadron in the water that is thousands of questions a minute. The cache is keyed by
 * the world object itself, so two worlds of the same seed are two terrains — and a world that changed
 * its seed gets the coast of the seed it has now.
 */
export function terrainFor(world) {
  if (!world || typeof world !== "object") return null;
  const cached = terrains.get(world);
  if (cached) return cached;
  const terrain = createTerrain(world);
  terrains.set(world, terrain);
  return terrain;
}

/**
 * How deep a hull draws, in metres (S340).
 *
 * The fleet's own `draftM` wins, because it is the draft of THAT hull with THAT cargo: a hull loaded
 * to the gunnels draws more than her reference and has to be refused water her sister can enter. When
 * there is no fleet number — an enemy, a prize, a hull restored from an old save — her catalogue's
 * reference draft answers, which is the number the builder starts from.
 *
 * Zero means "this hull declares no draft", and a hull that declares nothing is never refused: that
 * is what keeps an unknown hull behaving exactly as she did before the rule (S340).
 */
export function draftOf(hull) {
  const fleet = Number(hull?.draftM);
  if (Number.isFinite(fleet) && fleet > 0) return fleet;
  return 0;
}

/** The draft of a hull that declares her catalogue id, whether or not she carries a fleet number. */
export function draftForHull(hull) {
  const own = draftOf(hull);
  if (own > 0) return own;
  const reference = Number(hullById(hull?.hullId)?.draftRefM);
  return Number.isFinite(reference) && reference > 0 ? reference : 0;
}

/** The shallowest water a hull of this draft may float in: her draft, plus the margin. */
export function shoreDepthAt(draftM) {
  const draft = Number(draftM);
  if (!Number.isFinite(draft) || draft <= 0) return 0;
  return draft + DRAFT.marginM;
}

/**
 * Would a hull of this draft be on the sand at that point? (S339)
 *
 * One question, asked of the model's geography. `false` for every hull that declares no draft and for
 * every sea with no terrain, so the rule only ever takes water away from a hull that asked for it.
 */
export function runsAgroundAt(terrain, hull, point) {
  const needed = shoreDepthAt(draftForHull(hull));
  if (needed <= 0) return false;
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const depth = depthAt(terrain, x, y);
  // Land is a depth of zero or less, and it is refused by the same comparison: the waterline is just
  // the shallowest water there is.
  return depth < needed;
}

/** Would this hull be on the sand where she floats right now? The same question, about her own place. */
export function wouldRunAground(terrain, hull) {
  return runsAgroundAt(terrain, hull, hull);
}

/**
 * The nearest water a hull of this draft may float in, starting from a point (S339).
 *
 * For the cases the gate cannot cover, because the hull was never SAILED there: a sail seeded at a
 * shipyard, a save written before the map existed, a garrison placed on a yard that stands on the
 * sand. The walk is radial and fixed-step, so the same point always yields the same water: no draws,
 * nothing to disagree about between two clients with the same seed.
 *
 * Returns the point itself when no water is found, because a wrong teleport is worse than no
 * teleport: a caller that cannot help should leave the hull where it is and let the sea show it.
 */
export function nearestWater(terrain, point, hull = null, { requireApproach = false } = {}) {
  const needed = shoreDepthAt(draftForHull(hull));
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (needed <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) return point;
  // A float is enough for a hull looking for water. A YARD needs a way out as well (B4): a pocket of
  // deep water inside a closed bay is a trap the point test calls fine.
  if (!runsAgroundAt(terrain, hull, point) && (!requireApproach || hasApproach(terrain, point, hull))) return point;

  const STEP_M = 5;
  let best = null;
  let bestDistance = Infinity;
  for (const island of terrainIslands(terrain)) {
    const originX = Number(island?.x);
    const originY = Number(island?.y);
    if (!Number.isFinite(originX) || !Number.isFinite(originY)) continue;
    // Walk out along this island's own bearing, and only this one: a shoal is deepest straight out.
    const bearing = Math.atan2(y - originY, x - originX);
    const reach = Number(island.radiusM) * 2 + Number(island.shelfM ?? 0);
    for (let step = STEP_M; step <= reach; step += STEP_M) {
      const candidate = { x: originX + Math.cos(bearing) * step, y: originY + Math.sin(bearing) * step };
      if (runsAgroundAt(terrain, hull, candidate)) continue;
      if (requireApproach && !hasApproach(terrain, candidate, hull)) continue;
      const moved = Math.hypot(candidate.x - x, candidate.y - y);
      if (moved < bestDistance) { best = candidate; bestDistance = moved; }
      break;
    }
  }
  return best ?? point;
}

/**
 * The bearing of the DEEPEST water from a point, in radians (S421).
 *
 * The depth field is a slope, and its gradient points at the open sea: a hull that has to get off the
 * sand has exactly one course that is always allowed, and this is it. It is the same central difference
 * `slideAlongShore` reads, exposed so a caller that STEERS a hull (the garrison patrol) can aim at the
 * water the gate would let her sail into. Without it a caller has to guess a bearing, and a guess is
 * what leaves a hull pressed on the sand for the rest of the voyage.
 *
 * Answers `null` when there is no slope at all (flat water, a sea with no terrain): there is no
 * "seaward" on a sea that has no coast.
 */
export function seawardBearing(terrain, point) {
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (![x, y].every(Number.isFinite)) return null;
  const EPS = 1;
  const gx = (depthAt(terrain, x + EPS, y) - depthAt(terrain, x - EPS, y)) / (2 * EPS);
  const gy = (depthAt(terrain, x, y + EPS) - depthAt(terrain, x, y - EPS)) / (2 * EPS);
  if (!(Math.hypot(gx, gy) > 0)) return null;
  return Math.atan2(gy, gx);
}

/**
 * The gate itself: where a hull ends up, given where she was and where she was going (S339, S397).
 *
 * A hull that cannot enter the water ahead SLIDES along the shore (S397): the part of her course that
 * runs against the coast is taken away and the part that runs along it is kept, so she grazes the
 * beach instead of stopping dead. The player reported the stop (verbatim): "los barcos se encallan en
 * la playa y se quedan parados hasta que manualmente los saco, areglalo para que resvalen por la
 * playa y no se queden parados".
 *
 * The slide is the component of the step PERPENDICULAR to the depth gradient: the gradient points at
 * the open sea, so what is left of the step runs along the coast. The coast itself says which way she
 * may go — there are no fixed angles and no per-island tables here. A slide that also runs aground, or
 * that would take her deeper inland, is no slide at all: then the hull keeps her own position, exactly
 * as she did before this rule.
 *
 * The draft is asked of `from`, the hull, and the depth of `to`, the point: the draft belongs to the
 * ship, not to the water. Asking the destination for a draft was the first defect of this rule — a
 * point carries no draft, so the gate answered "afloat" for every destination and let a deep hull
 * sail onto the sand.
 *
 * The water she is ALREADY in is never refused outright, because a hull that starts aground — an old
 * save, a hull spawned in a shoal, a sail seeded at a shipyard that stands on the sand — must be able
 * to move, and a trap is not a wall. But the escape has a DIRECTION: a hull aground may move as long
 * as she does not get any deeper inland. The first version of this allowed her anywhere, and the
 * player reported what that meant (verbatim): "los barcos no pueden entrar en la tierra". Measured,
 * a hull 20 m inland sailed 309 m further in, to the middle of the island.
 */
export function gateByDepth(terrain, from, to) {
  if (!to) return to;
  if (!runsAgroundAt(terrain, from, to)) return to;
  const x = Number(from?.x);
  const y = Number(from?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return to;
  // A hull aground may still move, but only if she does not get deeper in: the way out is always open
  // and the way in is never. A hull that is afloat is refused the shallow water outright.
  //
  // A hull on LAND is not frozen here on purpose: the gate runs every tick and a save that opens on
  // land would leave the captain unable to move at all. Lifting her out is `strandedHull` s job, done
  // once when the world is taken in (S342); the gate only refuses her the water ahead.
  if (runsAgroundAt(terrain, from, from) && !goesDeeper(terrain, from, to)) return to;
  // S397: a hull that is AFLOAT and was refused the water ahead slides along the shore instead of
  // stopping. A hull already aground is not offered the slide: her escape is the rule above, and the
  // way out of a shoal is a course back to the sea, not a course along the sand.
  if (!runsAgroundAt(terrain, from, from)) {
    const slide = slideAlongShore(terrain, from, to);
    if (slide) return slide;
  }
  return { ...to, x, y };
}

/**
 * The step a hull actually takes when the shore refuses the one she wanted (S397).
 *
 * The depth field is a slope, and its gradient at `from` points at the DEEPEST way out — at the open
 * sea. Taking away the part of the wanted step that runs up that gradient leaves the part that runs
 * ACROSS it, and across a slope is along the shore: that is the whole of the rule. The gradient is a
 * central difference, so the slide costs four depth questions and answers the same way on every
 * client (S337).
 *
 * Returns `null` when there is nothing to slide on, which is the caller's cue to keep the hull where
 * she is: no gradient to follow (flat water, or a sea with no terrain), a slide that runs aground too
 * (a closed cala, a corner, a sandbar), or a slide that would take her deeper inland — sliding is not
 * a permission to enter the land, and a hull never gains depth by sliding.
 */
function slideAlongShore(terrain, from, to) {
  const x = Number(from?.x);
  const y = Number(from?.y);
  const tx = Number(to?.x);
  const ty = Number(to?.y);
  if (![x, y, tx, ty].every(Number.isFinite)) return null;
  // A metre either side of her keel is enough to read a slope that spans hundreds of metres, and it
  // is small enough that a narrow cala still reads as a cala instead of being averaged away.
  const EPS = 1;
  const gx = (depthAt(terrain, x + EPS, y) - depthAt(terrain, x - EPS, y)) / (2 * EPS);
  const gy = (depthAt(terrain, x, y + EPS) - depthAt(terrain, x, y - EPS)) / (2 * EPS);
  const slope = Math.hypot(gx, gy);
  // No slope at all: there is no coast here to slide along, so the shore keeps her where she is.
  if (!(slope > 0)) return null;

  const wantedX = tx - x;
  const wantedY = ty - y;
  // How much of the wanted step runs up the slope (inland, toward the shallows). Taking it away is
  // what turns a course at the beach into a course along it.
  const inland = (wantedX * gx + wantedY * gy) / slope;
  const alongX = wantedX - (inland * gx) / slope;
  const alongY = wantedY - (inland * gy) / slope;
  // A step with no part along the shore is a step straight at the sand: there is nothing to slide on,
  // and answering with her own position keeps the old behaviour exactly.
  if (!(Math.hypot(alongX, alongY) > 0)) return null;

  const slide = { x: x + alongX, y: y + alongY };
  // The slide has to be water she can float in, and it may never be deeper inland than where she is.
  if (runsAgroundAt(terrain, from, slide)) return null;
  if (goesDeeper(terrain, from, slide)) return null;
  return { ...to, x: slide.x, y: slide.y };
}

/**
 * Is `to` deeper inland than `from`? The one comparison the escape turns on.
 *
 * A shoal is a slope, so "shallower" is the wrong word for it: what a hull may not do is dig herself
 * further in. Standing still, or sliding along the shore, or sailing back out all leave her at the same
 * depth or better, and all three are allowed.
 */
function goesDeeper(terrain, from, to) {
  const before = depthAt(terrain, from.x, from.y);
  const after = depthAt(terrain, to.x, to.y);
  // A margin of a centimetre, so a hull rocking on a slope is not frozen by rounding.
  return after < before - 0.01;
}

/**
 * Is this hull on LAND, as opposed to in water too shallow for her? (S342)
 *
 * The two are different problems with different answers. A hull in shallow water is aground and may
 * work her way out; a hull on land is not sailing at all, and walking her out means sailing across an
 * island — measured, 196 ticks of a captain over the sand. Land is lifted out by `strandedHull`; water
 * is escaped by sailing.
 */
function onLand(terrain, hull) {
  return depthAt(terrain, hull.x, hull.y) <= 0;
}

/**
 * The shipyards of a sea, with every one of them on a beach (S341).
 *
 * The player's words: "los astilleros siempre estaran en una playa con profundidad para que cualquier
 * barco pueda entrar". The table in `naval-data.js` was written when the sea was a disc of water, so
 * with a real coast some of her yards stand on an island: measured, one or two of twelve per seed.
 *
 * A yard that already offers water for the deepest hull does not move at all — the table still decides
 * where the ports of a working sea are — and a yard on the sand is moved to the nearest water that
 * takes a `gran-mercante`, which is the deepest draft in the catalogue. Deterministic: same seed, same
 * coast, same quays (S337).
 *
 * `WORLD.radiusM` and the yard's own identity are kept: this is a position fix, not a new port.
 */
export function shipyardsFor(terrain, yards = null) {
  const source = Array.isArray(yards) ? yards : shipyardsOf(terrain);
  return source.map((yard) => {
    if (!yard || !Number.isFinite(Number(yard.x)) || !Number.isFinite(Number(yard.y))) return yard;
    // A yard with water for the deepest hull AND a way out stays where the table put her (B4).
    if (isBeach(terrain, yard.x, yard.y) && hasApproach(terrain, yard, { hullId: DEEPEST_HULL_ID })) return yard;
    const water = yardWater(terrain, yard);
    const x = Number(water?.x);
    const y = Number(water?.y);
    // No water found: the yard stays where she is. A wrong teleport is worse than a visible problem.
    if (!Number.isFinite(x) || !Number.isFinite(y) || (x === yard.x && y === yard.y)) return yard;
    return { ...yard, x, y };
  });
}

/**
 * The shipyard table as this sea needs it (S341), cached with the terrain.
 *
 * `naval-data.js` ships one table, written when the sea was a disc. A sea with a coast needs her own:
 * the yards that stand on the sand are moved to the water nearest them, and the rest are untouched.
 * The cache is keyed by the terrain, so two worlds of the same seed share one answer.
 */
const yardsPerTerrain = new WeakMap();

function shipyardsOf(terrain) {
  if (!terrain || typeof terrain !== "object") return [];
  const cached = yardsPerTerrain.get(terrain);
  if (cached) return cached;
  // S341: the yards go ON the beaches of the islands. The table was written when the sea was an empty
  // disc, so ten of twelve sat in open water a kilometre from any coast.
  const placed = placeYardsOnBeaches(terrain, SHIPYARDS);
  yardsPerTerrain.set(terrain, placed);
  return placed;
}

/**
 * Is a yard reachable from the open sea, not just floating? (B4)
 *
 * A point can be in deep water and still be a trap: measured on `ensenada-del-oeste` (seed 1234), the
 * yard had 6.1 m under her keel and 7.1 m a hundred metres out, and 3.1 m at a hundred and fifty. A
 * pocket of deep water inside a closed bay, which the point test calls fine and no hull can enter.
 *
 * The check walks out from the yard on several bearings at once, and asks whether ONE of them reaches
 * the open sea without ever crossing water too shallow for the hull. It is a straight-line check on
 * purpose: a hull that has to thread a channel nobody can see is not reachable in practice either.
 */
export function hasApproach(terrain, yard, hull, { reachM = 900, stepM = 20, bearings = 16 } = {}) {
  if (!yard || !Number.isFinite(Number(yard.x)) || !Number.isFinite(Number(yard.y))) return false;
  if (runsAgroundAt(terrain, hull, yard)) return false;
  const openM = Number(TERRAIN.openSeaDepthM) || 60;
  const needed = shoreDepthAt(draftForHull(hull));
  for (let index = 0; index < bearings; index += 1) {
    const angle = (index / bearings) * Math.PI * 2;
    let clear = true;
    let reachedOpen = false;
    for (let d = stepM; d <= reachM; d += stepM) {
      const x = Number(yard.x) + Math.cos(angle) * d;
      const y = Number(yard.y) + Math.sin(angle) * d;
      if (runsAgroundAt(terrain, hull, { x, y })) { clear = false; break; }
      // Deep water with room: the open sea, where a hull can manoeuvre.
      if (depthAt(terrain, x, y) >= Math.min(openM * 0.75, needed + 10)) { reachedOpen = true; break; }
    }
    if (clear && reachedOpen) return true;
  }
  return false;
}

/**
 * A place for a yard: water for the deepest hull AND a way out to the open sea (B4).
 *
 * `nearestWater` walks one bearing outward from the nearest island, which is right for a hull that
 * wants the closest water and wrong for a yard: a pocket of deep water inside a closed bay is close,
 * deep, and useless. This sweeps the neighbourhood of the yard and takes the nearest point that a
 * gran-mercante can both float in and sail away from.
 */
export function yardWater(terrain, yard, hull = { hullId: DEEPEST_HULL_ID }, { rings = 40, stepM = 40 } = {}) {
  if (!yard || !Number.isFinite(Number(yard.x)) || !Number.isFinite(Number(yard.y))) return yard;
  if (hasApproach(terrain, yard, hull)) return yard;
  for (let ring = 1; ring <= rings; ring += 1) {
    const radius = ring * stepM;
    for (let index = 0; index < 24; index += 1) {
      const angle = (index / 24) * Math.PI * 2;
      const candidate = { x: Number(yard.x) + Math.cos(angle) * radius, y: Number(yard.y) + Math.sin(angle) * radius };
      if (runsAgroundAt(terrain, hull, candidate)) continue;
      if (!hasApproach(terrain, candidate, hull)) continue;
      return { ...yard, x: candidate.x, y: candidate.y };
    }
  }
  // No water with a way out in reach: she stays. A wrong teleport is worse than a visible problem.
  return yard;
}

/**
 * Where a shipyard's beach is (S341): a place on an island's shore with water and a way out.
 *
 * The player's original request was "los astilleros estaran siempre en la playa de una isla". The table
 * in `naval-data.js` was written when the sea was an empty disc, so ten of her twelve yards sat in open
 * water a kilometre from any coast. This finds the beach for each one instead of trusting the table.
 *
 * A beach is a point just OUTSIDE the shore — on the water, not on the sand — where the deepest hull
 * floats, a gran-mercante can leave, and the water is shallow enough to be a coast. The search walks the
 * island's shore and takes the first bearing that satisfies all three, so it is deterministic: same
 * seed, same beach.
 */
export function beachFor(terrain, island, { hull = { hullId: DEEPEST_HULL_ID }, offsetsM = [40, 60, 80, 100, 120, 140], skip = 0 } = {}) {
  let taken = 0;
  if (!island) return null;
  const BEARINGS = 96;
  for (let index = 0; index < BEARINGS; index += 1) {
    // Start at a per-island phase so two islands do not offer their beach at the same bearing.
    const angle = ((index + islandBeachPhase(island)) / BEARINGS) * Math.PI * 2;
    const shore = shoreRadiusAt(island, angle);
    for (const offset of offsetsM) {
      const point = { x: Number(island.x) + Math.cos(angle) * (shore + offset), y: Number(island.y) + Math.sin(angle) * (shore + offset) };
      // On the water, deep enough for the deepest hull, and with a way out to the open sea.
      if (runsAgroundAt(terrain, hull, point)) continue;
      if (!hasApproach(terrain, point, hull)) continue;
      // Shallow enough to be a coast and not the open sea (a beach, not a mooring in the middle of
      // nowhere). The threshold is generous: the shelf is what the band of shallow water covers.
      const depth = depthAt(terrain, point.x, point.y);
      if (depth > Math.max(12, Number(TERRAIN.shoalDepthM) * 3)) continue;
      // Several yards can live on one coast: `skip` takes the nth beach instead of always the first.
      if (taken < skip) { taken += 1; break; }
      return point;
    }
  }
  return null;
}

/** A stable per-island phase, from the island's own shape, so beaches do not line up across islands. */
function islandBeachPhase(island) {
  const phase = Number(island?.shape?.harmonics?.[0]?.phase);
  if (!Number.isFinite(phase)) return 0;
  // Fold the phase into an integer bearing index. Deterministic and seed-derived (S337/S338).
  return Math.abs(Math.round((phase / (Math.PI * 2)) * 96)) % 96;
}

/**
 * The shipyards of a sea, each one on a beach of a different island (S341).
 *
 * The home port is left where she is: she guards the water a voyage starts in (S337), and moving her
 * would move the whole opening of the game. Every other yard is placed on the shore of an island,
 * spread across the sea so the map has her ports where the player sails.
 *
 * A yard that cannot find a beach keeps her table position: a wrong teleport is worse than a visible
 * problem, and the test says so out loud.
 */
export function placeYardsOnBeaches(terrain, yards) {
  if (!Array.isArray(yards) || yards.length === 0) return yards;
  const islands = terrainIslands(terrain);
  if (islands.length === 0) return yards;
  const hull = { hullId: DEEPEST_HULL_ID };

  // SEVERAL beaches per island, so a sea with more yards than islands can still place them all on a
  // coast without two sharing the same spot. Measured: with one beach per island, six yards landed on
  // the same four points and two of them sat on exactly the same sand.
  const beaches = [];
  for (const island of islands) {
    for (let skip = 0; skip < 6; skip += 1) {
      const point = beachFor(terrain, island, { hull, skip });
      if (!point) break;
      beaches.push({ island, point });
    }
  }
  if (beaches.length === 0) return yards;

  // Group by island and hand them out in turns: the FIRST yard goes to island 1, the second to island
  // 2, and so on, coming back for the second beach of each. Taking the flat list in order put eleven
  // yards on two islands and left the others empty.
  const byIsland = new Map();
  for (const beach of beaches) {
    if (!byIsland.has(beach.island.id)) byIsland.set(beach.island.id, []);
    byIsland.get(beach.island.id).push(beach);
  }
  const queues = [...byIsland.values()];
  let next = 0;
  return yards.map((yard) => {
    if (!yard || yard.home) return yard;
    // Walk the islands in turn and take the next beach from each, so the sea is covered evenly.
    let beach = null;
    for (let attempt = 0; attempt < queues.length && !beach; attempt += 1) {
      const queue = queues[(next + attempt) % queues.length];
      beach = queue.shift() ?? null;
    }
    if (!beach) return yard;
    next += 1;
    return { ...yard, x: beach.point.x, y: beach.point.y, beachIslandId: beach.island.id };
  });
}

/**
 * A hull saved where the new map has LAND, put back on the water (S342).
 *
 * The map changed shape under the old saves: a captain written at a point that is now an island would
 * open the game standing on the sand. Walking out is not a fix — measured, she sailed 196 ticks over
 * the island because a cone is "less land" in every direction from its middle. So a hull found on land
 * is lifted to the nearest water she can float in, once, when the sea takes her in.
 *
 * Deterministic, and it keeps her heading and her way: this is a relocation, not a new ship.
 */
export function strandedHull(terrain, hull, { reachM = 4000, stepM = 25 } = {}) {
  if (!hull || !terrain) return hull;
  const x = Number(hull.x);
  const y = Number(hull.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return hull;
  if (!runsAgroundAt(terrain, hull, hull)) return hull;
  const water = nearestWater(terrain, { x, y }, hull, { reachM, stepM });
  const wx = Number(water?.x);
  const wy = Number(water?.y);
  if (!Number.isFinite(wx) || !Number.isFinite(wy)) return hull;
  return { ...hull, x: wx, y: wy };
}
