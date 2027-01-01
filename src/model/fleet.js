/**
 * Fleet model: the ships the player owns and which one they captain (S7). *
 * Pure and storage-free: it takes a fleet value and returns a new one, so the
 * progression rules are testable without a browser. The UI owns persistence.
 *
 * A fleet is a plain object so it survives JSON round-trips unchanged:
 *   { ships: [runtimeShip, ...], captainId: string }
 *
 * The captain is the hull that sails when the player puts to sea. Every other
 * ship stays in port, keeping the hull, crew and loadout it was bought with.
 */

import { SHIPYARDS, shipyardAt, shipyardById } from "../data/naval-data.js";
import { holdOf } from "./commerce.js";
import { berthsOf, nearestFreeBerth } from "./quay.js";
import { isWreck } from "./sinking.js";

const homeYardId = () => (SHIPYARDS.find((yard) => yard.home) ?? SHIPYARDS[0])?.id ?? null;

/** A missing or invalid location belongs to the home yard; explicit null is at sea. */
function yardOf(ship) {
  if (ship?.yardId === null) return null;
  return shipyardById(ship?.yardId)?.id ?? homeYardId();
}

/**
 * Whether the sheet holds this hull tied up at a yard (S400).
 *
 * A moored hull never entered the water of the voyage in progress, so her condition, her crew and
 * her fate belong to the shipyard that holds her. The sea asks this before it takes a hull out of
 * the sheet: a hull at a yard does not sink because a screen was opened.
 */
export function isMoored(fleet, shipId) {
  const ship = (fleet?.ships ?? []).find((entry) => entry && entry.id === shipId);
  return Boolean(ship) && yardOf(ship) !== null;
}

/**
 * The yard holding `position`, asked of the yards of THIS sea (S348).
 *
 * `shipyardAt` in the data module walks the authored table, whose coordinates predate the islands.
 * A caller that knows the placed table must pass it, or a captain tied up at a placed yard reads as
 * afloat — and the boot then erases her mooring.
 */
function shipyardAtIn(position, yards) {
  const list = Array.isArray(yards) && yards.length > 0 ? yards : null;
  if (!list) return shipyardAt(position);
  const x = Number(position?.x);
  const y = Number(position?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  for (const yard of list) {
    const radius = Number.isFinite(yard?.mooringM) && yard.mooringM > 0 ? yard.mooringM : 0;
    if (Math.hypot(x - yard.x, y - yard.y) <= radius) return yard;
  }
  return null;
}

/** The same question for a yard id: the yard of THIS sea, by id (S348). */
function shipyardByIdIn(yardId, yards) {
  const list = Array.isArray(yards) && yards.length > 0 ? yards : null;
  if (!list) return shipyardById(yardId);
  return list.find((yard) => yard?.id === yardId) ?? null;
}

/**
 * The yard the fleet's captain is tied up at, or null when she is under way (S163-E).
 *
 * `yardOf` answers "which yard does this hull belong to", and an older save with no
 * `yardId` at all has always belonged to the home port. That is right for a hull sitting
 * in a yard and wrong for a captain at sea: the sea writes `yardId: null` for a hull that
 * sails, and the shipyard read that as "home", so a captain on the open water looked tied
 * up at the home port and every presence action was enabled on a hull that was not there.
 *
 * A missing `yardId` (an old save) still resolves to home. An explicit `null` is the sea.
 */
export function captainYardId(fleet) {
  const captain = (fleet?.ships ?? []).find((ship) => ship && ship.id === fleet?.captainId);
  if (!captain) return null;
  return yardOf(captain);
}

/** Set a non-captain's yard, or clear it for sea. Unknown hulls and yards are refused. */
export function withShipYard(fleet, shipId, yardId) {
  const ships = fleet?.ships ?? [];
  if (!ships.some((ship) => ship.id === shipId) || (yardId !== null && !shipyardById(yardId))) return { ...fleet, ships };
  if (shipId === fleet?.captainId && yardId !== null) return { ...fleet, ships };
  return { ...fleet, ships: ships.map((ship) => ship.id === shipId ? { ...ship, yardId } : ship) };
}

/**
 * The sea's observed position settles the captain's mooring only when the sheet has none (S196).
 *
 * The sea save is the fresher record while a voyage is on, and that is why this rule exists:
 * a captain who sailed home is moored at home, and one who reached another yard is moored
 * there. But it is a record of where she was the last time the sea wrote, and the sheet is
 * written after it — by a repair, by a refit, by a promotion. Reading the position as the only
 * truth undid every one of those writes.
 *
 * The player reported it (verbatim): "estando en el astillero 'ensenada abierta' despues de
 * reparar el barco, este aparecio en otro astillero 'Puerto de casa'", and then "el mismo
 * barco, cuando le hago capitana, vuelvee al astillero origen". Repairing and promoting both
 * ran through here, and a sea save still holding her at the home port teleported her back.
 *
 * The rule is ownership, the same one the sea's autosave uses (S151): the sea owns where she
 * floats, so the position settles the mooring. What it must not do is contradict the sheet, and
 * the shipyard is the other half of that rule — every write that moors or moves her also writes
 * the sea save's position (the `fleet` intent in `src/model/records.js`, which absorbed the old
 * `syncSeaMooring`), so a repair or a promotion cannot leave the two records disagreeing and the
 * position teleport her back on the next screen change (S196).
 */
export function reconcileCaptainPosition(fleet, position, { freshlyBought = null, yards = null, helmId = null } = {}) {
  if (!Number.isFinite(position?.x) || !Number.isFinite(position?.y)) return fleet;
  // S419: the position is the HELM's, and the helm is not always the fleet's own captain. With one
  // captain tied up at a yard and another one sailing, settling `fleet.captainId` against the
  // position of the one at sea took the captain who had stayed off her quay: she was then a hull
  // with no yard and no place on the water, so she left the port list and the sea both. The player
  // reported it (verbatim): "selecciono capitana en el astillero, le doy a zarpar, aparecen los
  // barcos como amarrados y despues de un segundo desaparecen del mar, si vuelvo a entrar al
  // astillero ahí estan". It is the same defect S407 fixed inside the sea; this is the shipyard
  // half. A caller that does not name the helm keeps the old rule, because guessing is worse.
  // A caller that names no helm keeps the rule exactly as it was. `captainAtHelm(fleet, null)`
  // answers a different hull than `captainShip(fleet)` (it prefers a captain who is afloat), so
  // falling back to it here silently changed every caller that never named one — the sea's own
  // boot among them, which passes nothing because it reads `activeId` before the world exists.
  const captain = typeof helmId === "string" && helmId ? (captainAtHelm(fleet, helmId) ?? captainShip(fleet)) : captainShip(fleet);
  if (!captain) return fleet;
  // A hull bought a moment ago is moored where she was bought (S163-D), whatever the sea
  // save says about the captain before her. Buying a hull makes her the fleet's captain
  // (S7), and the save still holds the OLD captain's position out on the water: reconciling
  // against it wrote `yardId: null` over the yard she was just bought at, so a hull bought
  // in Cala del abismo came out floating in open sea. The caller names the hull it just
  // bought, so this stays a rule about THAT purchase and not about the captain at all.
  if (freshlyBought && captain.id === freshlyBought && shipyardById(captain.yardId)) return fleet;
  // S348: the yards of THIS sea, when the caller knows them. A yard stands where the map placed
  // her, not where the authored table (written when the sea was a disc) says. Reading the table
  // here made the boot of a sea write `yardId: null` over a captain tied up at a placed yard: the
  // position was her yard's, but no authored yard was within the ring, so she read as afloat. The
  // player reported the consequence (verbatim): "entre en el astillero y me habia desaparecido la
  // capitana otra vez".
  const yardId = shipyardAtIn(position, yards)?.id ?? null;
  // S255: a hull that has just put to sea is PLACED at the anchor of the yard she sailed from
  // (S183-D), so her position is inside that yard's ring on purpose. Reading it as a mooring
  // undid the departure: she came back tied up at the quay she had just left, the sea read her
  // as a watcher and the helm was gone. The player reported it (verbatim): "he entrado en un
  // astillero neutral y al salir he perdido el control del barcdo". `stationYardId` is the fact
  // that tells the two apart — she is there because she left, not because she is tied up.
  if (yardId !== null && captain.stationYardId === yardId) return fleet;
  if (captain.yardId === yardId) return fleet;
  return {
    ...fleet,
    ships: fleet.ships.map((ship) => ship.id === captain.id ? { ...ship, yardId } : ship),
  };
}

/**
 * The position the sea save has to hold so the two records agree about the captain (S196).
 *
 * The sea owns where she floats, and `reconcileCaptainPosition` lets that position settle her
 * mooring, which is right: a captain who really sailed home has a sheet that still names the
 * yard she left, and the position is what brings her in (S163-E). The shipyard is the other half
 * of the rule: every write that moors her, repairs her, refits her or promotes her writes the
 * sheet alone, so the position went on saying she was at the home port and the next screen
 * change teleported her back. The player reported it (verbatim): "estando en el astillero
 * 'ensenada abierta' despues de reparar el barco, este aparecio en otro astillero 'Puerto de
 * casa'", and then "el mismo barco, cuando le hago capitana, vuelvee al astillero origen".
 *
 * So the shipyard asks this: the anchor of the yard the sheet names, or null when the sheet
 * leaves her at sea — in which case the sea's own position is already the truth and nothing has
 * to be written. A fleet with no captain, or a captain whose yard is unknown, answers null.
 */
export function seaPositionFor(fleet, { yards = null } = {}) {
  const captain = captainShip(fleet);
  // S348: the yard she is tied up at stands where THIS sea placed her.
  const yard = shipyardByIdIn(captain?.yardId, yards);
  if (!yard || !Number.isFinite(yard.x) || !Number.isFinite(yard.y)) return null;
  return { x: yard.x, y: yard.y, heading: 0 };
}

/**
 * The hulls the port on the water shows for repair: the ones tied up at this yard, plus the
 * squadron that is sailing with the captain when the yard is her own.
 *
 * This is the SEA's port panel, not a shipyard screen. S192-A narrowed what a SHIPYARD lists
 * to the hulls moored at her; the repair panel on the water is a different surface, and there
 * the squadron under way is exactly what the player came to have fixed.
 */
export function shipsAvailableAtYard(fleet, yardId, captainYardId) {
  if (!shipyardById(yardId)) return [];
  return (fleet?.ships ?? []).filter((ship) => yardOf(ship) === yardId ||
    (yardId === captainYardId && yardOf(ship) === null &&
      (ship.id === fleet?.captainId || ship.sails !== false)));
}

/** Hulls actually moored at this yard, independent of their sailing checks. */
export function shipsAtYard(fleet, yardId) {
  if (!shipyardById(yardId)) return [];
  return (fleet?.ships ?? []).filter((ship) => yardOf(ship) === yardId);
}

/**
 * Sail the captain who is sailing and the hulls of her own command (S182, S183).
 *
 * The player reported it (verbatim): "cuando estoy de visita en un astillero, puedo dar a
 * zarpar la flota que ese en ese astillero". This used to move every hull moored at the
 * yard, whatever command she answered to, so a yard holding two captains sent both squadrons
 * to sea with one button.
 *
 * A departure is one command's business: the captain who sails and the hulls that answer to
 * her. Another captain's hulls stay where they are until their own captain sails, and a hull
 * already at sea is left alone.
 *
 * `captainId` names the captain the player picked on screen (S183). Without it the fleet's
 * own captain sails, which is the rule S182 wrote. With it, a yard whose captain is not the
 * fleet's own can put to sea: before, the set-sail button always sailed `fleet.captainId`, so
 * the captain of the yard on screen could never leave it. A named hull that is not a captain
 * of that yard is not hers to sail, and the pick is ignored.
 *
 * The hulls that leave carry `stationYardId`: the yard they sailed from, which is the anchor
 * the sea places them at (S183-D). `departure` reports the one command that left, or null when
 * nothing did, so the caller does not have to compare fleets.
 */
export function departYard(fleet, yardId, captainId = null) {
  const ships = fleet?.ships ?? [];
  if (!shipyardById(yardId)) return { ...fleet, ships, departure: null };
  const atYard = (ship) => Boolean(ship) && yardOf(ship) === yardId;
  // A hull commands herself, or she is the legacy captain of a save written before commands.
  const commands = (ship) => ship.id === ship.commandId || (ship.commandId == null && ship.id === fleet?.captainId);
  const named = typeof captainId === "string"
    ? ships.find((ship) => ship && ship.id === captainId && commands(ship) && atYard(ship)) ?? null
    : null;
  const helm = typeof fleet?.captainId === "string" ? fleet.captainId : null;
  const sailing = named?.id ?? (ships.some((ship) => ship && ship.id === helm && commands(ship) && atYard(ship)) ? helm : null);
  const departure = sailing ? { captainId: sailing, yardId } : null;
  return { ...fleet, departure, ships: ships.map((ship) => {
    const location = yardOf(ship);
    if (location !== yardId) return ship;
    // Only the captain under the helm, and only her own hulls. A hull that answers to
    // another captain is that captain's to sail.
    const mine = ship.id === sailing || ship.commandId === sailing;
    if (!mine) return ship;
    const leaves = ship.id === sailing || ship.sails !== false;
    if (!leaves) return ship;
    // The anchor she has to appear at (S183-D): the sea places a squadron at the yard it
    // sailed from instead of on a ring around the captain of the helm.
    // S291: the berth she held is free again the moment she puts to sea.
    return { ...ship, yardId: null, berth: null, ...(ship.id === sailing ? { stationYardId: yardId } : {}) };
  }) };
}

/** Only hulls that actually departed can join the captain at sea. */
export function shipsSailingAtSea(fleet) {
  return sailingShips(fleet).filter((ship) => yardOf(ship) === null);
}

/** The captains are the hulls that command themselves, including the legacy captain. */
export function captains(fleet) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  return ships.filter((ship) => ship && typeof ship.id === "string" &&
    (ship.commandId === ship.id || (ship.id === fleet?.captainId && ship.commandId == null)));
}

/** A squadron includes its captain's own hull and all hulls serving her. */
export function squadrons(fleet) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  return captains(fleet)
    .slice()
    .sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
    .map((captain) => ({
      captain,
      ships: ships.filter((ship) => ship && typeof ship.id === "string" &&
        (ship.commandId ?? fleet?.captainId) === captain.id),
    }));
}

export function squadronOf(fleet, captainId) {
  return squadrons(fleet).find((squadron) => squadron.captain.id === captainId) ?? null;
}

/**
 * The captain who holds the helm (S201-A).
 *
 * The sea save names her in `activeId`, and that is the record of who the player was steering
 * when she left. The fleet's own captain is not the answer: taking another captain's helm and
 * reloading used to put the fleet's captain on the other one's water and drop the real one off
 * the sea entirely.
 *
 * A name that is not a captain of this fleet, or one who is tied up at a yard, names nobody:
 * she cannot be steering a hull that is not on the water. A save written before the sea held
 * several commands carries no `activeId` at all, and that voyage was the fleet captain's, so
 * the fallback keeps it exactly as it was.
 */
export function captainAtHelm(fleet, activeId = null) {
  const named = typeof activeId === "string"
    ? captains(fleet).find((captain) => captain.id === activeId) ?? null
    : null;
  if (named && yardOf(named) === null) return named;
  const own = captainShip(fleet);
  if (own && yardOf(own) === null) return own;
  // S407: a fleet whose own captain is tied up at a quay and whose OTHER captain is under way is
  // being sailed. The player reported it (verbatim): "tengo varias capitanas en el mar, con la
  // capitana seleccionada entro en un astillero, dejo la capitana en el astillero, y clico en ir al
  // mar ... pero no puedo selleccionarlas". The fallback used to answer a hull at a quay, and the
  // sea sailed a captain who was not on the water. The helm is the first captain who really is.
  const afloat = captains(fleet).find((captain) => yardOf(captain) === null) ?? null;
  return afloat ?? own;
}

/**
 * Who fires, command by command (S333).
 *
 * `escortsFire` walked the escorts of every squadron and never the CAPTAIN of one, so a captain the
 * player was not steering took fire and never answered it. The player reported it (verbatim):
 * "cuando tengo dos capitanas en el mar, solamente una reacciona a los enemigos, la otra parece
 * invisible a ellos" — and measured, she was not invisible: the enemy shot her hull from 100 to 79.
 * What she never did was shoot back.
 *
 * The helm's line is her escorts, because her captain fires through her own broadside. Every other
 * command's line leads with her captain and then her escorts. A captain with no combatant is not on
 * any line: a hull that cannot be hit cannot answer either.
 *
 * `quiet` says whether that command's fire is worth announcing: a banner per hull of every command
 * on the water would bury the screen, so only the helm's line speaks.
 */
export function firingLinesFor({ escorts = [], squadrons = [], captainCombatOf = () => null } = {}) {
  const lines = [{ hulls: (escorts ?? []).filter(Boolean), quiet: false }];
  for (const squadron of Array.isArray(squadrons) ? squadrons : []) {
    if (!squadron || typeof squadron !== "object") continue;
    const hulls = [];
    const captain = squadron.ship;
    const combat = captainCombatOf(squadron.id);
    if (captain && combat) hulls.push({ ...captain, id: captain.id ?? squadron.id, name: squadron.name, combat });
    for (const escort of squadron.escorts ?? []) if (escort) hulls.push(escort);
    lines.push({ hulls, quiet: true });
  }
  return lines;
}

/**
 * Put the helm in a named captain's hands in the sea's record (S331).
 *
 * Setting sail wrote the fleet and the purse, but never the sea's `activeId`. The boot reads that
 * field to decide who is steering (`captainAtHelm`), so it fell back to the fleet's own captain —
 * the one already on the water — and the captain the player had just built and launched appeared
 * with the OTHER one's helm selected. The player reported it (verbatim): "tengo una capitana en el
 * mar, voy a un astillero, creo otra capitana le doy a zarpar, y la que aparece seleccionada es la
 * otra capitana que estaba en el mar, no la que acabo de hacer zarpar".
 *
 * Pure, and it answers the world it was given when there is no name to write or no world to write
 * it on: a departure that names nobody is not a reason to invent a helm.
 */
export function withHelmAfloat(world, captainId = null) {
  if (!world || typeof world !== "object") return world;
  if (typeof captainId !== "string" || captainId.length === 0) return world;
  if (world.activeId === captainId) return world;
  return { ...world, activeId: captainId };
}

/**
 * Who stands in for the player when there is nobody to steer (S207).
 *
 * The sea is written over a `world.ship`: `updateWorld` steps her, the fog measures from her,
 * the spawner centres on her. So a sea with no captain still needs a hull — a real one, moored
 * at a shipyard, that nobody steers. This answers two things at once, because they are the same
 * question asked twice: is the screen watching instead of sailing, and which hull does the model
 * see.
 *
 * The player asked for the door (verbatim): "necesitamos un boton en el astillero para ir al mar
 * sin tener que zarpar", and settled the reading (verbatim of the option): "Entra al mar aunque
 * no haya nadie a flote". A watcher steers nothing: no helm, no orders, no fire.
 *
 * `activeId` is the helm the sea save recorded (S201-A); without it the fleet's own captain is
 * assumed. `watcher` is true when that captain is tied up at a yard, or when the fleet has none at
 * all. A captain who is afloat is the helm, and this answers `watcher: false` with her.
 *
 * The stand-in hull is a hull the fleet actually owns, moored at a yard, so the model sees a real
 * ship and the screen draws what is there. With an empty fleet there is nothing to borrow, and the
 * answer is still a hull of the catalogue's cheapest class: the world cannot exist without one, and
 * a made-up hull is honest about being nobody's. `null` is never returned.
 */
export function watcherStand(fleet, { hullFallback = null, activeId = null } = {}) {
  // S407: the question is "is there a command to steer", and the fleet already answers it with
  // `seaSquadrons`. Asking one hull instead — the one the save names, falling back to the fleet's
  // own captain — turned a sea with a captain under way into a watch the moment the fleet's captain
  // was tied up at a quay: the squadrons were drawn, and every click and every C was swallowed
  // because a watcher has no helm to take (S207-D).
  if (seaSquadrons(fleet).length > 0) return { watcher: false, ship: null };
  // The helm is the one the sea save names (S201-A), not the fleet's own captain: a fleet whose
  // captain is tied up but whose OTHER captain is afloat is being sailed, not watched.
  const helm = captainAtHelm(fleet, activeId);
  const moored = helm && yardOf(helm) !== null ? helm : null;
  if (helm && !moored) return { watcher: false, ship: null };
  const ships = Array.isArray(fleet?.ships) ? fleet.ships.filter((ship) => ship && typeof ship.id === "string") : [];
  // A hull of the fleet that is tied up somewhere is what the player is looking at.
  const parked = moored ?? ships.find((ship) => yardOf(ship) !== null) ?? null;
  if (parked) return { watcher: true, ship: parked };
  // Nothing moored and nobody afloat: an empty fleet, or every hull at sea. A hull is still
  // needed for the world to exist, and the caller supplies the shape it wants.
  return { watcher: true, ship: ships[0] ?? hullFallback };
}

/**
 * The hulls that sail in one captain's formation (S201-B).
 *
 * A formation is a command's own business: her captain and the hulls that answer to her and
 * are afloat, in fleet order, with the captain left out because she is the one the sea steers
 * directly. Every other captain's hulls are on the water too, and they are not hers to form
 * up — the same rule the world writes when it builds the squadron under the helm.
 */
export function commandSailingWith(fleet, captainId) {
  const own = new Set((squadronOf(fleet, captainId)?.ships ?? []).map((ship) => ship.id));
  if (own.size === 0) return [];
  return shipsSailingAtSea(fleet).filter((ship) => ship.id !== captainId && own.has(ship.id));
}

/**
 * The squadrons that are actually afloat (S155-C).
 *
 * The sea shows every captain at once, so it needs the list of squadrons that can be seen
 * and steered, not every squadron the fleet owns. A squadron sails when her captain is at
 * sea, and she takes with her only the hulls that are afloat too: a hull moored at a yard
 * waits where she is, and her captain sails without her.
 *
 * A squadron whose captain is in port is not on this list at all: she is not sailing, and
 * the sea has no business drawing her.
 */
export function seaSquadrons(fleet) {
  return squadrons(fleet)
    .filter((squadron) => yardOf(squadron.captain) === null)
    .map((squadron) => ({
      ...squadron,
      ships: squadron.ships.filter((ship) => yardOf(ship) === null),
    }));
}

/**
 * Moor a captain and her squadron at the yard she has just reached (S192).
 *
 * The new rule of the shipyard is that a yard shows only the hulls moored at HER (S192-A),
 * and every action works on those hulls. That exposed a gap the old widening had hidden: a
 * captain and her squadron kept `yardId: null` — "at sea" — while they were tied up, so
 * under the new rule they vanished from every yard forever: no repair, no refit, no sailing
 * out again. The player settled it (verbatim): "Sí: al atracar se amarran allí".
 *
 * Who moors is exactly the squadron that arrived: the captain, and the hulls that sailed
 * with her. `escortIds` is what the sea actually held afloat beside her, and it is the
 * authority when it is given — a hull the sea never had is not there to moor. Without it the
 * fleet sheet answers, which is what the shipyard knows: her own command, marked to sail.
 *
 * Nothing else ever moves. A hull already moored somewhere is never taken from her yard, and
 * a hull still at sea stays there: this only brings home what actually came in.
 */
export function moorSquadron(fleet, yardId, captainId, escortIds = null) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  if (!shipyardById(yardId)) return { ...fleet, ships };
  const captain = ships.find((ship) => ship && ship.id === captainId) ?? null;
  if (!captain) return { ...fleet, ships };
  // A hull that answers to another captain is not hers to bring in.
  const mine = (ship) => (ship.commandId ?? fleet?.captainId) === captain.id;
  const named = Array.isArray(escortIds)
    ? new Set(escortIds.filter((id) => typeof id === "string"))
    : null;
  const squadron = (ship) => ship.id === captain.id || (mine(ship) &&
    (named ? named.has(ship.id) : ship.sails !== false));
  const moored = ships.map((ship) => {
    if (!ship || !squadron(ship)) return ship;
    // Already tied up somewhere: her own yard keeps her, wherever she is.
    if (yardOf(ship) !== null) return ship;
    return { ...ship, yardId };
  });
  // Unchanged is the same fleet, so a caller can tell "moored" from "already there" by identity.
  if (moored.every((ship, index) => ship === ships[index])) return { ...fleet, ships };
  // S291: whoever just came in takes a free berth of the yard she arrived at.
  return withBerths({ ...fleet, ships: moored }, yardId);
}

/**
 * Give every hull moored at this yard a berth of it, and never two the same (S291).
 *
 * A hull that already holds a berth that exists at this yard keeps it, so mooring a second
 * squadron does not reshuffle the places of the first one. Only hulls without a berth (or with
 * one that is taken twice, or that belongs to another yard's layout) are placed.
 *
 * Which berth: the nearest free one. The fleet sheet does not know where a hull floats — that is
 * the sea's position — and a hull only moors once she is inside the ring, so every berth of the
 * yard is equally close to her arrival. The tie goes to the lower index (`nearestFreeBerth`), so
 * the places fill in catalogue order: the first ring, then the overflow ring (S292).
 *
 * A yard with every berth taken leaves the surplus hulls moored with `berth: null` instead of
 * throwing: they are still tied up, they just have no place to be drawn in (S292).
 */
export function withBerths(fleet, yardId) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  const yard = shipyardById(yardId);
  if (!yard) return { ...fleet, ships };
  const berths = berthsOf(yard);
  const exists = new Set(berths.map((berth) => berth.index));
  const here = ships.filter((ship) => ship && yardOf(ship) === yardId);
  const taken = new Set();
  const keeps = new Set();
  for (const ship of here) {
    const index = ship.berth;
    if (Number.isInteger(index) && exists.has(index) && !taken.has(index)) {
      taken.add(index);
      keeps.add(ship.id);
    }
  }
  // The yard's own anchor stands in for the hull's arrival point (see above).
  const point = { x: Number(yard.x) || 0, y: Number(yard.y) || 0 };
  const placed = new Map();
  for (const ship of here) {
    if (keeps.has(ship.id)) continue;
    const berth = nearestFreeBerth(berths, taken, point);
    if (!berth) {
      placed.set(ship.id, null);
      continue;
    }
    taken.add(berth.index);
    placed.set(ship.id, berth.index);
  }
  const assigned = ships.map((ship) => {
    if (!ship || yardOf(ship) !== yardId) return ship;
    const berth = placed.has(ship.id) ? placed.get(ship.id) : ship.berth;
    return berth === ship.berth ? ship : { ...ship, berth };
  });
  if (assigned.every((ship, index) => ship === ships[index])) return { ...fleet, ships };
  return { ...fleet, ships: assigned };
}

/** A captain at sea is not moored at a shipyard. */
export function captainAt(fleet, yardId) {
  if (!shipyardById(yardId)) return null;
  return captains(fleet).find((captain) => yardOf(captain) === yardId) ?? null;
}

/**
 * The commander a yard puts to sea, or null when this yard sails nobody (S432).
 *
 * The shipyard's way out (its Sail button and Escape, which share `sailOut`) asks two things of
 * this rule at once, and they were answered separately and wrongly: who the player means, and
 * whether leaving the screen is an order at all.
 *
 * `pickedId` is the commander the player selected on that yard (S192-D gives each one her own
 * button). A pick that does not command that yard is no pick.
 *
 * Without a pick the old fallback answered "the first commander moored here", and that is what
 * turned a VISIT into a departure. The player's symptom, measured through the saves: `capA` is
 * afloat with the helm and the sea save names her; the player visits `cala-del-abismo` and buys
 * a hull, so `capB` is moored there; pressing Escape sailed `capB` out of a yard nobody had
 * asked her to leave, wrote the helm to her, and the sea booted onto her berth — so the captain
 * who was really sailing appeared at the anchor of a yard she had never been to, which is
 * exactly what S163-F forbids.
 *
 * `underWay` is the fleet captain's own answer (`captainYardId === null`). When she is under
 * way, the yard on screen is a visit, and a visit is not an order: nobody sails unless the
 * player picked her. When she is moored, the yard on screen is where the fleet is, and the
 * commander of that yard sails — the rule S182/S183-C wrote.
 */
export function yardSailingCaptain(fleet, yardId, { underWay = false, pickedId = null } = {}) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  if (!shipyardById(yardId)) return null;
  // A commander commands herself, or she is the legacy captain of a save written before commands.
  const commands = (ship) => Boolean(ship) &&
    (ship.commandId === ship.id || (ship.commandId == null && ship.id === fleet?.captainId));
  const atYard = (ship) => commands(ship) && yardOf(ship) === yardId;
  const picked = typeof pickedId === "string" ? ships.find((ship) => ship?.id === pickedId) ?? null : null;
  if (atYard(picked)) return picked.id;
  // A visit with nothing picked is not a departure: leaving the screen moves nobody.
  if (underWay) return null;
  const own = ships.find((ship) => atYard(ship) && ship.id === fleet?.captainId);
  if (own) return own.id;
  return ships.find((ship) => atYard(ship))?.id ?? null;
}

/**
 * Whether this yard can put a captain to sea right now (S461).
 *
 * The player's decision (verbatim): "lo dejamos como esta, pero si no hay ninguna capitana
 * seleccionada el boton zarpar esta desactivado".
 *
 * The rule is the pick and only the pick: no captain chosen at this yard, no departure. It exists
 * because the ambiguity behind the button is real — with captains moored here and the fleet's own
 * captain at sea, "Zarpar" with nothing picked sailed nobody and took the player to the water with
 * the captain who was already sailing, a hull with nothing to do with the yard she had opened. A
 * control that looks pressable and then does something unrelated is the screen lying.
 *
 * Escape keeps its own question (`yardSailingCaptain` with `underWay`), which is why this is a
 * separate rule: leaving a visit moves nobody, and that is not the same as pressing a button.
 */
export function canSailOutOf(fleet, yardId, { pickedId = null } = {}) {
  if (!shipyardById(yardId)) return false;
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  if (typeof pickedId !== "string" || !pickedId) return false;
  const picked = ships.find((ship) => ship && ship.id === pickedId) ?? null;
  if (!picked) return false;
  // She has to be a commander, and she has to be tied up at THIS yard.
  const commands = picked.commandId === picked.id ||
    (picked.commandId == null && picked.id === fleet?.captainId);
  return Boolean(commands) && yardOf(picked) === yardId;
}

/**
 * The captains a hull can be handed to, and only those (S178).
 *
 * The player reported that the "hand her to" control did nothing. The model was right to
 * refuse a move across the sea (S155-B), but the screen offered it anyway, so the only
 * feedback was a select that reset itself. This is the same rule the model enforces, asked
 * in advance: same place, not her own captain, never herself.
 */
export function handoverTargets(fleet, shipId, yardId = null) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  const ship = ships.find((entry) => entry && entry.id === shipId);
  if (!ship) return [];
  const here = yardId ?? yardOf(ship);
  // S210: a captain is a target too. Handing a captain over demotes her, which is exactly what
  // the player asked for (verbatim): "si tengo dos capitanas y quiero que una deje de ser
  // capitana y vuelva a la flota de la otra capitana, ahora no lo puedo hacer". The old rule
  // refused her here, so the drag never even started.
  return captains(fleet).filter((captain) => {
    if (!captain || captain.id === shipId) return false;
    // Already answering to her: there is nowhere to move her to.
    if (captain.id === ship.commandId) return false;
    return yardOf(captain) === here;
  });
}

/**
 * Demote a captain: she stops commanding and becomes a hull of another captain (S210).
 *
 * The player reported it (verbatim): "si tengo dos capitanas y quiero que una deje de ser
 * capitana y vuelva a la flota de la otra capitana, ahora no lo puedo hacer". Handing a hull
 * over existed for escorts only: three rules refused a captain outright — `handoverTargets`
 * never offered her, `withShipCommand` refused her, and nothing carried her squadron.
 *
 * Her decision (verbatim, of the option): "Se degrada ella y su escuadra pasa entera". So this
 * is one move with two halves: she answers to the target captain, and so does every hull that
 * answered to her, because a squadron whose captain is gone is not left orphaned for a later
 * pass to guess about. No other command is touched.
 *
 * Refused, and refused silently like the escort handover: an unknown hull, a target that is not
 * a captain, handing a captain to herself, and a move between hulls that are not in the same
 * place (S155-B) — a hull cannot answer to a captain she is not moored with.
 *
 * The fleet's own `captainId` is left alone unless the demoted hull held it: then the target
 * takes the helm, because the fleet must always have a captain that is one of its own.
 */
export function demoteCaptain(fleet, shipId, captainId) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  const ship = ships.find((entry) => entry && entry.id === shipId) ?? null;
  const target = captains(fleet).find((captain) => captain.id === captainId) ?? null;
  if (!ship || !target) return { ...fleet, ships };
  // She has to be a captain to be demoted, and she cannot answer to herself.
  if (ship.commandId !== ship.id) return { ...fleet, ships };
  if (ship.id === target.id) return { ...fleet, ships };
  if (yardOf(ship) !== yardOf(target)) return { ...fleet, ships };
  const moved = ships.map((entry) => {
    if (!entry || typeof entry.id !== "string") return entry;
    if (entry.id === ship.id) return { ...entry, commandId: target.id };
    // Her own squadron follows her: a hull that answered to her answers to the new captain.
    if (entry.commandId === ship.id) return { ...entry, commandId: target.id };
    return entry;
  });
  const captainId2 = fleet?.captainId === ship.id ? target.id : (fleet?.captainId ?? null);
  return { ...fleet, ships: moved, captainId: captainId2 };
}

/** Transfer an escort only when she and the target captain are in the same place. *//** Transfer an escort only when she and the target captain are in the same place. */
export function withShipCommand(fleet, shipId, captainId) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  const ship = ships.find((entry) => entry && entry.id === shipId);
  const target = captains(fleet).find((captain) => captain.id === captainId);
  if (!ship || !target || captains(fleet).some((captain) => captain.id === shipId) ||
      yardOf(ship) !== yardOf(target)) return fleet;
  return { ...fleet, ships: ships.map((entry) => entry === ship ? { ...ship, commandId: captainId } : entry) };
}

/**
 * Add a hull bought at a shipyard (S179): one captain per yard, and a purchase never steals
 * another's command.
 *
 * The player reported it (verbatim): "ahora solo puedo tener una capitana, se supone que puedo
 * tener una capitana por cada astillero". `addShip` wrote `captainId: ship.id` with no
 * `commandId`, so the newest hull took the fleet's helm and the previous one stopped being a
 * captain at all — `captains()` recognises a captain by `commandId === id`.
 *
 * Her decision (verbatim): "Se suma a la capitana del astillero". A hull bought where a
 * captain already commands becomes one of her hulls; bought where there is none, she takes
 * that yard's command herself, and the fleet's own captain is left alone.
 */
export function addCaptain(fleet, ship) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  const here = yardOf(ship);
  // The captain of this yard, if any. A yard with one captain gives every new hull to her,
  // which is exactly what keeps "one captain per shipyard" true as the fleet grows.
  const existing = captains(fleet).find((captain) => yardOf(captain) === here) ?? null;
  const commandId = existing?.id ?? ship.id;
  const added = { ...ship, commandId };
  const next = [...ships, added];
  // The fleet's own captain is who the player sails. A purchase only takes the helm when the
  // fleet has none, or when she is the first captain of a yard nobody commanded before and
  // the fleet's captain is not in the fleet any more.
  const captainId = fleet?.captainId && next.some((entry) => entry.id === fleet.captainId)
    ? fleet.captainId
    : added.id;
  return { ...fleet, ships: next, captainId };
}

/**
 * Add a freshly launched ship to the fleet and make it the captain: buying a new
 * hull is how the player moves up, so it becomes the ship they sail out with.
 */
export function addShip(fleet, ship) {
  // A bought hull becomes the fleet's captain (S7), and under S155 the fleet's captain is
  // a captain whether or not she carries a `commandId`: `captains()` reads that fallback,
  // so a purchase needs no field of its own. Setting one here would rewrite the hull the
  // caller passed in, which is what the repair tests compare against.
  const ships = [...(fleet?.ships ?? []), ship];
  return { ships, captainId: ship.id };
}

/** Remove one ship. Losing the captain hands the fleet to the next hull in line. */
export function removeShip(fleet, shipId) {
  const ships = (fleet?.ships ?? []).filter((ship) => ship.id !== shipId);
  const captainId =
    fleet?.captainId === shipId ? (ships[0]?.id ?? null) : (fleet?.captainId ?? null);
  return { ships, captainId: ships.some((s) => s.id === captainId) ? captainId : (ships[0]?.id ?? null) };
}

/** Promote one ship to captain. Unknown ids are ignored instead of clearing the fleet. */
export function setCaptain(fleet, shipId) {
  const ships = fleet?.ships ?? [];
  if (!ships.some((ship) => ship.id === shipId)) return { ...fleet, ships };
  // The promoted hull is a captain of her own command (S155-A): a hull that answers to
  // another captain is an escort, and `captains()` would keep ignoring her promotion.
  return {
    ships: ships.map((ship) => (ship.id === shipId ? { ...ship, commandId: shipId } : ship)),
    captainId: shipId,
  };
}

/**
 * Mark one hull to sail with the captain, or leave it in port (S35). The flag lives on
 * the fleet entry, so it is saved with the fleet and survives a reload. The captain is
 * never unmarked: she is the ship the player sails.
 */
export function withShipSailing(fleet, shipId, sails) {
  const ships = fleet?.ships ?? [];
  if (!ships.some((ship) => ship.id === shipId)) return { ...fleet, ships };
  if (shipId === fleet?.captainId) return { ...fleet, ships };
  return {
    ships: ships.map((ship) => (ship.id === shipId ? { ...ship, sails: Boolean(sails) } : ship)),
    captainId: fleet?.captainId ?? null,
  };
}

/** The hulls that put to sea: the captain and every other marked hull (S35). */
export function sailingShips(fleet) {
  const ships = fleet?.ships ?? [];
  const captain = captainShip(fleet);
  return ships.filter((ship) => ship.id === captain?.id || ship.sails !== false);
}

/** The ship the player actually sails. Null for an empty fleet. */
export function captainShip(fleet) {
  const ships = fleet?.ships ?? [];
  return ships.find((ship) => ship.id === fleet?.captainId) ?? ships[0] ?? null;
}

/**
 * The hull the market trades with: the one the player picked, else the captain. An unknown
 * pick is no pick, so it cannot leave the market without a hold.
 */
export function tradingShip(fleet, pickedId) {
  const picked = (fleet?.ships ?? []).find((ship) => ship.id === pickedId);
  if (picked) return picked;
  return captainShip(fleet) ?? null;
}

/** Fleet value in gold: what the hulls cost, which is what the player sank into it. */
export function fleetWorth(fleet) {
  return (fleet?.ships ?? []).reduce((sum, ship) => sum + (ship.paidGold ?? 0), 0);
}

/** Daily upkeep of the whole fleet, in gold. Ships in port still need feeding. */
export function fleetUpkeep(fleet) {
  return (fleet?.ships ?? []).reduce((sum, ship) => sum + (ship.upkeep ?? 0), 0);
}

/** How many ships the purse can still support; used by the UI for a warning line. */
export function isEmptyFleet(fleet) {
  return (fleet?.ships ?? []).length === 0;
}

/**
 * Write the condition of one hull back into its own fleet entry (S23). Damage has
 * to live on the ship, not on the sea screen: it survives changing captain, going
 * back to the shipyard and sailing out again.
 */
/**
 * Fold the live condition of every fighting hull into the fleet sheet (S90).
 *
 * The sea already kept the captain's damage on her fleet entry, but not the escorts',
 * so an escort beaten down to 30 % came back to the shipyard showing whatever the sheet
 * last said, and the repair price followed that stale number. The rule is the same for
 * every hull: the sea save is the fresher one.
 *
 * `live` is a list of `{ id, combat }`, the shape the sea screen holds for the captain
 * and her escorts. A hull with no live combat, or one that is not in the fleet, is left
 * exactly as it was: this only ever brings damage home, never invents it.
 */
export function withLiveCondition(fleet, live) {
  const ships = fleet?.ships ?? [];
  if (!Array.isArray(live)) return { ...fleet, ships };
  let result = { ...fleet, ships };
  for (const entry of live) {
    const id = entry?.id;
    const combat = entry?.combat;
    if (typeof id !== "string" || !combat || typeof combat !== "object") continue;
    if (!ships.some((ship) => ship.id === id)) continue;
    result = withShipCondition(result, id, {
      condition: combat.condition,
      crewAlive: combat.crew,
    });
  }
  return result;
}

/**
 * The fleet the sea is allowed to write (S151).
 *
 * The sea keeps its own copy of the fleet from the moment it opens, and its autosave
 * used to write that whole copy back. A copy is a photograph of the past: cargo bought in
 * the yard afterwards was overwritten with the value the sea remembered, and the player
 * watched her hold empty itself and the port's stock return to rest without selling a
 * single barrel.
 *
 * The rule is ownership, hull by hull. The voyage owns what it observed or did: the
 * condition and the living crew of the hulls that fought, where each hull is moored, and
 * the hold of the hulls whose cargo the sea itself changed (a prize taken aboard).
 * Everything else — the name, the hull, the guns, a refit, the price — belongs to the
 * yard and is read from the stored sheet, never from the sea's stale copy.
 *
 * A hull that only exists in `stored` was bought after the sea opened, so the sea never
 * saw her: she is kept untouched instead of being deleted by omission. A hull that only
 * exists in `live` is a prize that joined the squadron, and she is appended. `removed`
 * lists the hulls the voyage lost.
 *
 * Total by construction: a missing, broken or duplicated input yields a sane fleet and
 * never throws, because this runs inside the autosave.
 */
export function mergeSeaFleet(stored, live, { removed = [], holdsChanged = [] } = {}) {
  const storedShips = Array.isArray(stored?.ships) ? stored.ships : [];
  const liveShips = Array.isArray(live?.ships) ? live.ships : [];
  const gone = new Set((Array.isArray(removed) ? removed : []).filter((id) => typeof id === "string"));
  const holds = new Set((Array.isArray(holdsChanged) ? holdsChanged : []).filter((id) => typeof id === "string"));

  const byId = new Map();
  for (const ship of storedShips) {
    if (!ship || typeof ship.id !== "string" || gone.has(ship.id) || byId.has(ship.id)) continue;
    byId.set(ship.id, ship);
  }

  for (const ship of liveShips) {
    if (!ship || typeof ship.id !== "string" || gone.has(ship.id)) continue;
    const base = byId.get(ship.id);
    if (!base) {
      // A hull the sea added (a captured prize): the voyage owns her whole entry.
      byId.set(ship.id, ship);
      continue;
    }
    // A hull both sides know: the sea only brings back what she observed or did. The yard she
    // sailed from is spent here (S183-D): the sea has just placed her at that anchor, and a
    // flag left on the sheet would teleport her back on every later boot.
    const { stationYardId: _placed, ...sheet } = base;
    byId.set(ship.id, {
      ...sheet,
      ...(ship.condition ? { condition: { ...base.condition, ...ship.condition } } : {}),
      ...(ship.crewAlive ? { crewAlive: { ...ship.crewAlive } } : {}),
      ...(ship.yardId !== undefined ? { yardId: ship.yardId } : {}),
      ...(holds.has(ship.id)
        ? {
            manifest: Array.isArray(ship.manifest) ? ship.manifest.map((entry) => ({ ...entry })) : [],
            cargoKg: Number.isFinite(Number(ship.cargoKg)) ? Number(ship.cargoKg) : 0,
          }
        : {}),
    });
  }

  const ships = [...byId.values()];
  const storedCaptain = typeof stored?.captainId === "string" ? stored.captainId : null;
  const liveCaptain = typeof live?.captainId === "string" ? live.captainId : null;
  const captainId = [storedCaptain, liveCaptain].find((id) => id && ships.some((ship) => ship.id === id))
    ?? ships[0]?.id
    ?? null;
  return { ships, captainId };
}

export function withShipCondition(fleet, shipId, { condition, crewAlive } = {}) {
  const ships = fleet?.ships ?? [];
  if (!ships.some((ship) => ship.id === shipId)) return { ...fleet, ships };
  return {
    ...fleet,
    ships: ships.map((ship) =>
      ship.id === shipId
        ? {
            ...ship,
            ...(condition ? { condition: { ...ship.condition, ...condition } } : {}),
            ...(crewAlive ? { crewAlive: { ...crewAlive } } : {}),
          }
        : ship,
    ),
  };
}

const CONDITION_SEGMENTS = ["hull", "rigging", "crew", "morale"];

/** A stored ship keeps a usable condition and crew even if the save predates them. */
function normaliseShip(ship, captainId = ship.id) {
  const source = ship.condition && typeof ship.condition === "object" ? ship.condition : {};
  const condition = {};
  for (const segment of CONDITION_SEGMENTS) {
    const value = Number(source[segment]);
    condition[segment] = Number.isFinite(value) ? Math.min(100, Math.max(0, value)) : 100;
  }
  const crewAlive =
    ship.crewAlive && typeof ship.crewAlive === "object" ? { ...ship.crewAlive } : { ...(ship.crew ?? {}) };
  // A hull is marked to sail unless the save says otherwise (S35): a fleet written
  // before the checks existed sails with everything, which is what it always did.
  const sails = ship.sails !== false;
  // The hold is a manifest of whole units, and her kg is derived from it (S114): a save
  // that predates the trade has no manifest and keeps her hand-typed cargo untouched.
  const hold = holdOf(ship.manifest ?? []);
  const stored = { ...ship, condition, crewAlive, sails, yardId: yardOf(ship), commandId: ship.commandId ?? captainId };
  if (hold.cargoKg > 0) {
    stored.manifest = hold.manifest;
  } else {
    delete stored.manifest;
  }
  return stored;
}

/**
 * Read a stored fleet, tolerating the single-ship save written before fleets
 * existed: an old `barcos:current-ship` value becomes a one-ship fleet.
 */
export function deserializeFleet(json, legacyShip = null) {
  let data = null;
  try {
    data = typeof json === "string" ? JSON.parse(json) : json;
  } catch {
    data = null;
  }

  if (!data || !Array.isArray(data.ships)) {
    return legacyShip
      ? { ships: [normaliseShip({ ...legacyShip, commandId: legacyShip.id })], captainId: legacyShip.id }
      : { ships: [], captainId: null };
  }

  const validShips = data.ships
    .filter((ship) => ship && typeof ship.id === "string" && Number.isFinite(ship.speedKn))
    // S169-E: a save written before S169 can hold a hull waiting in a yard as a wreck. The
    // player removed that rule and decided those entries are discarded on load (verbatim):
    // "Se descarta al cargar". Nothing creates one any more, so this is the only place the
    // old `wreck` flag is still read.
    .filter((ship) => !isWreck(ship));
  if (validShips.length === 0) {
    return legacyShip ? { ships: [normaliseShip({ ...legacyShip, commandId: legacyShip.id })], captainId: legacyShip.id } : { ships: [], captainId: null };
  }
  const captainId = validShips.some((ship) => ship.id === data.captainId) ? data.captainId : validShips[0].id;
  const ships = validShips.map((ship) => normaliseShip(ship, captainId));
  // The selected captain commands herself; orphaned hulls return to her command.
  const captainIds = new Set(ships.filter((ship) => ship.commandId === ship.id).map((ship) => ship.id));
  captainIds.add(captainId);
  return {
    ships: ships.map((ship) => ship.id === captainId || !captainIds.has(ship.commandId)
      ? { ...ship, commandId: captainId }
      : ship),
    captainId,
  };
}

/** Serialise the fleet for autosave. */
export function serializeFleet(fleet) {
  return JSON.stringify({
    v: 1,
    ships: fleet?.ships ?? [],
    captainId: fleet?.captainId ?? null,
  });
}

/**
 * Entering a port is mooring (S359).
 *
 * The player reported it (verbatim): "una vez rendido el astillero, la primera vez que entro no veo
 * los barcos en el tab de la flota, salgo y vuelvo a entrar y ya veo los barcos, pero con dos
 * capitanas en vez de una", and then "si intento volver a entrar a ese astillero que ya es mio, la
 * capitana no aparece, si salgo y vuelvo a entrar ya aparece".
 *
 * `stationYardId` marks a hull placed at the anchor she sailed from, so a position inside that
 * yard's ring does not mean she is moored (S255). That is right for a captain who has just put to
 * sea. It is wrong for one who has WALKED INTO the yard: nothing told "I am here because I sailed"
 * from "I am here because I opened the shop", so the yard listed nobody — and a hull bought there
 * became a second captain instead of an escort.
 *
 * Entering a port is mooring: the station is spent and the squadron is tied up, exactly as an
 * arrival by sea would do. The sea's own departure rule is untouched, so sailing out still works.
 */
export function enterYard(fleet, yardId, captainId = null, { at = null, yard = null, afloatId = null } = {}) {
  const ships = Array.isArray(fleet?.ships) ? fleet.ships : [];
  const place = yard ?? shipyardById(yardId);
  if (!place) return { ...fleet, ships };
  const id = typeof captainId === "string" ? captainId : fleet?.captainId ?? null;
  const captain = ships.find((ship) => ship && ship.id === id) ?? null;
  // Nothing to moor: a fleet with no captain in it is not a squadron that walked in.
  if (!captain) return { ...fleet, ships };
  // A captain already tied up somewhere keeps her yard: opening another port is a visit, not a move.
  if (yardOf(captain) !== null) return { ...fleet, ships };
  // S448: a hull the SEA is sailing does not come in just because her sheet remembers this yard.
  //
  // `stationYardId` is the anchor she sailed FROM, and it is spent when she comes back. But nothing
  // spends it while she is at sea except the sea's own autosave, and the shipyard can be opened in
  // between: the player reported it (verbatim) "puedes comprobar como le doy a zarpar a capitanas y
  // vuelven a aparecer en el astillero". Measured: sail a captain from `caleta-de-sal`, come back to
  // the yard, and `enterYard` moored her again because her station still named it — the hull had
  // sailed 300 m and reappeared at the quay. `afloatId` is the hull the sea is steering right now;
  // if that is her, she is on the water and the sheet is the stale record, not the position.
  if (typeof afloatId === "string" && afloatId === captain.id) return { ...fleet, ships };
  // S366: only a captain with a REAL link to this port is moored by walking in.
  //
  // The player reported it (verbatim): "teniendo una capitana en el mar, he ido a por otra capitana
  // de un astillero y la primera se ha movido al astillero tambien". The sea holds ONE position —
  // the helm's — and reading it as "every command is in this port's water" dragged a captain who
  // was sailing somewhere else into a port she had nothing to do with.
  //
  // The link is the station: `stationYardId` names the yard she sailed FROM, so walking back into
  // that yard is her arrival. A captain with no station here is simply not in this port, whatever
  // the helm's position says, and she is left where the sea has her.
  if (captain.stationYardId !== yardId) return { ...fleet, ships };
  // The station is spent: she is in port, not at the anchor she sailed from.
  // Only HER station: another command's anchor is where she sailed from, and the sea still reads it.
  const spent = ships.map((ship) => {
    if (!ship || ship.id !== captain.id || ship.stationYardId === undefined) return ship;
    const { stationYardId, ...rest } = ship;
    return rest;
  });
  return moorSquadron({ ...fleet, ships: spent }, yardId, captain.id);
}
