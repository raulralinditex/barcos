/**
 * S454-S457: the defence formation — the ring, the sortie, and the way back.
 *
 * The player asked for it (verbatim, L1): "vamos a implementar otra formacion que sea defensa, en la
 * cual, la capitana se queda en el centro de un circulo hecho por sus escoltas, cuando llega un
 * barco enemigo, toda la escolta reaciona para hundirlo, la capitana no se mueve, pero luego la
 * escolta vuelve a formar un circulo entorno a la capitana".
 *
 * The rules that matter:
 *   - S454: the escorts sit AROUND the captain, evenly, on a radius sized by the water the hulls
 *     occupy, and the captain keeps no sail at all;
 *   - S455: one enemy inside the detection radius the game already uses makes EVERY escort of that
 *     squadron take it, and the captain does not chase;
 *   - S456: when the enemy is gone each escort's destination is her own ring station again, and she
 *     sails there — no teleporting;
 *   - S457: navigation and battle are untouched, and the voyage keeps storing the chosen formation.
 */

import test from "node:test";
import assert from "node:assert/strict";

import { HULLS, hullById } from "../src/data/naval-data.js";
import { separateHulls } from "../src/model/collision.js";
import { COMBAT } from "../src/model/combat.js";
import {
  ESCORT,
  FORMATIONS,
  formationById,
  formationExtents,
  escortStation,
  stationIn,
  stationSpacing,
  stepEscort,
} from "../src/model/formation.js";
import {
  createWorld,
  deserializeWorld,
  serializeWorld,
  updateWorld,
} from "../src/model/world.js";
import { escortOrders, squadronThreat } from "../src/model/escort-ai.js";

const captain = { x: 0, y: 0, heading: 0, currentSpeedKn: 0, speedKn: 6 };
const ESCORTS = 5;

const sameHull = (id) => {
  const hull = hullById(id);
  const extents = formationExtents(hull, Array(ESCORTS).fill(hull));
  return extents;
};

/** The extents of a squadron of `count` hulls: the ring is the polygon their number allows. */
const squadronOf = (id, count) => {
  const hull = hullById(id);
  return formationExtents(hull, Array(count).fill(hull));
};

const ring = (count, extents = null) =>
  Array.from({ length: count }, (_, index) => stationIn("defensa", index, extents));

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/* ---------------------------------------------------------------- S454: the ring */

test("S454: defence is a third formation, with a name and the captain at rest", () => {
  const defence = FORMATIONS.find((formation) => formation.id === "defensa");
  assert.ok(defence, "there is no defensa formation in FORMATIONS");
  assert.equal(typeof defence.nameKey, "string");
  assert.ok(defence.nameKey.length > 0, "the banner and the HUD need a translatable name");
  assert.equal(
    defence.captainSpeedShare,
    0,
    `the captain keeps no sail at all in defence, got ${defence.captainSpeedShare}`,
  );
  assert.equal(formationById("defensa").id, "defensa", "the id resolves back to the formation");
});

test("S454: the escorts sit around the captain, all at the same distance", () => {
  const extents = sameHull("galeon-pequeno");
  const stations = ring(ESCORTS, extents);
  const radius = Math.hypot(stations[0].x, stations[0].y);
  assert.ok(radius > 0, "the first station sits on the captain");
  for (const [index, station] of stations.entries()) {
    const own = Math.hypot(station.x, station.y);
    assert.ok(
      Math.abs(own - radius) < 1e-6,
      `escort ${index} is not on the circle: ${own.toFixed(2)} m where the ring is ${radius.toFixed(2)} m`,
    );
  }
  // And they are on both sides of her, not in a line behind her: a ring has escorts ahead and astern.
  assert.ok(stations.some((station) => station.x > 0), "no escort sits ahead of the captain");
  assert.ok(stations.some((station) => station.x < 0), "no escort sits astern of the captain");
  assert.ok(stations.some((station) => station.y > 0), "no escort sits to one beam");
  assert.ok(stations.some((station) => station.y < 0), "no escort sits to the other beam");
});

test("S454: the ring is the polygon the number of escorts allows, evenly divided", () => {
  for (const count of [3, 4, 5, 6, 8]) {
    const extents = squadronOf("galeon-pequeno", count);
    const stations = ring(count, extents);
    const radius = Math.hypot(stations[0].x, stations[0].y);
    const angles = stations
      .map((station) => Math.atan2(station.y, station.x))
      .map((angle) => (angle < 0 ? angle + Math.PI * 2 : angle))
      .sort((a, b) => a - b);
    const gaps = angles.map((angle, index) =>
      index === 0 ? angles[0] + Math.PI * 2 - angles[angles.length - 1] : angle - angles[index - 1],
    );
    const even = (Math.PI * 2) / count;
    for (const [index, gap] of gaps.entries()) {
      assert.ok(
        Math.abs(gap - even) < 1e-6,
        `a ring of ${count} leaves gap ${index} at ${gap.toFixed(4)} rad, an even one is ${even.toFixed(4)}`,
      );
    }
    // The chord between neighbours is what has to clear the hulls.
    const chord = 2 * radius * Math.sin(Math.PI / count);
    assert.ok(chord > 0, `a ring of ${count} has no chord between neighbours`);
  }
});

test("S454: the radius comes from the water the hulls occupy, and grows with them", () => {
  // A ring is not a line: the fallback formation would satisfy the radius alone, so the shape is
  // asserted here too. `stationIn` answers navigation for an unknown id, and navigation is no ring.
  const shape = ring(ESCORTS, sameHull("galeon-pequeno"));
  assert.ok(shape.some((station) => station.x > 0), "the stations are not a ring: none sits ahead of her");
  assert.ok(shape.some((station) => station.x < 0), "the stations are not a ring: none sits astern of her");
  for (const hull of HULLS) {
    const extents = sameHull(hull.id);
    const spacing = stationSpacing(extents);
    const radius = Math.hypot(...Object.values(ring(1, extents)[0]));
    assert.ok(
      radius >= spacing.asternM - 1e-9,
      `${hull.id}: a ${radius.toFixed(0)} m ring puts the escorts inside the ${spacing.asternM.toFixed(0)} m the hulls need`,
    );
    // The chord between neighbours must carry the widest hull of the ring too, not only the radius.
    const count = ESCORTS;
    const chord = 2 * radius * Math.sin(Math.PI / count);
    const widest = Math.max(...extents.escorts.map((escort) => escort.lengthM));
    assert.ok(
      chord >= widest,
      `${hull.id}: neighbours on the ring are ${chord.toFixed(0)} m apart, a hull of that ring is ${widest.toFixed(0)} m long`,
    );
  }
  const small = Math.hypot(...Object.values(ring(1, sameHull("barca-costera"))[0]));
  const large = Math.hypot(...Object.values(ring(1, sameHull("gran-buque-real"))[0]));
  assert.ok(large > small, `a squadron of galleons needs a wider ring (${large} vs ${small})`);
});

test("S454: no station of the ring sits inside another hull", () => {
  for (const hull of HULLS) {
    const extents = sameHull(hull.id);
    const stations = [{ x: 0, y: 0 }, ...ring(ESCORTS, extents)];
    // The ring must be a ring: navigation's stations are clear of each other too, so without this
    // the collision invariant would pass on a formation that is not the one being asked for.
    assert.ok(
      stations.slice(1).some((station) => station.x > 0),
      `${hull.id}: the stations are not a ring, none sits ahead of the captain`,
    );
    const hulls = stations.map((station, index) => ({ id: `h${index}`, ...station, heading: 0, lengthM: hull.lengthM }));
    const moved = separateHulls(hulls);
    for (const [index, after] of moved.entries()) {
      const shift = distance(after, stations[index]);
      assert.ok(
        shift < 1e-6,
        `${hull.id}: ring station ${index} sits inside another hull, it is pushed ${shift.toFixed(1)} m`,
      );
    }
  }
});

test("S454: a captain in defence does not sail, whatever the helm asks", () => {
  let world = createWorld(11, { speedKn: 6 }, 0);
  world = { ...world, formation: "defensa" };
  const start = { x: world.ship.x, y: world.ship.y };
  for (let i = 0; i < 200; i += 1) world = updateWorld(world, { throttle: 1 }, 0.1);
  const moved = Math.hypot(world.ship.x - start.x, world.ship.y - start.y);
  assert.ok(moved < 1e-6, `the captain sailed ${moved.toFixed(1)} m with the helm hard over`);
  assert.equal(world.ship.currentSpeedKn, 0, "the captain is under way in defence");
});

/* ---------------------------------------------------------------- S455: the sortie */

test("S455: one enemy inside the detection radius turns EVERY escort on it", () => {
  const extents = sameHull("galeon-pequeno");
  const escorts = ring(ESCORTS, extents).map((station, index) => ({
    id: `e${index}`,
    ...station,
    heading: 0,
    currentSpeedKn: 0,
    speedKn: 6,
  }));
  // The enemy is close to the RING, not to any one escort in particular, and one escort is put far
  // away on purpose: the rule is about the squadron, not about who happens to be near.
  const enemy = { id: 901, type: "enemy", x: COMBAT.engageRadiusM * 0.5, y: 0, combat: { status: "fighting" } };
  escorts[4] = { ...escorts[4], x: -1500, y: 0 };
  const orders = escortOrders({
    formation: "defensa",
    captain,
    escorts,
    enemies: [enemy],
    extents,
  });
  assert.equal(orders.hunting, true, "the squadron did not react to an enemy inside the radius");
  assert.equal(orders.targetId, 901, "the reaction named no target");
  for (const [index, order] of orders.orders.entries()) {
    assert.equal(order.kind, "hunt", `escort ${index} stayed on station instead of going for the enemy`);
    assert.equal(order.targetId, 901, `escort ${index} is not going for the enemy the squadron named`);
    assert.equal(order.destination.x, enemy.x, `escort ${index} is not steering at the enemy`);
    assert.equal(order.destination.y, enemy.y, `escort ${index} is not steering at the enemy`);
  }
});

test("S455: the enemy is detected by the radius the game already uses", () => {
  const escorts = ring(ESCORTS).map((station, index) => ({ id: `e${index}`, ...station, heading: 0, speedKn: 6 }));
  const near = { id: 1, type: "enemy", x: COMBAT.engageRadiusM - 1, y: 0, combat: { status: "fighting" } };
  const far = { id: 2, type: "enemy", x: COMBAT.engageRadiusM + 1, y: 0, combat: { status: "fighting" } };
  assert.equal(escortOrders({ formation: "defensa", captain, escorts, enemies: [near] }).hunting, true);
  assert.equal(escortOrders({ formation: "defensa", captain, escorts, enemies: [far] }).hunting, false);
  // A caller that names its own radius is obeyed, so a settings change reaches the rule.
  assert.equal(
    escortOrders({ formation: "defensa", captain, escorts, enemies: [far], engageRadiusM: 5000 }).hunting,
    true,
  );
});

test("S455: the reaction is the escorts', not the captain's: she does not chase", () => {
  let world = createWorld(11, { speedKn: 6 }, 0);
  world = { ...world, formation: "defensa" };
  const line = ring(ESCORTS, formationExtents(world.ship, [world.ship], () => null) ?? null).map(
    (station, index) => ({ id: `e${index}`, ...station, heading: 0, currentSpeedKn: 0, speedKn: 6 }),
  );
  const enemy = {
    id: 901,
    type: "enemy",
    hullId: "patache",
    x: world.ship.x + 300,
    y: world.ship.y,
    heading: 0,
    currentSpeedKn: 0,
    drift: { heading: 0, speedKn: 0 },
    combat: { status: "fighting" },
  };
  world = { ...world, escorts: line, encounters: [enemy] };
  const captainAt = { x: world.ship.x, y: world.ship.y };
  for (let i = 0; i < 100; i += 1) world = updateWorld(world, { throttle: 1 }, 0.1);
  const chase = Math.hypot(world.ship.x - captainAt.x, world.ship.y - captainAt.y);
  assert.ok(chase < 1e-6, `the captain chased the enemy ${chase.toFixed(1)} m`);
  const started = Math.hypot(line[0].x - enemy.x, line[0].y - enemy.y);
  const now = Math.hypot(world.escorts[0].x - enemy.x, world.escorts[0].y - enemy.y);
  assert.ok(now < started, `the escort did not go for the enemy: ${started.toFixed(0)} -> ${now.toFixed(0)} m`);
});

test("S455: with no enemy in reach the squadron holds the ring", () => {
  const escorts = ring(ESCORTS).map((station, index) => ({ id: `e${index}`, ...station, heading: 0, speedKn: 6 }));
  const orders = escortOrders({ formation: "defensa", captain, escorts, enemies: [] });
  assert.equal(orders.hunting, false);
  assert.equal(orders.targetId, null);
  for (const [index, order] of orders.orders.entries()) {
    assert.equal(order.kind, "station", `escort ${index} left the ring with nobody to fight`);
    assert.deepEqual(order.destination, stationIn("defensa", index));
  }
  assert.equal(squadronThreat({ captain, escorts, enemies: [] }), null);
});

/* ---------------------------------------------------------------- S456: the way back */

test("S456: an enemy that is sunk, surrendered or out of range ends the sortie", () => {
  const escorts = ring(ESCORTS).map((station, index) => ({ id: `e${index}`, ...station, heading: 0, speedKn: 6 }));
  const gone = [
    { id: 1, type: "enemy", x: 200, y: 0, combat: { status: "sunk" } },
    { id: 2, type: "enemy", x: 200, y: 0, combat: { status: "surrendered" } },
    { id: 3, type: "enemy", x: COMBAT.engageRadiusM * 4, y: 0, combat: { status: "fighting" } },
  ];
  for (const enemy of gone) {
    const orders = escortOrders({ formation: "defensa", captain, escorts, enemies: [enemy] });
    assert.equal(orders.hunting, false, `${enemy.combat.status} at ${enemy.x} m still keeps the squadron hunting`);
    for (const [index, order] of orders.orders.entries()) {
      assert.equal(order.kind, "station", `escort ${index} never turned back`);
      assert.deepEqual(order.destination, stationIn("defensa", index), `escort ${index} is not heading home`);
    }
  }
});

test("S456: the way back is navigation, not a teleport", () => {
  const extents = sameHull("galeon-pequeno");
  // An escort that went far after the enemy, now with the enemy gone.
  let escort = { id: "e0", ...ring(ESCORTS, extents)[0], heading: 0, currentSpeedKn: 6, speedKn: 6 };
  escort = { ...escort, x: 2000, y: 1200 };
  const station = stationIn("defensa", 0, extents);
  const before = Math.hypot(escort.x - station.x, escort.y - station.y);
  const first = stepEscort(escort, station, { wind: null, captainSpeedKn: 0, captainHeading: 0 }, 0.1);
  const jumped = Math.hypot(first.x - escort.x, first.y - escort.y);
  assert.ok(jumped < 100, `the escort jumped ${jumped.toFixed(1)} m towards the ring in one tick`);

  let at = first;
  let ticks = 1;
  while (Math.hypot(at.x - station.x, at.y - station.y) > ESCORT.stationToleranceM && ticks < 20_000) {
    at = stepEscort(at, station, { wind: null, captainSpeedKn: 0, captainHeading: 0 }, 0.1);
    ticks += 1;
  }
  const after = Math.hypot(at.x - station.x, at.y - station.y);
  assert.ok(
    after <= ESCORT.stationToleranceM + 1e-6,
    `the escort never got back to the ring (${after.toFixed(0)} m away)`,
  );
  assert.ok(ticks > 20, `it came back in ${ticks} ticks: ${before.toFixed(0)} m is not a short hop`);
});

test("S456: while she comes back the formation is still defence", () => {
  let world = createWorld(11, { speedKn: 6 }, 0);
  world = { ...world, formation: "defensa" };
  const line = ring(ESCORTS).map((station, index) => ({
    id: `e${index}`,
    ...station,
    heading: 0,
    currentSpeedKn: 0,
    speedKn: 6,
  }));
  // Close enough to be detected, far enough that no ring station is anywhere near her: the ring is
  // about 200 m across, so a hostile 600 m out is a sortie and not a coincidence.
  const enemy = {
    id: 901,
    type: "enemy",
    hullId: "patache",
    x: world.ship.x + 600,
    y: world.ship.y,
    heading: 0,
    currentSpeedKn: 0,
    drift: { heading: 0, speedKn: 0 },
    combat: { status: "fighting" },
  };
  world = { ...world, escorts: line, encounters: [enemy] };

  // The sortie: every escort leaves her station and closes on the enemy. 400 ticks is 40 s of world
  // time, which is what the ring needs to cross 600 m at a hull's own speed — the point of the rule
  // is that she SAILS there.
  for (let i = 0; i < 400; i += 1) world = updateWorld(world, { throttle: 1 }, 0.1);
  const home = (escort, index) => Math.hypot(escort.x - line[index].x, escort.y - line[index].y);
  const hunting = world.escorts.map(home);
  assert.ok(
    hunting.every((gap) => gap > 60),
    `some escort never left her station to go for the enemy: ${hunting.map((gap) => gap.toFixed(0)).join(", ")}`,
  );
  const onTheEnemy = world.escorts.map((escort) => Math.hypot(escort.x - enemy.x, escort.y - enemy.y));
  assert.ok(
    Math.min(...onTheEnemy) < 120,
    `no escort reached the enemy: ${onTheEnemy.map((gap) => gap.toFixed(0)).join(", ")} m`,
  );
  const away = Math.max(...hunting);

  // The enemy goes down. Nothing is decided by the escort's position: the ring is her destination.
  world = { ...world, encounters: world.encounters.map((one) => ({ ...one, combat: { ...one.combat, status: "sunk" } })) };
  assert.equal(world.formation, "defensa", "the formation changed on its own");

  // On the way home she is still coming back, and she is not teleported there.
  let stepped = world;
  let closed = false;
  for (let i = 0; i < 400; i += 1) {
    const before = stepped.escorts.map(home);
    stepped = updateWorld(stepped, { throttle: 1 }, 0.1);
    const after = stepped.escorts.map(home);
    for (const [index, gap] of after.entries()) {
      const jump = Math.abs(before[index] - gap);
      assert.ok(jump < 120, `escort ${index} jumped ${jump.toFixed(0)} m towards her station in one tick`);
    }
    if (Math.max(...after) < away / 2) closed = true;
  }
  assert.ok(closed, "the escorts never started back towards the ring");
  assert.equal(stepped.formation, "defensa", "the formation was lost on the way home");
  const extents = formationExtents(stepped.ship, stepped.escorts, () => null);
  for (const [index, escort] of stepped.escorts.entries()) {
    const station = escortStation(stepped.ship, index, "defensa", extents);
    const gap = Math.hypot(escort.x - station.x, escort.y - station.y);
    assert.ok(gap < 400, `escort ${index} never rejoined the ring (${gap.toFixed(0)} m from her station)`);
  }
});

/* ---------------------------------------------------------------- S457: the other two */

test("S457: navigation and battle keep their stations and their sail exactly", () => {
  const extents = sameHull("gran-buque-real");
  const navigation = formationById("navegacion");
  const battle = formationById("combate");
  assert.equal(navigation.captainSpeedShare, 1, "the captain leads at full speed in navigation");
  assert.equal(battle.captainSpeedShare, 0.6, "she shortens sail so the squadron can pass in battle");
  for (let index = 0; index < ESCORTS; index += 1) {
    const astern = navigation.station(index, extents);
    const ahead = battle.station(index, extents);
    assert.equal(ahead.x, -astern.x, `escort ${index}: battle still mirrors navigation through her`);
    assert.equal(ahead.y, astern.y, `escort ${index}: and keeps the beam it was on`);
    assert.ok(astern.x < 0, `escort ${index}: navigation still rides astern`);
    assert.ok(ahead.x > 0, `escort ${index}: battle still rides ahead`);
  }
});

test("S457: the voyage stores the formation it sails in, defence included", () => {
  const world = { ...createWorld(3, { speedKn: 6 }, 0), formation: "defensa" };
  const back = deserializeWorld(serializeWorld(world));
  assert.equal(back.formation, "defensa", "a voyage in defence did not come back in defence");
  const old = JSON.parse(serializeWorld(createWorld(3, { speedKn: 6 }, 0)));
  delete old.formation;
  assert.equal(deserializeWorld(JSON.stringify(old)).formation, "navegacion", "an older save still opens in navigation");
});
