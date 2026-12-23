/**
 * Two hulls cannot occupy the same patch of water (S283).
 *
 * The player asked for it (verbatim): "vamos a hacer ahora que no puedan dos barcos estar en la
 * misma posicion, los dibujos de los barcos no se pueden superponer", and chose the scope between
 * three options (verbatim): "Colisión real en el movimiento" — the water moves the hulls apart, it
 * is not a drawing tweak. She chose the radius too (verbatim): "Intermedio y configurable".
 *
 * Why the rule is not a circle of the hull's own length: the sea is drawn at 0.4 px per metre, and
 * `shipDrawSize` gives a gran buque 105 px of length. That is 262 m of water for a hull that
 * measures 55 m: the drawings are deliberately oversized so a ship can be seen. A circle big enough
 * to keep two of those drawings apart is three times too wide for a hull, and a squadron sailing
 * line abreast looked like marbles bouncing off each other. So a hull claims the SHAPE she is drawn
 * with — a capsule of her drawn length and beam (S370) — scaled by a factor the settings screen
 * owns (S284/S285).
 *
 * Pure and storage-free: the sea screen asks, this answers.
 */

import { hullExtentM } from "./ship-size.js";

/** The editable block, the same shape every other tuning constant has (S33, S220). */
export const COLLISION = {
  /**
   * How much bigger than her drawn water a hull claims (S371).
   *
   * It used to be 3.5, and for one reason: the rule was a CIRCLE of the hull's own length, and a
   * circle cannot represent a long hull. The sea draws a hull seven times her real size, so a
   * circle big enough to keep two drawings apart was also three times too wide, and a squadron
   * side by side looked like marbles bouncing off each other.
   *
   * The rule is the drawn shape now (S370): a hull claims a capsule of the length and beam she is
   * drawn with. The drawing fits by construction, so the factor goes back to 1 and stays a knob the
   * settings screen owns (S284/S285).
   */
  factor: 1,
  /**
   * How many times a pass is repeated so a pile of hulls comes out clear.
   *
   * One pass separates every pair it looks at, but moving a hull for one neighbour can push her
   * into another, which is what a fleet entering a harbour looks like. It is bounded on purpose: an
   * unbounded loop over a jammed crowd would spin forever inside a frame.
   *
   * S370: it is 6, not 3. The rule is a capsule now, and a pile of three overlapping capsules is
   * solved by relaxation: measured, three passes left a 1.25 m residual, five left 0.08 m and six
   * left 0.02 m, which is under a pixel of water at the sea's own scale.
   */
  passes: 6,
};

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);

/**
 * The water one hull claims, in metres (S370, S371).
 *
 * A capsule: a segment of the hull's own long axis, as long as her drawn water minus her drawn beam
 * (so the two round ends add up to exactly the beam), with the drawn beam as radius. The ends are
 * round on purpose: a hard corner would catch on a corner and turn a nudge into a jolt.
 *
 * `radiusM` is the beam, the number a circular quay or an old caller can still use; `halfLengthM`
 * is how far the segment reaches along the hull from her centre. `null` means "not a hull for this
 * rule" (S287).
 */
export function hullShape(hull, { factor = COLLISION.factor } = {}) {
  const extent = hullExtentM(hull);
  if (!extent) return null;
  const scale = Number(factor);
  // S291: a factor that cannot separate anybody is not a setting: it falls back to the shipped one.
  const grow = isFiniteNumber(scale) && scale > 0 ? scale : COLLISION.factor;
  const radiusM = (extent.beamM / 2) * grow;
  const halfLengthM = Math.max(0, (extent.lengthM / 2 - extent.beamM / 2) * grow);
  return { radiusM, halfLengthM, lengthM: extent.lengthM * grow, beamM: extent.beamM * grow };
}

/**
 * The radius one hull claims, in metres (S284). Zero means "not a hull for this rule" (S287).
 *
 * It is her drawn BEAM now, not her drawn length: the circle this number describes is the round end
 * of the capsule, which is what a fixed circular obstacle (a quay, S289) has to answer to. A caller
 * that needs the whole shape asks `hullShape`.
 */
export function hullRadiusM(hull, { factor = COLLISION.factor } = {}) {
  const shape = hullShape(hull, { factor });
  return shape ? shape.radiusM : 0;
}

/** The two ends of a capsule, along the hull's own heading. */
function capsuleEnds(entry, shape) {
  const heading = Number.isFinite(entry?.heading) ? entry.heading : 0;
  const ux = Math.cos(heading);
  const uy = Math.sin(heading);
  return { ax: entry.x + ux * shape.halfLengthM, ay: entry.y + uy * shape.halfLengthM, bx: entry.x - ux * shape.halfLengthM, by: entry.y - uy * shape.halfLengthM, ux, uy };
}

/**
 * How far two capsules overlap, and the direction that separates them (S370).
 *
 * Both are capsules, so the shortest distance between them is the shortest distance between their
 * two core segments: that distance is the same problem a circle pair solves, only over segments. If
 * the segments cross, the overlap is the whole sum of the two radii and the push is along the
 * direction that takes the centres apart, which is what a real pile does.
 */
function capsuleOverlap(a, b, shapeA, shapeB) {
  const endsA = capsuleEnds(a, shapeA);
  const endsB = capsuleEnds(b, shapeB);
  const closest = segmentDistance(endsA, endsB);
  const needed = shapeA.radiusM + shapeB.radiusM;
  if (closest.distance >= needed) return null;
  const ux = closest.distance > 1e-9 ? closest.ux : 1;
  const uy = closest.distance > 1e-9 ? closest.uy : 0;
  return { overlap: needed - closest.distance, ux, uy };
}

/** The shortest distance between two segments, and the direction from the first to the second. */
function segmentDistance(a, b) {
  const between = (p, q) => Math.hypot(q.x - p.x, q.y - p.y);
  const pointSegment = (p, s, e) => {
    const ex = e.x - s.x;
    const ey = e.y - s.y;
    const lengthSq = ex * ex + ey * ey;
    const t = lengthSq > 1e-12 ? Math.min(1, Math.max(0, ((p.x - s.x) * ex + (p.y - s.y) * ey) / lengthSq)) : 0;
    const cx = s.x + ex * t;
    const cy = s.y + ey * t;
    return { x: cx, y: cy, distance: Math.hypot(p.x - cx, p.y - cy) };
  };
  const cross = (p1, p2, p3, p4) => {
    const d = (p2.x - p1.x) * (p4.y - p3.y) - (p2.y - p1.y) * (p4.x - p3.x);
    if (Math.abs(d) < 1e-12) return null;
    const t = ((p3.x - p1.x) * (p4.y - p3.y) - (p3.y - p1.y) * (p4.x - p3.x)) / d;
    const u = ((p3.x - p1.x) * (p2.y - p1.y) - (p3.y - p1.y) * (p2.x - p1.x)) / d;
    if (t < 0 || t > 1 || u < 0 || u > 1) return null;
    return { x: p1.x + (p2.x - p1.x) * t, y: p1.y + (p2.y - p1.y) * t };
  };

  const segA = [{ x: a.ax, y: a.ay }, { x: a.bx, y: a.by }];
  const segB = [{ x: b.ax, y: b.ay }, { x: b.bx, y: b.by }];
  const hit = cross(segA[0], segA[1], segB[0], segB[1]);
  if (hit) {
    // The cores cross: there is no direction between them. Separate along the line of the centres.
    const dx = b.ax + b.bx - (a.ax + a.bx);
    const dy = b.ay + b.by - (a.ay + a.by);
    const length = Math.hypot(dx, dy);
    return { distance: 0, ux: length > 1e-9 ? dx / length : 1, uy: length > 1e-9 ? dy / length : 0 };
  }

  const candidates = [];
  for (const point of segA) {
    const at = pointSegment(point, segB[0], segB[1]);
    candidates.push({ from: point, to: at, distance: at.distance });
  }
  for (const point of segB) {
    const at = pointSegment(point, segA[0], segA[1]);
    candidates.push({ from: at, to: point, distance: at.distance });
  }
  const best = candidates.reduce((low, one) => (one.distance < low.distance ? one : low));
  if (best.distance < 1e-9) return { distance: best.distance, ux: 1, uy: 0 };
  return {
    distance: best.distance,
    ux: (best.to.x - best.from.x) / best.distance,
    uy: (best.to.y - best.from.y) / best.distance,
  };
}

/**
 * How far the hull has to move so her capsule clears a fixed circle: the closest approach between a
 * segment and a point (S289).
 */
function segmentToPointDistance(a, shape, point) {
  const ends = capsuleEnds(a, shape);
  const ex = ends.bx - ends.ax;
  const ey = ends.by - ends.ay;
  const lengthSq = ex * ex + ey * ey;
  const t = lengthSq > 1e-12 ? Math.min(1, Math.max(0, ((point.x - ends.ax) * ex + (point.y - ends.ay) * ey) / lengthSq)) : 0;
  const cx = ends.ax + ex * t;
  const cy = ends.ay + ey * t;
  return { x: cx, y: cy, distance: Math.hypot(point.x - cx, point.y - cy) };
}

/**
 * The sea's hulls, with any pair that overlaps pushed apart (S311).
 *
 * The screen used to do this itself (`src/ui/sea.js:3530`): gather the hulls out of four different
 * state fields, call `separateHulls`, write the corrected positions back into the live objects and
 * re-assemble `state.world` by hand. That wrapper is the one thing a headless tick cannot use,
 * because it reads the browser's `state` — and it is the reason a server could not share the rule.
 *
 * This is the same separation, over the world record instead of over the screen. Pure: the world
 * passed in is never touched, and the one returned is a new record. `resolveLength` is how a hull
 * entry (which carries a `hullId`, not a `lengthM`) finds her own length; the screen passes the
 * catalogue's reader, and a test can pass its own.
 *
 * The groups are the ones the sea has always separated: the helm's squadron, the other squadrons,
 * and the enemy sails. A treasure, a wreck and a shipyard are not hulls (S287) and keep their water.
 */
export function separateHullsInWorld(world, { resolveLength, ...options } = {}) {
  if (!world || typeof world !== "object") return world;
  const lengthOf = (entry) => {
    if (!entry || typeof entry !== "object") return undefined;
    if (isFiniteNumber(entry.lengthM)) return entry.lengthM;
    return typeof resolveLength === "function" ? resolveLength(entry) : undefined;
  };

  // Every hull that shares the water, in the order the screen gathered them. The index is what
  // lets the result be written back to the exact entry it came from. The HEADING travels with the
  // position: the capsule is oriented along it (S370), so a gathered entry without it would be a
  // hull lying east-west no matter which way she points.
  const gathered = [];
  const collect = (entry) => {
    if (!entry || !isFiniteNumber(entry.x) || !isFiniteNumber(entry.y)) return -1;
    const lengthM = lengthOf(entry);
    if (!isFiniteNumber(lengthM)) return -1;
    gathered.push({
      entry,
      x: entry.x,
      y: entry.y,
      lengthM,
      heading: isFiniteNumber(entry.heading) ? entry.heading : 0,
    });
    return gathered.length - 1;
  };

  const shipAt = collect(world.ship);
  const escortsAt = (Array.isArray(world.escorts) ? world.escorts : []).map(collect);
  const squadronsAt = (Array.isArray(world.squadrons) ? world.squadrons : []).map((squadron) => ({
    shipAt: collect(squadron?.ship),
    escortsAt: (Array.isArray(squadron?.escorts) ? squadron.escorts : []).map(collect),
  }));
  const encountersAt = (Array.isArray(world.encounters) ? world.encounters : []).map((encounter) =>
    encounter?.type === "enemy" ? collect(encounter) : -1,
  );

  if (gathered.length < 2) return world;

  const moved = separateHulls(gathered, options);
  // Write the corrected positions into copies of the entries, never into the caller's objects.
  const at = (index) => {
    if (index < 0 || index >= moved.length) return null;
    const before = gathered[index];
    const after = moved[index];
    if (after.x === before.x && after.y === before.y) return null;
    return { x: after.x, y: after.y };
  };
  const applyTo = (entry, index) => {
    const shift = at(index);
    return shift ? { ...entry, x: shift.x, y: shift.y } : entry;
  };

  return {
    ...world,
    ship: applyTo(world.ship, shipAt),
    escorts: (Array.isArray(world.escorts) ? world.escorts : []).map((entry, i) => applyTo(entry, escortsAt[i])),
    squadrons: (Array.isArray(world.squadrons) ? world.squadrons : []).map((squadron, i) => {
      const marks = squadronsAt[i] ?? { shipAt: -1, escortsAt: [] };
      if (!squadron || typeof squadron !== "object") return squadron;
      return {
        ...squadron,
        ship: applyTo(squadron.ship, marks.shipAt),
        escorts: (Array.isArray(squadron.escorts) ? squadron.escorts : []).map((entry, j) =>
          applyTo(entry, marks.escortsAt[j] ?? -1),
        ),
      };
    }),
    encounters: (Array.isArray(world.encounters) ? world.encounters : []).map((entry, i) =>
      encountersAt[i] >= 0 ? applyTo(entry, encountersAt[i]) : entry,
    ),
  };
}

/** Whether an entry of the sea's lists is a hull this rule applies to (S287). */
function isHull(entry, factor) {
  return Boolean(entry) && isFiniteNumber(entry.x) && isFiniteNumber(entry.y) && hullShape(entry, { factor }) !== null;
}

/**
 * The same hulls, with any pair that overlaps pushed apart (S283, S286).
 *
 * The push moves positions and nothing else: a hull keeps her heading and her speed, because being
 * shoved aside is not being stopped (S286). Stopping is what would jam a squadron in a corner and
 * make the helm feel dead.
 *
 * Two hulls exactly on top of each other have no bearing to separate along, so they are split along
 * the x axis — arbitrary but stable, and it never leaves them welded.
 *
 * Entries that are not hulls are returned untouched, in their original order (S287).
 */
export function separateHulls(
  hulls,
  { factor = COLLISION.factor, passes = COLLISION.passes, obstacles = [] } = {},
) {
  const list = Array.isArray(hulls) ? hulls.map((entry) => ({ ...entry })) : [];
  const rounds = Math.max(0, Math.floor(Number(passes) || 0));
  const shapes = list.map((entry) => (isHull(entry, factor) ? hullShape(entry, { factor }) : null));
  const quays = readQuays(obstacles);

  for (let round = 0; round < rounds; round += 1) {
    for (let i = 0; i < list.length; i += 1) {
      if (!shapes[i]) continue;
      for (let j = i + 1; j < list.length; j += 1) {
        if (!shapes[j]) continue;
        const hit = capsuleOverlap(list[i], list[j], shapes[i], shapes[j]);
        if (!hit) continue;

        // Overlapping: each hull takes half of what is missing, along the direction that separates
        // the two capsules. Two hulls on the same point are split along x, which is arbitrary and
        // stable rather than undefined.
        const shift = hit.overlap / 2;
        list[i].x -= hit.ux * shift;
        list[i].y -= hit.uy * shift;
        list[j].x += hit.ux * shift;
        list[j].y += hit.uy * shift;
      }
      for (const quay of quays) {
        pushOffQuay(list[i], shapes[i], quay);
      }
    }
  }

  return list;
}

/**
 * S289/S293: a fixed obstacle (a shipyard's quay) never moves. A hull that reaches it is pushed
 * radially out to the quay's edge plus the reach of her own capsule (S370): her round end, not her
 * centre, has to clear the quay. A hull exactly on the centre has no bearing, so it is pushed along
 * x, the same arbitrary and stable choice as two hulls on one point.
 */
function pushOffQuay(hull, shape, quay) {
  const closest = segmentToPointDistance(hull, shape, quay);
  const needed = quay.radiusM + shape.radiusM;
  if (closest.distance >= needed) return;
  const dx = hull.x - quay.x;
  const dy = hull.y - quay.y;
  const fromCentre = Math.hypot(dx, dy);
  const ux = fromCentre > 1e-9 ? dx / fromCentre : 1;
  const uy = fromCentre > 1e-9 ? dy / fromCentre : 0;
  // Move her out along the bearing of her centre from the quay, by exactly what she is missing.
  const missing = needed - closest.distance;
  hull.x += ux * missing;
  hull.y += uy * missing;
}

/** The fixed obstacles that count: a finite centre and a positive radius. Anything else is ignored. */
function readQuays(obstacles) {
  if (!Array.isArray(obstacles)) return [];
  return obstacles
    .filter((q) => q && isFiniteNumber(q.x) && isFiniteNumber(q.y) && isFiniteNumber(q.radiusM) && q.radiusM > 0)
    .map((q) => ({ x: q.x, y: q.y, radiusM: q.radiusM }));
}
