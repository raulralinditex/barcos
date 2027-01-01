/**
 * S426: the single owner of the two shared records.
 *
 * The player's decision (verbatim): "vamos con la b primero" — two pages, but the sea is the only
 * writer of `barcos:game:v1` and `barcos:fleet:v1`. This module is that owner: `readGame`,
 * `readFleet`, `writeGame`, `writeFleet` and `applyIntent`. The shipyard keeps its screen; it stops
 * being a SECOND writer, because it no longer composes whole payloads of its own and calls
 * `setItem` behind the sea's back.
 *
 * No DOM and no `localStorage` of its own: the storage is injected, so the rules are testable in
 * node and the browser screen passes the real one. `setItem` for these two keys happens here and
 * nowhere else.
 *
 * The honest limit (T1 of `odd/tasks/el-mar-es-el-unico-escritor.md`): atomicity between the two
 * keys does not exist, and this module does not invent it. The window of disagreement is one
 * `setItem` wide, and the reconcilers that repair it today are deleted only when their reason to
 * exist has gone (S428), not by this file.
 */

import { normaliseGold } from "./economy.js";
import { deserializeFleet, isMoored, seaPositionFor, serializeFleet, withHelmAfloat } from "./fleet.js";
import { serializeMissions } from "./mission-store.js";
import { COMBAT_SLOT, combatRecordOf, combatSlotOf, withCombatRecord } from "./sea-combat-record.js";
import { reservesAfterRefit } from "./supply.js";
import { deserializeWorld, serializeWorld } from "./world.js";
import { withFort } from "./yards.js";

/** The sea's record: purse, market, missions, world, combat, fort (S426). */
export const GAME_KEY = "barcos:game:v1";
/** The fleet sheet: the hulls and who commands them (S426). */
export const FLEET_KEY = "barcos:fleet:v1";

/**
 * The kinds of intent this owner applies.
 *
 * `purse`, `fort`, `viewed-fort`, `missions` and `helm` are what the shipyard used to write by
 * hand through `savePurse`, `writeFortSave`, `writeViewedFort`, `writeMissions` and
 * `writeHelmAfloat` (T2a). `fleet` is the fleet sheet plus the sea's position for its captain,
 * which is what `saveFleet` used to write and `syncSeaMooring` used to keep in step (T2b).
 */
export const INTENT = Object.freeze({
  purse: "purse",
  fort: "fort",
  viewedFort: "viewed-fort",
  missions: "missions",
  helm: "helm",
  fleet: "fleet",
});

const refused = (reason) => ({ applied: false, written: false, reason });

/**
 * The stored record, and whether there was anything readable there at all.
 *
 * The writers did not agree on what a corrupt save means, and this keeps their answers: a
 * `purse` or a `fort` write treats it as an empty record and overwrites it, while `missions` and
 * `helm` gave up and wrote nothing. `corrupt` is what tells them apart, so a hand-edited save is
 * never silently replaced by a writer that would have refused.
 */
function readStored(storage) {
  let raw = null;
  try {
    raw = storage?.getItem?.(GAME_KEY) ?? null;
  } catch {
    return { raw: null, record: null, corrupt: false };
  }
  if (typeof raw !== "string") return { raw: null, record: null, corrupt: false };
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    return { raw, record: null, corrupt: true };
  }
  // `null`, a number or a list is not a record, but every writer here already spread it into one
  // (`{...record}`), so treating it as an empty record keeps the same bytes on disk.
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    return { raw, record: null, corrupt: false };
  }
  return { raw, record: data, corrupt: false };
}

/**
 * The sea's record, or null. Never throws: a corrupted or hand-edited save must not block either
 * screen, which is what every reader in `app.js` already promised.
 *
 * `gold` goes through `normaliseGold` (S32), the one rule for a purse, so a corrupted or
 * hand-edited balance can never open the shop with a debt.
 */
export function readGame(storage) {
  const record = readStored(storage).record;
  if (!record || record.gold === undefined) return record;
  return { ...record, gold: normaliseGold(record.gold) };
}

/**
 * The fleet sheet, already normalised by `deserializeFleet` (which tolerates the single-ship save
 * written before fleets existed). Never throws.
 */
export function readFleet(storage, legacyShip = null) {
  try {
    const raw = storage?.getItem?.(FLEET_KEY) ?? null;
    return deserializeFleet(typeof raw === "string" ? raw : null, legacyShip);
  } catch {
    return { ships: [], captainId: null };
  }
}

/** The only `setItem` for the sea's record. Returns whether storage accepted it. */
function writeRaw(storage, raw) {
  try {
    storage.setItem(GAME_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

/** The only `setItem` for the sea's record, from a record object. */
export function writeGame(storage, record) {
  return writeRaw(storage, JSON.stringify(record ?? {}));
}

/** The only `setItem` for the fleet sheet, from bytes this module composed. */
function writeFleetRaw(storage, raw) {
  try {
    storage.setItem(FLEET_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

/** The only `setItem` for the fleet sheet, from a fleet value. */
export function writeFleet(storage, fleet) {
  let raw = null;
  try {
    raw = serializeFleet(fleet);
  } catch {
    return false;
  }
  return writeFleetRaw(storage, raw);
}

/** What is stored under `key` right now, or null. Never throws. */
function readRaw(storage, key) {
  try {
    const raw = storage?.getItem?.(key) ?? null;
    return typeof raw === "string" ? raw : null;
  } catch {
    return null;
  }
}

/**
 * Put back what was stored before, after a write that half succeeded.
 *
 * The two keys are not written atomically, so the operation that writes both has to be able to
 * undo the one it already wrote. A key that did not exist before is removed again, not filled
 * with the string `"null"`.
 */
function restoreRaw(storage, key, raw) {
  try {
    if (raw === null) {
      if (typeof storage.removeItem === "function") storage.removeItem(key);
      return;
    }
    storage.setItem(key, raw);
  } catch {
    /* nothing else this module can do about a storage that refuses both writes */
  }
}

/**
 * One hull's saved guns gone (S50), which a refit needs: it rebuilds her battery from the fleet
 * sheet, so the rounds the last fight spent must not come back with it.
 *
 * Moved here from `app.js` unchanged, because it is part of the combat-slot routing that made the
 * shipyard a second writer and not a rule about the screen.
 */
function withoutCombatPieces(combat, shipId, context) {
  const slot = combatRecordOf(combat, shipId, context);
  if (!slot) return combat;
  const next = withCombatRecord(combat, shipId, {}, context);
  const record = combatRecordOf(next, shipId, context);
  if (record) delete record.pieces;
  return next;
}

/** The recorded helm owns `player`; an absent or stale name falls back to the old captain. */
function recordedHelm(world, captainId, ships = []) {
  const activeId = world?.activeId;
  return typeof activeId === "string" && activeId &&
    (ships.length === 0 || ships.some((ship) => ship?.id === activeId)) ? activeId : captainId;
}

/** Slot names are not safe hull keys: in particular squadrons.escorts is a subtable. */
const reservedCombatId = (id) => Object.values(COMBAT_SLOT).includes(id);

/** Take a keyed combat record only when no second keyed copy would shadow its new player. */
function takeKeyedCombat(combat, shipId) {
  const slots = [COMBAT_SLOT.escort, COMBAT_SLOT.squadron].filter((slot) => combat[slot]?.[shipId] != null);
  if (slots.length > 1) return { combat, nextPlayer: null, conflict: true };
  if (slots.length === 0) return { combat, nextPlayer: null, conflict: false };
  const slot = slots[0];
  const { [shipId]: nextPlayer, ...table } = combat[slot];
  return { combat: { ...combat, [slot]: table }, nextPlayer, conflict: false };
}

/** Move the player role without losing any existing keyed record. */
function combatForHelm(combat, oldHelm, newHelm, fleet = {}) {
  // If either name is unsafe or absent from a known fleet, the combat cannot be moved safely.
  if (!combat || typeof combat !== "object" || typeof oldHelm !== "string" || !oldHelm || oldHelm === newHelm ||
      reservedCombatId(oldHelm) || reservedCombatId(newHelm)) return combat;
  const ships = Array.isArray(fleet.ships) ? fleet.ships : [];
  if (ships.length && !ships.some((ship) => ship?.id === newHelm)) return combat;
  const context = { captainId: fleet.captainId, ships, activeId: oldHelm };
  const oldSlot = combatSlotOf(oldHelm, { ...context, record: combat });
  // An existing old-helm key and player are distinct stored records, even when their values match.
  if (combat.player && oldSlot !== COMBAT_SLOT.player) return combat;
  const { combat: withoutNew, nextPlayer, conflict } = takeKeyedCombat(combat, newHelm);
  if (conflict || (!combat.player && nextPlayer === null)) return combat;
  const { player, ...rest } = withoutNew;
  let next = { ...rest, ...(nextPlayer !== null ? { player: nextPlayer } : {}) };
  if (player) {
    const destination = { ...context, activeId: newHelm };
    if (typeof player !== "object" || Array.isArray(player) ||
        combatSlotOf(oldHelm, { ...destination, record: next }) === COMBAT_SLOT.player) return combat;
    next = withCombatRecord(next, oldHelm, player, destination);
  }
  return next;
}

/* ------------------------------------------------------------------ the game-record kinds */

/**
 * The purse, and the two figures that ride with it (S23, S202-B, S195-B).
 *
 * This is the biggest of the moved writers: `savePurse` also routed a repaired hull's condition
 * into the slot the sea reads her from, and a promotion moved `combat.player` onto the new
 * captain. That routing is here intact — `withCombatRecord`/`combatRecordOf` still answer which
 * slot, and `context` is the same `{captainId, activeId, ships}` the screen handed them.
 */
function applyPurse(record, intent) {
  if (!Number.isFinite(intent.gold)) return { refused: true, reason: "bad-gold" };
  const base = record ?? {};
  const context = intent.context && typeof intent.context === "object" ? intent.context : {};
  const combat = base.combat;
  const ship = intent.patchedShip ?? null;
  const patch = ship ? { condition: { ...ship.condition }, crew: { ...ship.crewAlive } } : null;
  let patchedCombat = combat;
  let playerOwner = null;
  if (combat && intent.promoteFrom && intent.promoteTo && intent.promoteFrom !== intent.promoteTo) {
    const world = base.world ? deserializeWorld(base.world) : null;
    const ships = Array.isArray(context.ships) ? context.ships : [];
    playerOwner = recordedHelm(world, intent.promoteFrom, ships);
    if (playerOwner === intent.promoteFrom &&
        !reservedCombatId(intent.promoteFrom) && !reservedCombatId(intent.promoteTo)) {
      // Promotion keeps its original escort placement, but never overwrites another saved copy.
      const occupied = combat.player && (combat.escorts?.[intent.promoteFrom] != null ||
        combat.squadrons?.[intent.promoteFrom] != null);
      const { combat: withoutNew, nextPlayer, conflict } = takeKeyedCombat(combat, intent.promoteTo);
      if (!occupied && !conflict) {
        if (combat.player || nextPlayer !== null) {
          const { player, ...rest } = withoutNew;
          patchedCombat = {
            ...rest,
            ...(player ? { escorts: { ...rest.escorts, [intent.promoteFrom]: player } } : {}),
            ...(nextPlayer !== null ? { player: nextPlayer } : {}),
          };
        }
        playerOwner = intent.promoteTo;
      }
    }
  } else if (patch && combat) {
    // S202-B: the repaired hull's condition has to land in the slot the sea reads her from. The
    // old rule knew `player` and `escorts` only, so a captain who was not the fleet's own was
    // patched under an escort key nobody reads, and came back damaged on the next voyage.
    // A repair keeps her guns; a refit replaces her crew and drops the spent ones (S50).
    const slot = intent.refit ? { crew: patch.crew } : patch;
    // S232: the patch is written even when that slot is still empty. `withCombatRecord` creates a
    // slot that does not exist yet — that is what it is for — and a guard used to throw the
    // repair away instead: the yard showed the hull repaired from the sheet and the sea, which
    // reads the combat record, still had her damaged.
    patchedCombat = withCombatRecord(combat, ship.id, slot, context);
    if (intent.refit) patchedCombat = withoutCombatPieces(patchedCombat, ship.id, context);
  }
  // S195-B: a refit's days of provisions are the sea's new reserve for her. The reserve is the
  // fresher record (S132) and wins over the sheet when the water opens, so without this the
  // player bought 90 days, the sheet said 90, and the next boot gave her the old 10 back.
  const reserves = intent.refit && ship
    ? reservesAfterRefit({ byHull: base.supplyByHull }, ship.id, ship.days)
    : null;
  return {
    playerOwner,
    record: {
      ...base,
      gold: normaliseGold(intent.gold),
      ...(patchedCombat ? { combat: patchedCombat } : {}),
      ...(reserves ? { supplyByHull: reserves } : {}),
    },
  };
}

/** `game.fort` merged with a patch, plus any top-level fields that ride with it (S100). */
function applyFort(record, intent) {
  const patch = intent.patch;
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    return { refused: true, reason: "bad-patch" };
  }
  const base = record ?? {};
  const recordPatch = intent.recordPatch && typeof intent.recordPatch === "object" ? intent.recordPatch : {};
  const fort = base.fort && typeof base.fort === "object" ? base.fort : {};
  return { record: { ...base, ...recordPatch, fort: { ...fort, ...patch } } };
}

/**
 * The fort the panel is showing (S242): in the conquest mode a yard's fort lives in the map
 * (`world.yards.forts[yardId]`), so a purchase written into `game.fort` would vanish with the next
 * voyage. When the map holds that fort the patch goes there through `withFort`, the one rule for
 * writing a yard's fort; otherwise it is the single fort of the shipped mode and it is a `fort`
 * patch, exactly as the screen wrote it.
 */
function applyViewedFort(record, intent) {
  const base = record ?? {};
  const patch = intent.patch;
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) {
    return { refused: true, reason: "bad-patch" };
  }
  const world = base.world ? deserializeWorld(base.world) : null;
  const forts = world?.yards?.forts;
  const yardId = intent.yardId;
  if (typeof yardId === "string" && forts && typeof forts === "object" &&
      forts[yardId] && typeof forts[yardId] === "object") {
    const patched = withFort(world.yards, yardId, { ...forts[yardId], ...patch });
    return { record: { ...base, world: serializeWorld({ ...world, yards: patched }) } };
  }
  return applyFort(record, { patch });
}

/** The missions the sea carries, one per captain (S395). */
function applyMissions(record, intent) {
  const missions = intent.missions;
  if (!missions || typeof missions !== "object" || Array.isArray(missions)) {
    return { refused: true, reason: "bad-missions" };
  }
  return { record: { ...(record ?? {}), missions: serializeMissions(missions) } };
}

/**
 * The sea's helm (S331): `world.activeId`, which the sea's boot reads to decide who is steering.
 * Written by nobody until this field existed, so a captain the player had just launched appeared
 * with the OTHER captain's helm selected.
 *
 * It writes nothing when there is no sea yet (a fleet that never sailed) or no name to write.
 */
function applyHelm(record, intent) {
  const captainId = intent.captainId;
  if (typeof captainId !== "string" || !captainId) return { refused: true, reason: "no-captain" };
  // S432: the helm is who is steering the water, and a hull tied up at a quay is steering nothing.
  // A refused helm here is not a failure: the write is skipped and the helm stays where it was.
  if (intent.moored) return { refused: true, reason: "moored" };
  const base = record ?? {};
  const world = base.world ? deserializeWorld(base.world) : null;
  if (!world) return { refused: true, reason: "no-sea" };
  const helmed = withHelmAfloat(world, captainId);
  if (helmed === world) return { refused: true, reason: "already-at-helm" };
  const fleet = intent.fleet ?? {};
  const ships = Array.isArray(fleet.ships) ? fleet.ships : [];
  const oldHelm = intent.playerOwner ?? recordedHelm(world, fleet.captainId, ships);
  const combat = combatForHelm(base.combat, oldHelm, captainId, fleet);
  return { record: { ...base, ...(combat ? { combat } : {}), world: serializeWorld(helmed) } };
}

/**
 * The fleet sheet and the sea's position for its captain, in ONE operation (S426, T2b).
 *
 * This is `saveFleet` plus `syncSeaMooring`, moved here whole. Those two records answer the same
 * question — where is she — so the sheet must never name a yard the position disagrees with. The
 * player reported exactly that (verbatim): "estando en el astillero 'ensenada abierta' despues de
 * reparar el barco, este aparecio en otro astillero 'Puerto de casa'".
 *
 * `syncSeaMooring`'s rules are kept exactly as they were:
 *   - the position is `seaPositionFor(fleet, { yards })`, which answers null when the captain is
 *     at sea or there is no captain at all, and then NOTHING is written to the record;
 *   - a sea that exists gets the position inside `world.ship`; a save from before the map keeps
 *     it on the top-level `ship`;
 *   - the fort patch is empty and the top-level fields ride along, which is the shape
 *     `writeFortSave({}, { world })` wrote — including the `fort: {}` it created when there was
 *     none, so the bytes on disk do not move;
 *   - a `helm` rides in the same write, so a departure does not need a second `setItem` for it.
 *
 * The two `setItem`s are not atomic and this does not pretend they are: the record is written
 * first, and if the sheet then fails to land the record is put back from its snapshot, so the
 * screen is never left with a position that no sheet explains.
 */
function applyFleetIntent(storage, intent) {
  const fleet = intent.fleet;
  if (!fleet || typeof fleet !== "object" || Array.isArray(fleet)) {
    return refused("bad-fleet");
  }
  let fleetRaw = null;
  try {
    fleetRaw = serializeFleet(fleet);
  } catch {
    return refused("bad-fleet");
  }
  const stored = readStored(storage);
  const previousFleetRaw = readRaw(storage, FLEET_KEY);
  let record = stored.record;

  // S432: the position describes the hull that is STEERING. `seaPositionFor` answers the fleet's own
  // captain, and buying a hull at a yard can make that captain the moored one: the sea was then
  // written with the yard's anchor and the captain who was really sailing appeared ashore. When a
  // helm is named and she is afloat, she is the one the position is about, and the sea keeps hers.
  const helmAfloat = typeof intent.helm === "string" && intent.helm && !isMoored(fleet, intent.helm);
  const at = helmAfloat
    ? null
    : seaPositionFor(fleet, { yards: Array.isArray(intent.yards) ? intent.yards : null });
  // A hull the sheet leaves at sea is not placed anywhere: her position is the sea's business.
  // A player who never sailed has no record to place her in, and none is invented.
  if (at && record && typeof record === "object") {
    const sea = record.world ? deserializeWorld(record.world) : null;
    const patch = sea
      ? { world: serializeWorld({ ...sea, ship: { ...sea.ship, ...at } }) }
      : { ship: { ...(record.ship ?? {}), ...at } };
    const placed = applyFort(record, { patch: {}, recordPatch: patch });
    if (placed && !placed.refused) record = placed.record;
  }
  // The helm rides with the position. A sea that does not exist yet is not a reason to lose the
  // sheet that was just asked for, so a refused helm is skipped, not fatal (as in `applyIntent`).
  //
  // S432: and the helm must name a hull that is A FLOAT. The player reported it through the smoke
  // (verbatim): "S163-F: a visit must not move the captain". Visiting a yard and buying a hull there
  // handed the helm of the sea to the new hull while she was still tied up at that yard; the sea then
  // placed her at her berth, and the captain who was really sailing appeared at the anchor of a yard
  // she had never been to. Buying a hull is not navigating.
  if (typeof intent.helm === "string" && intent.helm) {
    const moored = isMoored(fleet, intent.helm);
    const helmed = applyHelm(record, { captainId: intent.helm, moored, fleet: readFleet(storage) });
    if (!helmed.refused) record = helmed.record;
  }

  const gameRaw = record ? JSON.stringify(record) : null;
  const gameChanged = gameRaw !== null && gameRaw !== stored.raw;
  const fleetChanged = fleetRaw !== previousFleetRaw;
  if (!gameChanged && !fleetChanged) {
    return { applied: true, written: false, reason: "unchanged", record };
  }
  if (gameChanged && !writeRaw(storage, gameRaw)) return refused("storage-failed");
  if (fleetChanged && !writeFleetRaw(storage, fleetRaw)) {
    if (gameChanged) restoreRaw(storage, GAME_KEY, stored.raw);
    return refused("storage-failed");
  }
  return { applied: true, written: true, record };
}

const HANDLERS = {
  [INTENT.purse]: applyPurse,
  [INTENT.fort]: applyFort,
  [INTENT.viewedFort]: applyViewedFort,
  [INTENT.missions]: applyMissions,
  [INTENT.helm]: applyHelm,
};

/** The kinds that gave up on a corrupt save instead of overwriting it (see `readStored`). */
const REFUSES_CORRUPT = new Set([INTENT.missions, INTENT.helm]);

/**
 * Apply one intent to the sea's record (S426).
 *
 * `intent` is `{ kind, id?, ...payload }`. `id` is the intent's identity: applying the same intent
 * again leaves the same bytes and the second application writes nothing, which is what makes a
 * repeated intent harmless.
 *
 * Returns `{ applied, written, reason?, record? }`:
 *   - `applied: false` — the model said no (or the intent is not one this owner knows). NOTHING is
 *     written and `reason` says why.
 *   - `applied: true, written: true` — the record changed and was stored.
 *   - `applied: true, written: false, reason: "unchanged"` — the record already said this.
 *
 * An intent may also carry `helm`, the captain who should be steering: the helm then rides in the
 * SAME `setItem` as the figures it belongs to, which is how a promotion stops needing a second
 * write of the record (S331/S426).
 */
export function applyIntent(storage, intent) {
  if (!intent || typeof intent !== "object") return refused("bad-intent");
  // The fleet kind writes BOTH keys, so it is an operation and not a record patch (T2b).
  if (intent.kind === INTENT.fleet) return applyFleetIntent(storage, intent);
  const handler = HANDLERS[intent.kind];
  if (!handler) return refused("unknown-kind");
  const stored = readStored(storage);
  if (stored.corrupt && REFUSES_CORRUPT.has(intent.kind)) return refused("corrupt-record");
  const result = handler(stored.record, intent.kind === INTENT.helm
    ? { ...intent, fleet: readFleet(storage) }
    : intent);
  if (!result || result.refused) return refused(result?.reason ?? "refused");
  let record = result.record;
  if (intent.helm !== undefined && intent.helm !== null) {
    // The helm rides with the figures. A sea that does not exist yet is not a reason to lose the
    // purse that was just written, so a refused helm is skipped, not fatal.
    //
    // S432: and it must name a hull that is AFLOAT, here as well as in the fleet intent. This is the
    // door the real bug came through: the shipyard promoted the hull it had just bought — still tied
    // up at the yard it was bought at — and the sea then placed her at her berth, so the captain who
    // was actually sailing appeared at the anchor of a yard she had never visited. A rule enforced on
    // one of two doors is not a rule, which is exactly what the first attempt at this fix measured.
    const moored = intent.fleet ? isMoored(intent.fleet, intent.helm) : false;
    const helmed = applyHelm(record, {
      captainId: intent.helm, moored, fleet: readFleet(storage), playerOwner: result.playerOwner,
    });
    if (!helmed.refused) record = helmed.record;
  }
  const raw = JSON.stringify(record);
  if (stored.raw === raw) return { applied: true, written: false, reason: "unchanged", record };
  if (!writeRaw(storage, raw)) return refused("storage-failed");
  return { applied: true, written: true, record };
}
