/**
 * S180: what a lost voyage may erase, and what it may not.
 *
 * The player reported it (verbatim): "despues de que se hunde la capitana, los doblones
 * desaparecen". The way out of a lost voyage deleted the whole `barcos:game:v1` record, and
 * the purse lives in it, so 50,000 doblones came back as the 12,000 of a new game.
 *
 * The rule: a lost voyage erases the sea — the world, the fight, the squadron's reserves, the
 * old hull — and keeps what belongs to the shipyard: the purse, the fort the player invested
 * in, and the markets she traded. Losing your last ship is a blow, not a reset.
 *
 * Pure and storage-free, like the rest of the model: the screen asks what the record becomes
 * and writes that.
 */

import { isMoored } from "./fleet.js";

/**
 * The fields of `barcos:game:v1` that belong to the voyage and die with it (S180).
 *
 * Everything not listed here survives. `gold` is deliberately absent: it is the player's, not
 * the sea's, and a test asserts it can never be added to this list by accident.
 */
export const PURSE_KEYS = ["world", "combat", "supplyByHull", "ship"];

/**
 * What a lost voyage keeps of the world it was playing (S208 / S363).
 *
 * The level is not the voyage's, it is the player's: she reached it by winning fights, and
 * losing her last hull does not un-win them. It lives INSIDE `world`, though, so dropping the
 * world on a lost voyage dropped her progress with it. The player reported it (verbatim):
 * "cuando pierdo todos los barcos y vuelvo al astillero en nivel alcanzado vuelve a 1".
 *
 * S363: her EMPIRE is hers too. The map — which yards she holds, and the forts she left them
 * in — was travelling with the voyage, so losing the fleet wiped every conquest she had made
 * and the shipyard came back owning only its home port. The player's rule (verbatim): "si me
 * matan una capitana ... no resetear el juego", and she chose that her empire survives whole.
 *
 * What still belongs to the voyage and goes with it: the sails afloat, the seeded quota, the fog,
 * the sea's own clock, and the enemies she was fighting. A lost fleet loses its ships, not the
 * ports it had taken.
 */
const LEVEL_FIELDS = ["level", "levelVictories", "mode"];
/**
 * The map travels with the player, not with the voyage (S363 / S368).
 *
 * `seed` is the identity of the world: it is what places the islands, the beaches and every
 * shipyard. Keeping `yards` without it was worse than dropping both — the ports she held came back
 * floating on a coast that had never held them. The player reported it playing (verbatim):
 * "cuando me matan la capitana se resetea el juego y cambia el mapa".
 *
 * `conquestLevel` and `levelEnemies` are progress she earned the same way as `level`: losing her
 * last hull does not un-lose the conquest she was in the middle of.
 */
const EMPIRE_FIELDS = ["yards", "seed", "conquestLevel", "levelEnemies"];

/**
 * The fields that die with the voyage, because nobody is sailing any more (S383).
 *
 * The fight is over, the stores have no hull to feed and the helm has no hand on it. Everything
 * ELSE of the sea survives: the water, its islands, the wrecks, the treasures, the sails she had not
 * beaten and the fog she had lit.
 */
const VOYAGE_FIELDS = new Set([
  "combat",
  "supplyByHull",
  "order",
  "escorts",
  "squadrons",
  "activeId",
  // The helm: she is gone, and a sea opened with a dead hull at the wheel rebuilt her afloat.
  "ship",
]);

/**
 * The `world` a lost voyage leaves behind (S208 / S363 / S368 / S383).
 *
 * The player's rule on the map (verbatim): "el mar no debe de cambiar". Before S383 this kept only
 * the level and the empire, so every wreck, every uncollected treasure, every sail still afloat and
 * the whole fog were thrown away and the next boot drew a brand new sea from a fresh seed. The
 * voyage's own bookkeeping is what goes; the sea stays as she left it.
 */
function survivingWorld(world) {
  const source = world && typeof world === "object" && !Array.isArray(world) ? world : null;
  if (!source) return null;
  const kept = {};
  for (const [key, value] of Object.entries(source)) {
    if (VOYAGE_FIELDS.has(key)) continue;
    kept[key] = value;
  }
  return Object.keys(kept).length > 0 ? kept : null;
}

/** The world of a stored record, parsed when it is a string. Null when there is none. */
function readWorldOf(record) {
  const raw = record?.world;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return raw;
  if (typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

/** A finite, non-negative purse, or zero. The same rule the sea and the yard use (S32). */
function normalisePurse(value) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : 0;
}

/**
 * The record the shipyard opens after a lost voyage (S180).
 *
 * The purse is kept, the voyage's fields are dropped, and everything the shipyard owns is
 * left exactly as it was. A broken record resolves to an empty one with a zero purse rather
 * than to `NaN`, so a corrupted save cannot become a debt or an infinite bank.
 */
export function purseAfterLoss(record) {
  const source = record && typeof record === "object" && !Array.isArray(record) ? record : {};
  const kept = {};
  for (const [key, value] of Object.entries(source)) {
    if (PURSE_KEYS.includes(key)) continue;
    kept[key] = value;
  }
  // S208: the level survives the voyage that lost it. A world that cannot be read leaves no
  // level behind, and the shipyard shows level 1 exactly as it does for a save that never had one.
  const world = survivingWorld(readWorldOf(source));
  if (world) kept.world = JSON.stringify(world);
  // The purse is normalised, not trusted: a hand-edited save must not come back as a debt.
  return { ...kept, gold: normalisePurse(source.gold) };
}

/* ---------------------------------------------------------------- S193: a lost hull */

/**
 * S193: a hull that went down does not sail again.
 *
 * The player reported it (verbatim): "si se unde la flota en el mar, me sale ir al astillero,
 * entro en el astillero y no veo ningun barco, correcto, se han undido, pero tengo el boton
 * zarpar activado, si le doy, me aparece el barco undido en el mar al lado del astillero".
 *
 * Two things were wrong and both are the same missing rule. The combat is the authority on
 * whether a hull floats: the fleet sheet is only what the last autosave wrote, and from the
 * moment the voyage is over the sea stops saving. So a captain who sank was still on the sheet
 * with a hull above zero, and she read as a hull in perfect condition.
 *
 * The shipyard then read her `yardId: null` as "under way" and enabled the Sail button on a
 * yard with nothing moored in it, and the sea rebuilt her from the sheet on boot and drew her
 * afloat next to the yard she had just sunk beside.
 *
 * The rule is one: a hull whose combat status is `sunk` or `surrendered` is lost, and a lost
 * hull is not in the fleet. Pure and storage-free, so the screens ask and write.
 */

/** The two statuses that mean the hull is gone, whatever her condition still says. */
const LOST_STATUSES = ["sunk", "surrendered"];

/**
 * Whether one combat record says her hull went down (S193).
 *
 * A missing or broken record is not a loss: an old save with no combat at all is a hull the
 * sea has not fought with yet, and reading that as "lost" would empty a good fleet.
 */
export function isLostCombat(combat) {
  return Boolean(combat) && LOST_STATUSES.includes(combat.status);
}

/**
 * The ids of the hulls a combat record says are lost (S193).
 *
 * `record` is the sea save's `combat`: the captain under `player`, the rest under `escorts`,
 * exactly as `src/ui/sea.js` writes it. Only ids the record actually names are returned, so a
 * caller can never remove a hull the sea said nothing about.
 */
export function lostHullIds(record) {
  const ids = [];
  if (!record || typeof record !== "object") return ids;
  if (isLostCombat(record.player)) ids.push(record.player.id);
  const escorts = record.escorts;
  if (escorts && typeof escorts === "object" && !Array.isArray(escorts)) {
    for (const [id, combat] of Object.entries(escorts)) {
      if (typeof id === "string" && isLostCombat(combat)) ids.push(id);
    }
  }
  return ids;
}

/**
 * The fleet without her lost hulls, and with the survivor handed the command (S193).
 *
 * A fleet whose captain is lost is not a fleet with a dead captain: the next hull in line
 * takes the helm, which is the rule the sea already follows while she still floats (S87). A
 * fleet where every hull is lost comes back empty with no captain, which is exactly the state
 * the shipyard has to show as "nothing to sail".
 */
export function withoutLostHulls(fleet, lostIds) {
  const lost = new Set(Array.isArray(lostIds) ? lostIds.filter((id) => typeof id === "string") : []);
  const ships = (fleet?.ships ?? []).filter((ship) => ship && !lost.has(ship.id));
  const captainId = ships.some((ship) => ship.id === fleet?.captainId)
    ? fleet.captainId
    : (ships[0]?.id ?? null);
  return { ...fleet, ships, captainId };
}

/* ------------------------------------------------- S400-S403: whose loss it is */

/**
 * S400: whether this voyage may take a hull out of the fleet sheet.
 *
 * The player reported it (verbatim): "cree dos capitanas con sus flotas, cuando le di a zarpar,
 * desalarece una flota y cuando pierdo la otra van apareciendo los barcos de la flota desaparecida
 * uno a uno segun me los van hundiendo, rarisimo".
 *
 * The rule is ownership, hull by hull, exactly as it is for the condition (S151): a loss belongs to
 * the squadron that suffered it. The sheet is the shipyard's list, and a hull it holds tied up at a
 * yard never entered this voyage's water. So the sea may only delete a hull that actually sailed —
 * her own command, afloat when the screen opened — and never one the sheet has moored.
 *
 * A hull the sheet does not hold is not a loss either: there is nothing to delete, and answering
 * yes would let a stale id from another record name a hull of somebody else's fleet.
 */
export function seaMayTakeHull(fleet, shipId, { sailed = false } = {}) {
  if (typeof shipId !== "string" || shipId === "") return false;
  if (!(fleet?.ships ?? []).some((entry) => entry && entry.id === shipId)) return false;
  // S412: a hull THIS voyage is sailing is the sea's to lose, whatever the sheet calls her. The
  // sheet said "moored" for an escort that was under way because walking into a yard moors the
  // captain and her escorts (`enterYard`), and refusing her loss left her in the yard's list with her
  // hull at zero for ever: a ghost nobody can sink again or repair. The caller knows which hulls it
  // holds — it is the only one that does — so it says so, and nothing is assumed from the sheet.
  if (sailed) return true;
  // A hull the sheet has tied up at a yard did not sail, so nothing the sea saw is about her.
  return !isMoored(fleet, shipId);
}

/**
 * S401: whether the boot may derive a hull's status from the sheet.
 *
 * `refreshStatus` is right for a hull that is IN the water: a wreck has to be drawn and paid, and
 * a hull whose crew is below the surrender line has struck. It is wrong for a hull the sheet holds
 * at a yard, because that hull is the shipyard's: opening the sea must not turn her `sunk`.
 *
 * What makes a hull the sea's is a record of this voyage's water for her — her own combat record in
 * the sea save, which only a hull that sailed has. Without one the sheet is all there is, and the
 * sheet's moored hull keeps her status (S205-A is preserved by this: a moored hull the save says
 * fought still derives hers).
 */
export function derivesStatusAtBoot(fleet, shipId, savedCombat) {
  if (savedCombat && typeof savedCombat === "object") return true;
  return seaMayTakeHull(fleet, shipId);
}

/**
 * S402: what this voyage took out of the fleet, spent by the write that applies it.
 *
 * `lostHullIds` was a module `Set` that was never cleared, and `writeFleetSave` handed it to
 * `mergeSeaFleet` as `removed` on every autosave. A single loss therefore became a permanent
 * deletion: any hull that came back to the sheet was erased again, forever, which is the second
 * half of the defect the player described — a sheet deleted once and a page's snapshot that
 * re-appended the hull in the next write.
 *
 * The register is a small object so the rule is testable without a browser (the screen exports
 * nothing) and so the clear is in ONE place, next to the note that fills it.
 */
export function createLossRegister() {
  const ids = new Set();
  return {
    /** Record a loss, ignoring anything that is not a hull id. */
    note(shipId) {
      if (typeof shipId === "string" && shipId !== "") ids.add(shipId);
    },
    /** The losses as the merge takes them, in the order they were suffered. */
    ids() {
      return [...ids];
    },
    /** Spend the register: the sheet now agrees with the sea about those hulls. */
    clear() {
      ids.clear();
    },
  };
}
