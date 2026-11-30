/**
 * S233: a warning when a shipyard of the player's is being fired at.
 *
 * The player's request (verbatim): "cuando nos esten atacando un astillero, necesitamos un
 * mensaje que nos avise".
 *
 * The player's decision (verbatim, settled): the warning fires when an enemy is ACTUALLY FIRING
 * at one of her yards — doing damage — and not merely when a sail is near or in range. It fires
 * once per siege, not every frame and not every volley, and the message names the yard. A siege
 * that stops and later resumes may warn again. It never fires for a yard the enemy already holds,
 * and never for an enemy yard the player is the one attacking.
 *
 * Everything is pinned through the public functions the sea screen calls, with plain objects: no
 * DOM and no storage, so the screen cannot drift away from the rule.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { siegeWarning, yardUnderAttack } from "../src/model/yard-siege.js";
import { createFortCombatant, damageFort, occupyFort } from "../src/model/fort.js";
import { createYards, conquerYard, OWNER } from "../src/model/yards.js";

const HOME = "puerto-casa";
const AWAY = "ensenada-abierta";

/** A map where the player owns her home port and has taken a second yard. */
const map = () => conquerYard(createYards(3), AWAY);

/** A yard of the player's, fighting and sound. */
const soundFort = () => createFortCombatant();

/** The same yard after the enemy broke her garrison and walked in. */
function heldFort() {
  const fort = createFortCombatant();
  damageFort(fort, { hull: 0, rigging: 0, crew: 100_000 });
  occupyFort(fort);
  return fort;
}

/* ---------------------------------------------------------------- the predicate */

test("S233: a player yard under enemy fire is under attack", () => {
  assert.equal(
    yardUnderAttack({ yards: map(), yardId: HOME, fort: soundFort(), firing: true }),
    true,
  );
});

test("S233: a yard nobody is firing at is not under attack", () => {
  // The whole point of the decision: a sail nearby is not an attack.
  assert.equal(
    yardUnderAttack({ yards: map(), yardId: HOME, fort: soundFort(), firing: false }),
    false,
  );
});

test("S233: a yard the enemy holds is never under attack", () => {
  // She is already theirs: the siege of her is over, and `yardLost` already said so.
  assert.equal(
    yardUnderAttack({ yards: map(), yardId: HOME, fort: heldFort(), firing: true }),
    false,
  );
});

test("S233: an enemy yard is never the player's yard under attack", () => {
  // The player firing at a yard of the enemy's is the same damage path, seen from the other side.
  assert.equal(
    yardUnderAttack({ yards: createYards(3), yardId: AWAY, fort: soundFort(), firing: true }),
    false,
  );
});

test("S233: a yard that is not on the map, or with no fort, is never under attack", () => {
  for (const ctx of [
    { yards: map(), yardId: "no-existe", fort: soundFort(), firing: true },
    { yards: map(), yardId: HOME, fort: null, firing: true },
    {},
  ]) {
    assert.equal(yardUnderAttack(ctx), false, JSON.stringify(ctx));
  }
});

test("S233: the shipped mode, which has no map, still warns for her own port", () => {
  // A save written before the map existed has one yard, her own port, and the fort the sea fights
  // for IS that yard. Reading a missing map as "nobody's yard" would silence the warning in the
  // game the player is actually playing.
  assert.equal(
    yardUnderAttack({ yards: null, yardId: HOME, fort: soundFort(), firing: true }),
    true,
  );
});

/* ---------------------------------------------------------------- once per siege */

/** An enemy squadron in the fight, aiming at the yard, whose shot just landed. */
const underFire = (yardId = HOME, fort = soundFort()) => ({
  yards: map(),
  yardId,
  fort,
  siege: true,
  firing: true,
});

/** The same squadron, between two broadsides: still assaulting, no shot landing this frame. */
const betweenVolleys = (yardId = HOME, fort = soundFort()) => ({ ...underFire(yardId, fort), firing: false });

/** Nothing assaulting her at all: the siege is over. */
const quiet = (yardId = HOME, fort = soundFort()) => ({ ...underFire(yardId, fort), siege: false, firing: false });

test("S233: the first shot of a siege warns, and names the yard", () => {
  const first = siegeWarning(null, underFire());
  assert.equal(first.yardId, HOME, "the warning has to name the yard being attacked");
  assert.equal(first.warned, HOME, "the siege is now announced");
});

test("S233: a repeated frame of the same siege does not announce again", () => {
  let warned = siegeWarning(null, underFire()).warned;
  for (let frame = 0; frame < 50; frame += 1) {
    const next = siegeWarning(warned, underFire());
    assert.equal(next.yardId, null, `frame ${frame} announced a siege already announced`);
    warned = next.warned;
  }
  assert.equal(warned, HOME, "the siege is still the one announced");
});

test("S233: the reload between two volleys does not re-announce the siege", () => {
  // A yard's guns reload for minutes of game time: only counting frames where a shot lands would
  // announce the same siege again at every broadside.
  let warned = siegeWarning(null, underFire()).warned;
  for (let frame = 0; frame < 40; frame += 1) {
    const next = siegeWarning(warned, betweenVolleys());
    assert.equal(next.yardId, null, `frame ${frame} re-announced the siege during the reload`);
    assert.equal(next.warned, HOME, "the siege is still announced");
    warned = next.warned;
  }
});

test("S233: a siege that stops and later resumes warns again", () => {
  let warned = siegeWarning(null, underFire()).warned;
  // The squadron gives up and the assault ends: the siege is over.
  const stopped = siegeWarning(warned, quiet());
  assert.equal(stopped.yardId, null);
  assert.equal(stopped.warned, null, "a siege that ended is no longer announced");
  warned = stopped.warned;
  // A new squadron comes back for her and fires: that is a new siege.
  const resumed = siegeWarning(warned, underFire());
  assert.equal(resumed.yardId, HOME);
  assert.equal(resumed.warned, HOME);
});

test("S233: a siege whose shots all miss announces nothing", () => {
  // Nothing is landing, so nothing is being attacked: the latch stays open until a shot does.
  const missed = siegeWarning(null, betweenVolleys());
  assert.equal(missed.yardId, null);
  assert.equal(missed.warned, null);
});

test("S233: the yard changing hands resets the announcement", () => {
  let warned = siegeWarning(null, underFire()).warned;
  const held = heldFort();
  const taken = siegeWarning(warned, { ...underFire(), fort: held });
  assert.equal(taken.yardId, null, "a yard already the enemy's is not under attack");
  assert.equal(taken.warned, null, "and the next siege of her has to be announced");
  warned = taken.warned;
  // She is retaken and a squadron comes for her again: a new siege, a new warning.
  const again = siegeWarning(warned, underFire());
  assert.equal(again.yardId, HOME);
});

test("S233: a different yard under fire is its own siege", () => {
  // Two yards, one warned: the other one still has to be announced, by name.
  const warned = siegeWarning(null, underFire(HOME)).warned;
  const other = siegeWarning(warned, underFire(AWAY));
  assert.equal(other.yardId, AWAY);
  assert.equal(other.warned, AWAY);
});

test("S233: a broken or unreadable announced state is no announcement", () => {
  for (const broken of [undefined, "", 0, {}, [], true]) {
    const next = siegeWarning(broken, underFire());
    assert.equal(next.yardId, HOME, `«${JSON.stringify(broken)}» must not swallow the warning`);
    assert.equal(next.warned, HOME);
  }
});

test("S233: the map record is never written by the rule", () => {
  const yards = map();
  const before = JSON.stringify(yards);
  yardUnderAttack({ yards, yardId: HOME, fort: soundFort(), firing: true });
  siegeWarning(null, { ...underFire(), yards });
  assert.equal(JSON.stringify(yards), before);
  assert.equal(yards.owners[HOME], OWNER.player);
});
