/**
 * S216: the map's shipyards, each with an owner and a garrison.
 *
 * The conquest mode needs a fort per shipyard, and the game only had one (`state.fortCombat`).
 * These tests pin the record that replaces it: who owns each yard, which fort defends it, what
 * conquering one does, and what taking it back does.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  OWNER,
  conquerYard,
  createYards,
  enemyYards,
  fallenYard,
  fortOf,
  loseYard,
  mapProgress,
  mapWon,
  ownerOf,
  playerFortOf,
  playerYards,
  withFort,
  yardIsNeutral,
  yardDefendsItself,
  yardEnterable,
  yardIsUsable,
  yardPortClosed,
  yardAttackable,
  yardsOfMap,
} from "../src/model/yards.js";
import { createFortCombatant, damageFort, fortAttackable, fortHeldByEnemy, occupyFort } from "../src/model/fort.js";
import { shipyardById } from "../src/data/naval-data.js";
import { yardDisplayName } from "../src/model/shipyard-names.js";

const HOME = "puerto-casa";
const AWAY = "ensenada-abierta";

test("S214-B: a fresh map is one yard of the player's and the rest the enemy's", () => {
  const map = createYards(3);
  assert.deepEqual(playerYards(map), [HOME]);
  assert.equal(enemyYards(map).length, 2);
  assert.equal(ownerOf(map, HOME), OWNER.player);
  assert.equal(ownerOf(map, AWAY), OWNER.enemy);
});

test("S214-C: the map holds the number of yards it is asked for", () => {
  assert.equal(yardsOfMap(3).length, 3);
  assert.equal(yardsOfMap(2).length, 2);
  assert.ok(yardsOfMap(99).length > 0, "asking for more than the catalogue gives the catalogue");
});

test("S216: a yard the enemy holds has a fort, and the player's own does not", () => {
  const map = createYards(3);
  assert.ok(fortOf(map, AWAY), "there is a garrison to break there");
  assert.equal(fortOf(map, HOME), null, "her own port has nobody to fight");
  assert.equal(fortOf(map, "no-existe"), null, "a yard that is not on the map has no fort");
});

test("S216: asking for a fort twice never heals the one that is hurt", () => {
  const map = createYards(3);
  const fort = fortOf(map, AWAY);
  fort.condition.hull = 20;
  const withIt = withFort(map, AWAY, fort);
  const again = fortOf(withIt, AWAY);
  assert.equal(again.condition.hull, 20, "a damaged garrison stays damaged");
});

test("S215-A: conquering a yard makes it the player's", () => {
  const map = createYards(3);
  const withFort_ = withFort(map, AWAY, fortOf(map, AWAY));
  const taken = conquerYard(withFort_, AWAY);
  assert.equal(ownerOf(taken, AWAY), OWNER.player);
  assert.equal(yardIsUsable(taken, AWAY), true);
  assert.equal(yardIsUsable(map, AWAY), false, "before taking it, it is not a port she can use");
});

test("S227: the yard is taken BROKEN, and putting it right is the player's bill", () => {
  // The player's decision (verbatim): "cuando se rinde, y entramos, nosotros tenemos que
  // repararlo y comprar cañones". The fort she battered survives as hers, with the damage the
  // fight left: dropping the record handed her a port as good as new.
  const map = createYards(3);
  const battered = fortOf(map, AWAY);
  battered.condition.hull = 30;
  battered.condition.crew = 15;
  const taken = conquerYard(withFort(map, AWAY, battered), AWAY);
  const kept = playerFortOf(taken, AWAY);
  assert.ok(kept, "the fort is still there, and now it is hers");
  assert.equal(kept.condition.hull, 30, "with the hull the fight left her");
  assert.equal(kept.condition.crew, 15, "and the men");
  assert.equal(kept.status, "fighting", "it is not a garrison to fight any more");
  assert.equal(kept.occupation, undefined, "and there are no occupiers");
  // Her starting port has no fort: there was nothing to batter.
  assert.equal(playerFortOf(taken, HOME), null);
});

test("S215-C: the enemy can take a yard back, and then it is defended again", () => {
  const map = conquerYard(withFort(createYards(3), AWAY, fortOf(createYards(3), AWAY)), AWAY);
  assert.equal(ownerOf(map, AWAY), OWNER.player);
  const retaken = loseYard(map, AWAY);
  assert.equal(ownerOf(retaken, AWAY), OWNER.enemy);
  const fort = fortOf(retaken, AWAY);
  assert.ok(fort, "a retaken port is defended again");
  assert.equal(fort.condition.hull, 100, "and from a whole garrison, not the ruin it was left in");
});

test("S255: the map is won when no enemy holds a yard, neutrals included", () => {
  let map = createYards(3);
  assert.equal(mapWon(map), false);
  for (const yardId of enemyYards(map)) map = conquerYard(map, yardId);
  assert.equal(mapWon(map), true);
  assert.deepEqual(mapProgress(map), { done: 3, target: 3 });
  // And losing one takes the victory away again.
  assert.equal(mapWon(loseYard(map, AWAY)), false);
});

test("S216: a fort that falls names the yard it defended", () => {
  let map = createYards(3);
  const fort = fortOf(map, AWAY);
  assert.equal(fallenYard(map), null, "a garrison still fighting names nobody");
  fort.status = "surrendered";
  occupyFort(fort);
  map = withFort(map, AWAY, fort);
  assert.equal(fallenYard(map), AWAY, "the yard whose garrison struck is the one that changes hands");
});

test("S216: broken input never throws and answers a safe default", () => {
  for (const bad of [null, undefined, {}, { owners: null }]) {
    assert.equal(ownerOf(bad, HOME), null);
    assert.deepEqual(playerYards(bad), []);
    assert.equal(mapWon(bad), false);
    assert.equal(fallenYard(bad), null);
  }
});

test("S216: a fort built for a yard is a real combatant", () => {
  const fort = createFortCombatant({ victories: 0 });
  assert.equal(fort.static, true);
  assert.ok(fort.condition.hull > 0);
});

/* ---------------------------------- S221: a neutral yard is a port that would rather not fight */

test("S225-A: by default the map is one yard of the player's and the rest enemies", () => {
  // The player's decision (verbatim): "por defecto solo esta el astillero mio y los demas son
  // enemigos". The neutral kind still exists in the model, but the default map does not sow one.
  const map = createYards(3);
  const owners = Object.values(map.owners);
  assert.equal(owners.filter((o) => o === "player").length, 1);
  assert.equal(owners.filter((o) => o === "enemy").length, 2, "everything that is not hers is the enemy's");
  assert.equal(owners.filter((o) => o === "neutral").length, 0);
});

test("S221: a map CAN still hold a neutral yard, when a caller asks for one", () => {
  // The kind is kept on purpose: a future mode may want a port that would rather trade.
  const map = createYards(3, { neutralEvery: 2 });
  const owners = Object.values(map.owners);
  assert.equal(owners.filter((o) => o === "neutral").length, 1);
});

test("S221: the smallest map is still the player's port and one enemy", () => {
  const owners = Object.values(createYards(2).owners);
  assert.equal(owners.filter((o) => o === "player").length, 1);
  assert.equal(owners.filter((o) => o === "enemy").length, 1);
});

test("S221: a neutral garrison is thinner than an enemy one", () => {
  const map = createYards(3, { neutralEvery: 2 });
  const enemy = fortOf(map, "ensenada-abierta");
  const neutral = fortOf(map, "cala-del-abismo");
  assert.ok(enemy && neutral, "both kinds have a garrison to break");
  assert.ok(
    neutral.hullToughness < enemy.hullToughness,
    `a neutral must cost less to take, ${neutral.hullToughness} vs ${enemy.hullToughness}`,
  );
});

test("S221: a neutral yard can be taken like any other", () => {
  const map = createYards(3, { neutralEvery: 2 });
  assert.equal(yardIsNeutral(map, "cala-del-abismo"), true);
  const taken = conquerYard(map, "cala-del-abismo");
  assert.equal(ownerOf(taken, "cala-del-abismo"), "player");
  assert.equal(yardIsNeutral(taken, "cala-del-abismo"), false, "and it is nobody's neutral afterwards");
});

test("S255: a neutral yard is no objective, so the map is won without her", () => {
  // S221 used to pin the opposite ("a neutral yard is not the player's, so the map is not won").
  // The player settled it (verbatim): "Sólo los enemigos" — a neutral port is a market, and a
  // neutral is never hers (S255), so demanding it would have made the map unwinnable.
  let map = createYards(3, { neutralEvery: 2 });
  assert.equal(mapWon(map), false);
  // Take the enemy one only: the neutral one still stands, and the map is hers.
  map = conquerYard(map, "ensenada-abierta");
  assert.equal(mapWon(map), true, "no enemy holds a yard, so the map is won with the neutral standing");
  assert.deepEqual(mapProgress(map), { done: 2, target: 2 }, "and the neutral is not in the count");
  // An enemy yard still standing takes the victory away, which is the half that matters.
  assert.equal(mapWon(createYards(3, { neutralEvery: 2 })), false);
});

/* ------------------------------------- S226: an enemy yard can be fought, and that is the door */

test("S226: an original enemy yard is a target, and a yard of the player's is not", () => {
  const map = createYards(3);
  const enemy = fortOf(map, "ensenada-abierta");
  assert.ok(enemy, "an enemy yard has a garrison");
  assert.equal(fortAttackable(enemy), true, "so she can be fought");
  // Her own port has no fort at all: there is nothing to shoot at.
  assert.equal(fortOf(map, "puerto-casa"), null);
});

test("S226: a yard the enemy took from the player is still a target", () => {
  // The case S93 was written for: her own yard, occupied. It must keep working.
  const fort = createFortCombatant({ victories: 0 });
  fort.status = "surrendered";
  occupyFort(fort);
  assert.equal(fortHeldByEnemy(fort), true);
  assert.equal(fortAttackable(fort), true, "the occupiers are there to be broken");
});

test("S226: a sunk yard, or one already ours, is not a target", () => {
  const sunk = createFortCombatant({ victories: 0 });
  sunk.status = "sunk";
  assert.equal(fortAttackable(sunk), false);
  const broken = createFortCombatant({ victories: 0 });
  broken.condition.hull = 0;
  broken.condition.crew = 0;
  assert.equal(fortAttackable(broken), false, "a garrison with no men and no hull is already beaten");
});

test("S226: fighting an enemy yard to its knees takes it", () => {
  // The player's rule: "si gano o se rinden puedo entrar en el astillero". Beating the garrison
  // is what opens the door, and it is the same rule that conquers a yard.
  let map = createYards(3);
  const fort = fortOf(map, "ensenada-abierta");
  let guard = 0;
  while (fortAttackable(fort) && guard < 500) {
    damageFort(fort, { hull: 40, crew: 40 });
    guard += 1;
  }
  assert.ok(guard < 500, "the garrison must break in a finite number of hits");
  map = conquerYard(map, "ensenada-abierta");
  assert.equal(ownerOf(map, "ensenada-abierta"), OWNER.player, "the yard is hers now");
  assert.equal(fortOf(map, "ensenada-abierta"), null, "and there is nobody left to fight");
});

/* ------------------------------------- S230-B: the port is shut while the yard is the enemy's */

test("S230-B: a yard whose fort is in enemy hands has a shut port", () => {
  // The player reported (verbatim): "si el astillero es del enemigo, no deberia poder entrar en
  // el hasta haberlo recuperado". The map's owner cannot answer it: an assault changes the fort
  // before anything records the new owner, so the fort is what closes the door.
  const map = createYards(3);
  const fort = fortOf(map, "ensenada-abierta");
  assert.equal(yardPortClosed(withFort(map, "ensenada-abierta", fort), "ensenada-abierta"), false, "a garrison still fighting is a port that still works — for her");

  // She strikes: now the port is nobody's but the occupiers'.
  damageFort(fort, { hull: 0, rigging: 0, crew: 100_000 });
  const held = withFort(map, "ensenada-abierta", fort);
  assert.equal(yardPortClosed(held, "ensenada-abierta"), true, "a yard that struck is shut");
});

test("S230-B: the owner of the map does not open a port whose garrison broke", () => {
  // The exact desfase the player hit: the map still says the yard is hers, the fort says it fell.
  const map = createYards(3);
  const fort = fortOf(map, "ensenada-abierta");
  damageFort(fort, { hull: 0, rigging: 0, crew: 100_000 });
  const desfasado = { ...withFort(map, "ensenada-abierta", fort), owners: { ...map.owners, "ensenada-abierta": OWNER.player } };
  assert.equal(ownerOf(desfasado, "ensenada-abierta"), OWNER.player, "the map is out of date");
  assert.equal(yardPortClosed(desfasado, "ensenada-abierta"), true, "and the port is still shut");
});

test("S230-B: a yard with no fort record is open, and so is a missing record", () => {
  // The player's home port has no garrison: there is nothing to close.
  const map = createYards(3);
  assert.equal(yardPortClosed(map, "puerto-casa"), false);
  assert.equal(yardPortClosed(null, "puerto-casa"), false, "a save with no map is the shipped mode");
  assert.equal(yardPortClosed(map, "no-existe"), false);
});

/* ------------------- S241: a yard that is not the player's is not a door, whatever her garrison */

test("S241: an enemy yard whose garrison is still fighting cannot be entered", () => {
  // The player reported (verbatim): "puedo entrar en el astillero aunque todavia no se haya
  // rendido, no deberia poder entrar hasta que el astillero se rinda". S226 and S230-B each asked
  // half the question: S226 asked the map, S230-B asked the fort. An enemy yard never fought is
  // the enemy's AND still `fighting`, so it passed both halves on its own and the two doors that
  // read only the fort — the arrival at sea and the entry hash of the shipyard screen — opened.
  const map = createYards(3);
  const untouched = withFort(map, AWAY, fortOf(map, AWAY));
  assert.equal(ownerOf(untouched, AWAY), OWNER.enemy, "the yard is the enemy's");
  assert.equal(yardPortClosed(untouched, AWAY), false, "and her garrison has not struck yet");
  assert.equal(yardEnterable(untouched, AWAY), false, "so it is not a door");
});

test("S241: an enemy yard whose garrison struck is still not a door until it is taken", () => {
  // The other half: a fort that struck is closed by S230-B, and the yard is still the enemy's
  // until the assault hands it over. Neither half alone is the rule.
  const map = createYards(3);
  const fort = fortOf(map, AWAY);
  damageFort(fort, { hull: 0, rigging: 0, crew: 100_000 });
  const struck = withFort(map, AWAY, fort);
  assert.equal(yardPortClosed(struck, AWAY), true);
  assert.equal(yardEnterable(struck, AWAY), false, "a struck yard in enemy hands is not a port");
});

test("S241: taking the yard makes it a door, and her own port always was one", () => {
  let map = createYards(3);
  const fort = fortOf(map, AWAY);
  damageFort(fort, { hull: 0, rigging: 0, crew: 100_000 });
  map = withFort(map, AWAY, fort);
  assert.equal(yardEnterable(conquerYard(map, AWAY), AWAY), true, "the yard she took is hers to use");
  assert.equal(yardEnterable(map, HOME), true, "her own port needs no garrison to open");
});

test("S241: a save with no map is the shipped mode, and every yard opens", () => {
  // The conquest mode is the only one with owners (S225). Reading a missing map as "not mine"
  // would shut every port of the shipped game.
  assert.equal(yardEnterable(null, HOME), true);
  assert.equal(yardEnterable(undefined, AWAY), true);
  assert.equal(yardEnterable(createYards(3), "no-existe"), true, "a yard that is not on the map is not a foreign one");
});

test("S230-B: taking the yard back opens the port again", () => {
  let map = createYards(3);
  const fort = fortOf(map, "ensenada-abierta");
  damageFort(fort, { hull: 0, rigging: 0, crew: 100_000 });
  map = withFort(map, "ensenada-abierta", fort);
  assert.equal(yardPortClosed(map, "ensenada-abierta"), true);
  // What the screen does when the occupiers break (S230-C): the yard changes hands for good.
  map = conquerYard(map, "ensenada-abierta");
  assert.equal(ownerOf(map, "ensenada-abierta"), OWNER.player);
  assert.equal(yardPortClosed(map, "ensenada-abierta"), false, "her port works for her again");
});

/* ------------------------------- S231: a yard of the player's is never a target of her own guns */

test("S231: a yard the player owns is not attackable, even though her fort still stands", () => {
  // The player reported (verbatim): "tengo un astillero que puedo entrar, en el seleccionador
  // aparece como mio, pero en el mar, en el panel de combate aparece como enemigo, y mis naves
  // le atacan". A conquered yard keeps her fort (S227), and that fort is `fighting` with a hull —
  // which is exactly what `fortAttackable` answers true for (S226). The fort alone cannot say
  // whose yard it is; the map can.
  let map = createYards(3);
  const fort = fortOf(map, "ensenada-abierta");
  // Take her: the fight leaves her fort standing and hers to repair.
  damageFort(fort, { hull: 0, rigging: 0, crew: 100_000 });
  map = conquerYard(withFort(map, "ensenada-abierta", fort), "ensenada-abierta");
  assert.equal(ownerOf(map, "ensenada-abierta"), OWNER.player, "the fixture yard has to be hers");
  const hers = fortOf(map, "ensenada-abierta");
  assert.ok(hers, "a conquered yard keeps her fort (S227)");
  assert.equal(hers.status, "fighting", "and it stands, which is what made her look like a target");
  assert.equal(fortAttackable(hers), true, "the bare fort rule still says she can be fought…");
  assert.equal(
    yardAttackable(map, "ensenada-abierta", hers),
    false,
    "…and the map says she is hers, so nobody shoots at her",
  );
});

test("S255: an enemy yard is a target, and a neutral one is not", () => {
  const map = createYards(3, { neutralEvery: 2 });
  const enemy = fortOf(map, "ensenada-abierta");
  assert.equal(yardAttackable(map, "ensenada-abierta", enemy), true);
  const neutral = fortOf(map, "cala-del-abismo");
  assert.equal(yardAttackable(map, "cala-del-abismo", neutral), false, "a neutral yard is a market, not a target");
});

test("S231: the player's own home port is never a target", () => {
  const map = createYards(3);
  // Her port has no garrison at all, so there is nothing to shoot at.
  assert.equal(yardAttackable(map, "puerto-casa", fortOf(map, "puerto-casa")), false);
  // And with a fort record (a save that carries one), the map still says it is hers.
  const home = createFortCombatant();
  assert.equal(fortAttackable(home), true, "a fresh fort is `fighting` with a hull");
  assert.equal(yardAttackable(withFort(map, "puerto-casa", home), "puerto-casa", home), false);
});

test("S231: without a map there is only the home port, and she is a target only once she falls", () => {
  // The shipped mode: one fort, no map. Her yard is hers until the enemy takes it (S74/S93).
  const home = createFortCombatant();
  assert.equal(yardAttackable(null, "puerto-casa", home), false, "her own yard is not a target");
  const taken = createFortCombatant();
  damageFort(taken, { hull: 0, rigging: 0, crew: 100_000 });
  occupyFort(taken);
  assert.equal(yardAttackable(null, "puerto-casa", taken), true, "a yard that fell has occupiers to break");
  const sunk = createFortCombatant();
  damageFort(sunk, { hull: 100_000, rigging: 0, crew: 0 });
  assert.equal(yardAttackable(null, "puerto-casa", sunk), true, "and a ruined one is still the enemy's");
});

test("S231: a yard whose fort is missing is not a target", () => {
  assert.equal(yardAttackable(createYards(3), "ensenada-abierta", null), false);
  assert.equal(yardAttackable(null, "puerto-casa", null), false);
});

/* ------------------------------- S245: a yard's name is her nameKey, not a `name` field */

test("S245: a yard ships with a nameKey and no name, so reading `.name` reads nothing", () => {
  // Every banner that named a shipyard printed "el " and stopped: `shipyardById(id)?.name` read a
  // field the catalogue never had. The name rule already existed (`yardDisplayName`: the player's,
  // else the shipped key translated), and this pins the shape the bug depended on.
  const yard = shipyardById("ensenada-abierta");
  assert.ok(yard, "the fixture yard must exist");
  assert.equal(yard.name, undefined, "a yard has no `name` field");
  assert.equal(typeof yard.nameKey, "string", "she carries a nameKey instead");
  // The rule answers a real name, and the player's own name wins over the shipped one.
  const shipped = yardDisplayName(yard, {}, (key) => (key === yard.nameKey ? "Ensenada abierta" : key));
  assert.equal(shipped, "Ensenada abierta");
  const renamed = yardDisplayName(yard, { "ensenada-abierta": "Cala del hurto" }, (key) => key);
  assert.equal(renamed, "Cala del hurto", "the player's name wins");
});

/* ------------------------- S246: a yard of the player's does not shoot her own ships */

test("S246: a yard the player owns is not a battery against her own hulls", () => {
  // The player reported (verbatim): "he podido entrar en el, he reforzado el astillero, pero
  // cuando he salido me ha vuelto a disparar". `defendAgainstTheSquadrons` fired at every allied
  // hull in range without asking whose the yard was, so a port the player had just taken shot her
  // as she left it. A yard's guns are her defence, and her defence has a side.
  const map = createYards(3);
  const mine = withFort(map, AWAY, fortOf(map, AWAY));
  const taken = conquerYard(mine, AWAY);
  assert.equal(ownerOf(taken, AWAY), OWNER.player);
  assert.equal(yardDefendsItself(taken, AWAY), false, "her own port must not fire at her");
  // Before taking her, her guns are the enemy's and they answer.
  assert.equal(yardDefendsItself(mine, AWAY), true, "a yard somebody else holds fires");
  // And with no map at all — the shipped mode — the one fort is the PLAYER's own port, so it does
  // not fire at her either. The player reported it (verbatim): "ahora mis propios astilleros me
  // disparan", in "batalla por nivel", where the sea carries no map record at all.
  assert.equal(yardDefendsItself(null, null), false, "the shipped mode's one fort is her own port");
});

test("S246: taking a yard leaves the fort fighting and hers, which is what the flag reads", () => {
  // The second half of the report: "la bandera no habia cambiado". The flag is drawn from
  // `state.yards.owners`, so a yard whose fort changed hands but whose map did not reads as
  // somebody else's. `conquerYard` is the only writer of that map, and it must leave the fort
  // fighting — a struck fort in the player's hands is a shut port (S230-B).
  const map = createYards(3);
  const fort = fortOf(map, AWAY);
  damageFort(fort, { hull: 0, rigging: 0, crew: 100_000 });
  const struck = withFort(map, AWAY, fort);
  assert.equal(ownerOf(struck, AWAY), OWNER.enemy, "before taking her, she is theirs");
  const taken = conquerYard(struck, AWAY);
  assert.equal(ownerOf(taken, AWAY), OWNER.player, "taking her changes the map the flag reads");
  assert.equal(fortOf(taken, AWAY)?.status, "fighting", "and leaves her fighting, not struck");
  assert.equal(yardEnterable(taken, AWAY), true, "so her own port opens");
});

/* ------------------------- a neutral port is a market, not a battery against the captain */

test("a neutral port does not fire on the captain who was let in and is leaving", () => {
  // The player reported (verbatim): "al pasar por un astillero neutral color azul, he podido entrar,
  // pero al salir he sido atacado". `yardDefendsItself` answered "not the player's", which includes
  // the neutral: her guns fired at every hull the captain brought out of the quay.
  const map = createYards(3, { neutralYards: 1 });
  const neutral = Object.keys(map.owners).find((yardId) => map.owners[yardId] === OWNER.neutral);
  assert.ok(neutral, "the fixture needs a neutral yard");
  assert.equal(yardDefendsItself(map, neutral), false, "a neutral port trades; it does not shoot the captain");
});

/* --------- S255: a neutral port is a market, so nobody's guns point at it — either way round */

test("S255: nobody shoots a neutral port, and a neutral port shoots nobody", () => {
  // The player reported (verbatim): "cuando me acerco a un astillero neutral todo funciona segun lo
  // previsto excepto que al salir, visualmente parece que hay una batalla entre el astillero y el
  // barco, aunque las barras de daño no varian". The two rules had drifted apart: `yardDefendsItself`
  // already spared her guns (S246) while `yardAttackable` still answered true, so the captain's own
  // squadron battered a port that could not answer — measured at 100 % → 27 % rigging in 12 s. A port
  // that does not shoot has nothing to shoot at, and the player settled it (verbatim): "Nunca: es un
  // mercado, no un blanco".
  const map = createYards(3, { neutralYards: 1 });
  const neutral = Object.keys(map.owners).find((yardId) => map.owners[yardId] === OWNER.neutral);
  assert.ok(neutral, "the fixture needs a neutral yard");
  const fort = fortOf(map, neutral);
  assert.equal(yardDefendsItself(map, neutral), false, "her guns stay quiet");
  assert.equal(yardAttackable(map, neutral, fort), false, "and her walls are not a target either");
  // The enemy yard next door is still both, which is the half that must not regress.
  const enemy = Object.keys(map.owners).find((yardId) => map.owners[yardId] === OWNER.enemy);
  assert.equal(yardDefendsItself(map, enemy), true, "an enemy yard still fires");
  assert.equal(yardAttackable(map, enemy, fortOf(map, enemy)), true, "and is still fought for");
});

test("S255: a sea with no map is the shipped mode, and its one fort is the player's own port", () => {
  // The player reported (verbatim): "ahora mis propios astilleros me disparan", in "batalla por
  // nivel" — a sea that carries no map record at all. `yardDefendsItself` answered true there, so
  // her own harbour was a battery against her own hulls. Measured: hull 74 % → 0 % at 330 m with
  // the duel panel hidden, because she has no hostile row to explain the damage.
  assert.equal(yardDefendsItself(null, null), false, "her own port does not fire at her");
  assert.equal(yardDefendsItself(undefined, "puerto-casa"), false, "a missing map is the same sea");
  assert.equal(yardDefendsItself({}, "puerto-casa"), false, "and so is a map with no owners");
});
