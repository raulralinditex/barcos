/**
 * Two hulls cannot occupy the same patch of water (S283).
 *
 * The player asked for it (verbatim): "vamos a hacer ahora que no puedan dos barcos estar en la
 * misma posicion, los dibujos de los barcos no se pueden superponer", and chose the scope between
 * three options (verbatim): "Colisión real en el movimiento" — the water moves the hulls apart, it
 * is not a drawing tweak. She chose the radius too (verbatim): "Intermedio y configurable".
 *
 * Why the radius is NOT the drawn size: the sea is drawn at 0.4 px per metre (`PX_PER_M` in
 * `src/ui/sea.js`), and `shipDrawSize` gives a gran buque 105 px of length. That is 262 m of water
 * for a hull that measures 55 m: the drawings are deliberately oversized so a ship can be seen. A
 * radius of 262 m would mean two hulls could never come within half a kilometre, which ends
 * boarding and close formation. So the radius is the hull's own length, scaled by a factor the
 * settings screen owns (S284/S285).
 *
 * Pure and storage-free: the sea screen asks, this answers.
 */

/** The editable block, the same shape every other tuning constant has (S33, S220). */
export const COLLISION = {
  /**
   * How much of her own length a hull claims as radius.
   *
   * S289: it is 3.5, not 1, because the player's rule is about what she SEES (verbatim): "los
   * dibujos de los barcos no se pueden superponer". The sea is drawn at 0.4 px per metre, so a
   * zabra's 73 px drawing covers 182 m of water while her hull measures 26 m. A radius of her own
   * length separated the hulls at 52 m and left the drawings 130 m into each other — the rule
   * worked and nothing changed on screen, which is exactly what the player reported.
   *
   * At 3.5 two zabras keep 182 m and their drawings just touch.
   *
   * The consequence, chosen by the player (verbatim, between three options): "Factor alto y
   * formación como está". The formation puts escorts 120 m astern of the captain and 95 m apart
   * across the columns (`ESCORT.stationM`, `ESCORT.columnM`), so a squadron of zabras is now wider
   * than its stations and the line pushes against itself. That is deliberate: the drawings were
   * asked to stay apart, and the formation was asked to stay as it was.
   */
  factor: 3.5,
  /**
   * How many times a pass is repeated so a pile of hulls comes out clear.
   *
   * One pass separates every pair it looks at, but moving a hull for one neighbour can push her
   * into another, which is what a fleet entering a harbour looks like. Three passes is enough for
   * the formation the game actually sails in, and it is bounded on purpose: an unbounded loop over
   * a jammed crowd would spin forever inside a frame.
   */
  passes: 3,
};

const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);

/**
 * The radius one hull claims, in metres (S284). Zero means "not a hull for this rule" (S287).
 *
 * A hull with no readable length claims nothing: a wreck, a doubloon and a shipyard are not hulls,
 * and a broken record must not make the sea push people around.
 */
export function hullRadiusM(hull, { factor = COLLISION.factor } = {}) {
  const length = Number(hull?.lengthM);
  if (!isFiniteNumber(length) || length <= 0) return 0;
  const scale = Number(factor);
  // S291: a factor of zero would switch the rule off for every hull, and the settings screen could
  // reach it. The player's rule is that two hulls never share a patch of water (S283), so a factor
  // that cannot separate anybody is not a setting: it falls back to the shipped one. Found in review
  // (R3-001, CRITICAL, confirmed by the provider's refuter).
  if (!isFiniteNumber(scale) || scale <= 0) return COLLISION.factor * length;
  return length * scale;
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
  // lets the result be written back to the exact entry it came from.
  const gathered = [];
  const collect = (entry) => {
    if (!entry || !isFiniteNumber(entry.x) || !isFiniteNumber(entry.y)) return -1;
    const lengthM = lengthOf(entry);
    if (!isFiniteNumber(lengthM)) return -1;
    gathered.push({ entry, x: entry.x, y: entry.y, lengthM });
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
function isHull(entry) {
  return Boolean(entry) && isFiniteNumber(entry.x) && isFiniteNumber(entry.y) && hullRadiusM(entry) > 0;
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
  const radii = list.map((entry) => (isHull(entry) ? hullRadiusM(entry, { factor }) : 0));
  const quays = readQuays(obstacles);

  for (let round = 0; round < rounds; round += 1) {
    for (let i = 0; i < list.length; i += 1) {
      if (radii[i] === 0) continue;
      for (let j = i + 1; j < list.length; j += 1) {
        if (radii[j] === 0) continue;
        const a = list[i];
        const b = list[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const needed = radii[i] + radii[j];
        const distance = Math.hypot(dx, dy);
        if (distance >= needed) continue;

        // Overlapping: each hull takes half of what is missing. Two hulls on the same point are
        // split along x, which is arbitrary and stable rather than undefined.
        const overlap = needed - distance;
        const ux = distance > 1e-9 ? dx / distance : 1;
        const uy = distance > 1e-9 ? dy / distance : 0;
        const shift = overlap / 2;
        a.x -= ux * shift;
        a.y -= uy * shift;
        b.x += ux * shift;
        b.y += uy * shift;
      }
      for (const quay of quays) {
        pushOffQuay(list[i], radii[i], quay);
      }
    }
  }

  return list;
}

/**
 * S289/S293: a fixed obstacle (a shipyard's quay) never moves. A hull that reaches it is pushed
 * radially out to the quay's edge plus her own radius. A hull exactly on the centre has no bearing,
 * so it is pushed along x, the same arbitrary and stable choice as two hulls on one point.
 */
function pushOffQuay(hull, hullRadius, quay) {
  const dx = hull.x - quay.x;
  const dy = hull.y - quay.y;
  const needed = quay.radiusM + hullRadius;
  const distance = Math.hypot(dx, dy);
  if (distance >= needed) return;
  const ux = distance > 1e-9 ? dx / distance : 1;
  const uy = distance > 1e-9 ? dy / distance : 0;
  hull.x = quay.x + ux * needed;
  hull.y = quay.y + uy * needed;
}

/** The fixed obstacles that count: a finite centre and a positive radius. Anything else is ignored. */
function readQuays(obstacles) {
  if (!Array.isArray(obstacles)) return [];
  return obstacles
    .filter((q) => q && isFiniteNumber(q.x) && isFiniteNumber(q.y) && isFiniteNumber(q.radiusM) && q.radiusM > 0)
    .map((q) => ({ x: q.x, y: q.y, radiusM: q.radiusM }));
}
