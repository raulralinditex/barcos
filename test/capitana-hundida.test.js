/**
 * S360: losing one captain is not losing the game while another one floats.
 *
 * The player reported it (verbatim): "si me matan una capitana y su flota en el mar me sale el
 * mensaje de capitana hundida volver al astillero, y se me resetea el juego, si tengo otra capitana
 * el juego no se ha perdido, simplemente me tiene que salir un mensaje de capitana hundida, me puede
 * dar la opcion de volver al astillero, pero no resetear el juego".
 *
 * Two rules, both about the SAME question — what is left to sail — asked of the wrong list:
 *
 *   1. `squadronStatus` must answer over the whole sea, not only the squadron under the helm. A sea
 *      with another captain afloat is still a game.
 *   2. A lost voyage erases the hulls that were LOST, not the fleet. A captain who went down takes
 *      her squadron with her; the other commands are not hers to lose.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { squadronStatus } from "../src/model/squadron.js";
import { handOverCommand } from "../src/model/sea-combat.js";
import { purseAfterLoss, withoutLostHulls } from "../src/model/loss.js";
import { enterYard } from "../src/model/fleet.js";


const hull = (id, status) => ({ id, name: id, combat: { status } });

test("S360: one captain lost is not the voyage lost while another one floats", () => {
  // The squadron under the helm went down; another command is still on the water.
  const line = [hull("cap1", "sunk"), hull("e1", "sunk"), hull("cap2", "fighting")];
  assert.deepEqual(squadronStatus(line), { over: false, reason: null }, "a sea with a captain afloat is still a game");
});

test("S360: the voyage is over only when nothing is left to sail", () => {
  assert.deepEqual(squadronStatus([hull("cap1", "sunk"), hull("e1", "sunk")]), { over: true, reason: "sunk" });
  assert.deepEqual(squadronStatus([hull("cap1", "surrendered")]), { over: true, reason: "surrendered" });
  // And an empty line is NOT over: a watched sea has no squadron of the player's (S207-F).
  assert.deepEqual(squadronStatus([]), { over: false, reason: null });
});

test("S360: a lost captain hands the helm to the one still afloat", () => {
  // The sea calls this with the line of the squadron under the helm and the captains afloat.
  const answer = handOverCommand({
    line: [hull("cap1", "sunk")],
    fleet: { ships: [{ id: "cap1" }, { id: "cap2" }] },
    captainId: "cap1",
    afloat: [{ id: "cap2" }],
  });
  assert.equal(answer.handed, true, "the helm must move to the captain who is still afloat");
  assert.equal(answer.reason, "switched-squadron");
  assert.equal(answer.helm.id, "cap2");
  assert.equal(answer.buried.id, "cap1", "the lost one is buried, and only her");
});

test("S360: the voyage's loss erases the lost hulls, never the fleet", () => {
  // The player's rule: a sunk hull is gone from the sheet. What must NOT happen is the other
  // captains going with her — that is the reset the player reported.
  const fleet = {
    captainId: "cap1",
    ships: [
      { id: "cap1", name: "Alfa", commandId: "cap1" },
      { id: "e1", name: "Escolta", commandId: "cap1" },
      { id: "cap2", name: "Bravo", commandId: "cap2" },
      { id: "e2", name: "Escolta2", commandId: "cap2" },
    ],
  };
  const remaining = withoutLostHulls(fleet, ["cap1", "e1"]);
  assert.deepEqual(remaining.ships.map((ship) => ship.id), ["cap2", "e2"], "only the lost squadron leaves");
  assert.equal(remaining.captainId, "cap2", "the fleet still has a captain to sail");
});

test("S360: losing the last captain is still the end of the voyage", () => {
  // The other half of the rule: when there is nobody left, the sea is over and the fleet empties.
  const fleet = { captainId: "cap1", ships: [{ id: "cap1", commandId: "cap1" }, { id: "e1", commandId: "cap1" }] };
  const remaining = withoutLostHulls(fleet, ["cap1", "e1"]);
  assert.equal(remaining.ships.length, 0);
  assert.equal(remaining.captainId, null);
});

test("S360: opening a shipyard does not take a captain out of open sea", () => {
  // The regression my own fix caused, reported by the player (verbatim): "ahora no puedo tener
  // varias capitanas con su propia flota en el mar". Entering a port moors the squadron (S359),
  // but ONLY if her hull is in that yard's water: otherwise opening a shop would pull the captain
  // the player is sailing out of the sea, and a fleet of several commands could not exist.
  const yard = { id: "caleta-de-sal", x: 1624, y: -225, mooringM: 120 };
  const captain = { id: "cap", name: "Alfa", speedKn: 5, yardId: null, commandId: "cap" };
  const fleet = { captainId: "cap", ships: [captain] };

  // Sailing far from the yard: opening it is a visit, not a move.
  const far = enterYard(fleet, "caleta-de-sal", "cap", { at: { x: 4000, y: 4000 }, yard });
  assert.equal(far.ships[0].yardId, null, "a captain in open sea stays in open sea");

  // S366 tightened this: being inside the ring is NOT enough. The sea holds ONE position — the
  // helm's — so reading it as "this captain is in this port" dragged a captain who was sailing
  // somewhere else into a port she had nothing to do with. The link is the station: the yard she
  // sailed FROM. Without it she was not here, whatever the ring says.
  const near = enterYard(fleet, "caleta-de-sal", "cap", { at: { x: yard.x, y: yard.y }, yard });
  assert.equal(near.ships[0].yardId, null, "being in the ring is not an arrival");

  // With the station of THIS yard, walking in moors her — the case S359 added.
  const sailed = { captainId: "cap", ships: [{ ...captain, stationYardId: "caleta-de-sal" }] };
  const home = enterYard(sailed, "caleta-de-sal", "cap", { at: { x: yard.x, y: yard.y }, yard });
  assert.equal(home.ships[0].yardId, "caleta-de-sal", "she sailed from here, so walking in is arriving");

  // And a captain already tied up somewhere is never dragged by opening another port.
  const moored = { captainId: "cap", ships: [{ ...captain, yardId: "puerto-casa" }] };
  assert.equal(
    enterYard(moored, "caleta-de-sal", "cap", { at: { x: yard.x, y: yard.y }, yard }).ships[0].yardId,
    "puerto-casa",
    "opening another port is a visit, not a move (S192-A)",
  );
});

test("S361: a hull the sea says was lost is not erased while she is moored", () => {
  // The player reported it (verbatim): "me estan desapareciendo, cuando entro y salgo de los
  // astilleros". The sea's combat record is the record of ONE voyage and is never rewritten for a
  // hull that is out of the water, so a captain who sank stays `sunk` there forever. The shipyard
  // boot read that as "she is gone" and erased her on every entry.
  //
  // What decides is the SHEET: a hull tied up at a quay came home, so an old voyage does not own her.
  const moored = { id: "cap1", yardId: "caleta-de-sal" };
  const afloat = { id: "cap2", yardId: null };
  const fleet = { captainId: "cap2", ships: [moored, afloat] };

  // The rule the boot applies: only a hull that is still AT SEA can be erased by a lost combat.
  const gone = ["cap1", "cap2"].filter((id) => {
    const ship = fleet.ships.find((entry) => entry.id === id);
    return Boolean(ship) && ship.yardId === null;
  });
  assert.deepEqual(gone, ["cap2"], "only the hull that is still at sea is erased");

  // And the fleet keeps the one that came home.
  const remaining = withoutLostHulls(fleet, gone);
  assert.deepEqual(remaining.ships.map((ship) => ship.id), ["cap1"], "the moored hull survives the boot");
});


test("S363: losing the fleet does not wipe the empire", () => {
  // The player's rule (verbatim): "cuando te hunden los barcos ... vuelve pero no se resetea la
  // partida". Her empire is hers, not the voyage's: the map she took and the forts she left it in
  // travel with her, and only the fleet goes down.
  const world = {
    seed: 7,
    mode: "conquista",
    level: 3,
    levelVictories: 12,
    yards: {
      owners: { "puerto-casa": "player", "cala-del-abismo": "neutral", "caleta-de-sal": "player", "fondeadero-del-fin": "enemy" },
      forts: { "caleta-de-sal": { status: "fighting", condition: { hull: 95, crew: 23 } } },
    },
    ship: { x: 100, y: 100 },
    encounters: [{ id: 1 }],
    levelEnemies: [1, 2, 3],
  };
  const record = {
    gold: 50000,
    markets: { sal: 1 },
    world: JSON.stringify(world),
    combat: { player: { id: "cap", status: "sunk" }, escorts: {}, squadrons: {} },
    fort: { status: "fighting" },
    supplyByHull: { cap: 100 },
  };

  const after = purseAfterLoss(record);
  const kept = JSON.parse(after.world);

  // What survives: the purse, the progress she earned, and every port she took.
  assert.equal(after.gold, 50000, "the purse survives a lost voyage");
  assert.equal(kept.level, 3, "the level she reached survives");
  assert.equal(kept.levelVictories, 12, "and the victories of it");
  assert.equal(kept.mode, "conquista");
  const mine = Object.keys(kept.yards.owners).filter((id) => kept.yards.owners[id] === "player").sort();
  assert.deepEqual(mine, ["caleta-de-sal", "puerto-casa"], "the map she holds survives whole");
  assert.ok(kept.yards.forts["caleta-de-sal"], "and the fort she left it in");

  // What goes with the voyage: her hull and the fight's record. S383 CHANGED the encounters half of
  // this rule, with the player's explicit approval: her rule (verbatim) is "el mar no debe de
  // cambiar", so the sails she was fighting stay in the water where she left them. What a lost
  // voyage costs is the fleet, not the sea.
  assert.equal(kept.ship, undefined, "the voyage's hull goes with it");
  assert.deepEqual(kept.encounters, [{ id: 1 }], "but the sea keeps what was in the water");
  assert.equal(after.combat, undefined, "and the fight's record");
});
