/**
 * World model: concentric difficulty zones, ship movement and encounters.
 *
 * Pure, deterministic and UI-free: given the same seed and inputs it always produces
 * the same sea, which is what makes it testable. The UI renders and mutates a world
 * object; it never decides game rules on its own.
 *
 * Heading convention: 0 points east, positive angles turn clockwise on screen
 * (canvas y grows downward). Distances are metres; speeds are knots.
 */

import { ZONES, HULLS, SHIPYARDS, hullById, shipyardAt, shipyardById } from "../data/naval-data.js";
import { advanceRng, mulberry32, spreadRng } from "./spread.js";
import { gateByDepth, nearestWater, runsAgroundAt, seawardBearing, shipyardsFor, terrainFor } from "./depth-rule.js";
import { enemiesPerZone, normaliseLevel } from "./levels.js";
import { DEFAULT_MODE_ID, modeById, modeOf } from "./modes/index.js";
import { DEFAULT_FORMATION_ID, ESCORT, createEscort, escortStation, formationById, formationExtents, stepEscort } from "./formation.js";
import { escortOrders } from "./escort-ai.js";
import { sailFor } from "./orders.js";
import { seaSquadrons, shipsSailingAtSea, squadrons } from "./fleet.js";
import { enemyPressure } from "./conquest-pressure.js";
import * as garrisonModule from "./garrison.js";
import { advanceGarrisonClock, producingYards } from "./garrison.js";
import { bindGarrison } from "./modes/conquest.js";

// S257: the conquest mode reads its garrison through the module. It used to bind it with a lazy
// import, so the first frames of a sea — and any sea read before that import resolved — fell back to
// the flat cap and spawned sails around the captain instead of beside their yards. The world already
// depends on the garrison and on the mode registry, so binding it here adds no new import cycle.
bindGarrison(garrisonModule);
import { referenceSpeedKn } from "./ship-model.js";
import {
  effortStep,
  hasOarBanks,
  oarSpeedKn,
  oarTurnFactor,
  rowingTarget,
  speedUnderOars,
} from "./oars.js";
import { windAt, windEffect } from "./wind.js";
import { FOG, discoveredWith, fogEnabled, normaliseDiscovered, serializeDiscovered } from "./fog.js";

export const KN_TO_MS = 1852 / 3600;

/**
 * How far from her yard a garrison sail LOOPS when she has nobody to fight (S422).
 *
 * The player's request (verbatim, L1): "ahora, todos los barcos enemigos estan varados en la costa, y
 * solo se mueven si ven a un barco mio, que habria que hacer para que estos barcos tuvieran un poco de
 * movimiento alrededor de su astillero?". Her decision (L2): "Varado + loiter con radio
 * (recomendado)" and "Radio medio y configurable".
 *
 * Before this, the drift heading was drawn ONCE at birth (`spawnOne`) and nothing but the leash, the
 * safe zone and the disengage ever rewrote it, so a sail nobody fought held one bearing until the
 * shore took her. Now she loops the band of water around her own yard at this radius.
 *
 * It ships WELL INSIDE `GARRISON_PATROL_M` on purpose: the leash is a backstop for the exceptional
 * case, and a patrol that needed it every few seconds would be the leash doing the sailing.
 */
export const GARRISON_LOITER_M = 600;

export const WORLD = {
  radiusM: 5200,
  pickupRadiusM: 60,
  /** Rudder authority, rad/s at full helm. */
  maxTurnRate: 0.55,
  /** Gameplay multiplier over real speed, so a 6-knot galleon crosses the coastal band in about half a minute. */
  arcadeScale: 12,
  /** Fraction of max speed gained per second while accelerating. */
  accelerationRate: 0.25,
  /** Encounters appear inside a ring at this distance from the ship. */
  spawnRadiusM: 2600,
  despawnRadiusM: 3400,
  /**
   * Past this distance a ship in combat gives up the chase (S58). It sits well outside
   * the engage radius, so a fight cannot flicker on and off at the edge.
   */
  disengageRadiusM: 4600,
  /**
   * A sail that was in combat and gave up the chase is forgotten much later than a
   * passing one (S58): it is not erased the instant it disengages, which is exactly
   * what read as "the enemy forgot me".
   */
  disengagedDespawnRadiusM: 10200,
  /** Base treasure value before the zone loot factor, in gold. */
  treasureBaseGold: [50, 100],
  /**
   * Water around the home port that no hostile may enter (S66). The port itself is
   * 110 m; the zone is wide enough to cover the approach, so a player can repair and
   * resupply without a fight parked on the quay.
   */
  safeZoneM: 300,
  /**
   * How far from her yard a garrison sail loops when she has nobody to fight (S422).
   *
   * A live tuning number like every other design constant (S79), and deliberately shorter than
   * `GARRISON_PATROL_M`: the patrol contains the sail, so the leash rarely has to intervene.
   */
  garrisonLoiterM: GARRISON_LOITER_M,
};

/** The safe zone around the home port, readable on its own (S66). */
export const SAFE_ZONE = WORLD;

/** Radius of the safe zone right now, reading the live setting (S66). */
export function safeZoneRadiusM() {
  const radius = Number(WORLD.safeZoneM);
  return Number.isFinite(radius) && radius > 0 ? radius : 0;
}

/**
 * Whether a position lies inside the safe zone around the home port (S66). The edge
 * counts as inside, so a hostile cannot park on the line. A broken position fails
 * closed: an unknown position is never handed protection.
 */
export function insideSafeZone(position) {
  const x = Number(position?.x);
  const y = Number(position?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
  const radius = safeZoneRadiusM();
  if (radius <= 0) return false;
  return Math.hypot(x, y) <= radius;
}

/**
 * The nearest point outside the safe zone along the bearing from the yard (S66). An
 * enemy that drifts or is shoved into the zone is put back on its own line out, so it
 * is pushed the way it came instead of being teleported sideways. A position already
 * outside, or a broken one, comes back unchanged.
 */
export function clampToSafeZone(position) {
  const x = Number(position?.x);
  const y = Number(position?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return position;
  const radius = safeZoneRadiusM();
  if (radius <= 0) return position;
  const distance = Math.hypot(x, y);
  if (distance >= radius) return position;
  // At the yard itself there is no bearing to keep: pick due north so the result is a
  // real point instead of a division by zero.
  if (distance < 1e-6) return { ...position, x: 0, y: radius };
  const scale = radius / distance;
  return { ...position, x: x * scale, y: y * scale };
}

/**
 * A spawn point at `distanceM` from the yard on `angle`, never inside the safe zone
 * (S66). Enemies must appear in open water, so a spawn that would land in the zone is
 * pushed out to its edge.
 */
export function spawnOutsideSafeZone(angle, distanceM) {
  const distance = Number.isFinite(distanceM) ? Math.max(0, distanceM) : 0;
  const point = { x: Math.cos(angle) * distance, y: Math.sin(angle) * distance };
  const radius = safeZoneRadiusM();
  if (radius <= 0) return point;
  const current = Math.hypot(point.x, point.y);
  if (current > radius) return point;
  // A metre clear of the line, because the edge itself counts as inside: a hostile
  // parked exactly on it would still be able to fire into the yard.
  const safeDistance = radius + 1;
  if (current < 1e-6) return { x: Math.cos(angle) * safeDistance, y: Math.sin(angle) * safeDistance };
  const scale = safeDistance / current;
  return { x: point.x * scale, y: point.y * scale };
}

export const ZONE_BANDS = [
  { id: "costera", maxRadiusM: 1200, encounters: 10, enemyShare: 0.15 },
  { id: "abierto", maxRadiusM: 3200, encounters: 16, enemyShare: 0.45 },
  // The outer band is the edge of the world. It is resolved at call time instead of
  // copied here, because the settings screen can change WORLD.radiusM (S33).
  { id: "abismo", encounters: 22, enemyShare: 0.6, edge: true },
];

/** Radius of one band, reading the live world radius for the outermost one. */
function bandRadius(band) {
  return band.edge ? WORLD.radiusM : band.maxRadiusM;
}

/** Hulls an enemy sail can use in each zone; deeper water means harder ships. */
export const ENEMY_POOLS = {
  costera: ["patache", "carabela-latina", "jacht", "zabra", "galeon-pequeno", "fluyt"],
  abierto: ["zabra", "galeon-pequeno", "fluyt", "nao-armada", "galeon-guerra", "gran-mercante"],
  abismo: ["nao-armada", "galeon-guerra", "gran-mercante", "galeaza", "gran-galeon", "gran-buque-real"],
};

/**
 * The dice live in `spread.js` and are re-exported here, so every caller that has always asked
 * `world.js` keeps working. They moved because the terrain needs `spreadRng` and `world.js` needs the
 * terrain: importing each other is a cycle, and a module with no dependencies of its own breaks it
 * without moving a single number. The values are identical — same seed, same draw, same sea.
 *
 * The import above is what binds the names here: a re-export alone hands them to callers without
 * defining them in this module, and `world.js` uses all three of them itself.
 */
export { advanceRng, mulberry32, spreadRng } from "./spread.js";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

const normalizeAngle = (angle) => {
  let a = angle % (Math.PI * 2);
  if (a > Math.PI) a -= Math.PI * 2;
  if (a < -Math.PI) a += Math.PI * 2;
  return a;
};

const moveToward = (current, target, maxDelta) => {
  if (Math.abs(target - current) <= maxDelta) return target;
  return current + Math.sign(target - current) * maxDelta;
};

/** Zone for a distance from the origin, merging the band tuning with the data table. */
export function zoneAtRadius(radiusM) {
  const band =
    ZONE_BANDS.find((b) => radiusM < bandRadius(b)) ?? ZONE_BANDS[ZONE_BANDS.length - 1];
  const zone = ZONES.find((z) => z.id === band.id);
  return { ...zone, ...band, maxRadiusM: bandRadius(band) };
}

/**
 * One zone of water by her id (S258), or null.
 *
 * The sea needs a band's own record when it seeds a zone nobody is standing in: `zoneAtRadius`
 * answers "which water is this point in", and a garrison needs the other direction.
 */
export function zoneById(zoneId) {
  const band = ZONE_BANDS.find((b) => b.id === zoneId);
  if (!band) return null;
  const zone = ZONES.find((z) => z.id === band.id);
  return { ...zone, ...band, maxRadiusM: bandRadius(band) };
}

/**
 * The zone a shipyard trades in, read from her position (S112). It lives here and not in
 * the data table because the band a position falls in is the world's rule, not a fact
 * about the yard: one function answers "which water is this?" for every caller.
 *
 * A yard with a broken position has no zone, and a yard with no zone has no market. This
 * never guesses a default: an unknown yard must not silently trade at coastal prices.
 */
export function shipyardZone(yard) {
  if (!yard || !Number.isFinite(yard.x) || !Number.isFinite(yard.y)) return null;
  return zoneAtRadius(Math.hypot(yard.x, yard.y));
}

/** The shipyard holding `position`, or null in open water (S112). */
export function currentShipyard(position, world = null) {
  // S348: the yards of THIS sea. `shipyardAt` in the data module walks the authored table, whose
  // coordinates predate the islands, so a hull tied up at a placed yard was told she was in open
  // water — and a hull in the table's old spot was told she was in a harbour that is not there.
  const x = Number(position?.x);
  const y = Number(position?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  for (const yard of shipyardsOf(world)) {
    const radius = Number.isFinite(yard.mooringM) && yard.mooringM > 0 ? yard.mooringM : 0;
    if (Math.hypot(x - yard.x, y - yard.y) <= radius) return yard;
  }
  return null;
}

/**
 * Every squadron afloat, the active one first (S155-C).
 *
 * The sea stopped being one captain: the player asked to see them all and pick one with
 * the mouse (verbatim): "las podremos ver en el mar, con el raton podremos seleccionar una
 * y moverla". The active squadron is the one already stored in `ship`/`escorts`, so the
 * helm, the keys, the HUD and the combat code keep reading the same two fields they always
 * read, and switching squadrons is a swap instead of a second source of truth.
 *
 * A broken or missing list yields just the active squadron, which is the sea a save
 * written before this rule has.
 */
export function afloatSquadrons(world) {
  const base = world && typeof world === "object" ? world : {};
  const others = Array.isArray(base.squadrons) ? base.squadrons.filter(isSquadron) : [];
  const activeId = typeof base.activeId === "string" ? base.activeId : null;
  const active = isShip(base.ship)
    ? {
        id: activeId ?? "captain",
        ship: base.ship,
        escorts: Array.isArray(base.escorts) ? base.escorts.filter(isShip) : [],
        order: normaliseOrder(base.order),
      }
    : null;
  const rest = others
    .filter((squadron) => !active || squadron.id !== active.id)
    .map((squadron) => ({
      ...squadron,
      escorts: Array.isArray(squadron.escorts) ? squadron.escorts.filter(isShip) : [],
      order: normaliseOrder(squadron.order),
    }));
  return active ? [active, ...rest] : rest;
}

/** A squadron record: a captain with her own position, her escorts and her orders. */
function isSquadron(value) {
  return Boolean(value) && typeof value === "object" &&
    typeof value.id === "string" && isShip(value.ship);
}

/** A hull on the sea: a position and a heading the renderer can trust. */
function isShip(value) {
  return Boolean(value) && typeof value === "object" &&
    Number.isFinite(value.x) && Number.isFinite(value.y);
}

/**
 * A squadron's standing orders (S155-D). `throttle` is how much sail she carries and `turn`
 * is the helm she holds; a squadron the player is not steering keeps the last order she was
 * given, which is the whole point of a sea with more than one command on it.
 *
 * S264-A: and she keeps her DESTINATION too. A destination cannot be written as a helm and a
 * sail — the helm that reaches a point is `steerTowards`, which the sea computes every tick — so
 * the record carries the point and the kind of trip. A save written before this rule has neither
 * field, and `normaliseOrder` drops them: an old voyage opens exactly as it did.
 */
function normaliseOrder(order) {
  const throttle = Number(order?.throttle);
  const turn = Number(order?.turn);
  const next = {
    throttle: Number.isFinite(throttle) ? Math.min(1, Math.max(0, throttle)) : 0,
    turn: Number.isFinite(turn) ? Math.min(1, Math.max(-1, turn)) : 0,
  };
  const destination = normaliseDestination(order?.destination);
  if (destination) next.destination = destination;
  // S264-D: the grace is the squadron's own clock, so it survives the normaliser. Dropping it here
  // reset the margin on every tick and the grace never ran out.
  const grace = Number(order?.graceLeftS);
  if (Number.isFinite(grace) && grace >= 0) next.graceLeftS = grace;
  return next;
}

/**
 * A destination a squadron keeps sailing after she loses the helm (S264-A), or null.
 *
 * The shape is the one `orders.js` already uses: the kind of trip, the point, the yard a trade
 * trip is making for (S406) and the buoy ids a pick-up round named. A point that is not a point is
 * not a destination, so a broken record is a squadron with no trip instead of a throw in the
 * middle of the frame.
 */
function normaliseDestination(value) {
  if (!value || typeof value !== "object") return null;
  if (!Number.isFinite(value.x) || !Number.isFinite(value.y)) return null;
  // S406: a merchant's TRADE trip is a destination with a yard's id on it, and it travels in her
  // record exactly as a plain one does. Dropping it here is what made a parked merchant lose her
  // port after the handover grace and stop dead on the water (the player's report, verbatim: "la
  // primera despues de estar un tiempo, pierde el destino y se queda quieta").
  const kind =
    value.kind === "pickUp"
      ? "pickUp"
      : value.kind === "destination"
        ? "destination"
        : value.kind === "trade"
          ? "trade"
          : null;
  if (!kind) return null;
  const ids = Array.isArray(value.ids) ? value.ids.filter((id) => Number.isFinite(id)) : [];
  return {
    kind,
    x: value.x,
    y: value.y,
    ...(kind === "trade" && typeof value.yardId === "string" ? { yardId: value.yardId } : {}),
    ...(kind === "trade" && Number.isFinite(value.radiusM) && value.radiusM > 0 ? { radiusM: value.radiusM } : {}),
    ...(Number.isFinite(value.targetId) ? { targetId: value.targetId } : {}),
    ...(ids.length > 0 ? { ids } : {}),
  };
}

/**
 * Hand the helm to another squadron (S155-D/E). Nothing is moved and nothing is rebuilt:
 * the chosen squadron takes the fields the sea reads as active, and the one that had them
 * goes back into the list with her own position and her own standing orders.
 *
 * An id that is not afloat changes nothing, because a click on empty water is not an order.
 */
export function withActiveSquadron(world, squadronId) {
  const base = world && typeof world === "object" ? world : {};
  const all = afloatSquadrons(base);
  const chosen = all.find((squadron) => squadron.id === squadronId);
  const active = all[0];
  if (!chosen || !active || chosen.id === active.id) return base;
  return {
    ...base,
    activeId: chosen.id,
    ship: chosen.ship,
    escorts: chosen.escorts,
    order: chosen.order,
    squadrons: all.filter((squadron) => squadron.id !== chosen.id),
  };
}

/**
 * The captain nearest to `point`, within `radiusM` (S155-E). The mouse picks captains, not
 * escorts: a click on a hull under someone else's command is a click on the water she
 * happens to be floating in. Outside the radius nobody is selected, so clicking open sea
 * leaves the current command alone.
 */
export function nearestSquadron(world, point, radiusM = WORLD.pickupRadiusM) {
  const x = Number(point?.x);
  const y = Number(point?.y);
  const radius = Number(radiusM);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius) || radius <= 0) return null;
  let best = null;
  let bestDistance = radius;
  for (const squadron of afloatSquadrons(world)) {
    const distance = Math.hypot(squadron.ship.x - x, squadron.ship.y - y);
    if (distance <= bestDistance) {
      best = squadron;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * The shipyard whose anchor a click on the sea names, or null (S163-G).
 *
 * The sea draws every yard of the table, but nothing read a click on one: the only way into
 * a shipyard was to sail into the home port and let the arrival rule fire. The anchor is
 * drawn 110 m wide, which at the camera's 0.4 px/m is 44 px on screen, so the radius here is
 * generous for the same reason the captain pick is: hitting a small mark on a moving sea is
 * a game of reflexes, not a choice.
 *
 * A broken point or radius names nothing, so a click on open water leaves the voyage alone.
 */
export function nearestShipyard(point, radiusM = WORLD.pickupRadiusM, world = null) {
  const x = Number(point?.x);
  const y = Number(point?.y);
  const radius = Number(radiusM);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(radius) || radius <= 0) return null;
  let best = null;
  let bestDistance = radius;
  // S348: the yards of THIS sea, not the authored table. A hull moored at a placed yard was
  // answering "no quay here" because the table still had the yard where the disc put her.
  for (const yard of shipyardsOf(world)) {
    const distance = Math.hypot(yard.x - x, yard.y - y);
    if (distance <= bestDistance) {
      best = yard;
      bestDistance = distance;
    }
  }
  return best;
}

/**
 * Distance from `point` to the closest hull of any squadron afloat (S155-C). The enemies
 * use it to decide what is near them: with several commands on the water, a hostile is
 * not forgotten because the squadron she is chasing is not the one holding the helm.
 */
function distanceToFleet(world, point) {
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return Infinity;
  let best = Infinity;
  for (const squadron of afloatSquadrons(world)) {
    for (const hull of [squadron.ship, ...squadron.escorts]) {
      best = Math.min(best, Math.hypot(hull.x - x, hull.y - y));
    }
  }
  return best;
}

/** The shipyard the captain's hull is moored at right now, or null at sea (S112). */
function shipyardOfCaptain(world) {
  return currentShipyard(world?.ship ?? null);
}

/**
 * The yard with this id, as THIS sea places her (S348).
 *
 * `shipyardById` in the data module answers the authored catalogue, which is the right answer for
 * "does this yard exist, what does she sell, how wide is her mooring". It is the wrong answer for
 * "where does she stand": the authored coordinates predate the islands, and a third of the enemy
 * yards sat on dry land because of it. Everything that turns a yard id into a POSITION asks here.
 */
export function shipyardIn(world, yardId) {
  if (yardId === null || yardId === undefined) return null;
  return shipyardsOf(world).find((yard) => yard.id === yardId) ?? null;
}

/** The yard a voyage starts from, so the builder screen knows where it opens (S112). */
function homeShipyard(world = null) {
  const yards = shipyardsOf(world);
  return yards.find((yard) => yard.home) ?? yards[0] ?? null;
}

/**
 * The anchor a squadron appears at, or null when the sea has no business moving her (S183-D).
 *
 * Two cases place a command at a quay instead of at the water the sea saved for her:
 *   - she carries `stationYardId`, the yard she has just sailed from, so a departure puts her
 *     next to her own yard and not 420 m from the captain of the helm;
 *   - the sea has never held her, so there is no station of her own to keep, and the only
 *     honest place for her is the yard she left.
 * A hull already afloat with no station flag keeps the position the sea saved, which is the
 * rule every voyage written before this one relies on.
 */
function stationAnchor(fleet, shipId, world = null) {
  const ship = (fleet?.ships ?? []).find((entry) => entry && entry.id === shipId);
  return shipyardIn(world, ship?.stationYardId);
}

/**
 * The anchor a command the sea has never held belongs at (S183-D / S365).
 *
 * A hull afloat in a fleet with no `stationYardId` has no station of her own, and the honest place
 * for her is near the squadron already sailing. A hull the sea does not hold but that is A FLOAT is
 * never dropped: dropping her is what made a whole command disappear from the map. The player
 * reported it (verbatim): "la otra flota que tenia con otra capitana me ha desaparecido", "c2 no
 * aparece en el mapa".
 *
 * `stationYardId` is spent on arrival and dropped by the sea's autosave, so a captain who has been
 * sailing for a while has lost it — which made this guard the normal case instead of the edge one.
 */
function harbourAnchor(fleet, shipId, world = null) {
  const ship = (fleet?.ships ?? []).find((entry) => entry && entry.id === shipId);
  if (!ship || ship.yardId !== null) return null;
  const station = shipyardIn(world, ship.stationYardId);
  if (station) return station;
  // No station left to name: she is somewhere on this water, and the squadron under the helm is the
  // only water the sea knows about. `null` here is answered by the caller with a berth beside the
  // helm (`squadronStation`), which is a real place on the sea rather than a lost command.
  return null;
}

/**
 * Place the squadrons a fleet has afloat at the anchors they belong to (S183-D).
 *
 * The sea screen writes `world` on every autosave, so a command keeps the position it had. That
 * is right for a voyage in progress and wrong for a captain who has just put to sea: she was
 * placed on a ring 420 m from the captain of the helm, so a hull bought and sailed from
 * ensenada-abierta appeared beside the ships of a captain she has nothing to do with.
 *
 * This is the one place that answers "where does this command stand". It returns the same
 * world when there is nothing to move, so a caller can tell "placed" from "unchanged" by
 * identity, and it never invents a squadron the fleet does not have.
 */
export function withAfloatSquadrons(world, fleet) {
  if (!world || typeof world !== "object") return world;
  const activeId = typeof world.activeId === "string" ? world.activeId : null;
  let next = world;

  const anchored = stationAnchor(fleet, activeId ?? world.ship?.id, world);
  if (anchored && world.ship && (world.ship.x !== anchored.x || world.ship.y !== anchored.y)) {
    const ship = { ...world.ship, x: anchored.x, y: anchored.y };
    // The formation follows her helm, as it does on any move of the squadron. S372: the stations
    // are sized to the hulls being moved, so a squadron anchored into port is spaced like one.
    const line = Array.isArray(world.escorts) ? world.escorts : [];
    const extents = formationExtents(ship, line, resolveHullOf);
    const escorts = line.map((escort, index) => ({ ...escort, ...escortStation(ship, index, DEFAULT_FORMATION_ID, extents) }));
    next = { ...next, ship, escorts };
  }

  // A command the sea does not hold yet has to be added, not only moved: a captain who sailed
  // from a yard while the sea was watching another one was invisible until a reload.
  const others = Array.isArray(world.squadrons) ? world.squadrons.map((squadron) => ({ ...squadron })) : [];
  const placed = others.map((squadron) => {
    const anchor = stationAnchor(fleet, squadron?.id, world);
    if (!anchor || !squadron?.ship) return squadron;
    if (squadron.ship.x === anchor.x && squadron.ship.y === anchor.y) return squadron;
    const ship = { ...squadron.ship, x: anchor.x, y: anchor.y };
    const line = Array.isArray(squadron.escorts) ? squadron.escorts : [];
    const extents = formationExtents(ship, line, resolveHullOf);
    return {
      ...squadron,
      ship,
      escorts: line.map((escort, index) => ({ ...escort, ...escortStation(ship, index, squadron.formation, extents) })),
    };
  });
  // The command holding the helm is already `ship`/`escorts`; she is not a second squadron.
  // A world written before it carried the captain's id still holds her, so the fleet's own
  // captain answers for the helm when the world names nobody — the same rule `createWorld`
  // writes. Without that fallback a hand-seeded or older world duplicated the helm at the
  // anchor of the yard she had just left, and the duplicate stood as a hull on the sea.
  const helmId = activeId ?? (typeof world.ship?.id === "string" ? world.ship.id : fleet?.captainId ?? null);
  for (const squadron of seaSquadrons(fleet)) {
    const id = squadron.captain.id;
    if (id === helmId) continue;
    if (placed.some((entry) => entry?.id === id)) continue;
    const anchor = harbourAnchor(fleet, id, world);
    // S365: a command that is really afloat is never dropped. With a station she appears at the
    // yard she left; without one — the normal case after a while at sea, because the autosave
    // spends that field — she appears in the water the squadron is already sailing.
    // Skipping her is what made a whole fleet vanish from the map.
    const station = anchor
      ? { x: anchor.x, y: anchor.y, heading: 0, currentSpeedKn: 0 }
      : squadronStation(world.ship, placed.length);
    const ship = { ...world.ship, ...station, ...hullSpec(squadron.captain) };
    placed.push({
      id,
      ship,
      escorts: squadron.ships
        .filter((entry) => entry.id !== id)
        .map((entry, index) =>
          createEscort(
            { ...entry, ...hullSpec(entry) },
            ship,
            index,
            formationExtents(ship, squadron.ships.filter((one) => one.id !== id), resolveHullOf),
          ),
        ),
      order: { throttle: 0, turn: 0 },
    });
  }
  if (placed.length !== others.length || placed.some((squadron, index) => squadron !== others[index])) {
    next = { ...next, squadrons: placed };
  }
  return next;
}

/**
 * Advance the ship one tick. `input.turn` is helm (-1 port .. +1 starboard),
 * `input.throttle` is sail (0 .. 1), `input.wind` is the wind it feels. Speed
 * eases; it never teleports. The wind trims the speed and pushes the hull
 * sideways (S17).
 */
/**
 * The one hull physics every ship obeys (S57): the player's, the enemy's and the
 * escort's. `stepShip` and the enemy AI both call it, so a rule added here reaches
 * every hull on the sea instead of only the captain's.
 *
 * The hull is described by `speedKn` (its own maximum) and `turnFactor` (its share of
 * the rudder rate, S48). `input.wind` is optional: a ship that feels no wind simply
 * sails straight.
 */
export function stepHull(ship, input = {}, dt = 0) {
  const turn = clamp(input.turn ?? 0, -1, 1);
  const throttle = clamp(input.throttle ?? 0, 0, 1);
  const wind = input.wind ?? null;

  // A following wind lets the ship make more way; a head wind holds it back.
  const windFactor = wind ? windEffect(wind, ship.heading ?? 0).speedFactor : 1;
  // Shredded sails slow the hull (S89). The curve was declared in combat.js since S5 and
  // nothing applied it, so a dismasted ship sailed as fast as a whole one. It is applied
  // here, in the one physics every hull obeys (S57), so the rule reaches the player, the
  // escorts and the enemies alike.
  const rigFactor = riggingSpeedFactor(input.rigging);
  const sailKn = ship.speedKn * windFactor * rigFactor;
  // The oars are a reserve propulsion, not an extra engine (S159-A): the hull makes way at
  // the greater of sail and oars, never their sum. `input.oars` is what the sea knows about
  // the crew at the oars; a hull that does not declare them carries no such record and sails
  // exactly as it always did (S159-I).
  const oarKn = Number(input.oars?.speedKn) > 0 ? Number(input.oars.speedKn) : 0;
  const targetSpeed = throttle * speedUnderOars(sailKn, oarKn);
  const currentSpeedKn = moveToward(
    ship.currentSpeedKn ?? 0,
    targetSpeed,
    ship.speedKn * WORLD.accelerationRate * dt,
  );

  // The hull's own share of the rudder rate: a heavy hull turns wider (S48). A ship with
  // no factor on record turns at the base rate, as it always did. A crew at the oars sharpens
  // the helm (S159-F), which is the tactical manoeuvre the oars are for.
  const turnFactor = Number.isFinite(ship.turnFactor) && ship.turnFactor > 0 ? ship.turnFactor : 1;
  const oarTurn = oarTurnFactor(input.oars ?? null);
  const heading = normalizeAngle(
    (ship.heading ?? 0) + turn * WORLD.maxTurnRate * turnFactor * oarTurn * dt,
  );
  const distanceM = currentSpeedKn * KN_TO_MS * WORLD.arcadeScale * dt;

  let x = ship.x + Math.cos(heading) * distanceM;
  let y = ship.y + Math.sin(heading) * distanceM;

  // The wind pushes the hull sideways, perpendicular to where the bow points.
  if (wind) {
    const { driftFactor } = windEffect(wind, heading);
    const driftM = distanceM * driftFactor;
    const beam = heading + Math.PI / 2;
    const side = Math.cos(wind.direction - beam) >= 0 ? 1 : -1;
    x += Math.cos(beam) * driftM * side;
    y += Math.sin(beam) * driftM * side;
  }

  const radius = Math.hypot(x, y);
  if (radius > WORLD.radiusM) {
    const scale = WORLD.radiusM / radius;
    x *= scale;
    y *= scale;
  }

  // The shallow water is a wall (S339). This is the one gate every hull passes — the captain's, the
  // escorts', the enemies' — because it sits in the physics they all share (S57), not in a caller.
  //
  // S368: a hull that could not take her step loses her way through it instead of keeping it.
  //
  // Measured before this: a hull pressed on the shore kept 5 kn and moved 0 m, frame after frame,
  // forever — her speed was returned untouched while the gate gave her back her own position, so
  // nothing ever slowed her and the fleet stayed pinned against the beach. The player reported it
  // (verbatim): "los barcos se quedan bloqueados en las playas ... no pierdan a la flota".
  //
  // What she carries into the next tick is the speed she REALLY made. The share is measured on the
  // step she wanted and the step she got, so open water is untouched (a share of 1 costs nothing)
  // and a hull against the sand is stopped by her own physics instead of by a rule about beaches.
  //
  // S398: what the share was written for is a DEAD STOP, and since the gate slides (S397) that is no
  // longer what a shortened step means. A hull arriving bow-on keeps only a small part of her step,
  // and charging her that share compounded it tick after tick until she was stopped again against a
  // shore the gate had just let her graze — the player's symptom survived the slide. So a hull that
  // SLID, meaning the gate shortened her step but she still made way, keeps the speed she had, exactly
  // as in open water; the beach is not a brake. A hull the gate truly stopped (it handed her back her
  // own position, so she made no way at all) still pays the share S368 asks for.
  const reached = gateByDepth(input.terrain ?? null, ship, { x, y });
  const wantedM = Math.hypot(x - Number(ship.x), y - Number(ship.y));
  const madeM = Math.hypot(reached.x - Number(ship.x), reached.y - Number(ship.y));
  // A hull with no way on has nothing to lose, and a step that was not shortened costs nothing.
  const shortened = wantedM > 1e-9 && madeM < wantedM - 1e-9;
  const stopped = shortened && madeM < 1e-9;
  const carriedKn = stopped ? currentSpeedKn * Math.max(0, madeM / wantedM) : currentSpeedKn;

  return { ...ship, x: reached.x, y: reached.y, heading, currentSpeedKn: carriedKn };
}

/**
 * The share of its speed a hull may still make with the rigging it has left (S89).
 *
 * `combatant` is the same shape `combat.js` hands around; anything missing, broken or
 * absent means a whole rig, because a ship with no combat state has taken no damage. The
 * curve is the one `speedFactor` in combat.js declares, kept here so the physics stays
 * pure and does not import the combat model back.
 */
export function riggingSpeedFactor(combatant) {
  const rigging = Number(combatant?.condition?.rigging);
  if (!Number.isFinite(rigging)) return 1;
  return 0.3 + 0.7 * (clamp(rigging, 0, 100) / 100);
}

/** The captain's hull: the shared physics of `stepHull`, nothing of its own (S57). */
export function stepShip(ship, input = {}, dt = 0) {
  return stepHull(ship, input, dt);
}

/**
 * How far a sail of a shipyard's garrison appears from her yard (S257): close enough to be seen
 * from her quay, far enough that she is not born on top of the mooring ring.
 */
export const GARRISON_SPAWN = { minM: 400, maxM: 1100 };

/**
 * How far a shipyard's sail may stray from her own yard (S259).
 *
 * A garrison is a yard's defence, not a wanderer: she patrols the water she was sent to hold. The
 * player reported (verbatim): "en modo conquista, los enemigos desaparecen despues de un tiempo",
 * and the cause was exactly this — nothing tied her to her yard, so she sailed off on a random
 * heading until the sea forgot her. The radius is generous on purpose: it is a leash, not a pen.
 */
export const GARRISON_PATROL_M = 1800;

/** The patrol radius the sea is sailing with right now, read from the live setting (S422). */
export function garrisonLoiterM() {
  const radius = Number(WORLD.garrisonLoiterM);
  return Number.isFinite(radius) && radius > 0 ? radius : GARRISON_LOITER_M;
}

/**
 * The water a garrison sail treats as "home" (S421).
 *
 * The yards stand ON the beaches by design (`placeYardsOnBeaches`), so the yard's own coordinate is
 * frequently water no hull can float in. Aiming the leash at it made "return home" mean "sail into
 * the sand", which is the player's report (verbatim): "ahora, todos los barcos enemigos estan
 * varados en la costa". The anchor is the nearest water HER OWN DRAFT can float in, so a deep hull
 * and a shallow one each get a home they can actually reach.
 *
 * Cached per yard, terrain and draft, because the answer is a walk of the coast and the drift step
 * asks for it every tick.
 */
const patrolAnchors = new WeakMap();

function patrolWaterFor(terrain, yard, hull) {
  if (!yard || !terrain) return yard;
  const draft = Number(hull?.draftM);
  const key = `${yard.id}:${Number.isFinite(draft) ? draft.toFixed(2) : "none"}`;
  let perTerrain = patrolAnchors.get(terrain);
  if (!perTerrain) {
    perTerrain = new Map();
    patrolAnchors.set(terrain, perTerrain);
  }
  const cached = perTerrain.get(key);
  if (cached) return cached;
  const water = nearestWater(terrain, { x: yard.x, y: yard.y }, hull);
  const x = Number(water?.x);
  const y = Number(water?.y);
  const anchor = Number.isFinite(x) && Number.isFinite(y) ? { x, y } : { x: yard.x, y: yard.y };
  perTerrain.set(key, anchor);
  return anchor;
}

/**
 * How far ahead a garrison sail reads the water before she holds a course, in metres (S422).
 *
 * One tick is not enough. Measured on seed 42, a fluyt floats in 3.85 m of water and needs 3.80 m, so
 * her own step is water while every course she wants is sand twenty metres further on. A hull that only
 * reads one tick ahead shudders on that shelf forever; one that reads a lookahead sails out of it.
 */
const PATROL_LOOKAHEAD_M = 90;

/**
 * How many bearings a patrol reads when the course she wants is refused.
 *
 * Sixteen bearings are 22.5 degrees apart: fine enough to thread a cala, coarse enough that a garrison
 * costs the sea almost nothing. A fixed scan, so two clients of the same sea read the same water (S337).
 */
const PATROL_COURSES = 16;

/**
 * The course a garrison sail holds this tick (S422), as a bearing.
 *
 * The rule is a LOOP around her YARD'S WATER, not a hunt, and the course she wants is one of exactly
 * two things, decided by where she is:
 *
 *   - OUTSIDE `garrisonLoiterM()` she comes home, to her YARD'S WATER. S421 is why it is the water and
 *     not the yard: `placeYardsOnBeaches` plants the yards on the coast, so the yard's own coordinate
 *     is frequently sand, and aiming at it made "return home" mean "sail into the sand" — the player's
 *     report, verbatim: "ahora, todos los barcos enemigos estan varados en la costa".
 *   - INSIDE it she sails the ring's tangent. The HAND she goes round it is read from her own lateral
 *     motion, and a tie resolves to +1, so two clients of the same sea sail the same loop (S337).
 *
 * The water then has its say, and this is the whole of the difficulty: a yard stands on a coast, so the
 * course she wants is frequently a course into the island. The courses are therefore SCANNED, not simply
 * taken, each read `PATROL_LOOKAHEAD_M` ahead: a course that is clear that far always beats one that is
 * not, and among the clear ones the one that makes most progress toward what she wanted wins, with the
 * smallest turn as the tie-break. That is what walks a hull round a headland instead of pinning it to
 * the sand — measured, a sail that simply insisted on its tangent made 0.0 m a tick for 900 ticks.
 *
 * A hull the shore has ALREADY got is the one exception, and it is S421: she is pointed straight up the
 * depth gradient, because the one course a hull in the shallows is always allowed to take is the way
 * out, and no course selection can help her from there. That is the rule that used to leave her nailed
 * to the sand for the rest of the voyage.
 *
 * This function decides the COURSE only. It never refuses a step: the shore has the first word on where
 * a hull ends up, through `gateByDepth`, exactly as it does for the captain, the escorts and every
 * other sail (S339/S397/S421).
 *
 * Patrolling is NOT pursuit (S422): the ring is her yard's water, never the captain, and the fight
 * beyond `COMBAT.engageRadiusM` belongs to the combat AI, which owns her the moment she has one.
 */
function patrolStep(terrain, hull, sail, anchor, distance) {
  const from = { x: Number(sail.x), y: Number(sail.y) };
  const heading = Number(sail.drift?.heading) || 0;
  // S421: a hull the shore has already got is pointed OUT, before any course is considered.
  if (runsAgroundAt(terrain, hull, from)) {
    const out = seawardBearing(terrain, from);
    if (out !== null) return out;
  }
  const away = Math.atan2(from.y - anchor.y, from.x - anchor.x);
  const radial = Math.hypot(from.x - anchor.x, from.y - anchor.y);
  const home = Math.atan2(anchor.y - from.y, anchor.x - from.x);
  const homeward = radial > garrisonLoiterM();
  // What she wants: the line home, or the tangent of her ring on the hand she is already going round.
  const wanted = homeward ? home : (() => {
    const lateral = Math.sin(heading - away);
    const side = Math.abs(lateral) < 0.05 ? 1 : Math.sign(lateral);
    return normalizeAngle(away + side * (Math.PI / 2));
  })();
  // How far this course is clear of the shore, up to the lookahead.
  const SCAN_M = 15;
  const clearRun = (bearing) => {
    for (let run = SCAN_M; run <= PATROL_LOOKAHEAD_M; run += SCAN_M) {
      const point = { x: from.x + Math.cos(bearing) * run, y: from.y + Math.sin(bearing) * run };
      if (runsAgroundAt(terrain, hull, point)) return run - SCAN_M;
    }
    return PATROL_LOOKAHEAD_M;
  };
  if (clearRun(wanted) >= PATROL_LOOKAHEAD_M) return wanted;
  // The course she wants is refused. Her way round is the one that gets her closest to where she wants
  // to be while staying in water she can see, with the smallest turn as the tie-break so she does not
  // jitter between two equally good bearings.
  // What counts as progress: the point of her ring she was making for when she is patrolling, and the
  // water of her yard when she is coming home. The difference matters, and it is the difference between
  // a sail that works her way round an island and one that walks into it: a homeward hull measures how
  // CLOSE she gets to her yard's water, so the course that rounds the headland beats the one that runs
  // at it, and the course that does neither is only chosen when nothing gets closer.
  const goal = homeward
    ? { x: anchor.x, y: anchor.y }
    : {
      x: from.x + Math.cos(wanted) * PATROL_LOOKAHEAD_M,
      y: from.y + Math.sin(wanted) * PATROL_LOOKAHEAD_M,
    };
  const goalM = Math.hypot(goal.x - from.x, goal.y - from.y);
  let best = null;
  for (let index = 0; index < PATROL_COURSES; index += 1) {
    const bearing = (index / PATROL_COURSES) * Math.PI * 2;
    const run = clearRun(bearing);
    if (run <= 0) continue;
    const end = { x: from.x + Math.cos(bearing) * run, y: from.y + Math.sin(bearing) * run };
    const progress = goalM - Math.hypot(goal.x - end.x, goal.y - end.y);
    const turn = Math.abs(Math.atan2(Math.sin(bearing - heading), Math.cos(bearing - heading)));
    // Ordered, not summed: reaching the lookahead always beats a shorter run.
    const score = (run >= PATROL_LOOKAHEAD_M ? 1000 : 0) + progress * 10 - turn;
    if (!best || score > best.score) best = { score, bearing };
  }
  return best ? best.bearing : wanted;
}

/**
 * The hull a floating thing is placed for (S375).
 *
 * A treasure is not a ship, so it has no draft of its own: it is placed in the water the SHALLOWEST
 * hull of the catalogue can float in, which is what makes every treasure in the sea reachable by
 * every hull that can put to sea. Asking for a deep hull instead would keep the gold away from the
 * small ones, and asking for none would put it back on the sand.
 */
const SHALLOWEST_HULL = { hullId: "barca-costera" };

function spawnOne(rnd, ship, type, zone, id, near = null, terrain = null) {
  const angle = rnd() * Math.PI * 2;
  const distance = near
    ? near.minM + (near.maxM - near.minM) * rnd()
    : WORLD.spawnRadiusM * (0.4 + 0.6 * rnd());
  let x = ship.x + Math.cos(angle) * distance;
  let y = ship.y + Math.sin(angle) * distance;
  const radius = Math.hypot(x, y);
  if (radius > WORLD.radiusM) {
    const scale = (WORLD.radiusM * 0.97) / radius;
    x *= scale;
    y *= scale;
  }

  if (type === "treasure") {
    // S375: a treasure is a thing afloat. It used to leave this function BEFORE the walk to water,
    // which only an enemy sail got, so one in six of them was born on the sand: visible on the chart
    // and unreachable, because shallow water is a wall (S339/S340). The shallowest hull in the
    // catalogue is the measure, so every hull that can put to sea can come and take it.
    const afloat = terrain ? nearestWater(terrain, { x, y }, SHALLOWEST_HULL) : { x, y };
    const [min, max] = WORLD.treasureBaseGold;
    const gold = Math.round((min + rnd() * (max - min)) * zone.lootFactor);
    return { id, type, x: afloat.x, y: afloat.y, gold, zoneId: zone.id };
  }

  // A spawn is never placed inside the safe zone around the shipyard (S66).
  // S257: a sail born beside an enemy yard is at her quay, not in the harbour of the captain, so the
  // safe zone of the origin does not apply to her (it guards the player's own port only).
  if (type === "enemy" && !near) {
    const safe = spawnOutsideSafeZone(angle, Math.hypot(x - ship.x, y - ship.y));
    const point = { x: ship.x + safe.x, y: ship.y + safe.y };
    if (insideSafeZone(point)) {
      const pushed = clampToSafeZone(point);
      x = pushed.x;
      y = pushed.y;
    }
  }

  const pool = ENEMY_POOLS[zone.id] ?? ENEMY_POOLS.costera;
  const hullId = pool[Math.floor(rnd() * pool.length)];
  const hull = HULLS.find((h) => h.id === hullId);
  // A sail is born in water, never on the sand (S339): a shipyard stands on a beach, and a garrison
  // sent from her would otherwise appear on the island and stay there, because the gate never moves a
  // hull that is not sailing. The player reported it as "los barcos no pueden entrar en la tierra".
  const born = type === "enemy" && terrain ? nearestWater(terrain, { x, y }, { hullId }) : { x, y };
  x = born.x;
  y = born.y;
  return {
    id,
    type,
    x,
    y,
    hullId,
    zoneId: zone.id,
    drift: {
      heading: rnd() * Math.PI * 2,
      speedKn: hull ? referenceSpeedKn(hull) * (0.3 + 0.2 * rnd()) : 2,
    },
  };
}

/**
 * Create the sea for a ship starting a voyage. `ship` needs at least `speedKn`;
 * its position is the origin (the home port).
 *
 * With a fleet that holds more than one captain afloat, every one of them puts to sea at
 * once (S155-C): the fleet's own captain keeps the helm, and each other squadron takes her
 * own station a little apart from her, so two commands do not start inside each other.
 *
 * `modeId` is the game the player picked (S171). It defaults to the shipped one, which is
 * what every caller written before modes existed keeps, and it is stamped on the world so
 * the sea and the saves know which rule they are playing.
 */
export function createWorld(seed, ship, gold = 0, fleet = null, modeId = DEFAULT_MODE_ID, options = {}) {
  const world = {
    seed: seed >>> 0,
    rngState: seed >>> 0,
    nextId: 1,
    gold,
    /** Seconds of voyage elapsed; the wind is a function of this (S16). */
    timeS: 0,
    ship: {
      // just outside the home-port island, bow pointed to open water
      x: 210,
      y: 70,
      heading: 0,
      currentSpeedKn: 0,
      speedKn: ship.speedKn ?? 5,
      // Her identity and her load travel with her (S159). Without them the sea knew a
      // position and a speed and nothing else: `hullId` was gone, so no rule that reads the
      // hull could ever apply to the captain, and `id` was gone, so a per-hull record (the
      // effort at the oars) had nothing to be keyed by.
      id: ship.id ?? null,
      ...hullSpec(ship),
    },
    /** The rest of the fleet, in formation behind the captain (S36). */
    escorts: [],
    encounters: [],
    /**
     * The mode this sea plays (S171). Every world carries her own, so a save written before
     * modes existed opens as "batalla por nivel", which is what it was played as.
     */
    mode: modeById(modeId).id,
    /** The level the sea is on, the sails it owns, and the victories it has won (S140/S150). */
    level: 1,
    levelEnemies: [],
    levelVictories: 0,
    /** The squadron holding the helm, and the standing orders of every squadron (S155-D). */
    activeId: null,
    order: { throttle: 0, turn: 0 },
    squadrons: [],
    /**
     * Where the shipyards of THIS sea stand (S348).
     *
     * The authored `SHIPYARDS` table in `naval-data.js` was written when the sea was an empty disc,
     * so a third of her positions fall on the islands the map grew later: measured over 16 seeds,
     * 27 % of the enemy yards of the default map stood on dry land, where no hull can reach them and
     * no gun can answer them. `placeYardsOnBeaches` was written to fix exactly that and was never
     * called by the game — this field is where its answer travels.
     *
     * It lives in the world and not in the catalogue because the placement is a function of the SEED:
     * two seas have two coasts, and mutating the shared table would move every sea at once. The
     * authored table keeps saying which yard exists, her market and her mooring; the world says
     * where she stands. `shipyardsOf` is the one door to it.
     */
    shipyards: [],
  };
  // The geography of this sea is a function of its seed (S337), and the yards stand on her beaches
  // (S341/S348). Asked here, once, so every reader of the world finds the same answer.
  world.shipyards = shipyardsFor(terrainFor(world));
  const own = fleet?.captainId ?? ship.id ?? null;
  // The fleet's captain holds the helm (S155-C): she is the hull the player sails, and a
  // save written before captains existed has exactly one, so the old voyage is unchanged.
  world.activeId = own;
  // The active squadron keeps forming exactly as she always did (S35/S130): the hulls of her
  // own command marked to sail, the captain first. Another captain's hulls are not hers to
  // form up, which is the whole point of a sea with several commands.
  const leading = squadrons(fleet).find((squadron) => squadron.captain.id === own) ?? null;
  // A hull of her own command that is actually afloat and marked to sail (S35/S130): the
  // old rule, restricted to the command that holds the helm. Another captain's hulls are
  // not hers to form up, which is the whole point of a sea with several commands.
  const ownCommand = new Set((leading?.ships ?? []).map((entry) => entry.id));
  // S372: the line is spaced by the hulls that sail in it, so the stations are sized once, from the
  // captain and the escorts this sea is about to write.
  const sailingLine = shipsSailingAtSea(fleet).filter((entry) => entry.id !== own && ownCommand.has(entry.id));
  const helmExtents = formationExtents(
    { ...world.ship, ...hullSpec(leading?.captain ?? world.ship) },
    sailingLine,
    resolveHullOf,
  );
  world.escorts = sailingLine.map((entry, index) =>
    createEscort({ ...entry, ...hullSpec(entry) }, world.ship, index, helmExtents),
  );
  // Every other captain puts to sea too, each with her own formation. A command that has
  // just sailed from a yard stands at that yard's anchor (S183-D); one the fleet has no
  // station for keeps the old ring, so a sea written before this rule opens unchanged.
  const others = seaSquadrons(fleet).filter((squadron) => squadron.captain.id !== own);
  world.squadrons = others.map((squadron, index) => {
    // Her own identity, not the captain-of-the-helm's (S159): spreading `world.ship` here
    // gave every command the first captain's hull, crew and load, so a second captain would
    // have rowed with another woman's crew.
    const anchor = shipyardIn(world, squadron.captain.stationYardId);
    const station = anchor
      ? { x: anchor.x, y: anchor.y, heading: 0, currentSpeedKn: 0 }
      : squadronStation(world.ship, index);
    // Her own draft, from her own hull (S340): spreading the captain-of-the-helm\u0027s record here would
    // give a second command the first captain\u0027s draft, and the shallow water would refuse the wrong hull.
    const at = withDraft({ ...world.ship, ...station, ...hullSpec(squadron.captain) });
    return {
      id: squadron.captain.id,
      ship: at,
      escorts: squadron.ships
        .filter((entry) => entry.id !== squadron.captain.id)
        .map((entry, station) =>
          withDraft(
            createEscort(
              { ...entry, ...hullSpec(entry) },
              at,
              station,
              formationExtents(at, squadron.ships.filter((one) => one.id !== squadron.captain.id), resolveHullOf),
            ),
          ),
        ),
      order: { throttle: 0, turn: 0 },
    };
  });
  // A fresh sea opens with the mode's own start (S171): before modes, this was always the
  // level 1 quota. The mode decides now, and "batalla por nivel" decides exactly that.
  // S296-A: a conquest sea carries the level it is played at. Only a caller that names one writes
  // it, so every other world keeps the exact shape it always had.
  if (options?.level !== undefined) world.conquestLevel = normaliseLevel(options.level);
  return updateWorld(modeOf(world).seed(world), {}, 0);
}

/**
 * S372: how a hull entry finds her own catalogue record, for the formation's stations.
 *
 * The sea's entries carry a `hullId`, never a `lengthM`, and the stations need the water she covers.
 * A broken or missing id answers `null`, which `formationExtents` reads as "skip this hull": a bad
 * record must not stretch the whole line.
 */
const resolveHullOf = (entry) =>
  (typeof entry?.hullId === "string" ? hullById(entry.hullId) : null) ?? null;

/**
 * What a fleet entry contributes to the sea beyond her position (S159).
 *
 * The hull she is, how loaded she sails and the men actually aboard: the three things her
 * own oars are read from. A fleet entry that carries none of them yields an empty record, so
 * the hull behaves exactly as she did before the rule existed (S159-I).
 */
export function hullSpec(entry) {
  if (!entry || typeof entry !== "object") return {};
  // The living crew is the one that pulls: `crewAlive` shrinks with casualties (S22/S23)
  // and the bought complement only says what she was rigged with.
  const aboard = crewObject(entry.crewAlive) ?? crewObject(entry.crew);
  return {
    ...(typeof entry.hullId === "string" ? { hullId: entry.hullId } : {}),
    ...(Number.isFinite(entry.loadFraction) ? { loadFraction: entry.loadFraction } : {}),
    ...(aboard ? { crew: aboard } : {}),
  };
}

/** A crew record as a plain copy, or null when the value is not one. */
function crewObject(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return { ...value };
}

/**
 * Where the `index`-th extra squadron starts, in metres from the leading one (S155-C).
 *
 * The stations are spread around the home port on a wide ring: two commands that opened on
 * top of each other would be one command with a rendering bug, and the player could not
 * click either of them.
 */
function squadronStation(captain, index) {
  const ring = 420 + 160 * Math.floor(index / 6);
  const angle = (index % 6) * (Math.PI / 3) + Math.PI / 6;
  return {
    x: Math.max(-WORLD.radiusM, Math.min(WORLD.radiusM, (captain.x ?? 0) + Math.cos(angle) * ring)),
    y: Math.max(-WORLD.radiusM, Math.min(WORLD.radiusM, (captain.y ?? 0) + Math.sin(angle) * ring)),
    heading: Number.isFinite(captain.heading) ? captain.heading : 0,
    currentSpeedKn: 0,
  };
}

/**
 * The geography of a world, built from her seed once and remembered (S337).
 *
 * The terrain is a pure function of the seed, so this is a cache and not a state: two clients with the
 * same seed build the same sea, and a save that only carries the seed still opens on the same coast.
 */
export function terrainOf(world) {
  return terrainFor(world);
}

/**
 * Where the shipyards of THIS sea stand (S348).
 *
 * One door, so no consumer can read the authored table by accident. The answer is the placed table
 * the world carries; a world that carries none — a save written before the placement existed, a
 * fixture, a `null` asked from a test — falls back to the authored catalogue instead of throwing.
 * A fallback is not a placement: it is the old sea, unchanged, and that is what an old save should
 * open as.
 */
export function shipyardsOf(world) {
  const placed = world?.shipyards;
  if (Array.isArray(placed) && placed.length === SHIPYARDS.length) return placed;
  return SHIPYARDS;
}

/**
 * Give a hull the draft she needs to be refused by the shallow water (S339/S340).
 *
 * A hull with no draft is never refused, which is why this is a fallback and not a rule: a fleet entry
 * that never declared one keeps sailing exactly as she did before the map existed. The fleet's own
 * number always wins over the catalogue's, because it is the draft of THAT hull with THAT cargo.
 */
function withDraft(spec) {
  if (!spec || typeof spec !== "object") return spec;
  if (Number.isFinite(Number(spec.draftM)) && Number(spec.draftM) > 0) return spec;
  const reference = Number(hullById(spec.hullId)?.draftRefM);
  return Number.isFinite(reference) && reference > 0 ? { ...spec, draftM: reference } : spec;
}

/**
 * Advance the whole sea one tick: move the ship and the enemy sails, collect
 * treasures under the pickup radius, and keep encounter density matched to the
 * zone the ship is sailing in.
 */
const clamp01 = (value) => Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0));

export function updateWorld(world, input = {}, dt = 0) {
  const timeS = (world.timeS ?? 0) + dt;
  // The wind the ship feels right now; the caller may override it (tests, replay).
  const wind = input.wind ?? windAt(world.seed, timeS);
  // The geography of this sea (S337), asked once per tick and handed to every hull: the gate lives in
  // the shared physics (S339), so a rule added here reaches the captain, the escorts and the enemies
  // alike. Without it the sea is the disc of water it always was (S345).
  const terrain = terrainOf(world);
  // The effort left in every crew at the oars (S159-D), and the record that carries it into
  // the physics (S159-A). A hull that declares no banks gets an empty record and sails
  // exactly as she did before the rule existed (S159-I).
  const oars = oarRecord(world, input, wind, dt);
  // `rigging` carries the captain's combat state, so her shredded sails slow her too
  // (S89); a caller that knows nothing about combat sails with a whole rig.
  // S213-D: the formation decides how much sail the captain keeps. In battle she shortens it so
  // the squadron can pass her; in navigation she leads at whatever the helm asks for.
  const formation = formationById(world.formation);
  // S468: a formation that leaves her no sail leaves her the helm too, and takes her way.
  //
  // The player reported it (verbatim): "en la formacion de defensa la capitana se puede mover
  // manualmente". Scaling the throttle alone was half a rule: the RUDDER still turned her, so the
  // centre of the ring spun, and a hull that was already under way kept her way — measured, 92 m of
  // coasting carried the centre away from the water she was defending, and the escorts' stations went
  // with it.
  //
  // A hull with no sail does not sail, so her helm input is nothing at all, and a hull that arrives
  // with way sheds it where she is instead of crossing the water. `captainSpeedShare: 0` is what
  // says "she is the fixed centre" (S454); this is what makes that true.
  const frozen = formation.captainSpeedShare <= 0;
  const helm = frozen
    ? { ...input, throttle: 0, turn: 0 }
    : formation.captainSpeedShare < 1
      ? { ...input, throttle: clamp01(Number(input.throttle) || 0) * formation.captainSpeedShare }
      : input;
  if (frozen && world.ship) world = { ...world, ship: { ...world.ship, currentSpeedKn: 0 } };
  const ship = stepShip(
    withDraft(world.ship),
    {
      ...helm,
      wind,
      oars: oars.forHull(world.ship),
      rigging: input.rigging ?? world.playerCombat,
      terrain,
    },
    dt,
  );

  // The rest of the fleet keeps its station relative to the captain, each hull with
  // its own speed, so a slow escort really does fall behind (S36).
  // S372: the stations are sized to the hulls that sail in them, so a squadron of galleons does not
  // sit inside its own collision. S373: an escort on station keeps the captain's heading, so the
  // squadron reads as one line of parallel hulls.
  const line = Array.isArray(world.escorts) ? world.escorts : [];
  const extents = formationExtents(ship, line, resolveHullOf);
  // S455/S456: the escorts' DESTINATIONS, not their stations. In defence the squadron goes for the
  // enemy inside the detection radius and comes back to its ring when she is gone; in the other two
  // formations the destination is the station, exactly as before (S457). The decision is the model's
  // (`escort-ai.js`); this step only sails to what it answers, so an escort never teleports.
  const orders = escortOrders({
    formation: formation.id,
    captain: ship,
    escorts: line,
    enemies: world.encounters,
    extents,
  });
  const escorts = line.map((escort, index) =>
    stepEscort(
      withDraft(escort),
      orders.orders[index]?.destination ?? escortStation(ship, index, formation.id, extents),
      {
        wind,
        captainSpeedKn: ship.currentSpeedKn,
        captainHeading: ship.heading,
        oars: oars.forHull(escort),
        terrain,
      },
      dt,
    ),
  );
  // The squadrons that are not holding the helm still sail (S155-D): each one obeys the
  // standing order she was last given, with her own helm and her own formation. Without
  // this a second captain would be a drawing on the water instead of a command.
  const squadrons = (Array.isArray(world.squadrons) ? world.squadrons : [])
    .filter(isSquadron)
    // S455: her escorts react to the same hostiles the helm's do, so the encounters travel with her.
    .map((squadron) => stepSquadron({ ...squadron, encounters: world.encounters }, wind, dt, oars, terrain));
  let rngState = world.rngState;
  let nextId = world.nextId;
  const rnd = () => {
    const r = mulberry32(rngState);
    rngState = r.state;
    return r.value;
  };

  let gold = world.gold;
  let collected = 0;
  // The level the sea is on and the sails it owns (S140). A save or a test that knows
  // nothing about levels sails the level it has, which is level 1. A save written before
  // levels existed has no quota record: the sails already afloat become that record, so
  // opening an old save does not seed a second quota on top of it.
  const level = normaliseLevel(world.level);
  let levelEnemies = Array.isArray(world.levelEnemies) ? [...world.levelEnemies] : [];
  // The victories this level has won so far (S150). A save or a test that knows nothing
  // about them starts the level with none, which is what a fresh level is.
  const levelVictories = normaliseVictories(world.levelVictories);
  if (levelEnemies.length === 0) {
    levelEnemies = world.encounters
      .filter((encounter) => encounter.type === "enemy")
      .map((encounter) => encounter.id)
      .filter((id) => Number.isFinite(id));
  }

  // move enemy sails, bounce them off the world's edge. An engaged enemy is under
  // its own combat AI, so the drift step hands control over and stays out of the way.
  //
  // S404: `engaged` is a claim about WHO moves her, and it is only true while there is a fight to
  // hand her to. The screen marks a sail engaged when it builds her combatant (`ensureEnemyCombat`),
  // and it did so even when `createEnemyCombatant` answered null — a hull the catalogue no longer
  // holds is enough. The sail then belonged to nobody: this step stepped aside for a combat AI that
  // did not exist, and `stepHostileSails` owns only the sails that HAVE a fight, so she was never
  // moved again. That is the player's report, word for word (verbatim): "a veces se quedan dibujos
  // de barcos sobre el mar, que no se mueven ni hacen nada". A sail with no fight drifts, and the
  // stale claim is dropped so the record says what is true of her.
  const underCombatAi = (encounter) => encounter.engaged === true && Boolean(encounter.combat);
  let encounters = world.encounters.map((encounter) => {
    if (encounter.type !== "enemy" || underCombatAi(encounter)) return encounter;
    const released = encounter.engaged === true
      ? { ...encounter, engaged: false, wasEngaged: true }
      : encounter;
    // S249: never trust the record here. `deserializeWorld` guarantees a drift on load, but a live
    // enemy can lose hers mid-voyage, and this line used to throw on the first tick and take the
    // whole frame loop with it — the sea froze with the sails painted on it. A sail with no record
    // drifts on her own heading instead of stopping the world.
    const drift = released.drift && typeof released.drift === "object"
      ? released.drift
      : { heading: Number(released.heading) || 0, speedKn: 1 };
    const distance = drift.speedKn * KN_TO_MS * WORLD.arcadeScale * 0.5 * dt;
    let x = released.x + Math.cos(drift.heading) * distance;
    let y = released.y + Math.sin(drift.heading) * distance;
    let heading = drift.heading;
    // S259: a shipyard's sail patrols HER yard's water instead of drifting off the map. The player
    // reported (verbatim): "en modo conquista, los enemigos desaparecen despues de un tiempo", and
    // the measurement was a garrison 6131 m from her own yard after 24 minutes of nothing: she was
    // simply sailing away on a random heading. The radius is a hard leash: the step is computed and
    // then clamped back into the yard's water, so she can never be outside it at the end of a tick.
    const origin = released.garrison ? shipyardIn(world, released.originYardId) : null;
    if (origin) {
      const hull = withDraft(released);
      // S421: the leash heads for WATER near the yard, never for the yard herself. The yards are
      // planted ON the beaches on purpose (`placeYardsOnBeaches`), so "back to the yard" was "sail
      // into the sand" — which is exactly what the player reported (verbatim): "ahora, todos los
      // barcos enemigos estan varados en la costa". The anchor is the nearest water HER OWN DRAFT can
      // float in, so the way home is a way home afloat.
      const anchor = patrolWaterFor(terrain, origin, hull);
      const toAnchor = Math.hypot(released.x - anchor.x, released.y - anchor.y);
      if (toAnchor > GARRISON_PATROL_M) {
        // Turn for home and walk back along the bearing to her water, never past the leash. The step
        // is NOT returned from here: it goes through the same depth gate as every other step, or the
        // leash would be the one course in the game allowed to run aground (S423).
        const back = Math.atan2(anchor.y - released.y, anchor.x - released.x);
        heading = back;
        const walk = Math.min(distance, Math.max(0, toAnchor - GARRISON_PATROL_M * 0.8));
        x = released.x + Math.cos(back) * walk;
        y = released.y + Math.sin(back) * walk;
      } else {
        // S422: a sail with no fight LOOPS her yard's water instead of holding the bearing she was
        // born on. `patrolStep` answers the heading, the step and the waypoint she is making for; the
        // gate below still has the last word, so patrolling is never a permission to enter the sand.
        heading = patrolStep(terrain, hull, released, anchor, distance);
        x = released.x + Math.cos(heading) * distance;
        y = released.y + Math.sin(heading) * distance;
      }
    }
    const radius = Math.hypot(x, y);
    if (radius > WORLD.radiusM * 0.98) {
      heading = normalizeAngle(heading + Math.PI);
      const scale = (WORLD.radiusM * 0.98) / radius;
      x *= scale;
      y *= scale;
    }
    // The water around the shipyard is closed to hostiles (S66): a sail that drifts
    // into it is put back on its own line out and turns away.
    if (insideSafeZone({ x, y })) {
      const pushed = clampToSafeZone({ x, y });
      x = pushed.x;
      y = pushed.y;
      heading = normalizeAngle(heading + Math.PI);
    }
    // The shallow water is a wall for a sail too (S339): a drifting enemy is refused the shoal by
    // the same gate the captain is, and her draft comes from her catalogue hull.
    const gated = gateByDepth(terrain, withDraft(released), { x, y });
    x = gated.x;
    y = gated.y;
    return { ...released, x, y, drift: { ...drift, heading } };
  });

  // Collect treasures and wrecks under any hull of the squadron (S128). The captain used
  // to be the only one who could pick anything up, so a prize she sailed past went to
  // nobody: the sea has no reason to care which of our hulls reaches it.
  //
  // S379: a wreck pays her HOLD too, not only the gold of her hull. The player's rule (verbatim):
  // "cuando rescatas el pecio, recibes todo que que llevaba en la bodega, ya sea nave enemiga o
  // propia". What is picked up is reported so the screen can load it, because the sea knows the
  // manifest and only the screen knows which hull has room for it.
  //
  // S382: the cargo belongs to the hull that FOUND it, not to the captain. The player's rule
  // (verbatim): "toda la mercancia va para la capitana, la mercancia se queda en la nave que
  // descubre el pecio". So the event names the picker: the sea knows who was on top of the wreck,
  // and loading the captain's hold with it was the defect she reported.
  const pickers = [ship, ...escorts];
  const salvaged = [];
  encounters = encounters.filter((encounter) => {
    if (encounter.type !== "treasure" && encounter.type !== "wreck") return true;
    const finder = pickers.find(
      (hull) => Math.hypot(encounter.x - hull.x, encounter.y - hull.y) <= WORLD.pickupRadiusM,
    );
    if (!finder) return true;
    gold += encounter.gold;
    collected += 1;
    const cargoKg = Number(encounter.cargoKg) || 0;
    if (cargoKg > 0) {
      salvaged.push({
        encounterId: encounter.id,
        hullId: finder.id ?? null,
        isCaptain: finder.id === ship.id,
        manifest: (encounter.manifest ?? []).map((entry) => ({ ...entry })),
        cargoKg,
      });
    }
    return false;
  });

  // An enemy in combat is not forgotten for being far: it is the one hunting you, and
  // erasing it mid-fight reads as the sea losing its memory (S58). Past the disengage
  // radius it gives up the chase instead, releases its combat and goes back to drifting,
  // so it stays on the sea as a sail that lost you.
  encounters = encounters.map((encounter) => {
    if (encounter.type !== "enemy" || !encounter.engaged) return encounter;
    const distance = Math.hypot(encounter.x - ship.x, encounter.y - ship.y);
    if (distance <= WORLD.disengageRadiusM) return encounter;
    const { combat, ...rest } = encounter;
    return {
      ...rest,
      engaged: false,
      wasEngaged: true,
      drift: { heading: rest.heading ?? rest.drift?.heading ?? 0, speedKn: rest.drift?.speedKn ?? 1 },
    };
  });

  // Forget the sails left far behind. An enemy still in combat is never dropped here:
  // only the disengage rule above may release it. One that gave up the chase is
  // forgotten much later, so it is not erased the moment it disengages (S58).
  //
  // S259: a sail that has appeared stays until she is BEATEN. The player made it a general rule
  // (verbatim): "una vez que aparece una nave, esta se mantiene hasta que sea eliminada".
  //
  // The sea used to forget a sail left 3400 m behind, which is what made a conquest map empty
  // herself over time (the player reported it: "en modo conquista, los enemigos desaparecen despues
  // de un tiempo") and what let a captain who never fired a shot climb levels, because a zone read
  // empty when her sails had merely drifted. Distance is not a way to lose a ship: the only thing
  // that removes one is the fight — sunk, struck, or boarded.
  //
  // The two radii stay in the settings, and `disengagedDespawnRadiusM` still means what it always
  // did for a sail that gave up a chase; neither of them deletes anybody now.
  const forgetsForDistance = false;
  encounters = encounters.filter((encounter) => {
    if (encounter.type === "enemy" && encounter.garrison && !encounter.engaged) return true;
    if (!forgetsForDistance) return true;
    const distance = Math.hypot(encounter.x - ship.x, encounter.y - ship.y);
    if (encounter.engaged) return true;
    const forget = encounter.wasEngaged
      ? WORLD.disengagedDespawnRadiusM
      : WORLD.despawnRadiusM;
    return distance <= forget;
  });

  // A defeated enemy never comes back (S139). The spawner below skips every id this sea
  // has already finished.
  const finished = defeatedEnemyIds(world);

  // A level caps how many hostiles **each zone** holds, and the water the captain is in is
  // topped back up to that cap (S150). The player asked for exactly that (verbatim): "en
  // cada nivel habra un maximo de enemigos por zona, y se crearan los enemigos de la misma
  // zona que hayan sido undidos o capturados". So the sail you beat is replaced by another
  // of her own water, and no water ever grows past the cap, however long you sail it.
  //
  // S171: the cap is the mode's, not the level's. "Batalla por nivel" answers with the
  // level curve, which is what this line always did; a mode with a different rule answers
  // with hers, and `updateWorld` never learns which one is playing.
  const mode = modeOf(world);
  const zone = zoneAtRadius(Math.hypot(ship.x, ship.y));
  // S258: only the GARRISON sails count against a zone's cap. The loose corsairs are the sea's
  // drifters — they belong to no shipyard and are never replaced — so counting them made every
  // zone read as full and no shipyard ever put a lost sail back. Measured: the coastal water held
  // 7 (3 garrison + 4 corsairs) against a cap of 3, so `room` was 0 and the 90 s replacement could
  // never fire. This is the half of the player's report that was still broken.
  const here = encounters.filter((e) => e.type === "enemy" && e.zoneId === zone.id && !e.corsair).length;
  // S222: a mode may answer with a garrison instead of a flat cap. "Conquista" does: the zone's
  // enemies come from the shipyards that hold her water, she keeps `ships` of them, and a lost
  // one comes back after a delay — or never, if the yard fell.
  const clocks = world.garrisonClock && typeof world.garrisonClock === "object" ? { ...world.garrisonClock } : {};
  const sinceLast = Number(clocks[zone.id]) || 0;
  // S222-C: the delay is for REPLACING a lost sail, not for populating a zone that has never
  // held one. A zone the sea has no clock for is a zone nobody has fought in yet: she opens with
  // her whole squadron, or a new voyage would start on empty water and fill up over a minute and
  // a half — which is what the player saw as "el mar vacío".
  const fresh = !Number.isFinite(Number(clocks[zone.id]));
  // S258: the clock is read WITH this step already in it. The player's rule is a delay in seconds
  // (verbatim): "iran apareciendo los barcos hundidos con un retraso de 90 s". Reading the clock
  // before the step made the delay a whole tick longer — measured, a 90 s wait only replaced a
  // sail on the NEXT tick after it, so a coarse step could wait 180 s for a 90 s rule.
  const garrison = typeof mode.zoneGarrison === "function"
    ? mode.zoneGarrison(world, zone.id, {
        afloat: here,
        sinceLast: fresh ? Number.MAX_SAFE_INTEGER : sinceLast + Math.max(0, Number(dt) || 0),
      })
    : null;
  const cap = garrison ? garrison.cap : mode.enemiesPerZone(world);
  const maySpawn = garrison ? garrison.maySpawn : true;

  // S258: the first frame of a conquest sea fills EVERY zone that has a producer, not only the one
  // the captain is standing in. The player reported it (verbatim): "al principio de la partida
  // habra 9 barcos distribuidos por sus zonas". Seeding only her own water left the two far enemy
  // yards empty until she sailed to them, which is not a map: it is one zone with a horizon.
  //
  // The seed is the OPENING only: `garrisonSeeded` says the squadrons were put on the water, and
  // from then on each zone replaces her losses on her own clock, one sail per delay.
  const zones = garrison && !world.garrisonSeeded && typeof mode.garrisonZones === "function"
    ? mode.garrisonZones(world)
    : [];
  for (const zoneId of zones) {
    const band = zoneById(zoneId);
    if (!band) continue;
    const zoneGarrison = mode.zoneGarrison(world, zoneId, { afloat: 0, sinceLast: Number.MAX_SAFE_INTEGER });
    const producers = (zoneGarrison.producers ?? []).map((yardId) => shipyardIn(world, yardId)).filter(Boolean);
    if (producers.length === 0) continue;
    const full = Math.max(0, Number(zoneGarrison.cap) || 0);
    for (let i = 0; i < full; i += 1) {
      while (finished.has(nextId)) nextId += 1;
      const id = nextId;
      const origin = producers[Math.floor(rnd() * producers.length)];
      encounters.push({
        ...spawnOne(rnd, origin, "enemy", band, id, GARRISON_SPAWN, terrainFor(world)),
        ...mode.stamp(world),
        garrison: true,
        // S259: the yard she belongs to, so she patrols her own water (see `patrolGarrison`).
        originYardId: origin.id,
      });
      finished.add(id);
      nextId += 1;
    }
    // A squadron that is already afloat has not lost anybody yet: her clock starts at zero.
    clocks[zoneId] = 0;
  }
  const garrisonSeeded = Boolean(world.garrisonSeeded) || zones.length > 0;
  // The seed above filled every zone on this very tick, so this tick must not also top the
  // captain's own water up: that double-counted her garrison (measured: 12 sails for nine).
  const garrisonSeededThisTick = zones.length > 0;
  // An id is never handed out twice, so the sea cannot hold two sails that answer to the same
  // name: a save whose `nextId` sits behind a live sail would otherwise spawn her twin.
  for (const entry of encounters) if (Number.isFinite(entry.id)) finished.add(entry.id);
  // S222-C: a garrison puts ONE sail in per delay, not the whole squadron at once. Without a
  // garrison (the level mode) the whole quota still appears at once, as it always did.
  // A zone nobody has fought in fills to her cap at once; one that lost a sail replaces it one
  // per delay, which is the rule the player asked for.
  // S257: a garrison's sails come from the enemy shipyards of this water, so they are born beside
  // one. S258: the distance gate that used to live here is gone, because the garrison of a water
  // is on the map whether or not the captain is near it: a yard 3971 m away still holds her
  // squadron, and dropping her for distance would have emptied two thirds of the map.
  const reachable = garrison
    ? producingYards(world.yards, zone.id)
        .map((yardId) => shipyardIn(world, yardId))
        .filter(Boolean)
    : [];
  const wanted = garrison
    ? reachable.length === 0 || garrisonSeededThisTick ? 0 : fresh ? Math.max(0, cap - here) : maySpawn ? 1 : 0
    : Math.max(0, cap - here);
  for (let i = 0; i < wanted; i += 1) {
    while (finished.has(nextId)) nextId += 1;
    const id = nextId;
    const origin = garrison ? reachable[Math.floor(rnd() * reachable.length)] : null;
    encounters.push({
      ...(origin
        ? spawnOne(rnd, origin, "enemy", zone, id, GARRISON_SPAWN, terrainFor(world))
        : spawnOne(rnd, ship, "enemy", zone, id, null, terrainFor(world))),
      ...mode.stamp(world),
    // S258: a sail a shipyard sends is hers, and the sea keeps her on the map for distance.
    // S259: and she remembers WHICH yard sent her, so she can patrol that yard's water instead of
    // drifting off the map. A loose corsair has no origin: she is the sea's drifter.
    ...(garrison ? { garrison: true, originYardId: origin?.id ?? null } : {}),
    });
    levelEnemies.push(id);
    finished.add(id);
    nextId += 1;
  }

  // S224: the loose sails. They are seeded ONCE, when the voyage opens, and never replaced: a
  // sunk corsair is gone for good, which is what lets a water be cleaned.
  //
  // `corsairsSeeded` says the wave was put in the water, and it is written only when that
  // happened. The water is checked too, so a save that lost its corsairs before they were ever
  // created still gets hers — a flag alone left the sea empty forever.
  const corsairsAfloat = encounters.some((entry) => entry && entry.corsair);
  const askedFor = Math.max(0, Math.floor(Number(world.corsairs) || 0));
  const seeded = Boolean(world.corsairsSeeded);
  if (askedFor > 0 && !seeded && !corsairsAfloat) {
    for (let i = 0; i < askedFor; i += 1) {
      while (finished.has(nextId)) nextId += 1;
      const id = nextId;
      encounters.push({ ...spawnOne(rnd, ship, "enemy", zone, id, null, terrainFor(world)), ...mode.stamp(world), corsair: true });
      finished.add(id);
      nextId += 1;
    }
  }
  // The wave counts as seeded from the moment it is in the water, and stays so after it is
  // cleaned: that is what stops a sunk corsair from coming back.
  const corsairsSeeded = seeded || corsairsAfloat || askedFor > 0;

  // Treasures keep the top-up they always had: they are not the level's business.
  const wantTreasures = Math.max(0, zone.encounters - cap);
  const haveTreasures = encounters.filter((e) => e.type === "treasure").length;

  for (let i = haveTreasures; i < wantTreasures; i += 1) {
    // S375: the sea has a geography, so a treasure is born in water like every other thing on it.
    encounters.push(spawnOne(rnd, ship, "treasure", zone, nextId, null, terrainFor(world)));
    nextId += 1;
  }

  // S222-C: the clock of the zone she is in, advanced one tick. A zone that is full holds her
  // clock at zero, so the first loss waits a whole delay instead of being replaced at once. A zone
  // that just put a sail in starts counting from zero too: keeping her old clock would read as due
  // again on the next tick and hand back the whole squadron one sail per tick.
  if (garrison) {
    clocks[zone.id] = wanted > 0
      ? 0
      : advanceGarrisonClock(sinceLast, dt, {
          room: garrison.room,
          producers: (garrison.producers ?? []).length,
        });
  }

  // S275: every OTHER water with an enemy shipyard replaces her losses too, on her own clock.
  //
  // The player reported it with the voyage under way (verbatim): "estoy jugando en modo conquista,
  // he matado las naves enemigas y estas no se reponen aunque los tres astilleros siguen en pie".
  // The rule above only ever ticked the water the captain happened to be standing in, so the two
  // far enemy yards held their squadrons on paper and never put one back: a yard 3900 m away is
  // still a yard, and S222 says every enemy shipyard keeps and replaces her own sails.
  //
  // The clock is the same rule as her own water, and it is read WITH this step already in it, so a
  // 90 s delay replaces on the tick that reaches 90. A zone the sea has no clock for is one nobody
  // has fought in yet: she opens with her whole squadron, as her own water does.
  const otherZones = garrison && !garrisonSeededThisTick && typeof mode.garrisonZones === "function"
    ? mode.garrisonZones(world).filter((zoneId) => zoneId !== zone.id)
    : [];
  for (const zoneId of otherZones) {
    const band = zoneById(zoneId);
    if (!band) continue;
    const afloat = encounters.filter((entry) => entry.type === "enemy" && entry.zoneId === zoneId && !entry.corsair).length;
    const clock = Number(clocks[zoneId]);
    const never = !Number.isFinite(clock);
    const state = mode.zoneGarrison(world, zoneId, {
      afloat,
      // S282: a zone the sea has no clock for is one nobody has fought in yet, so her clock starts
      // here rather than being read as "due since forever". Reading it as `MAX_SAFE_INTEGER` made
      // `maySpawn` true on the very first tick, which put one sail in per frame. The delay is the
      // rule (S222-C): a lost sail comes back after it, and a zone that never lost one waits it too.
      sinceLast: never ? 0 : Math.max(0, clock) + Math.max(0, Number(dt) || 0),
    });
    const yardsHere = (state.producers ?? []).map((yardId) => shipyardIn(world, yardId)).filter(Boolean);
    if (yardsHere.length === 0) {
      clocks[zoneId] = 0;
      continue;
    }
    // One sail per delay, never the whole squadron at once: that is the difference between a
    // garrison and the quota the player removed (S222-C).
    const room = Math.max(0, Number(state.room) || 0);
    // S282: one sail per delay, never the whole squadron at once (S222-C). A zone with no saved
    // clock was read as "never fought here" and given the WHOLE garrison in one frame — which for a
    // water that had lost her sails before S276 was the quota the player removed. A zone whose
    // squadron has never been put on the water is the one case that fills at once, and the opening
    // seed above already covers it. Found in review (R3-003).
    const wanted = room === 0 ? 0 : state.maySpawn ? 1 : 0;
    for (let i = 0; i < wanted; i += 1) {
      while (finished.has(nextId)) nextId += 1;
      const id = nextId;
      const origin = yardsHere[Math.floor(rnd() * yardsHere.length)];
      encounters.push({
        ...spawnOne(rnd, origin, "enemy", band, id, GARRISON_SPAWN, terrainFor(world)),
        ...mode.stamp(world),
        garrison: true,
        originYardId: origin.id,
      });
      levelEnemies.push(id);
      finished.add(id);
      nextId += 1;
    }
    // The clock starts again with each sail she puts in, and a full zone holds hers at zero so the
    // first loss waits a whole delay (S222-C). A zone that just put one in starts counting from
    // zero: without the reset the clock kept its 90 s, the next tick read it as due again, and the
    // whole squadron came back one sail per tick instead of one per delay.
    clocks[zoneId] = wanted > 0 ? 0 : advanceGarrisonClock(clock, dt, { room, producers: yardsHere.length });
  }

  const next = {
    ...world,
    ship,
    escorts,
    squadrons,
    order: normaliseOrder(world.order),
    gold,
    encounters,
    rngState,
    nextId,
    collected,
    // S379: what the wrecks under the squadron handed over, so the screen can put it aboard.
    salvaged,
    timeS,
    level,
    levelEnemies,
    levelVictories,
    // S296-A: the conquest level survives every tick, or the next sea would open at level 1 again.
    ...(Number.isFinite(Number(world.conquestLevel)) ? { conquestLevel: normaliseLevel(world.conquestLevel) } : {}),
    // S222: the replacement clock of each zone of water.
    garrisonClock: clocks,
    // S224: the corsairs are seeded once and never again. The flag means "the wave IS in the
    // water", not "a wave was asked for": marking it on the request alone left a sea that had
    // lost its sails before they were ever created believing it was already done, and the water
    // stayed empty forever.
    ...(Number.isFinite(Number(world.corsairs)) ? { corsairs: Number(world.corsairs) } : {}),
    // The effort left in every crew at the oars, after this step (S159-D), and what the
    // captain's own oars are contributing right now, for the HUD (S159-E).
    oarEffort: oars.effort,
    oarReading: oars.captain,
    // The sea her ships have lit as they sail (S167-C). Every hull of every squadron
    // discovers, not only the one under the helm: they are all the player's ships. The
    // record only ever grows, so a place once seen is never dark again (S167-B).
    discovered: revealFleet(world.discovered, [ship, ...escorts, ...squadrons.flatMap((squadron) => [squadron.ship, ...(squadron.escorts ?? [])])]),
    // S224: the wave of loose sails was put in the water, and it never comes back. Without this
    // the flag was computed and never carried, so every tick seeded a fresh wave.
    ...(Number.isFinite(Number(world.corsairs)) ? { corsairs: Number(world.corsairs) } : {}),
    ...(corsairsSeeded ? { corsairsSeeded: true } : {}),
    // S258: the opening squadrons were put on the water. From here on each zone replaces her
    // losses on her own clock, so the seed never runs a second time.
    ...(garrisonSeeded ? { garrisonSeeded: true } : {}),
    // S260-C: the victory was already announced in this game. It is a fact of the GAME, not of
    // the frame: the map stays won, so without this the card came back on every sail out.
    ...(world.victoryAnnounced ? { victoryAnnounced: true } : {}),
  };

  // S218: in a conquest the enemy tries to take a conquered yard back. The rule is the map's,
  // and it answers null when there is nothing to take, so the shipped mode pays nothing for it.
  const pressure = enemyPressure(next);
  const withPressure = pressure.taken ? { ...next, yards: pressure.yards, yardTakenBack: pressure.taken } : next;

  // S171: whether the sea advances is the mode's question, not the level's. "Batalla por
  // nivel" answers exactly what the two lines above used to do — advance when the victories
  // the level asks for are won — and `advance` returns the next world, or null to stay.
  const advanced = mode.advance(withPressure);
  return advanced ?? withPressure;
}

/**
 * The oar record of every hull afloat (S159-A/D/E/F), advanced one step.
 *
 * The oars are a reserve propulsion, not an extra engine: the hull makes way at the greater
 * of sail and oars, never their sum. That decision, the speed it yields and the effort it
 * costs are all the oars model's business; this only gathers what the sea knows about each
 * hull and hands it over, because `stepHull` and `stepEscort` are pure and cannot look a hull
 * up.
 *
 * The effort lives in `world.oarEffort`, keyed by hull id, exactly as the provisions do
 * (S132): a galleass that sprinted has less left in her than a fresh one, and a hull that
 * rested has recovered. A hull that declares no banks carries no record at all, so she sails
 * exactly as she did before the rule existed (S159-I).
 */
function oarRecord(world, input, wind, dt) {
  const effortIn = normaliseEffort(world.oarEffort);
  // Only the hulls afloat keep a record (S159-D). A prize that joined and later sank, or a
  // hull sold in a yard, left her row in a map nobody ever pruned: measured, forty prizes
  // through one voyage left forty-one entries for one hull afloat, and the sea save grew
  // with them forever. The record follows the hull, as the provisions do (S132).
  const next = {};
  const hulls = [
    { hull: world.ship, combat: input.rigging ?? world.playerCombat, throttle: input.throttle ?? 0 },
    ...(Array.isArray(world.escorts) ? world.escorts : [])
      .filter(isShip)
      .map((escort) => ({ hull: escort, combat: escort.combat, throttle: 1 })),
    // A save may hold a broken squadron list, and the sea already ignores those entries
    // everywhere else (S155-C). Reading one here threw before the physics ever ran, so the
    // list is filtered by the same rule the rest of the model uses.
    ...(Array.isArray(world.squadrons) ? world.squadrons : [])
      .filter(isSquadron)
      .flatMap((squadron) => [
        { hull: squadron.ship, combat: squadron.combat, throttle: squadron.order?.throttle ?? 0 },
        ...(Array.isArray(squadron.escorts) ? squadron.escorts : [])
          .filter(isShip)
          .map((escort) => ({ hull: escort, combat: escort.combat, throttle: 1 })),
      ]),
  ];

  const records = new Map();
  for (const { hull, combat, throttle } of hulls) {
    const id = hull?.id;
    if (!id) continue;
    const spec = hullById(hull.hullId);
    if (!hasOarBanks(spec)) continue;
    const effort = Number.isFinite(effortIn[id]) ? effortIn[id] : 1;
    const loadFraction = Number.isFinite(hull.loadFraction) ? hull.loadFraction : 0;
    const oarKn = oarSpeedKn(spec, combat?.crew ?? hull.crew, { effort, loadFraction });
    // The sail speed this hull would make with no oars at all, computed the way `stepHull`
    // does so the `max()` is decided on the same numbers the physics will use. The throttle
    // is NOT folded in: it scales both propulsions equally, and folding it here made a hull
    // at rest look like a hull under oars, spending her crew's effort while going nowhere.
    const windFactor = wind ? windEffect(wind, hull.heading ?? 0).speedFactor : 1;
    const rigFactor = riggingSpeedFactor(combat);
    const sailKn = (Number(hull.speedKn) || 0) * windFactor * rigFactor;
    // Nobody pulls an oar on a hull whose captain has the way off her.
    const underway = (Number(throttle) || 0) > 0;
    const rowing = underway && rowingTarget({ sailKn, oarKn });
    next[id] = effortStep(effort, { rowing, dt });
    records.set(id, { speedKn: oarKn, effort, rowing });
  }

  return {
    effort: next,
    forHull: (hull) => records.get(hull?.id) ?? null,
    // What the captain's oars are doing this tick, for the HUD to read (S159-E). The player
    // asked that the screen say how much the oars are adding when they add anything, and a
    // hull with no banks simply has no reading at all.
    captain: records.get(world.ship?.id) ?? null,
  };
}

/**
 * The discovery record with this step's fleet lighting the sea (S167-C).
 *
 * The fog is a screen rule, but the discovery is a fact of the voyage and belongs with the
 * rest of the sea save: reloading must not put the dark back over water the player already
 * crossed (S167-F). With the fog off the record is left alone, so a player who never turns
 * it on never pays for the cells.
 */
function revealFleet(known, hulls) {
  if (!fogEnabled()) return normaliseDiscovered(known);
  const radius = Number(FOG.revealRadiusM);
  return discoveredWith(known, hulls.filter(isShip), Number.isFinite(radius) && radius > 0 ? radius : FOG.revealRadiusM);
}

/**
 * Advance one squadron that is not holding the helm (S155-D).
 *
 * She obeys her standing orders: the sail she carries and the helm she holds. Her escorts
 * keep their station behind her with their own hulls, exactly as the active squadron's do,
 * so a second command looks and moves like the first one.
 */
function stepSquadron(squadron, wind, dt, oars = null, terrain = null) {
  // S455: `encounters` is handed over as the hostiles of this tick, not as part of her record. It is
  // taken out here so the squadron the sea keeps (and saves) never carries the whole sea's sails.
  const { encounters = [], ...record } = squadron;
  const order = normaliseOrder(record.order);
  // S264: a squadron nobody is steering still has her own trip. A destination outlives the helm
  // (S264-B): she sails it until she arrives, whatever the grace says. A bare speed is a GRACE
  // (S264-C): she keeps it while `handoverGraceS` has not run out, and then comes to rest.
  const grace = handoverGraceOf(order);
  const { throttle, turn } = sailFor(record.ship, order, { graceLeftS: grace });
  const ship = stepShip(
    withDraft(record.ship),
    { throttle, turn, wind, oars: oars?.forHull(record.ship) ?? null, terrain },
    dt,
  );
  const line = (Array.isArray(record.escorts) ? record.escorts : []).filter(isShip);
  // S372/S373: a parked squadron spaces and points her line exactly as the helm's does.
  const extents = formationExtents(ship, line, resolveHullOf);
  // S455/S456: a second command in defence reacts exactly as the one under the helm does. The rule
  // belongs to the formation, not to who holds the wheel, so it is the same call.
  const orders = escortOrders({
    formation: record.formation,
    captain: ship,
    escorts: line,
    enemies: encounters,
    extents,
  });
  const escorts = line.map((escort, index) =>
    stepEscort(
      withDraft(escort),
      orders.orders[index]?.destination ?? escortStation(ship, index, record.formation, extents),
      {
        wind,
        captainSpeedKn: ship.currentSpeedKn,
        captainHeading: ship.heading,
        oars: oars?.forHull(escort) ?? null,
        terrain,
      },
      dt,
    ),
  );
  // The clock runs on WORLD time, so the fast-forward shortens the grace in real time like every
  // other rule of the sea. A trip does not spend it: it is not a grace, it is an order (S264-B).
  const spent = order.destination ? grace : Math.max(0, grace - Math.max(0, Number(dt) || 0));
  return {
    ...record,
    ship,
    escorts,
    order: { ...order, throttle, turn, graceLeftS: spent },
  };}

/**
 * How much of the handover grace this squadron has left (S264-C/D).
 *
 * The field is the squadron's own clock, carried in her record so the save keeps it. A squadron
 * the sea has never stepped has no clock yet: she gets the shipped grace on her first tick, which
 * is what makes losing the helm cost the same for a captain that was just parked.
 */
function handoverGraceOf(order) {
  const left = Number(order?.graceLeftS);
  if (Number.isFinite(left) && left >= 0) return left;
  const shipped = Number(ESCORT?.handoverGraceS);
  return Number.isFinite(shipped) && shipped > 0 ? shipped : 0;
}

/**
 * The effort left in each hull's crew at the oars, keyed by hull id (S159-D).
 *
 * The sea keeps it per hull, exactly as it keeps the provisions (S132): a galleass that
 * sprinted has less left in her than a fresh one, and a hull that was resting has recovered.
 * A missing, broken or out-of-range value reads as a fresh crew, so a save written before
 * this rule opens with rested rowers.
 */
export function normaliseEffort(value) {
  const source = value && typeof value === "object" && !Array.isArray(value) ? value : {};
  const result = {};
  for (const [id, effort] of Object.entries(source)) {
    if (typeof id !== "string" || id.length === 0) continue;
    const number = Number(effort);
    if (!Number.isFinite(number)) continue;
    result[id] = Math.min(1, Math.max(0, number));
  }
  return result;
}

/**
 * Whether a sail survives the seeding of a new level (S162).
 *
 * A hull the sea has not finished with belongs to the player's voyage, not to the level that
 * is being replaced: one that has struck her colours is a prize still to be taken, and one
 * still fighting is a fight still on. Everything else — a sail that is only drifting, with no
 * combat of its own — is the previous level's quota and goes with it.
 */
function keepsAcrossLevels(encounter) {
  if (!encounter || encounter.type !== "enemy") return false;
  const status = encounter.combat?.status;
  if (status === "surrendered") return true;
  return status === "fighting";
}

/**
 * Seed the quota of `level` in the water the captain is in (S140-B/S150).
 *
 * The level caps each zone, so a level is seeded where it starts: the sails of the previous
 * level are dropped and `enemiesPerZone(level)` fresh hostiles are placed in the band the
 * captain is in. The rest of the water fills itself as she sails into it, which is what
 * keeps the whole sea from paying for a cap it is not using.
 *
 * Every seeded sail is remembered by id in `levelEnemies`. The victory count starts clean:
 * a new level is new work, not the leftover of the one just finished.
 */
export function seedLevel(world, level) {
  const base = world && typeof world === "object" ? world : {};
  const nextLevel = normaliseLevel(level);
  const quota = enemiesPerZone(nextLevel);
  const zone = zoneAtRadius(Math.hypot(base.ship?.x ?? 0, base.ship?.y ?? 0));
  let rngState = Number.isFinite(base.rngState) ? base.rngState : 1;
  let nextId = Number.isFinite(base.nextId) ? base.nextId : 1;
  const rnd = () => {
    const r = mulberry32(rngState);
    rngState = r.state;
    return r.value;
  };

  const finished = defeatedEnemyIds(base);
  // The sails of the previous level are not part of this one, with two exceptions that are
  // the player's and not the level's (S162): a hull that has struck her colours is a prize
  // waiting to be boarded, and a hull still in the fight is one the player has already spent
  // shot and blood on. Erasing either of them took away something the player had earned: the
  // capture vanished and no record of the victory was left behind.
  const encounters = (base.encounters ?? []).filter(
    (entry) => entry.type !== "enemy" || keepsAcrossLevels(entry),
  );
  const levelEnemies = [];
  const ship = base.ship ?? { x: 0, y: 0 };
  for (let i = 0; i < quota; i += 1) {
    // Never reuse an id this sea already defeated (S139).
    while (finished.has(nextId)) nextId += 1;
    const id = nextId;
    encounters.push({ ...spawnOne(rnd, ship, "enemy", zone, id, null, terrainFor(base)), level: nextLevel });
    levelEnemies.push(id);
    finished.add(id);
    nextId += 1;
  }

  return { ...base, level: nextLevel, levelEnemies, levelVictories: 0, encounters, rngState, nextId };
}

/**
 * How many of the current level's enemies are still afloat (S140-B). An id the sea has
 * already defeated counts as done, whether or not the hull is still in `encounters`.
 * A sea with no level record has nothing left to clear, so it reads 0 and never throws.
 *
 * S150: this is a reading of the sea, not the trigger of a level. The level advances on
 * victories; a captain who never fires a shot must never climb one.
 */
export function levelRemaining(world) {
  const ids = world?.levelEnemies;
  if (!Array.isArray(ids)) return 0;
  const finished = defeatedEnemyIds(world);
  const afloat = new Set((world?.encounters ?? []).filter((e) => e.type === "enemy").map((e) => e.id));
  let remaining = 0;
  for (const id of ids) {
    if (!Number.isFinite(id)) continue;
    if (finished.has(id)) continue;
    if (!afloat.has(id)) continue;
    remaining += 1;
  }
  return remaining;
}

/**
 * A victory count as a whole number of at least zero (S150). A save that never heard of
 * victories, or a broken one, reads as none: a corrupted field must not open a level.
 */
export function normaliseVictories(value) {
  const count = Number(value);
  if (!Number.isFinite(count)) return 0;
  return Math.max(0, Math.floor(count));
}

/**
 * Count a beaten enemy against the level (S150). The player chose to advance "Por cantidad
 * de victorias" (verbatim), so the fight that ends is the unit of progress, not the sail
 * that happens to be out of sight.
 *
 * `encounter` is the sail that went down: her zone is not needed to count her, but it is
 * what the sea reads to know which water is short a sail, so an unknown one still counts.
 */
export function recordVictory(world, encounter) {
  const base = world && typeof world === "object" ? world : {};
  if (!encounter || encounter.type !== "enemy") return { ...base, levelVictories: normaliseVictories(base.levelVictories) };
  return { ...base, levelVictories: normaliseVictories(base.levelVictories) + 1 };
}

/** Nearest encounter of a type, for HUD warnings and minimap blips. */
export function nearestEncounter(world, type) {
  let best = null;
  let bestDistance = Infinity;
  for (const encounter of world.encounters) {
    if (encounter.type !== type) continue;
    const distance = Math.hypot(encounter.x - world.ship.x, encounter.y - world.ship.y);
    if (distance < bestDistance) {
      best = encounter;
      bestDistance = distance;
    }
  }
  return best ? { encounter: best, distance: bestDistance } : null;
}

/** Serialise for autosave. Returns a string; deserializeWorld validates it back. */
/**
 * The ids of the enemies this sea has already finished (S139).
 *
 * A defeated enemy is dropped from `encounters`, and without a record the zone's top-up
 * put the same id back with its `surrendered` status intact: the same prize was captured on
 * every frame. This is the record, kept on the world so it survives a save.
 */
export function defeatedEnemyIds(world) {
  const list = world?.defeated;
  if (!Array.isArray(list)) return new Set();
  return new Set(list.filter((id) => Number.isFinite(id)));
}

/**
 * The replacement clock of every water, cleaned (S276).
 *
 * Only a zone with a real, non-negative number of seconds has a clock. An entry that is not a
 * number is dropped, which reads as "never fought here" and is the honest answer for a broken
 * record: the zone fills her squadron, exactly as a save written before the clock existed did.
 */
function normaliseGarrisonClock(clock) {
  const clean = {};
  for (const [zoneId, seconds] of Object.entries(clock ?? {})) {
    if (typeof zoneId !== "string" || zoneId === "") continue;
    // S282: only a real number is a clock. `Number(null)`, `Number("")` and `Number(false)` all give
    // 0, so a malformed save entry was kept as a real zero instead of being dropped — which reads
    // as "this water was just fought in" when nothing is known about it. Found in review (R3-004).
    if (typeof seconds !== "number") continue;
    if (!Number.isFinite(seconds) || seconds < 0) continue;
    clean[zoneId] = seconds;
  }
  return clean;
}

/** Remember a defeated enemy by id, so the sea can never bring her back (S139). */
export function markDefeated(world, enemyId) {
  const id = Number(enemyId);
  const base = world && typeof world === "object" ? world : {};
  const ids = defeatedEnemyIds(base);
  if (!Number.isFinite(id)) return { ...base, defeated: [...ids] };
  ids.add(id);
  return { ...base, defeated: [...ids] };
}

export function serializeWorld(world) {
  return JSON.stringify({
    v: 1,
    // The mode this sea plays (S172). It is written even when it is the shipped one, so a
    // save never depends on a default that a later version could change. The field is
    // additive: `v` stays 1 because `deserializeWorld` rejects anything else, and raising
    // it would turn every saved voyage into "no save".
    mode: modeOf(world).id,
    seed: world.seed,
    rngState: world.rngState,
    nextId: world.nextId,
    gold: world.gold,
    timeS: world.timeS ?? 0,
    ship: world.ship,
    escorts: world.escorts ?? [],
    // The squadrons that are not holding the helm, with their own positions and their own
    // standing orders (S155-D). The active one is `ship`/`escorts` above, as it always was.
    activeId: typeof world.activeId === "string" ? world.activeId : null,
    // S213: the formation the squadron is sailing in. It rides with the voyage, so a reload
    // keeps the order the player gave.
    formation: formationById(world.formation).id,
    // S216: the map's shipyards, in the conquest mode. A save written before it has none, and
    // the field stays absent so the shipped mode reads exactly as it did.
    ...(world.yards && typeof world.yards === "object" ? { yards: world.yards } : {}),
    // S224: the loose sails. `corsairs` is how many the voyage asked for, and `corsairsSeeded`
    // says the wave is already in the water: without both, a reload either seeded a second wave
    // or (as it did) none at all.
    ...(Number.isFinite(Number(world.corsairs)) ? { corsairs: Number(world.corsairs) } : {}),
    ...(world.corsairsSeeded ? { corsairsSeeded: true } : {}),
    ...(world.garrisonSeeded ? { garrisonSeeded: true } : {}),
    // S276: the seconds each water has been waiting for her next sail. Without them a reload read
    // every zone as "never fought here" and refilled her whole squadron at once, instead of
    // honouring the delay the player asked for (S222-C).
    ...(world.garrisonClock && typeof world.garrisonClock === "object"
      ? { garrisonClock: normaliseGarrisonClock(world.garrisonClock) }
      : {}),
    // S260-C: the victory was already announced in this game, so it is not announced again on
    // the next sail out or after a reload.
    ...(world.victoryAnnounced ? { victoryAnnounced: true } : {}),
    order: normaliseOrder(world.order),
    squadrons: (Array.isArray(world.squadrons) ? world.squadrons : [])
      .filter(isSquadron)
      .map((squadron) => ({
        id: squadron.id,
        ship: squadron.ship,
        escorts: (Array.isArray(squadron.escorts) ? squadron.escorts : []).filter(isShip),
        order: normaliseOrder(squadron.order),
      })),
    encounters: world.encounters,
    // The fights this sea has finished (S139): without them a defeated enemy comes back.
    defeated: [...defeatedEnemyIds(world)],
    // The level and the sails it owns (S140), and the victories it has won (S150).
    level: normaliseLevel(world.level),
    levelEnemies: Array.isArray(world.levelEnemies)
      ? world.levelEnemies.filter((id) => Number.isFinite(id))
      : [],
    levelVictories: normaliseVictories(world.levelVictories),
    ...(Number.isFinite(Number(world.conquestLevel)) ? { conquestLevel: normaliseLevel(world.conquestLevel) } : {}),
    // The effort left in every crew at the oars (S159-D): a hull that sprinted stays tired.
    oarEffort: normaliseEffort(world.oarEffort),
    // The sea the player has lit (S167-F). What she has seen, she keeps.
    discovered: serializeDiscovered(world.discovered),
    // S314: every hull's fight travels INSIDE the world, not beside it.
    //
    // It used to live in a `combat` block next to the world, keyed by hull id, and the sea stripped
    // the combatant off every hull before serialising. That is a browser-shaped record: a headless
    // tick has nothing to read it from, because `state` is the screen's. A record the simulation
    // owns has to be inside the simulation's own record.
    ...(serialiseCombat(world.combat) ? { combat: serialiseCombat(world.combat) } : {}),
  });
}

/**
 * One hull's fight, as it travels (S314).
 *
 * Only what cannot be rebuilt from the hull is kept: how worn she is (`condition`), how many men she
 * has (`crew`), and her racks (`pieces`). The guns themselves, their ranges, their damage and their
 * reload clocks are the catalogue's and the model's, so a save does not carry a copy of the rules
 * that could go stale against them.
 *
 * Pure and UI-free: this is the shape the simulation owns, not the screen's.
 */
function serialiseCombatant(combatant) {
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

/**
 * The fight of every hull in the sea, keyed by hull id (S314).
 *
 * The four groups are the ones the sea has always carried: the captain, the helm's escorts, the
 * other captains and their escorts, and the enemy sails. An entry with nothing worth keeping is
 * dropped, so an untouched sea writes no `combat` block at all.
 */
export function serialiseCombat(combat) {
  if (!combat || typeof combat !== "object") return null;
  const out = {};
  const put = (id, combatant) => {
    if (typeof id !== "string" || !id) return;
    const record = serialiseCombatant(combatant);
    if (record) out[id] = record;
  };
  put(combat.captainId, combat.captain);
  for (const [id, combatant] of Object.entries(combat.escorts ?? {})) put(id, combatant);
  for (const [id, combatant] of Object.entries(combat.captains ?? {})) put(id, combatant);
  for (const [id, combatant] of Object.entries(combat.squadronEscorts ?? {})) put(id, combatant);
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * Whether a saved entry can be used as a hull's fight (S314).
 *
 * A save is a file the player can lose a byte of (S235). An entry with no readable condition or crew
 * is not a fight, and letting it through would hand the tick a combatant with no hit points.
 */
export function isCombatRecord(entry) {
  if (!entry || typeof entry !== "object") return false;
  const condition = entry.condition;
  const crew = entry.crew;
  if (!condition || typeof condition !== "object") return false;
  if (!crew || typeof crew !== "object") return false;
  return Number.isFinite(Number(condition.hull)) && Number.isFinite(Number(condition.crew));
}

/**
 * The fight block a load reads back (S314).
 *
 * A save written before this rule has no block inside the world: it carried one beside it, in the
 * sea's own payload. Both are accepted, so a voyage saved yesterday opens exactly as it did, and the
 * block is normalised into the same shape either way.
 */
export function normaliseCombatCombat(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  for (const [id, entry] of Object.entries(raw)) {
    if (!isCombatRecord(entry)) continue;
    out[id] = entry;
  }
  return Object.keys(out).length > 0 ? out : null;
}

/**
 * An enemy with a drift record she can be stepped with (S249).
 *
 * The drift is what a sail the player is not fighting follows: her heading and her speed. A save
 * can carry her without it — one written before the field existed, or one where the disengage rule
 * dropped her combat and nothing wrote the drift back — and the step reads `drift.speedKn` directly.
 * So the load is where the shape is guaranteed, not the frame loop: a missing or broken record
 * falls back to her own heading and the slowest drift the sea uses.
 */
function withDrift(encounter) {
  const heading = Number(encounter.drift?.heading);
  const speedKn = Number(encounter.drift?.speedKn);
  return {
    ...encounter,
    drift: {
      heading: Number.isFinite(heading) ? heading : Number(encounter.heading) || 0,
      speedKn: Number.isFinite(speedKn) && speedKn >= 0 ? speedKn : 1,
    },
  };
}

export function deserializeWorld(json) {
  try {
    const data = JSON.parse(json);
    if (!data || data.v !== 1) return null;
    if (!Number.isFinite(data.rngState) || !Number.isFinite(data.gold)) return null;
    // S383: a sea whose fleet was lost carries no helm. It used to be rejected here, which threw the
    // whole map away and drew a new one on the next boot — exactly what the player reported
    // (verbatim): "el mar no debe de cambiar". A sea with no `ship` still has a shape and a position,
    // and the boat screen anchors a stand-in hull on it when the sea opens.
    const helm = data.ship && Number.isFinite(data.ship.x) && Number.isFinite(data.ship.y)
      ? data.ship
      : { x: 0, y: 0 };
    if (!Array.isArray(data.encounters)) return null;
    const world = {
      // S172: a save written before modes existed has none, and it plays the shipped mode,
      // which is what it was played as. An unknown or broken id is the same case.
      mode: modeById(data.mode).id,
      seed: data.seed >>> 0,
      rngState: data.rngState | 0,
      nextId: Number.isFinite(data.nextId) ? data.nextId : data.encounters.length + 1,
      gold: data.gold,
      // A save from before the wind existed starts its clock at zero.
      timeS: Number.isFinite(data.timeS) ? data.timeS : 0,
      ship: {
        x: helm.x,
        y: helm.y,
        heading: Number.isFinite(helm.heading) ? helm.heading : 0,
        currentSpeedKn: Number.isFinite(helm.currentSpeedKn) ? helm.currentSpeedKn : 0,
        speedKn: Number.isFinite(helm.speedKn) ? helm.speedKn : 5,
        // Her identity and her load come back with her (S159). The effort at the oars is
        // keyed by hull id and read from the hull she is: dropping either on load left the
        // record orphaned and the captain rowing nothing after every reload (S159-I).
        id: typeof helm.id === "string" ? helm.id : null,
        ...hullSpec(helm),
      },
      // A save written before the formation existed has no escorts: it sails with
      // the captain alone, which is exactly what it did (S39).
      escorts: Array.isArray(data.escorts)
        ? data.escorts.filter(
            (escort) =>
              escort &&
              typeof escort.id === "string" &&
              Number.isFinite(escort.x) &&
              Number.isFinite(escort.y),
          )
        : [],
      // S235: every entry is checked, the way `escorts` already were. A save is a file the player
      // can lose a byte of, and one hole in this array used to survive into the live sea: the
      // first reader of `encounter.type` inside `frame()` threw, the animation loop died on that
      // frame and never re-armed, and the player got a sea that painted once and answered nothing.
      // S314: the fight of every hull, read back into the world's own record. A save written
      // before this rule has none here (it carried one beside the world, in the sea's payload), so
      // an absent block is not an error: the sea rebuilds the combatants from the hulls, exactly as
      // it always did.
      ...(normaliseCombatCombat(data.combat) ? { combat: normaliseCombatCombat(data.combat) } : {}),
      encounters: Array.isArray(data.encounters)
        ? data.encounters
            .filter(
              (encounter) =>
                encounter &&
                typeof encounter === "object" &&
                typeof encounter.type === "string" &&
                Number.isFinite(encounter.x) &&
                Number.isFinite(encounter.y),
            )
            // S249: an enemy that gave up the chase keeps her hull and loses her combat, and the
            // drift step reads `drift.speedKn` with no guard. A save written without that record —
            // or with a broken one — threw on the first tick, the frame loop died, and the sea
            // kept the last frame: the sails stayed painted on the water, frozen. The player
            // reported exactly that (verbatim): "a veces se quedan dibujos de barcos sobre el mar,
            // que no se mueven ni hacen nada". Every sail comes back with a drift she can sail on.
            .map((encounter) => (encounter.type === "enemy" ? withDrift(encounter) : encounter))
        : [],
      // A save written before the sea held several commands has none: the squadron in
      // `ship`/`escorts` is the whole sea, which is exactly what that save was (S155).
      activeId: typeof data.activeId === "string" ? data.activeId : null,
      formation: formationById(data.formation).id,
      ...(data.yards && typeof data.yards === "object" ? { yards: data.yards } : {}),
      ...(Number.isFinite(Number(data.corsairs)) ? { corsairs: Number(data.corsairs) } : {}),
      ...(data.corsairsSeeded ? { corsairsSeeded: true } : {}),
      ...(data.garrisonSeeded ? { garrisonSeeded: true } : {}),
      // S276: a save written before the clock travelled has none, and every zone reads as "never
      // fought here": her whole squadron comes back at once, which is what that save did anyway.
      ...(data.garrisonClock && typeof data.garrisonClock === "object"
        ? { garrisonClock: normaliseGarrisonClock(data.garrisonClock) }
        : {}),
      ...(data.victoryAnnounced ? { victoryAnnounced: true } : {}),
      order: normaliseOrder(data.order),
      squadrons: Array.isArray(data.squadrons)
        ? data.squadrons.filter(isSquadron).map((squadron) => ({
            id: squadron.id,
            ship: squadron.ship,
            escorts: Array.isArray(squadron.escorts) ? squadron.escorts.filter(isShip) : [],
            order: normaliseOrder(squadron.order),
          }))
        : [],
      defeated: Array.isArray(data.defeated) ? data.defeated.filter((id) => Number.isFinite(id)) : [],
      // A save written before levels existed opens at level 1 with no quota record, and
      // the sea adopts the sails she already has; a broken level opens at level 1 too.
      level: normaliseLevel(data.level),
      levelEnemies: Array.isArray(data.levelEnemies)
        ? data.levelEnemies.filter((id) => Number.isFinite(id))
        : [],
      // A save written before S150 knows no victories, which is a level that has won none.
      levelVictories: normaliseVictories(data.levelVictories),
      ...(Number.isFinite(Number(data.conquestLevel)) ? { conquestLevel: normaliseLevel(data.conquestLevel) } : {}),
      // A save written before the oars existed opens with rested crews (S159-I).
      oarEffort: normaliseEffort(data.oarEffort),
      // A save written before the fog opens with nothing discovered (S167-F). The fog is
      // opt-in, so it costs an old save nothing while it is off, and the player who turns it
      // on wants to see it.
      discovered: normaliseDiscovered(data.discovered),
      // S348/S362: the yards of THIS sea, rebuilt from her own seed on every read.
      //
      // The placement is a pure function of the seed, so it never needs to be stored: a save holds
      // ids and ownership, and the coast is recomputed. Without this the world the screens and the
      // sea physics receive carried NO `shipyards`, so `currentShipyard` fell back to the authored
      // table whose coordinates predate the islands — and a captain sailing over a placed yard's
      // anchor did not open her port, while the mouse did (that path resolves the yard its own way).
      // The player reported it (verbatim): "puedo entrar dandole con el raton encima del ancla, pero
      // el barco cuando pasa por encima no habre el astillero".
      shipyards: shipyardsFor(terrainFor({ seed: data.seed >>> 0, rngState: data.rngState, timeS: 0 })),
    };
    // S376: the gold an older voyage left on the island comes back afloat. Done HERE and not only in
    // the screen, because "the sea opens" is this function: a loader that forgets it would hand back
    // a save with unreachable gold.
    return withFloatingTreasures(world);
  } catch {
    return null;
  }
}

/**
 * Put the yards of a sea on her beaches, once, wherever the sea came from (S348).
 *
 * A fresh sea asks for this in `createWorld`; a sea restored from a save does not, because a save
 * stores ids and ownership and not coordinates. The placement is a pure function of the seed, so
 * rebuilding it on load is both cheaper and safer than serializing it: a save can never carry a
 * coast that the seed no longer produces, and two clients of the same seed agree by construction.
 *
 * Idempotent and safe to call on anything: a world already carrying a placed table keeps it, and
 * a null or broken world answers as it came.
 */
/**
 * S376: the gold an old voyage left on the island comes back afloat.
 *
 * S375 says where a treasure is BORN, and a voyage saved before it can still carry gold on the sand:
 * visible on the chart and unreachable, because shallow water is a wall (S339/S340). Deleting the
 * player's gold is worse than moving it, so the sea walks it to the nearest water with the rule a
 * stranded hull already uses (`nearestWater`), and it keeps what it was worth.
 *
 * Only the TREASURE moves: a wreck is not gold the player was promised, it is the sea's own mark, and
 * moving a wreck off the sand would put a hull's grave somewhere she never sank.
 *
 * Pure and safe on anything: a world with no terrain, no encounters or no island answers unchanged.
 */
export function withFloatingTreasures(world) {
  if (!world || typeof world !== "object" || !Array.isArray(world.encounters)) return world;
  const terrain = terrainFor(world);
  if (!terrain) return world;
  let moved = false;
  const encounters = world.encounters.map((encounter) => {
    if (encounter?.type !== "treasure" || !Number.isFinite(encounter.x) || !Number.isFinite(encounter.y)) {
      return encounter;
    }
    if (!runsAgroundAt(terrain, SHALLOWEST_HULL, encounter)) return encounter;
    const afloat = nearestWater(terrain, { x: encounter.x, y: encounter.y }, SHALLOWEST_HULL);
    if (afloat.x === encounter.x && afloat.y === encounter.y) return encounter;
    moved = true;
    return { ...encounter, x: afloat.x, y: afloat.y };
  });
  return moved ? { ...world, encounters } : world;
}

export function withPlacedYards(world) {
  if (!world || typeof world !== "object") return world;
  if (Array.isArray(world.shipyards) && world.shipyards.length === SHIPYARDS.length) return world;
  return { ...world, shipyards: shipyardsFor(terrainFor(world)) };
}
