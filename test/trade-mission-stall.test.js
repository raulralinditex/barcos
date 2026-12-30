import test from "node:test";
import assert from "node:assert/strict";
import { SHIPYARDS } from "../src/data/naval-data.js";
import { normaliseMarkets } from "../src/model/commerce.js";
import { TRADE_MISSION, missionDestination, planTrade, buyAtYard } from "../src/model/trade-mission.js";
import { moorableSquadrons } from "../src/model/mission-mooring.js";

/**
 * S449: a mission that cannot trade waits where she is; she does not sail to a port she cannot use.
 *
 * The player reported it (verbatim): "he dado una mision a un barco, la ha hecho una vez, ida y
 * vuelta, pero se ha quedado dando vueltas al astillero de origen sin seguir el ciclo".
 *
 * Reproduced in the model. The loop parks a mission with no route as `phase: waiting`, but nothing
 * reads that phase back: it has a pair, so it skips the re-planning block; it is not `toBuy` or
 * `toSell`, so no trading branch takes it; and it falls through to the sailing branch, which asks
 * `missionDestination` where to go — and for a mission that is not `toSell` that answer is the BUY
 * port. So she sails to the yard she just left, arrives, still cannot buy, and sets off again for
 * the same place. The circle the player is watching.
 *
 * The rule: a mission in `waiting` is not under way. She stays where she is until the market or the
 * purse lets her work again, and the loop must say so rather than inventing a destination.
 */

const yards = { owners: Object.fromEntries(SHIPYARDS.map((yard) => [yard.id, "player"])) };
const markets = normaliseMarkets({});

/** A mission that has worked one round and is parked waiting for a route. */
const stalled = (fields = {}) => ({
  mode: "free",
  budget: 0,
  phase: TRADE_MISSION.phase.waiting,
  buyYardId: "cala-del-abismo",
  sellYardId: "caleta-de-sal",
  commodityId: "seda",
  manifest: [],
  cargoKg: 0,
  cost: 0,
  earned: 0,
  waitingReason: TRADE_MISSION.reason.noRoute,
  ...fields,
});

test("S449: a waiting mission has no destination to sail to", () => {
  const mission = stalled();
  assert.equal(
    missionDestination(mission),
    null,
    "a mission waiting for a route must not be given the buy port as a destination: that is the circle",
  );
});

test("S449: a mission that cannot buy does not sail to sell what she has not bought", () => {
  // The other half of the same stall: she is at the buy port in `toBuy` with nothing to spend, so
  // `buyAtYard` refuses. The loop must not then hand her the sell port.
  const broke = {
    mode: "free",
    budget: 0,
    phase: TRADE_MISSION.phase.toBuy,
    buyYardId: "cala-del-abismo",
    sellYardId: "caleta-de-sal",
    commodityId: "seda",
    manifest: [],
    cargoKg: 0,
    cost: 0,
    earned: 0,
    waitingReason: null,
  };
  assert.equal(buyAtYard({ mission: broke, yardId: "cala-del-abismo", markets, capacityKg: 200_000 }), null);
  // She still has a pair, so the destination of her phase is the buy port — where she already is,
  // which is harmless on its own. What must not happen is the loop ordering her anywhere else.
  assert.equal(missionDestination(broke), broke.buyYardId, "in toBuy she is aimed at the buy port");
  assert.equal(
    planTrade({ yards, markets, budget: 0, mode: "free" }),
    null,
    "a purse that cannot pay for a unit has no route, which is what parks her",
  );
});

test("S449: a waiting mission is not under way, whatever pair she still remembers", () => {
  // The pair is kept on purpose (a fixed route survives a wait), so "has a pair" cannot be what
  // decides she is sailing. The phase is.
  const mission = stalled();
  assert.ok(mission.buyYardId && mission.sellYardId, "the fixture keeps its pair");
  assert.equal(mission.phase, TRADE_MISSION.phase.waiting);
  assert.equal(missionDestination(mission), null, "and still she has nowhere to go");
});

/* ------------------------------------------------------------------ S450: the quay */

/**
 * S450: a squadron with an order of her own is not tied up by passing a port.
 *
 * The player reported it (verbatim): "cuando he conquistado caleta de mar, se ha roto todo, ha
 * desaparecido la escolta de la capitana, cuando he entrado en caleta de mar, ha aparecido una
 * capitana que estaba pescando".
 *
 * Reproduced in a traced browser: five captains who were sailing appeared moored at
 * `rada-del-levante` — a yard the player had not even entered — the moment a conquest changed the
 * map. A captain who was fishing was tied up too, so her mission sailed to a ground she was no
 * longer at.
 *
 * `moorAtQuay` ties up every squadron whose hull is inside a yard's ring, and `moorableSquadrons`
 * only filtered missions out. A hull under a live ORDER (a destination the player gave her) is
 * doing what she was told, and the quay has no business ending that: the order is her business until
 * she arrives.
 */
test("S450: a squadron with a live order is not moored by crossing a port", () => {
  const lines = [
    { captainId: "ordered", hull: { id: "ordered", x: 0, y: 0 }, escorts: [], order: { kind: "trade" } },
    { captainId: "idle", hull: { id: "idle", x: 0, y: 0 }, escorts: [] },
  ];
  const moored = moorableSquadrons(lines, {});
  assert.deepEqual(moored.map((line) => line.captainId), ["idle"], "only the one with nothing to do ties up");
});

test("S450: a captain on a mission is still never moored", () => {
  // The rule S410 wrote, kept: a merchant's order is the mission.
  const lines = [{ captainId: "merchant", hull: { id: "merchant", x: 0, y: 0 }, escorts: [] }];
  const missions = { merchant: { mode: "free", phase: "toBuy", budget: 1000, buyYardId: null, sellYardId: null, commodityId: null, manifest: [], cargoKg: 0, cost: 0, earned: 0, waitingReason: null } };
  assert.deepEqual(moorableSquadrons(lines, missions), []);
});

/* ------------------------------------------------- S459: the shipyard boot and missions */

/**
 * S459: the shipyard does not tie up a captain who has a mission.
 *
 * The player reported it (verbatim): "un barco que se le ha asignado una mision, se ha quedado
 * bloqueado en la playa". Measured in the traced browser: three captains with missions were moored
 * at a shipyard — one trade mission waiting for margin with 4160 kg aboard, two fishing missions
 * still in `toGround` — and a moored hull waits for the player to tell her to sail. Their orders
 * could never run.
 *
 * The rule "a captain with a mission is not tied up by the quay" already existed (S410/S447) and
 * `moorableSquadrons` implements it — but only the AUTOMATIC mooring (`moorAtQuay`) asked it. The
 * shipyard's own boot (`moorSavedSquadron`) moored without consulting the missions at all, so a
 * captain under orders was tied up the moment the player opened a port.
 */
test("S459: a captain with a mission is not moored by the shipyard boot", () => {
  const lines = [
    { captainId: "merchant", hull: { id: "merchant", x: 0, y: 0 }, escorts: [] },
    { captainId: "fisher", hull: { id: "fisher", x: 0, y: 0 }, escorts: [] },
    { captainId: "idle", hull: { id: "idle", x: 0, y: 0 }, escorts: [] },
  ];
  const missions = {
    merchant: { mode: "fixed", phase: "waiting", budget: 5000, allowedYards: ["cala-del-abismo", "puerto-casa"], buyYardId: "cala-del-abismo", sellYardId: "puerto-casa", commodityId: "plata", manifest: [], cargoKg: 4160, cost: 100, earned: 0, waitingReason: "no-margin" },
    fisher: { kind: "fishing", phase: "toGround", ground: { x: 1, y: 2 }, sellYardId: null, capUnits: 10, caughtUnits: 0, seconds: 0, progress: 0, earned: 0 },
  };
  const moorable = moorableSquadrons(lines, missions);
  assert.deepEqual(
    moorable.map((line) => line.captainId),
    ["idle"],
    "only the captain with nothing to do is tied up; the ones under orders keep the water",
  );
});
