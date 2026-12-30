/**
 * S216: the map's shipyards, each with an owner and a garrison.
 *
 * The conquest mode needs what the game only had once: a fort per shipyard. Until now
 * `state.fortCombat` was ONE fort — the home port's — and everything about taking a port was
 * written against that single object.
 *
 * This module owns the record, and nothing else: which yards the map has, who holds each one,
 * and the fort that defends it. The screens keep working with one "active" fort, resolved from
 * here, so the fifty call sites that already read a fort keep reading one.
 *
 * Pure and storage-free: same record in, same answers out.
 */

import { SHIPYARDS, shipyardById } from "../data/naval-data.js";
import { createFortCombatant, fortAttackable, fortCaptured, fortDestroyed, fortHeldByEnemy, fortRecovered, portClosed } from "./fort.js";

/** The owner a yard has when nobody took it: the enemy holds everything but the player's port. */
export const OWNER = { player: "player", enemy: "enemy", neutral: "neutral" };

/** The yards a map holds: the first `count` of the catalogue, in order. */
export function yardsOfMap(count = 3) {
  const wanted = Math.max(1, Math.floor(Number(count) || 3));
  return SHIPYARDS.slice(0, Math.min(wanted, SHIPYARDS.length)).map((yard) => yard.id);
}

/**
 * A fresh record for a map of `count` yards: the first one is the player's, the rest the
 * enemy's. `forts` starts empty — a fort is built when the yard is first needed, so a record
 * written before this rule still opens.
 */
export function createYards(count = 3, { neutralEvery = 0, neutralYards = 0 } = {}) {
  const ids = yardsOfMap(count);
  // S251: the same shape the mode's seed writes — one of the player's, the neutral ports right
  // after her, the rest the enemy's. `createYards` and `startingOwnership` are two roads to one
  // map, and the shipped mode asks this one: a neutral port that only existed in the conquest seed
  // would be a port the other mode could not open.
  const neutral = Math.max(0, Math.floor(Number(neutralYards) || 0));
  const owners = Object.fromEntries(
    ids.map((yardId, index) => [yardId, startingOwnerOf(index, neutralEvery, neutral)]),
  );
  return {
    owners,
    // S358: the map remembers whose each place was when she was drawn, so a yard the player takes
    // keeps selling the country it sold as the enemy's. A frozen copy, never written again.
    founding: { ...owners },
    forts: {},
  };
}

/**
 * Who holds the yard at position `index` on a fresh map (S221).
 *
 * The player's port is the first. After it the map alternates: every `neutralEvery`-th yard is
 * neutral, the rest are the enemy's. The player asked for a map of "astilleros enemigos o
 * neutrales" (verbatim), and this is the cheapest reading that keeps both: a neutral yard is a
 * port that does not want a fight, so it costs less to take than an enemy one — which gives the
 * map two rhythms instead of a row of identical sieges.
 *
 * A map of two yards gets one enemy; a map of three gets one enemy and one neutral, so every
 * map the catalogue allows has both kinds.
 */
function startingOwnerOf(index, neutralEvery, neutralYards = 0) {
  if (index === 0) return OWNER.player;
  // S251: the neutral ports sit right after the player's, in map order.
  if (index <= neutralYards) return OWNER.neutral;
  // S225-A: the player's decision (verbatim): "por defecto solo esta el astillero mio y los demas
  // son enemigos". The map no longer sows a neutral yard: everything that is not hers is the
  // enemy's. `neutralEvery` stays as a parameter so a future mode can ask for one, and passing 0
  // turns it off — which is what the default does.
  const every = Math.floor(Number(neutralEvery));
  if (!Number.isFinite(every) || every < 2) return OWNER.enemy;
  return index % every === 0 ? OWNER.neutral : OWNER.enemy;
}

/** The owner of one yard, or null when the yard is not on this map. */
export function ownerOf(yards, yardId) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  const owner = owners[yardId];
  return owner === OWNER.player || owner === OWNER.enemy || owner === OWNER.neutral ? owner : null;
}

/**
 * Whether a yard is in play on this sea (S300).
 *
 * A conquest map holds some of the catalogue, not all of it: the yards past the map's size are not
 * on the water, so they are not drawn, not picked as a destination and not a market. Only a
 * conquest sea with a map is filtered; every other mode keeps the whole catalogue it always had.
 */
export function yardInPlay(world, yardId) {
  if (world?.mode !== "conquista") return true;
  const owners = world?.yards?.owners;
  if (!owners || typeof owners !== "object" || Object.keys(owners).length === 0) return true;
  return ownerOf(world.yards, yardId) !== null;
}

/** The yards the player owns, in map order. */
export function playerYards(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).filter((yardId) => owners[yardId] === OWNER.player);
}

/** The yards somebody else holds. */
export function enemyYards(yards) {
  // S253: the ENEMY's yards, not "everything that is not mine". Those were the same list until a
  // neutral port existed: a neutral is not a siege objective, so counting her here made the
  // conquest read as five yards to take when only three are.
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).filter((yardId) => owners[yardId] === OWNER.enemy);
}

/**
 * The nearest shipyard of the PLAYER'S, or null (S302-B).
 *
 * A squadron that runs dry sails back to her own nearest port. "Her own" is the player's and not
 * a neutral's: a neutral port is a market (S255), not a refuge, and a yard she has not taken is
 * somebody else's water. The distance is to the yard's own anchor, which is what the helm sails
 * to. A map with no yard of hers, or a broken point, has no answer instead of a guess.
 */
export function nearestOwnYard(yards, point, positions = SHIPYARDS) {
  const x = Number(point?.x);
  const y = Number(point?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  let best = null;
  let bestDistance = Infinity;
  for (const yardId of playerYards(yards)) {
    const yard = positions.find((entry) => entry?.id === yardId);
    if (!yard) continue;
    const distance = Math.hypot(yard.x - x, yard.y - y);
    if (distance < bestDistance) {
      best = yardId;
      bestDistance = distance;
    }
  }
  return best;
}

/** The neutral ports of the map (S251): places to trade and repair, not objectives. */
export function neutralYards(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  return Object.keys(owners).filter((yardId) => owners[yardId] === OWNER.neutral);
}

/**
 * Whether the map is won: every yard on it is the player's. An empty record is not a victory,
 * it is a save this rule has not seeded yet.
 */
export function mapWon(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  const ids = Object.keys(owners);
  if (ids.length === 0) return false;
  // S255: the map is won when no ENEMY holds a yard. The player settled it (verbatim): "Sólo los
  // enemigos". A neutral port is a market, never a target (S255), so demanding it be hers would
  // have made a map with a neutral on it impossible to win.
  return ids.every((yardId) => owners[yardId] !== OWNER.enemy);
}

/**
 * The fort of one yard, built on first use (S216).
 *
 * A yard the player owns has no garrison to break: her fort is the player's own and reads as
 * recovered. A yard held by somebody else gets a real fort, which is what there is to batter.
 * The record is returned unchanged when the fort already exists, so a damaged one is never
 * healed by asking for it again.
 */
export function fortOf(yards, yardId, { victories = 0 } = {}) {
  if (!shipyardById(yardId)) return null;
  const forts = yards?.forts && typeof yards.forts === "object" ? yards.forts : {};
  const existing = forts[yardId];
  if (existing && typeof existing === "object") return existing;
  const owner = ownerOf(yards, yardId);
  // S227: a port the player TOOK keeps her battered fort, and it is hers to repair. A port she
  // started with has none: there was nothing to batter.
  if (owner === OWNER.player) return existing ?? null;
  if (owner === null) return null;
  // S221: a neutral yard keeps a thinner garrison — it is a port that would rather trade than
  // fight, and taking it should cost less than breaking an enemy one.
  // Deliberate (owner's decision, general review): a conquest fort is as tough as a plain hull
  // (toughness 1, neutral 0.55), NOT `FORT.toughness` (100), which is the player's own harbour. A
  // measured siege showed the difference is about a hundredfold in time to fall (a small galleon
  // breaks a toughness-1 fort in 22-209 s of combat time, a toughness-100 one in 2600+ s or never),
  // and that the garrison does not break first: the hull sinks with the crew intact, which the map
  // counts as a fallen yard all the same (`fallenYard`). Keep the 1 unless the conquest balance is
  // reopened on purpose.
  const toughness = owner === OWNER.neutral ? NEUTRAL_TOUGHNESS : 1;
  return createFortCombatant({ victories, toughness });
}

/** How much weaker a neutral garrison is than an enemy one (S221). */
export const NEUTRAL_TOUGHNESS = 0.55;

/** Whether a yard would rather be taken than fought (S221). */
export function yardIsNeutral(yards, yardId) {
  return ownerOf(yards, yardId) === OWNER.neutral;
}

/** The same record with a fort written for one yard. Returns the record untouched if nothing changes. */
export function withFort(yards, yardId, fort) {
  if (!shipyardById(yardId)) return yards;
  const base = yards && typeof yards === "object" ? yards : createYards();
  const forts = base.forts && typeof base.forts === "object" ? base.forts : {};
  return { ...base, forts: { ...forts, [yardId]: fort } };
}

/**
 * Hand one yard to the player (S215-A): the map record, and her fort becomes nobody's to break.
 * A yard already hers comes back unchanged, so this is safe to call on every tick.
 */
export function conquerYard(yards, yardId) {
  if (!shipyardById(yardId)) return yards;
  const base = yards && typeof yards === "object" ? yards : createYards();
  const owners = base.owners && typeof base.owners === "object" ? base.owners : {};
  if (owners[yardId] === OWNER.player) return base;
  const forts = base.forts && typeof base.forts === "object" ? base.forts : {};
  const fort = forts[yardId] ?? null;
  // S227: the yard is taken BROKEN. The player's decision (verbatim): "cuando se rinde, y
  // entramos, nosotros tenemos que repararlo y comprar cañones". The fort she battered survives
  // as hers, with the hull and the guns the fight left her: repairing it and arming it is her
  // bill. Dropping the record — what this used to do — handed her a port as good as new, and
  // made taking one free.
  const taken = fort ? { ...fort, status: "fighting", occupation: undefined } : null;
  return {
    ...base,
    owners: { ...owners, [yardId]: OWNER.player },
    forts: taken ? { ...forts, [yardId]: taken } : forts,
  };
}

/** The fort of a yard the player owns, which is the one she has to put back in order (S227). */
export function playerFortOf(yards, yardId) {
  if (ownerOf(yards, yardId) !== OWNER.player) return null;
  const forts = yards?.forts && typeof yards.forts === "object" ? yards.forts : {};
  const fort = forts[yardId];
  return fort && typeof fort === "object" ? fort : null;
}

/**
 * Take one yard back to the enemy (S215-C). The player's decision (verbatim): "2->son
 * atacables, se pueden recuperar". The fort is dropped so the yard is defended again from a
 * whole garrison: a retaken port that came back half-ruined would be retaken for free.
 */
export function loseYard(yards, yardId) {
  if (!shipyardById(yardId)) return yards;
  const base = yards && typeof yards === "object" ? yards : createYards();
  const owners = base.owners && typeof base.owners === "object" ? base.owners : {};
  if (owners[yardId] === OWNER.enemy) return base;
  const forts = base.forts && typeof base.forts === "object" ? base.forts : {};
  const { [yardId]: _lost, ...rest } = forts;
  return { ...base, owners: { ...owners, [yardId]: OWNER.enemy }, forts: rest };
}

/**
 * Whether a fort of this record has just fallen, and the yard it defends.
 *
 * A fort that struck or was destroyed is the moment the yard changes hands: this answers which
 * yard, or null. It reads the fort's own status, so a yard whose garrison is still fighting
 * answers nothing.
 */
export function fallenYard(yards) {
  const forts = yards?.forts && typeof yards.forts === "object" ? yards.forts : {};
  for (const [yardId, fort] of Object.entries(forts)) {
    if (!fort) continue;
    if (ownerOf(yards, yardId) === OWNER.player) continue;
    if (fortCaptured(fort) || fortDestroyed(fort)) return yardId;
  }
  return null;
}

/** How many yards of the map are the player's, out of how many the map holds. */
export function mapProgress(yards) {
  const owners = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  // S255: a neutral port is not an objective, so it is neither in the count nor in the target —
  // the same reading the conquest mode's own `progress` already made.
  const ids = Object.keys(owners).filter((yardId) => owners[yardId] !== OWNER.neutral);
  const done = ids.filter((yardId) => owners[yardId] === OWNER.player).length;
  return { done, target: ids.length };
}

/** Whether a yard can be used as a port: repairs, purchases and sailing out (S215-A). */
export function yardIsUsable(yards, yardId) {
  // S252: a neutral yard is a port too. The player asked for neutral ports "para poder comerciar y
  // reparar, pero nada mas" (verbatim), so she is usable — the trade and the repair read this — but
  // she is still not the player's, which is what `ownerOf` and every conquest rule answer.
  const owner = ownerOf(yards, yardId);
  return owner === OWNER.player || owner === OWNER.neutral;
}

/**
 * Whether the port of one yard is SHUT (S230-B), read from her own fort and nothing else.
 *
 * The player reported (verbatim): "si el astillero es del enemigo, no deberia poder entrar en el
 * hasta haberlo recuperado". The owner of the map cannot answer that: a fort strikes in an
 * assault the map only records afterwards, so for a while the map says the yard is hers while
 * the garrison holding it is somebody else's. The fort is what the sea fights, so the fort is
 * what closes the door.
 *
 * Two screens ask this — the sea and the shipyard — and before it lived here each one wrote its
 * own version against its own copy of the save. A yard with no fort record is open: the player's
 * home port has no garrison, and a save written before the map existed has none either.
 */
export function yardPortClosed(yards, yardId) {
  if (!shipyardById(yardId)) return false;
  const forts = yards?.forts && typeof yards.forts === "object" ? yards.forts : {};
  return portClosed(forts[yardId]);
}

/**
 * Whether the player may walk into a yard (S241): it has to be hers, and her port has to be open.
 *
 * The player reported (verbatim): "puedo entrar en el astillero aunque todavia no se haya rendido,
 * no deberia poder entrar hasta que el astillero se rinda". Two rules each asked half the question
 * and neither asked the other: S226 asked the MAP (`ownerOf`) and S230-B asked the FORT
 * (`yardPortClosed`). An enemy yard nobody has fought yet is the enemy's AND still `fighting`, so
 * it passed both halves separately and the doors that only read the fort — the arrival at sea and
 * the entry hash of the shipyard screen — opened her shop.
 *
 * Both halves are needed and neither alone is the rule: a yard of the enemy's is not a port even
 * while her garrison stands, and a yard of the player's whose garrison broke in an assault the map
 * has not recorded yet is shut too. Rendering the garrison IS taking the yard (S226-B), so this
 * opens by itself the moment the map changes hands.
 *
 * A save with no map is the shipped mode: one port, and it is hers. Answering "not mine" there
 * would shut every door of the game before the map existed.
 */
export function yardEnterable(yards, yardId) {
  if (!shipyardById(yardId)) return true;
  // No map at all: the shipped mode, where every yard was always a door.
  if (!yards || typeof yards !== "object") return true;
  if (!yards.owners || typeof yards.owners !== "object") return true;
  // S252: a neutral port opens. It is not hers — she cannot build there or sail out of it as her
  // own — but she can walk in, trade and repair, which is exactly what the player asked for.
  const owner = ownerOf(yards, yardId);
  if (owner !== OWNER.player && owner !== OWNER.neutral) return false;
  return !yardPortClosed(yards, yardId);
}

/**
 * The yard a captain may tie her squadron to, or null. A mooring is a quay she can walk into: an
 * enemy yard she has not taken is no quay, so a captain who only sails through her ring is not
 * tied to her (the sea would freeze her as a watcher on the next load).
 */
export function quayFor(yards, yardId) {
  return yardEnterable(yards, yardId) ? yardId : null;
}

/**
 * Whether a yard is a target of the player's guns (S231): she must be somebody else's AND have a
 * garrison to break.
 *
 * The player reported (verbatim): "tengo un astillero que puedo entrar, en el seleccionador
 * aparece como mio, pero en el mar, en el panel de combate aparece como enemigo, y mis naves le
 * atacan". Two rules were answering one question: `fortAttackable` (S226) reads the FORT — is
 * there a garrison to beat — and says yes for any yard still standing, including a conquered one,
 * because a taken yard keeps her battered fort as hers to repair (S227). Nobody asked the MAP.
 *
 * So the answer is both, and the split is the point: the fort says how the yard is, the map says
 * whose it is. A yard of the player's is never a target of her own guns, whatever her walls look
 * like after the fight that took her.
 *
 * A record with no map is the shipped mode: ONE port, and it is hers. There is no second yard to
 * be somebody else's, so the only yard that can be fought is the one the enemy took — which is
 * what `portClosed` says, and the same guard the sea already uses to give her occupiers. Reading
 * `fortAttackable` there was the bug: her own home fort is `fighting` with a hull, so her own port
 * stood on the hostiles' side of the roster from the first frame of the game.
 */
export function yardAttackable(yards, yardId, fort) {
  if (!fort) return false;
  // With a map, only the ENEMY's yard is a target. A yard the map does not know is not one
  // either: there is nothing there to fight.
  //
  // S255: a neutral port is not one. The player settled it (verbatim): "Nunca: es un mercado, no
  // un blanco". `yardDefendsItself` already spared her guns (S246), so the two rules disagreed and
  // the disagreement was visible: the captain tied up at a neutral port watched her own squadron
  // batter its rigging down to 27 % while the yard never answered. A port that does not shoot has
  // nothing to shoot at.
  if (yards) {
    if (!shipyardById(yardId)) return false;
    if (ownerOf(yards, yardId) !== OWNER.enemy) return false;
    return fortAttackable(fort);
  }
  // No map: only a yard that fell is somebody else's.
  return portClosed(fort);
}

/**
 * Whether a yard's guns answer the player's squadrons (S246).
 *
 * The player reported (verbatim): "he podido entrar en el, he reforzado el astillero, pero cuando
 * he salido me ha vuelto a disparar". The yard's defence was written without asking whose the yard
 * was, so a port she had just taken opened fire on her as she left it: her own harbour, shooting
 * her own hulls. A battery has a side, and the side is the map's.
 *
 * Two cases, and the split is the same one `yardAttackable` already makes. A yard somebody else
 * holds is a battery, and she fires. A yard of the player's is not: her guns are hers to repair
 * and to arm, not to be shot by. A neutral port is neither side's battery: she trades, and her guns
 * do not answer the captain she let in (the player reported being fired on as she left one). With
 * no map at all — the shipped mode — there is one fort and it defends the player's only port, which
 * is what it always did.
 */
export function yardDefendsItself(yards, yardId) {
  // S255: a sea with no map is the shipped mode, and its one fort defends the PLAYER's only port.
  // Answering true there — what this did — turned her own harbour into a battery: the player
  // reported it (verbatim): "ahora mis propios astilleros me disparan". It was the worst kind of
  // wrong, because the duel panel was hidden (she has no hostile row), so the hull fell from 74 %
  // to 0 % with nothing on screen to explain it. The guns of a yard are the guns of whoever holds
  // her, and the only yard the shipped mode has is hers.
  if (!yards || typeof yards !== "object") return false;
  if (!yards.owners || typeof yards.owners !== "object") return false;
  if (!shipyardById(yardId)) return false;
  return ownerOf(yards, yardId) === OWNER.enemy;
}
