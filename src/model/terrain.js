/**
 * S337-S338: the sea has land, and the land is the model's.
 *
 * The world used to be a disc of water (`WORLD.radiusM`) with no coast, no island and no grid. This
 * module is the geography: a pure function of the world's seed that answers how deep the water is at
 * a point, and whether that point is land, beach or open sea.
 *
 * Three properties matter, and each one is a rule the rest of the game leans on:
 *
 * 1. **It is the model's.** A server and a screen that share a seed cannot disagree about where the
 *    land is. Nothing here knows what a canvas is, and there is no clock and no `Math.random`.
 * 2. **It does not spend the world's draw cursor (S338).** The shape comes from the seed through
 *    `spreadRng`, which exists for exactly this (S308). A map that spent a draw would move the
 *    sequence the guns are counting on, and with it which shot hits.
 * 3. **It is cheap to ask.** Every frame asks "is this water deep enough?" for every hull. The
 *    terrain is built once from the seed and then answered from its islands, not re-generated.
 *
 * The shape of the world: a number of islands scattered inside the chart, each one a hill of rock
 * with a beach around it. Depth is a signed figure in metres — positive is water, zero is the
 * waterline, negative is land — so a hull asks one question and compares it to its own draft.
 */

import { spreadRng } from "./spread.js";

/**
 * How the sea is shaped. The numbers are tuning, and they live here so the drawing and the rule read
 * the same source: a beach the screen paints and a beach a hull can enter must be the same beach.
 */
export const TERRAIN = {
  /** How many islands a sea has, at least and at most. */
  islands: [4, 7],
  /** Island radius in metres. The smallest is a rock you steer around, the largest a small coast. */
  islandRadiusM: [420, 1250],
  /**
   * Water depth in metres at the open sea, well away from any island. Deep enough for any hull in
   * the catalogue (the deepest draws 5.1 m).
   */
  openSeaDepthM: 60,
  /**
   * The band between the waterline and the open sea over which the depth falls away. A short band
   * is a cliff into deep water; a long one is a gentle shelf with a wide shallow margin. The shelf
   * is what makes a beach readable (S343): the player sees the water paleen before it becomes a wall.
   */
  shelfM: 260,
  /**
   * Depth right at the waterline. Small and positive: a hull touching the sand is in a few
   * centimetres of water, which is what makes a beach a beach and not a quay.
   */
  shoreDepthM: 0.4,
  /** How far inland the land keeps rising, in metres, before it is a flat top. */
  inlandRiseM: 180,
  /**
   * How irregular an island's shore is (S346). The player's words: "las islas tienen que tener formas
   * aleatorias no geometricas". The shore is a circle pushed in and out by a few harmonics, so the
   * island has bays and headlands instead of a rim.
   *
   * `shapeHarmonics` is how many lobes the outline has; `shapeAmount` is how far the shore moves as
   * a fraction of the island's radius. The first is what makes a coast look like a coast; the second
   * is what makes it read as an island and not as a scribble.
   */
  shapeHarmonics: 6,
  shapeAmount: 0.42,
  /** How many points describe an outline. Used by the drawing and by the shore walk alike. */
  shapePoints: 160,
  /**
   * The shoal: the band of shallow water a small hull can use, in metres (B1-B3).
   *
   * Measured before this existed: the width of the 1.6 m water ran from 18 m to 978 m depending on the
   * island and the bearing. Some islands already had a bay to hide in; others had 20 m in every
   * direction, which is a line and not a place. The band is now a decision of the map.
   *
   * `shoalWidthM` is the width the band aims for where the coast runs inward. `shoalMouthM` is how much
   * it closes at a headland: at a mouth the deep water reaches the sand and a gran-mercante can walk to
   * her shipyard's beach (B2). `shoalHarmonics` is how many times the band opens and closes around one
   * island, kept close to `shapeHarmonics` so the mouths fall on the capes: a bay is shallow, a cape is
   * deep.
   */
  shoalWidthM: 480,
  shoalMouthM: 0,
  shoalHarmonics: 5,
  /**
   * How deep the water gets across the shoal, in metres. The deepest hull in the catalogue draws 5.1 m,
   * so this has to stay under it: that gap is the refuge.
   */
  shoalDepthM: 3.2,
};

/** The depth the open sea has, clamped to something a rule can compare. */
const openDepth = () => (Number.isFinite(TERRAIN.openSeaDepthM) ? TERRAIN.openSeaDepthM : 60);

/**
 * How wide the shoal is at a bearing, in metres (B1-B3).
 *
 * The band is a fraction of the island's own shelf, opened and closed by a wave whose phase comes from
 * the island's shape. That is what makes a BAY shallow and a CAPE deep, which is the player's decision
 * (L2a): the shallow water is a place to hide, and the headlands are the passages a deep hull uses to
 * reach the beach.
 *
 * Returns 0 at a mouth, where the deep water comes all the way to the sand.
 */
export function shoalWidthAt(island, angle) {
  const shelfM = Number.isFinite(Number(island?.shelfM)) ? Number(island.shelfM) : TERRAIN.shelfM;
  const widest = Math.max(0, Number(TERRAIN.shoalWidthM) || 0);
  if (widest === 0 || shelfM <= 0) return 0;
  // The band can never be wider than the shelf it lives in, or the deep water would never arrive.
  // The band may take almost the whole shelf: what is left is the drop to the open sea, and it has to
  // stay long enough that the wall is visible before it is a wall (S343).
  const ceiling = Math.min(widest, shelfM * 0.95);
  const theta = Number.isFinite(Number(angle)) ? Number(angle) : 0;
  // The wave that opens and closes the band. Its phase is the island's own, so two islands of the same
  // size do not grow their bays in the same places.
  const phase = Number(island?.shape?.harmonics?.[0]?.phase);
  const shifted = Number.isFinite(phase) ? phase : 0;
  const harmonics = Math.max(1, Math.round(TERRAIN.shoalHarmonics));
  // A cosine in [0, 1]: 1 in a bay, 0 at a mouth.
  const openness = 0.5 + 0.5 * Math.cos(theta * harmonics + shifted);
  // `shoalMouthM` is the floor, so a mouth is a narrow passage and never a hairline.
  const closed = Math.max(0, Math.min(1, Number(TERRAIN.shoalMouthM) || 0));
  return ceiling * (closed + (1 - closed) * openness);
}

/**
 * The depth the water has at a distance from the shore, given the shoal's width there (B1).
 *
 * Inside the band the water stays shallow and barely deepens: that is what makes it a place a small
 * hull can sit in and a big one cannot enter. Past the band it falls away to the open sea across the
 * rest of the shelf. One function, so the rule and the drawing cannot disagree.
 */
function depthAcrossShelf(distanceFromShore, shoalM, shelfM) {
  const openM = openDepth();
  const from = Math.max(0, Number(TERRAIN.shoreDepthM) || 0);
  if (shoalM <= 0) {
    // No band at all: the old ramp, which is a mouth.
    return from + smoothstep(distanceFromShore / shelfM) * (openM - from);
  }
  const top = Math.max(from, Number(TERRAIN.shoalDepthM) || from);
  if (distanceFromShore <= shoalM) {
    // Inside the shoal: shallow, and deepening slowly, so it reads as a flat place and not a slope.
    return from + (distanceFromShore / shoalM) * (top - from);
  }
  // Past the band the water falls away. The drop always gets room to be a slope: with the band filling
  // the whole shelf the fallback was a vertical step from 3 m to 60 m in one sample, which reads as a
  // hole in the world and hides the wall instead of showing it (S343).
  const fallM = Math.max(shelfM * 0.25, shelfM - shoalM);
  return top + smoothstep((distanceFromShore - shoalM) / fallM) * (openM - top);
}

/**
 * The chart the islands have to fit inside, in metres.
 *
 * This is `WORLD.radiusM`, copied rather than imported, and it has to stay equal: the world refuses a
 * hull past its own radius (`stepHull`), so a coast hanging past the chart would be land the player
 * can see and cannot reach. The copy exists because `world.js` imports this module — the terrain has
 * to know whether a hull may enter the water — and importing back would be a cycle.
 *
 * The player can change the chart's size in the settings screen (S33), and that is why the world
 * hands its own radius to `createTerrain` when it builds the geography: the sea the rules obey is the
 * sea the screen draws.
 */
export const CHART_RADIUS_M = 5200;

/** A whole number of islands within the configured range. */
function islandCount(world) {
  const [low, high] = TERRAIN.islands;
  const span = Math.max(0, high - low);
  return low + Math.floor(spreadRng(world, 1) * (span + 1));
}

/**
 * The islands of a sea, derived from its seed.
 *
 * Each island is a circle with a radius. They are placed on a ring-ish scatter rather than uniformly
 * over the disc, because a uniform scatter puts islands on top of the home port and in the corners
 * where nobody sails: the interesting water is the water the captain crosses.
 */
export function terrainIslands(terrain) {
  return Array.isArray(terrain?.islands) ? terrain.islands : [];
}

/**
 * Build the geography of a sea.
 *
 * `world` may be the whole world (it only reads `seed`), or a bare `{ seed }`. A broken input is
 * answered with a sailable sea rather than a throw: every caller in this game asks the terrain a
 * question, and none of them is prepared for "the map is missing".
 */
export function createTerrain(world = {}) {
  const seed = Number(world?.seed);
  const source = { seed: Number.isFinite(seed) ? seed >>> 0 : 0 };
  // The chart the islands fit inside: the caller's own radius when it has one, the shipped one
  // otherwise. A world that changed the chart in its settings gets a coast that fits her chart.
  const chartRadiusM = Number.isFinite(Number(world?.radiusM)) && Number(world.radiusM) > 0
    ? Number(world.radiusM)
    : CHART_RADIUS_M;
  const count = islandCount(source);
  const islands = [];

  // The home port stands at the origin and nothing may be built on her (S337). The captain also
  // starts a short way out at `x:210, y:70`, so the clear water is a disc around the origin.
  const clearRadiusM = 900;

  for (let index = 0; index < count; index += 1) {
    const salt = 100 + index * 7;
    // Position: an angle and a radius, both out of the seed, so the layout is stable per seed.
    const angle = spreadRng(source, salt) * Math.PI * 2;
    const reach = spreadRng(source, salt + 1);
    const radiusM = TERRAIN.islandRadiusM[0] +
      spreadRng(source, salt + 2) * (TERRAIN.islandRadiusM[1] - TERRAIN.islandRadiusM[0]);
    const shelfM = TERRAIN.shelfM * (0.8 + spreadRng(source, salt + 3) * 0.5);

    // S337: the home port and her approach stay clear. Measured defect: the clear disc used to be
    // applied to the island's CENTRE, so an island of 956 m radius sitting 1191 m out put her own
    // shore 236 m from the quay — the captain started inside an island, and the chart read as land
    // everywhere. The clear water has to be clear of the island's whole reach, shoal included.
    const clearance = clearRadiusM + radiusM + shelfM;
    // Kept off the very edge of the chart, where a coast would hang over the rim.
    const maxRadius = Math.max(clearance, chartRadiusM - radiusM - shelfM);
    const distance = clearance + reach * (maxRadius - clearance);

    const island = {
      id: `isla-${index + 1}`,
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      radiusM,
      // S346: the outline, from the seed. A circle is the one shape that reads as a placeholder, so
      // every island carries her own harmonics and the coast has bays and headlands.
      shape: islandShape(source, salt + 4),
      // A per-island wobble so two islands of the same radius do not read as two copies. It only
      // changes how fast the shelf falls away, never whether there is a shelf.
      shelfM,
    };

    // An island that would spill over the edge of the chart is pulled in. The chart has to stay
    // closed (S337): a coast hanging over the rim would be a hole in the world.
    const limit = chartRadiusM - island.radiusM - island.shelfM;
    const reachable = Math.hypot(island.x, island.y);
    if (reachable > limit && reachable > 0) {
      const pull = limit / reachable;
      island.x *= pull;
      island.y *= pull;
    }
    islands.push(island);
  }

  return { seed: source.seed, islands };
}

/**
 * The outline of one island (S346): the harmonics that push her shore in and out.
 *
 * The player's words: "las islas tienen que tener formas aleatorias no geometricas". A circle is the
 * one shape that reads as a placeholder, so each island gets a handful of sine lobes whose phase and
 * size come from the seed. The same seed grows the same coast on every client, which is what lets
 * the rule and the drawing agree.
 *
 * Returned as plain numbers, not as a function, so an island survives being copied, logged or
 * serialised without carrying a closure.
 */
function islandShape(world, salt) {
  const harmonics = [];
  const count = Math.max(1, Math.round(TERRAIN.shapeHarmonics));
  for (let index = 0; index < count; index += 1) {
    // Each lobe: how many times it repeats around the island, where it starts, how big it is.
    //
    // The lowest frequency is THREE, never two: measured on a capture, a two-lobe outline is an oval,
    // and an oval is as geometric as a circle. A coast needs at least three headlands before it
    // stops reading as a stretched circle.
    harmonics.push({
      frequency: index + 3,
      phase: spreadRng(world, salt + index * 3) * Math.PI * 2,
      // Bigger lobes are the bays; the small ones only roughen the rim. The decay is gentle on
      // purpose: a fast decay leaves the lowest lobe alone, which is how an oval happens.
      amplitude: (TERRAIN.shapeAmount / (1 + index * 0.45)) * (0.6 + spreadRng(world, salt + index * 3 + 1) * 0.8),
    });
  }
  return { harmonics };
}

/**
 * How far out an island's shore runs at a bearing, in metres (S346).
 *
 * One function, used by the depth rule AND by the drawing, so a hull that cannot enter a bay is a
 * bay the player sees. `radiusM` stays the island's nominal size: the shore wobbles around it.
 */
export function shoreRadiusAt(island, angle) {
  const radiusM = Number(island?.radiusM);
  if (!Number.isFinite(radiusM) || radiusM <= 0) return 0;
  const harmonics = Array.isArray(island?.shape?.harmonics) ? island.shape.harmonics : [];
  if (harmonics.length === 0) return radiusM;
  const theta = Number.isFinite(Number(angle)) ? Number(angle) : 0;
  let wobble = 0;
  let total = 0;
  for (const lobe of harmonics) {
    const frequency = Number(lobe?.frequency);
    const amplitude = Number(lobe?.amplitude);
    const phase = Number(lobe?.phase);
    if (!Number.isFinite(frequency) || !Number.isFinite(amplitude)) continue;
    wobble += Math.sin(theta * frequency + (Number.isFinite(phase) ? phase : 0)) * amplitude;
    total += Math.abs(amplitude);
  }
  // Normalised so the sum of the lobes can never make the shore negative or double the island.
  const scale = total > 0 ? wobble / Math.max(1, total) : 0;
  const shore = radiusM * (1 + scale * Math.max(0, TERRAIN.shapeAmount));
  // A shore always has a size: a bay that closed on itself would be a hole in the world.
  return Math.max(radiusM * 0.35, shore);
}

/**
 * How deep the water is at a point, in metres (S339).
 *
 * Positive is water, zero is the waterline, negative is land. One figure answers every question the
 * rest of the game asks: a hull compares it to her draft, the screen turns it into a colour, and a
 * shipyard asks whether a beach is deep enough for the deepest hull.
 *
 * The falloff is a smoothstep across the shelf, so the depth is continuous: a hull never crosses an
 * invisible step, and the screen can draw a gradient without banding.
 */
export function depthAt(terrain, x, y) {
  const px = Number(x);
  const py = Number(y);
  if (!Number.isFinite(px) || !Number.isFinite(py)) return openDepth();

  let deepest = openDepth();
  for (const island of terrainIslands(terrain)) {
    const radiusM = Number(island?.radiusM);
    if (!Number.isFinite(radiusM) || radiusM <= 0) continue;
    const shelfM = Number.isFinite(Number(island.shelfM)) ? Number(island.shelfM) : TERRAIN.shelfM;
    const distance = Math.hypot(px - Number(island.x), py - Number(island.y));
    // Outside this island's reach the sea keeps whatever the next island says, so the shallowest
    // water wins: two overlapping shelves do not cancel each other.
    if (distance > radiusM * 1.6 + shelfM) continue;

    // S346: the shore is the island's own outline at this bearing, not a circle. Asking the shape
    // here is what makes the rule and the drawing agree: the bay a hull cannot enter is the bay the
    // player sees.
    const bearing = Math.atan2(py - Number(island.y), px - Number(island.x));
    const shore = shoreRadiusAt(island, bearing);

    // S347: the shoal is a band with a width of its own, and it is the water a small hull can use.
    // The depth is not one ramp from the sand to the open sea: inside the band it stays shallow, and
    // past it the water falls away. Asking the width here is what makes the refuge real instead of a
    // decoration of the drawing.
    const shoalM = shoalWidthAt(island, bearing);

    // Inside the island the land rises; across the shelf the water falls away to the open sea.
    const depth = distance <= shore
      ? -(1 - distance / shore) * TERRAIN.inlandRiseM
      : depthAcrossShelf(distance - shore, shoalM, shelfM);
    if (depth < deepest) deepest = depth;
  }
  return deepest;
}

/** Land is anything the waterline covers (S337): zero depth is already ashore. */
export function isLand(terrain, x, y) {
  return depthAt(terrain, x, y) <= 0;
}

/**
 * A beach is water shallow enough to touch the sand and deep enough to float a hull (S341).
 *
 * This is the band a shipyard needs: her quay has to stand on land and her water has to take the
 * deepest hull in the catalogue, so "beach" is a question about depth, not about distance.
 */
export function isBeach(terrain, x, y, { minDepthM = TERRAIN.shoreDepthM } = {}) {
  const depth = depthAt(terrain, x, y);
  return depth > 0 && depth < openDepth() && depth >= minDepthM;
}

/** Hermite smoothstep on [0, 1], clamped. Continuous slope at both ends, which is what stops banding. */
function smoothstep(t) {
  const x = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return x * x * (3 - 2 * x);
}
