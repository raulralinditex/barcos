/**
 * S351/S352/S354/S358: which nation each shipyard belongs to.
 *
 * The player asked for it (verbatim): "si yo soy de un pais, y los enemigos son de otro, los
 * astilleros neutrales seran de otros paises que no sean los dos anteriores, en esos astilleros
 * neutrales se podran comprar barcos de esos paises, asi, si consigo un astillero enemigo, entonces
 * podre comprar barcos del pais enemigo".
 *
 * The nation is a property of the PLACE, not of her owner (S358). That is the only reading that
 * satisfies the last clause: a yard she takes keeps selling the country it sold when it was the
 * enemy's, because the nation was written when the map was born and a conquest does not rewrite it.
 *
 * The rule, with `COUNTRIES` in its shipped order, and derived from ONE thing — the country the
 * player chose (S26):
 *   - her own yards fly her country;
 *   - the enemy flies the NEXT country in the list, cyclically;
 *   - the neutrals take the ones that are left, in list order;
 *   - when there are more neutral yards than free countries, the free list starts over (S352).
 *
 * Pure: same player country and same map order, same nations. No state, no storage, no world.
 */

import { COUNTRIES } from "../data/naval-data.js";
import { normaliseCountry } from "./country.js";

/** The owner values a yard can have, as the map records them. */
export const OWNER = { player: "player", enemy: "enemy", neutral: "neutral" };

/** The countries in their shipped order, as ids. The order is the rule's, so it lives here once. */
function catalogue() {
  return COUNTRIES.filter((id) => typeof id === "string" && id !== "");
}

/**
 * The country that follows `countryId` in the catalogue, cyclically.
 *
 * The enemy is "another one", not "the second one": with the list starting anywhere, taking the next
 * keeps the rule a function of the player's choice and never lands on her own country.
 */
export function nextCountry(countryId) {
  const list = catalogue();
  if (list.length === 0) return normaliseCountry(countryId);
  const mine = normaliseCountry(countryId);
  const at = list.indexOf(mine);
  const next = list[(at + 1) % list.length];
  return next ?? mine;
}

/**
 * The countries the neutrals take, in order, with the repetition of S352.
 *
 * Everything that is neither the player's nor the enemy's, in list order. With more neutral yards
 * than free countries the list starts over: the map setting is never broken, and two yards may sell
 * the same nation.
 */
export function neutralCountries(countryId) {
  const mine = normaliseCountry(countryId);
  const enemy = nextCountry(mine);
  return catalogue().filter((id) => id !== mine && id !== enemy);
}

/**
 * The nation of one yard, given who held her WHEN THE MAP WAS BORN.
 *
 * `owner` is the map's founding word (`player` / `enemy` / `neutral`), and `index` is where the yard
 * stands among the yards of that same founding owner, in map order: it is what decides WHICH neutral
 * country she gets. An unknown owner is treated as the enemy's, because a broken map must still
 * answer a nation instead of throwing.
 *
 * This is deliberately NOT asked of the live owner. A yard the player took from the enemy answers
 * the enemy's country here, which is exactly what S354 promises her.
 */
export function nationForOwner(countryId, owner, index = 0) {
  const mine = normaliseCountry(countryId);
  if (owner === OWNER.player) return mine;
  if (owner === OWNER.neutral) {
    const free = neutralCountries(mine);
    if (free.length === 0) return mine;
    const at = Math.abs(Math.floor(Number(index) || 0)) % free.length;
    return free[at];
  }
  return nextCountry(mine);
}

/**
 * The founding owners of a map, as they were before any conquest (S358).
 *
 * The nation of a yard belongs to the PLACE (S354), so "which country does this shop sell" has to be
 * answered from the map as it was DRAWN, not from who holds her now. The live `owners` record is
 * rewritten by `conquerYard` and `loseYard`, so it cannot answer that by itself.
 *
 * The map therefore carries her own founding record (`yards.founding`), written once when the map is
 * born. A save written before this rule has none, and for those the answer is reconstructed from the
 * record's own shape — which is exact only while nobody has taken anything, and that is the honest
 * best effort for an old save.
 */
export function foundingOwnersOf(yards, { neutralYards = null } = {}) {
  const live = yards?.owners && typeof yards.owners === "object" ? yards.owners : {};
  const recorded = yards?.founding;
  if (recorded && typeof recorded === "object") {
    // The map remembers what it was. Ids that only exist in the live record (a yard added later)
    // fall back to their current owner, so the answer is always total.
    const founding = {};
    for (const id of Object.keys(live)) founding[id] = recorded[id] ?? live[id];
    return founding;
  }
  const order = Object.keys(live);
  if (order.length === 0) return {};
  // No founding record: an old save. The map's shape is one player port first, the neutral block
  // after her, then the enemy's. `neutralYards` overrides the guess when the caller knows the plan.
  //
  // S282's lesson, applied here: `Number(null)` and `Number("")` are 0, not NaN, so a missing plan
  // read as "no neutral ports at all" and turned every neutral yard into the enemy's. A number has
  // to BE a number to win over the map's own shape.
  const declared = neutralYards === null || neutralYards === undefined || neutralYards === ""
    ? null
    : Number(neutralYards);
  const neutralCount = Number.isFinite(declared)
    ? Math.max(0, Math.floor(declared))
    : order.filter((id) => live[id] === OWNER.neutral).length;
  const founding = {};
  order.forEach((id, index) => {
    if (index === 0) founding[id] = OWNER.player;
    else if (index <= neutralCount) founding[id] = OWNER.neutral;
    else founding[id] = OWNER.enemy;
  });
  return founding;
}

/**
 * The nation of every yard on a map, keyed by yard id.
 *
 * `owners` are the FOUNDING owners (see `foundingOwnersOf`), and `yardIds` is the map's order, which
 * is what makes the answer deterministic: the same map and the same player country always hand the
 * same nation to the same yard.
 */
export function yardNations(owners, yardIds, countryId) {
  const mine = normaliseCountry(countryId);
  const order = Array.isArray(yardIds) ? yardIds.filter((id) => typeof id === "string") : [];
  const ownersOf = owners && typeof owners === "object" ? owners : {};
  const seen = { [OWNER.neutral]: 0 };
  const nations = {};
  for (const yardId of order) {
    const owner = ownersOf[yardId];
    if (owner === undefined || owner === null) continue;
    const index = owner === OWNER.neutral ? seen[OWNER.neutral]++ : 0;
    nations[yardId] = nationForOwner(mine, owner, index);
  }
  return nations;
}

/**
 * The nation of ONE yard, as the screens need it.
 *
 * This is the question the shipyard asks: "which catalogue do I show in THIS yard?". `founding` is
 * the map as it was drawn, so a yard the player took still answers the country it sold before.
 *
 * A save without a map (the shipped mode) has exactly one yard and it is hers, so the fallback is
 * the player's own country.
 */
export function nationOfYard(founding, yardId, countryId) {
  const foundingOf = founding && typeof founding === "object" ? founding : null;
  if (!foundingOf || yardId === null || yardId === undefined) return normaliseCountry(countryId);
  const order = Object.keys(foundingOf);
  const nations = yardNations(foundingOf, order, countryId);
  return nations[yardId] ?? normaliseCountry(countryId);
}
