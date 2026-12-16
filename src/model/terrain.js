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

import { spreadRng, WORLD } from "./world.js";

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
};

/** The depth the open sea has, clamped to something a rule can compare. */
const openDepth = () => (Number.isFinite(TERRAIN.openSeaDepthM) ? TERRAIN.openSeaDepthM : 60);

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
    const maxRadius = Math.max(clearance, WORLD.radiusM - radiusM - shelfM);
    const distance = clearance + reach * (maxRadius - clearance);

    const island = {
      id: `isla-${index + 1}`,
      x: Math.cos(angle) * distance,
      y: Math.sin(angle) * distance,
      radiusM,
      // A per-island wobble so two islands of the same radius do not read as two copies. It only
      // changes how fast the shelf falls away, never whether there is a shelf.
      shelfM,
    };

    // An island that would spill over the edge of the chart is pulled in. The chart has to stay
    // closed (S337): a coast hanging over the rim would be a hole in the world.
    const limit = WORLD.radiusM - island.radiusM - island.shelfM;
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
    if (distance > radiusM + shelfM) continue;

    // Inside the island the land rises; across the shelf the water falls away to the open sea.
    const depth = distance <= radiusM
      ? -(1 - distance / radiusM) * TERRAIN.inlandRiseM
      : TERRAIN.shoreDepthM + smoothstep((distance - radiusM) / shelfM) * (openDepth() - TERRAIN.shoreDepthM);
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
