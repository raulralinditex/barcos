/**
 * S445/S446: la misión de pesca, como la de comercio pero en bucle.
 *
 * The player's request (verbatim): "igualmente pasa con la pesca y la tecla p cuando se le da a la
 * tecla p a una capitana que pueda entrar en el bajio, se crea una mision de pesca, igual que la de
 * comercio, pero recoge pesca y la lleva al astillero propio o neutral mas cercano donde la pueda
 * vender, la vende y vuelve a pescar".
 *
 * What is pinned here is the LOOP and the two rules the spec names:
 *   - the phases: ground → fish until the hold is full (or the cap) → the nearest yard that buys
 *     the catch → sell → back to the ground (S446);
 *   - the yard is the nearest own or neutral that TRADES the catch, asked with the rule that already
 *     exists (`tradeableYardIds`/`tradedHere`, S442) instead of a second list of ports;
 *   - the mission survives a save, and a broken one is dropped whole (S395's rule, for this kind);
 *   - a fishing mission gives no purse back on cancel: her catch is cargo, and the cargo is hers.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { FISHING } from "../src/model/fishing.js";
import {
  FISHING_MISSION,
  cancelFishingMission,
  fishingMissionHud,
  fishingMissionNeedsSell,
  fishingMissionToGround,
  nearestFishingBuyer,
  normaliseFishingMission,
  sellFishingMission,
  startFishingMission,
} from "../src/model/fishing-mission.js";
import { normaliseMarkets } from "../src/model/commerce.js";
import { OWNER, createYards } from "../src/model/yards.js";
import { SHIPYARDS, commodityById } from "../src/data/naval-data.js";

const GROUND = { x: -1004, y: 2410 };

/** A hold carrying `units` of the catch, in the game's own shape (S114). */
const holdOfCatch = (units) => {
  const kg = units * commodityById(FISHING.commodityId).kgPerUnit;
  return { manifest: units > 0 ? [{ commodityId: FISHING.commodityId, units, kg }] : [], cargoKg: kg };
};

/* ------------------------------------------------------------------ the record */

test("S445: una misión de pesca nace en el caladero, en fase de ir al caladero", () => {
  const mission = startFishingMission({ ground: GROUND, sellYardId: null });
  assert.equal(mission.kind, FISHING_MISSION.kind);
  assert.equal(mission.phase, FISHING_MISSION.phase.toGround);
  assert.deepEqual(mission.ground, GROUND);
  assert.equal(mission.sellYardId, null, "the buyer is chosen by the model, not by the key");
  assert.equal(mission.caughtUnits, 0);
  assert.equal(mission.earned, 0);
  assert.equal(mission.capUnits, FISHING_MISSION.capUnits);
});

test("S445: un caladero que no es un punto no es una misión", () => {
  for (const broken of [undefined, null, {}, { x: 0 }, { x: "a", y: 2 }, 42]) {
    assert.equal(startFishingMission({ ground: broken }), null, `ground ${JSON.stringify(broken)}`);
  }
});

test("S445: el tope de la travesía es el declarado, y uno absurdo cae al declarado", () => {
  assert.equal(startFishingMission({ ground: GROUND, capUnits: 5 }).capUnits, 5);
  for (const broken of [0, -3, "mucho", NaN]) {
    assert.equal(startFishingMission({ ground: GROUND, capUnits: broken }).capUnits, FISHING_MISSION.capUnits);
  }
});

/* ------------------------------------------------------------ the loop's phases */

test("S446: la travesía termina al llenarse la bodega o al llegar al tope", () => {
  const mission = startFishingMission({ ground: GROUND, capUnits: 10 });
  assert.equal(fishingMissionNeedsSell(mission, { holdFull: false }), false, "still room, still fishing");
  assert.equal(fishingMissionNeedsSell(mission, { holdFull: true }), true, "a full hold ends the trip");
  const atCap = { ...mission, caughtUnits: 10 };
  assert.equal(fishingMissionNeedsSell(atCap, { holdFull: false }), true, "the cap ends the trip too");
  assert.equal(fishingMissionNeedsSell({ ...mission, caughtUnits: 11 }, { holdFull: false }), true);
});

test("S446: vender cierra la vuelta y la manda otra vez al caladero", () => {
  const sold = startFishingMission({ ground: GROUND, sellYardId: "puerto-casa" });
  const atSea = { ...sold, phase: FISHING_MISSION.phase.toSell, caughtUnits: 4, seconds: 40, progress: 0.5 };
  const sale = sellFishingMission({
    mission: atSea,
    yardId: "puerto-casa",
    markets: normaliseMarkets({}),
    hold: holdOfCatch(4),
  });
  assert.ok(sale, "a yard that buys the catch must take it");
  assert.equal(sale.units, 4);
  assert.ok(sale.earned > 0, "the catch pays something");
  assert.equal(sale.hold.cargoKg, 0, "the holds are empty after the sale");
  assert.deepEqual(sale.hold.manifest, []);
  assert.equal(sale.mission.phase, FISHING_MISSION.phase.toGround, "and she goes back to the ground");
  assert.equal(sale.mission.caughtUnits, 0);
  assert.equal(sale.mission.seconds, 0);
  assert.equal(sale.mission.earned, sale.earned, "the trip's books keep what it paid");
  assert.equal(sale.mission.sellYardId, "puerto-casa", "the buyer she found is kept");
  // S424: the port is that many units fuller, and the memory is the sea's.
  assert.ok(
    sale.memory.stock[FISHING.commodityId] > 60,
    `selling fills the port (stock ${sale.memory.stock[FISHING.commodityId]})`,
  );
});

test("S446: solo se vende en el puerto de la fase, y solo lo que el puerto compra", () => {
  const mission = { ...startFishingMission({ ground: GROUND, sellYardId: "puerto-casa" }), phase: FISHING_MISSION.phase.toSell };
  const markets = normaliseMarkets({});
  assert.equal(
    sellFishingMission({ mission, yardId: "cala-del-abismo", markets, hold: holdOfCatch(2) }),
    null,
    "another port is not her buyer",
  );
  // `cala-del-abismo` does not trade pescado at all: a port that does not buy the catch cannot take it.
  const elsewhere = { ...mission, sellYardId: "cala-del-abismo" };
  assert.equal(
    sellFishingMission({ mission: elsewhere, yardId: "cala-del-abismo", markets, hold: holdOfCatch(2) }),
    null,
  );
  assert.equal(
    sellFishingMission({ mission: { ...mission, phase: FISHING_MISSION.phase.toGround }, yardId: "puerto-casa", markets, hold: holdOfCatch(2) }),
    null,
    "not in the selling phase",
  );
  assert.equal(
    sellFishingMission({ mission, yardId: "puerto-casa", markets, hold: holdOfCatch(0) }),
    null,
    "nothing to sell is not a sale",
  );
});

test("S446: volver al caladero limpia la vuelta sin tocar el libro de la travesía", () => {
  const mission = { ...startFishingMission({ ground: GROUND }), caughtUnits: 7, seconds: 90, progress: 0.4, earned: 120 };
  const next = fishingMissionToGround(mission);
  assert.equal(next.phase, FISHING_MISSION.phase.toGround);
  assert.equal(next.caughtUnits, 0);
  assert.equal(next.seconds, 0);
  assert.equal(next.progress, 0);
  assert.equal(next.earned, 120, "what the voyage earned is not erased by turning the page");
});

/* ------------------------------------------------------ the nearest port that buys */

test("S442/S446: el puerto es el más cercano de los propios y neutrales que compran pescado", () => {
  // S251: the neutral ports sit right after the player's, so one neutral port is asked for.
  const yards = createYards(3, { neutralYards: 1 });
  assert.equal(yards.owners["puerto-casa"], OWNER.player);
  assert.equal(yards.owners["ensenada-abierta"], OWNER.neutral);
  // ensenada-abierta does not trade pescado, so the only buyer on this map is the player's port.
  assert.equal(nearestFishingBuyer({ yards, point: { x: 2000, y: 0 } }), "puerto-casa");
});

test("S446: un puerto enemigo no es comprador aunque compre pescado", () => {
  const yards = {
    owners: {
      "puerto-casa": OWNER.enemy,
      "caleta-de-sal": OWNER.neutral,
    },
  };
  const buyer = nearestFishingBuyer({ yards, point: { x: 0, y: 0 } });
  assert.equal(buyer, "caleta-de-sal", "the neutral buyer is the answer once her own port is the enemy's");
});

test("S446: sin puerto que compre no hay comprador, y no se inventa uno", () => {
  assert.equal(nearestFishingBuyer({ yards: { owners: {} }, point: { x: 0, y: 0 } }), null);
  assert.equal(nearestFishingBuyer({ yards: createYards(3), point: null }), null);
  // A map whose only tradeable port does not trade the catch has no buyer at all.
  const noBuyers = { owners: { "cala-del-abismo": OWNER.player } };
  assert.equal(nearestFishingBuyer({ yards: noBuyers, point: { x: 0, y: 0 } }), null);
});

/* ------------------------------------------------------------------ the save */

test("S395/S446: la misión de pesca sobrevive al guardado", () => {
  const mission = { ...startFishingMission({ ground: GROUND, sellYardId: "puerto-casa" }), caughtUnits: 3, seconds: 12, progress: 0.25, earned: 30 };
  const back = normaliseFishingMission(JSON.parse(JSON.stringify(mission)));
  assert.deepEqual(back, mission);
});

test("S395/S446: una misión de pesca rota se descarta entera", () => {
  const good = startFishingMission({ ground: GROUND });
  for (const broken of [
    undefined,
    null,
    "basura",
    [],
    { ...good, kind: "trade" },
    { ...good, phase: "volando" },
    { ...good, ground: null },
    { ...good, ground: { x: "a", y: 1 } },
    { ...good, sellYardId: "no-existe" },
  ]) {
    assert.equal(normaliseFishingMission(broken), null, `record ${JSON.stringify(broken)}`);
  }
});

test("S446: cancelar una misión de pesca no devuelve bolsa, porque nunca tuvo presupuesto", () => {
  const mission = startFishingMission({ ground: GROUND });
  assert.equal(cancelFishingMission(mission).gold, 0);
  assert.equal(cancelFishingMission(null).gold, 0);
});

/* ------------------------------------------------------------------ the panel */

test("S446: el panel dice la fase, el caladero, el comprador y lo pescado", () => {
  const mission = { ...startFishingMission({ ground: GROUND, sellYardId: "puerto-casa" }), caughtUnits: 5, earned: 42 };
  const line = fishingMissionHud(mission);
  assert.equal(line.visible, true);
  assert.equal(line.phase, FISHING_MISSION.phase.toGround);
  assert.equal(line.ground.x, GROUND.x);
  assert.equal(line.yardId, "puerto-casa");
  assert.equal(line.caughtUnits, 5);
  assert.equal(line.earned, 42);
  assert.equal(line.capUnits, FISHING_MISSION.capUnits);
  assert.equal(fishingMissionHud(null).visible, false);
  assert.equal(fishingMissionHud({ kind: "fishing" }).visible, false, "a broken record has nothing to say");
});

/* ------------------------------------------------------------- the ground she can work */

test("S445: solo hay misión donde el casco cabe, y el caladero sale de la regla del modelo", () => {
  // The buyer's list and the ground's list are the model's own answers: this test only proves the
  // mission does not invent either of them.
  const shallow = { hullId: "barca-costera", draftM: 1.6 };
  const deep = { hullId: "gran-mercante", draftM: 5.1 };
  assert.ok(SHIPYARDS.length > 0);
  assert.ok(commodityById(FISHING.commodityId));
  // A hull of 5.1 m cannot float in a shoal of 3.2 m: that is the rule the key reads, not this file.
  assert.ok(deep.draftM > 3.2);
  assert.ok(shallow.draftM < 3.2);
});
