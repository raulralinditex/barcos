/**
 * Formation model: where the other hulls of the fleet sail (S36).
 *
 * The captain is `world.ship`. Every other hull that put to sea keeps a station
 * relative to her, and the whole formation rotates with her heading. An escort
 * steers and accelerates towards its station with its own speed, so a slower hull
 * really does fall behind instead of gliding along at the captain's pace.
 *
 * Pure and UI-free, like the rest of the model: same inputs, same positions.
 */

import { KN_TO_MS, WORLD } from "./world.js";
import { gateByDepth } from "./depth-rule.js";
import { windEffect } from "./wind.js";
import { oarTurnFactor, speedUnderOars } from "./oars.js";
import { hullExtentM } from "./ship-size.js";

export const ESCORT = {
  /** How far astern of the captain the first station sits, in metres. */
  stationM: 120,
  /** How far off the centreline each column sits, in metres. */
  columnM: 95,
  /** Extra speed an escort may use to regain its station, as a factor of its own. */
  catchUpSpeed: 1.6,
  /** Beyond this distance an escort stops chasing the exact station and just closes in. */
  farM: 900,
  /** A station this close counts as held: no more jinking around it. */
  stationToleranceM: 18,
  /**
   * Extra speed an escort may add over the captain's, as a share of its own hull
   * speed, to close a gap. Bigger values snap back into formation harder.
   */
  closingShare: 0.6,
  /**
   * S264-C: how long a captain who loses the helm keeps her own speed, in seconds of WORLD time.
   *
   * The player asked for it (verbatim): "si cambiamos a otra capinata la primera tiene que seguir
   * como si no hubiera perdido el foco durante un tiempo digamos 10 segundo o similar, estos 10
   * segundos configurables". It is world time, so the fast-forward shortens it in real time like
   * everything else the sea does.
   *
   * It is a GRACE, not an autopilot: a captain under a destination keeps sailing it until she
   * arrives, whatever this says (S264-B). Only a bare speed runs out. Zero turns the rule off and
   * the parked captain stops at once, which is what the sea did before this existed.
   */
  handoverGraceS: 10,
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

/** Shortest signed rotation from `from` to `to`, in (-PI, PI]. */
function angleDiff(to, from) {
  let delta = (to - from) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
}

function normaliseAngle(angle) {
  const twoPi = Math.PI * 2;
  let a = angle % twoPi;
  if (a < 0) a += twoPi;
  return a;
}

/**
 * S372: how much room the formation gives between hulls, as a share of the drawn water.
 *
 * 1.15 is a margin, not a gap: the stations are derived from the size of the hulls that actually
 * sail in them (S370's capsule is the drawn shape), and a squadron whose stations are exactly
 * touching jitters against its own collision on every frame. The margin is what turns "they fit"
 * into "they sail quietly".
 */
export const FORMATION_FIT = 1.15;

/**
 * The station of escort `index` in the captain's own frame, sized to the hulls that sail in it
 * (S372).
 *
 * x is along her keel (negative astern), y is across it (positive to starboard on screen).
 *
 * The stations used to be two fixed numbers — 120 m astern, 95 m between columns — and a squadron
 * of galleons overflowed them: measured, a gran buque real overlapped her five escorts in all
 * fifteen pairs, by up to 287 m. That is the jitter the player saw. The spacing is the water the
 * hulls really cover now, so no station can sit inside another hull.
 *
 * `extents.captain` is the captain's own drawn water and `extents.escorts[i]` is escort `i`'s
 * (`hullExtentM`, `ship-size.js`). A caller that knows nothing about hulls gets the old stations.
 */
export function formationOffset(index, extents = null) {
  const i = Number.isFinite(index) && index > 0 ? Math.floor(index) : 0;
  const rank = Math.floor((i + 1) / 2); // 0 for the first, then 1, 1, 2, 2...
  const side = i % 2 === 0 ? -1 : 1; // even indices to port, odd to starboard
  const spacing = stationSpacing(extents);
  // S372: a rank falls back a whole station and moves a whole column out. The old 0.8 and 0.25 were
  // fractions of fixed numbers and they are what let a big hull's second rank slide into her first
  // (measured on a gran buque real: 15 m of overlap). A full step in both axes cannot: the capsule
  // is exactly one station long, so the rank behind is always clear of the rank in front.
  return {
    x: -(spacing.asternM + rank * spacing.asternM),
    y: i === 0 ? 0 : side * (spacing.columnM + rank * spacing.columnM),
  };
}

/**
 * The two numbers the stations are built from, from the water the hulls cover (S372).
 *
 * Astern is the captain's reach plus the first escort's, so the two capsules clear each other. The
 * column is the beam of the widest hull in the squadron on each side, so line abreast is line
 * abreast and not a pile. Without extents the shipped numbers are the answer, which keeps every
 * caller that has no catalogue working.
 */
export function stationSpacing(extents = null) {
  const captain = extents?.captain ?? null;
  const escorts = Array.isArray(extents?.escorts) ? extents.escorts.filter(Boolean) : [];
  if (!captain || escorts.length === 0) return { asternM: ESCORT.stationM, columnM: ESCORT.columnM };
  const first = escorts[0];
  const asternM = Math.max(ESCORT.stationM, ((captain.lengthM + first.lengthM) / 2) * FORMATION_FIT);
  // The widest hull on the squadron, and the captain: line abreast has to clear the widest of them.
  const widest = Math.max(captain.beamM, ...escorts.map((extent) => extent.beamM));
  const columnM = Math.max(ESCORT.columnM, widest * FORMATION_FIT);
  return { asternM, columnM };
}

/**
 * S454: the ring the defence formation draws around the captain.
 *
 * `escorts` is the polygon a caller with no hull data gets: the shipped squadron size. A sea that
 * knows her hulls always answers with the real count, because the ring is sized by them.
 */
export const FORMATION_RING = {
  /** The polygon the ring uses when nobody said how many escorts sail in it. */
  escorts: 5,
};

/**
 * How many escorts the ring is divided into (S454).
 *
 * The count is the squadron's own, because the ring is the polygon those escorts allow: a circle
 * cut in as many even slices as there are hulls on it. Without hull data the shipped polygon is the
 * answer, and it only grows for an escort that is beyond it — a caller with no catalogue still gets
 * a distinct station per index instead of two hulls sharing one.
 */
export function ringCount(extents = null, index = 0) {
  const known = Array.isArray(extents?.escorts) ? extents.escorts.filter(Boolean).length : 0;
  const at = Number.isFinite(index) && index > 0 ? Math.floor(index) : 0;
  const count = known > 0 ? known : Math.max(FORMATION_RING.escorts, at + 1);
  // A ring of one is not a ring: two hulls opposite each other is the smallest one there is.
  return Math.max(2, count);
}

/**
 * The radius of the ring, from the water the hulls occupy (S454, S372).
 *
 * Two distances have to be clear, and the ring takes the wider of them:
 *
 * - the captain, at the centre, has to clear every escort, which is the same `asternM` the other
 *   two formations are built from — the captain's reach plus the escort's;
 * - two neighbours on the ring have to clear each other, and the chord between them is
 *   `2 * r * sin(PI / count)`. That is what makes a ring of eight wider than a ring of five.
 *
 * Without hull data it answers the shipped `asternM`, which is a ring the shipped hulls fit.
 */
export function ringRadius(extents = null, index = 0) {
  const spacing = stationSpacing(extents);
  const count = ringCount(extents, index);
  const captain = extents?.captain ?? null;
  const escorts = Array.isArray(extents?.escorts) ? extents.escorts.filter(Boolean) : [];
  if (!captain || escorts.length === 0) return spacing.asternM;
  // The widest hull of the ring is what a chord has to carry, and it is the captain too: she is the
  // hull every station has to clear from the inside.
  const widest = Math.max(captain.lengthM, ...escorts.map((extent) => extent.lengthM));
  const chordM = widest * FORMATION_FIT;
  const byChord = chordM / (2 * Math.sin(Math.PI / count));
  return Math.max(spacing.asternM, byChord);
}

/**
 * The station of escort `index` in the defence ring (S454): around the captain, evenly divided.
 *
 * The player asked for it (verbatim): "una formacion que sea defensa, en la cual, la capitana se
 * queda en el centro de un circulo hecho por sus escoltas". The first station sits ahead of her and
 * the rest go round, so the ring is a ring and not a line with a bend in it.
 */
export function ringStation(index, extents = null) {
  const i = Number.isFinite(index) && index > 0 ? Math.floor(index) : 0;
  const count = ringCount(extents, i);
  const radius = ringRadius(extents, i);
  const angle = (Math.PI * 2 * i) / count;
  return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
}

/**
 * The formations a squadron can sail in (S213).
 *
 * The player asked for one (verbatim): "lo que quiero es una tecla que al apretar, la capitana
 * reduzca la velocidad y el resto de la flota le adelante hasta alcanzar la misma distancia que
 * tenia a la capitana, adelantada a ella, esto sera una formacion de combate, implementalo de tal
 * forma que mas adelante podamos tener mas formaciones de combate diferente". So the list is a
 * datum, not code: a formation is an id, the key its banner and HUD read, the station of each
 * hull, and how much sail the captain keeps. Adding one is adding an entry here.
 *
 * `station(index)` answers the offset in the captain's own frame, the same shape
 * `formationOffset` already returns: x negative is astern, y across her keel.
 *
 * `captainSpeedShare` is how much of her sail the captain keeps. Navigation is 1: she leads and
 * the squadron follows. Battle is less than 1, because the point of the formation is that the
 * squadron can pass her — a hull cannot overtake a captain who is already at full speed.
 */
export const FORMATIONS = [
  {
    id: "navegacion",
    nameKey: "sea.formation.navegacion",
    station: (index, extents) => formationOffset(index, extents),
    captainSpeedShare: 1,
  },
  {
    id: "combate",
    nameKey: "sea.formation.combate",
    // The same stations, mirrored through the captain: every hull keeps the distance it had and
    // the beam it was on, but rides AHEAD of her instead of astern. That is the whole point —
    // the player put it plainly (verbatim): "hasta alcanzar la misma distancia que tenia a la
    // capitana, adelantada a ella".
    station: (index, extents) => {
      const offset = formationOffset(index, extents);
      return { x: -offset.x, y: offset.y };
    },
    // She shortens sail so the squadron can pass her. A captain at full speed could never be
    // overtaken, and the formation would be a drawing instead of an order.
    captainSpeedShare: 0.6,
  },
  {
    id: "defensa",
    nameKey: "sea.formation.defensa",
    // S454: the escorts go round her, on the polygon their own number allows, on a radius sized by
    // the water the hulls occupy. A ring that overlaps hulls is not a formation, it is a collision.
    station: (index, extents) => ringStation(index, extents),
    // S454: she does not sail. She is the fixed centre of the ring, so the helm's throttle reaches
    // her as nothing at all. The reaction (S455) is the escorts' and lives in `escort-ai.js`.
    captainSpeedShare: 0,
  },
];

/** The formation a squadron sails in when nothing was chosen, or when the id is unknown. */
export const DEFAULT_FORMATION_ID = FORMATIONS[0].id;

/** One formation by id, tolerating a missing or broken value (an older save, a typo). */
export function formationById(id) {
  return FORMATIONS.find((formation) => formation.id === id) ?? FORMATIONS[0];
}

/** The formation after `id` in the list, wrapping: the key that cycles them (S213-B). */
export function nextFormation(id) {
  const index = FORMATIONS.findIndex((formation) => formation.id === id);
  const at = index === -1 ? 0 : index;
  return FORMATIONS[(at + 1) % FORMATIONS.length];
}

/** The station of escort `index` in a given formation. */
export function stationIn(formation, index, extents = null) {
  return formationById(formation).station(index, extents);
}

/**
 * The station in world coordinates for a captain at `captain` with heading `heading`.
 *
 * `extents` is the water the hulls cover (S372); without it the stations are the shipped ones, so a
 * caller with no catalogue still gets a formation instead of an exception.
 */
export function escortStation(captain, index, formation = DEFAULT_FORMATION_ID, extents = null) {
  const base = {
    x: Number.isFinite(captain?.x) ? captain.x : 0,
    y: Number.isFinite(captain?.y) ? captain.y : 0,
    heading: Number.isFinite(captain?.heading) ? captain.heading : 0,
  };
  // S213: the station comes from the formation the squadron is sailing in.
  const offset = stationIn(formation, index, extents);
  const cos = Math.cos(base.heading);
  const sin = Math.sin(base.heading);
  return {
    x: base.x + offset.x * cos - offset.y * sin,
    y: base.y + offset.x * sin + offset.y * cos,
  };
}

/** The stations a fleet of `count` escorts needs, in order. */
export function stationsFor(count, extents = null) {
  const total = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return Array.from({ length: total }, (_, index) => formationOffset(index, extents));
}

/**
 * The water every hull of a squadron covers, in the shape `formationOffset` reads (S372).
 *
 * `captain` is the hull at the head of the line and `escorts` the hulls behind her, each one either
 * a catalogue record or an entry with a `hullId`. A hull whose size cannot be read is skipped: a
 * broken record must not stretch the whole formation.
 */
export function formationExtents(captain, escorts, resolveHull) {
  const read = (entry) => {
    const own = hullExtentM(entry);
    if (own) return own;
    const hull = typeof resolveHull === "function" ? resolveHull(entry) : null;
    return hullExtentM(hull);
  };
  const head = read(captain);
  const behind = (Array.isArray(escorts) ? escorts : []).map(read).filter(Boolean);
  if (!head || behind.length === 0) return null;
  return { captain: head, escorts: behind };
}

/**
 * A fresh escort, already on its station: a fleet that puts to sea is in formation
 * from the first frame, not strung out while it sorts itself out. `spec` carries the
 * hull facts the world needs (`id`, `speedKn`); anything missing falls back to a sane
 * default so a broken fleet entry still sails instead of throwing.
 */
export function createEscort(spec = {}, captain = {}, index = 0, extents = null, formation = DEFAULT_FORMATION_ID) {
  const speedKn = Number.isFinite(spec.speedKn) && spec.speedKn > 0 ? spec.speedKn : 5;
  // S372: a hull born on her station needs the station the fleet actually sails in, so the caller
  // hands over the sizes it knows. Without them she is born on the shipped stations and sails out
  // to find her real one, which reads as a hull that is not in formation.
  const station = escortStation(captain, index, formation, extents);
  return {
    id: typeof spec.id === "string" ? spec.id : "escort",
    x: station.x,
    y: station.y,
    heading: Number.isFinite(captain.heading) ? captain.heading : 0,
    currentSpeedKn: 0,
    speedKn,
    // The hull's share of the base turn rate (S48); omitted when the caller has none.
    ...(Number.isFinite(spec.turnFactor) && spec.turnFactor > 0 ? { turnFactor: spec.turnFactor } : {}),
    // What her own oars need to know (S159-A): which hull she is, how loaded she sails, and
    // the crew actually aboard. Without them a hull with banks rowed nothing at all, and an
    // escort — always built from a fleet entry, never from the sea — never had them.
    ...(typeof spec.hullId === "string" ? { hullId: spec.hullId } : {}),
    ...(Number.isFinite(spec.loadFraction) ? { loadFraction: spec.loadFraction } : {}),
    ...(spec.crew && typeof spec.crew === "object" && !Array.isArray(spec.crew)
      ? { crew: { ...spec.crew } }
      : {}),
  };
}

/**
 * The escort a hull becomes when she joins the squadron mid-voyage (S139).
 *
 * The sea builds its escort list once, when the screen loads, so a prize captured at sea
 * used to be saved to the fleet and never drawn: she appeared only after sailing back to a
 * yard and reloading the sea. This returns the escort entry that puts her in the line
 * right now, or null when she is already in the line or the data is not enough to place her.
 *
 * S280: `takenAt` is where she was captured, and she joins THERE. Without it she was placed on
 * her station around the captain, so a prize taken in open water by a captain moored at her port
 * appeared beside the port — and if she was sunk before the formation moved her, `leaveWreck`
 * read that station and left her wreck at the shipyard. That is the drawing the player kept
 * seeing (verbatim): "todavia de vez en cuando cuando barcos enemigos hunden barcos mios,
 * aparecen todavia el dibulo del barco hundido cerca del astillero principal". A caller that knows
 * nothing about where she was taken still gets the old answer, so a save written before this
 * rule keeps working.
 */
export function prizeJoiningSquadron(line, captain, prize, index = 0, takenAt = null) {
  if (!Array.isArray(line) || !captain || typeof captain.x !== "number" || typeof captain.y !== "number") return null;
  if (!prize || typeof prize.id !== "string" || prize.id.length === 0) return null;
  if (line.some((escort) => escort?.id === prize.id)) return null;
  const escort = createEscort(
    { id: prize.id, speedKn: prize.speedKn, turnFactor: prize.turnFactor },
    captain,
    Number.isFinite(index) ? index : line.length,
  );
  const where = capturePosition(takenAt);
  return { ...escort, ...where, name: prize.name ?? prize.id };
}

/**
 * Where a captured hull joins the line (S280), read out of the encounter she was taken from.
 *
 * S280: only a real coordinate is a capture position. `Number(null)`, `Number("")` and
 * `Number(false)` all give 0, so coercing blindly read a blank position as a capture exactly at
 * the origin and OVERWROTE the formation station instead of falling back to it (found in review,
 * R3-002). Only a number, or a string that parses as one, counts.
 *
 * Exported on its own so the rule can be proved from a test: `src/ui/sea.js` exports nothing, so a
 * source-text assertion was the only way to reach its caller and it proved nothing (found in
 * review of 53c4e55). A blank answer here means "place her on her station", which is what a caller
 * that knows no position gets.
 */
export function capturePosition(takenAt) {
  const coordinate = (value) => {
    if (typeof value === "number") return value;
    if (typeof value === "string" && value.trim() !== "") return Number(value);
    return NaN;
  };
  const x = coordinate(takenAt?.x);
  const y = coordinate(takenAt?.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y, heading: Number(takenAt?.heading) || 0 } : {};
}

/**
 * Advance one escort towards its station. It turns towards the bearing of the
 * station at the same rudder authority as the captain's ship, and accelerates
 * towards the speed that closes the gap, capped by its own hull speed (times the
 * catch-up factor when it has fallen behind).
 *
 * S373: on station she points the way the CAPTAIN points, not the way her station is. Aiming at the
 * point made every escort converge on a spot and come out at its own angle, which is what a column
 * that looks like a crowd looks like. The station is where she is; the captain's heading is where
 * she aims. Off station she still bears on the station, because that is the shortest way back.
 */
export function stepEscort(escort, station, input = {}, dt = 0) {
  const time = Number.isFinite(dt) && dt > 0 ? dt : 0;
  const ship = {
    x: Number.isFinite(escort?.x) ? escort.x : 0,
    y: Number.isFinite(escort?.y) ? escort.y : 0,
    heading: Number.isFinite(escort?.heading) ? escort.heading : 0,
    currentSpeedKn: Number.isFinite(escort?.currentSpeedKn) ? escort.currentSpeedKn : 0,
    speedKn: Number.isFinite(escort?.speedKn) && escort.speedKn > 0 ? escort.speedKn : 5,
  };
  const target = {
    x: Number.isFinite(station?.x) ? station.x : ship.x,
    y: Number.isFinite(station?.y) ? station.y : ship.y,
  };

  const dx = target.x - ship.x;
  const dy = target.y - ship.y;
  const distance = Math.hypot(dx, dy);

  // On station (S96): the escort stops *hunting* the point but keeps steering and keeps
  // matching the captain's speed. It used to coast to a stop and freeze its heading, which
  // is what made a hull pointed the wrong way sail out of the line and come back — the
  // weaving the player sees. The dead band lives in the speed target below, not here.
  const onStation = distance <= ESCORT.stationToleranceM;

  const bearing = Math.atan2(dy, dx);
  // S373: on station the escort keeps the captain's heading, so the squadron reads as one line of
  // parallel hulls. Off station she bears on her station, which is the shortest way back to it.
  const captainHeading = Number.isFinite(input.captainHeading) ? input.captainHeading : null;
  const wanted = onStation && captainHeading !== null ? captainHeading : bearing;
  // Inside the tolerance the escort still points at what she wants, just gently: a hard
  // rudder there would make it pivot around a point it already holds.
  const turn = clamp(angleDiff(wanted, ship.heading) / Math.max(time, 1e-6), -1, 1) * (onStation ? 0.5 : 1);
  // Each escort turns at its own hull's rate (S48): a heavy one swings wide.
  const turnFactor = Number.isFinite(escort?.turnFactor) && escort.turnFactor > 0 ? escort.turnFactor : 1;
  // A crew at the oars sharpens her helm exactly as her captain's (S159-F).
  const oarTurn = oarTurnFactor(input.oars ?? null);
  const heading = normaliseAngle(ship.heading + turn * WORLD.maxTurnRate * turnFactor * oarTurn * time);

  // Station keeping is relative to the captain: an escort matches her speed and adds
  // a margin to close the gap, instead of aiming at a fraction of its own speed (which
  // would leave it forever trailing a faster flagship).
  const wind = input.wind ? windEffect(input.wind, heading).speedFactor : 1;
  // Her own oar speed is a reserve, not an addition (S159-A): the greater of the two, and
  // the catch-up margin is applied on top of whichever wins.
  const oarKn = Number(input.oars?.speedKn) > 0 ? Number(input.oars.speedKn) : 0;
  const hullKn = speedUnderOars(ship.speedKn * wind, oarKn);
  const ceiling = hullKn * ESCORT.catchUpSpeed;
  const captainSpeed = Number.isFinite(input.captainSpeedKn) ? input.captainSpeedKn : 0;
  // Dead band (S96). The target used to be `captain + closing`, and `closing` fell to
  // zero inside the tolerance — so the target dropped *below* the captain's speed and the
  // escort braked, fell astern, lunged, and braked again. Measured: a 1.05 kn saw on a
  // captain holding a steady 6.00 kn. Now the closing term is measured from the edge of
  // the tolerance and the escort never targets less than the captain's own speed.
  const gap = Math.max(0, distance - ESCORT.stationToleranceM);
  const closing = clamp(gap / ESCORT.stationM, 0, 1) * ship.speedKn * ESCORT.closingShare;
  const targetSpeed = Math.min(captainSpeed + closing, ceiling);
  const step = ship.speedKn * WORLD.accelerationRate * time;
  const currentSpeedKn =
    ship.currentSpeedKn < targetSpeed
      ? Math.min(targetSpeed, ship.currentSpeedKn + step)
      : Math.max(targetSpeed, ship.currentSpeedKn - step);

  const travelled = currentSpeedKn * KN_TO_MS * WORLD.arcadeScale * time;
  let x = ship.x + Math.cos(heading) * travelled;
  let y = ship.y + Math.sin(heading) * travelled;

  const radius = Math.hypot(x, y);
  if (radius > WORLD.radiusM) {
    const scale = WORLD.radiusM / radius;
    x *= scale;
    y *= scale;
  }

  // The shallow water is a wall for an escort too (S339), by the same gate the captain passes: her
  // station may lie inside a shoal, and she waits at its edge instead of sailing onto the sand.
  const reached = gateByDepth(input.terrain ?? null, escort, { x, y });

  return { ...escort, x: reached.x, y: reached.y, heading, currentSpeedKn };
}

/**
 * The line after a prize joins it (S280), as one pure step.
 *
 * The sea used to call `prizeJoiningSquadron` and then append the result itself, so the one thing
 * that matters — that the encounter is handed over as the capture position — lived in
 * `src/ui/sea.js`, which exports nothing. A test could not reach it, and the source-text assertion
 * that tried to (commit 53c4e55) proved nothing: it would pass on a commented-out call and fail on
 * a harmless reformat. Found in review of 1dad007, twice.
 *
 * Here it is a function a test can call: hand it the line, the captain, the prize and the
 * encounter, and it answers the new line — with the hull where she was taken.
 */
export function lineWithPrize(line, captain, prize, encounter, combatant = null) {
  const joined = prizeJoiningSquadron(line, captain, prize, (line ?? []).length, encounter);
  if (!joined) return null;
  return [...(line ?? []), combatant ? { ...joined, combat: combatant } : joined];
}
