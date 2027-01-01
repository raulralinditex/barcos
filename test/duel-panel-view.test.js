import test from "node:test";
import assert from "node:assert/strict";
import { createDuelPanel } from "../src/ui/duel-panel-view.js";

class Element {
  constructor(tag = "div") {
    this.tag = tag;
    this.className = "";
    this.dataset = {};
    this.style = {};
    this.title = "";
    this.children = [];
    this._text = "";
    this.classes = new Set();
    this.classList = {
      add: (name) => this.classes.add(name),
      remove: (name) => this.classes.delete(name),
      contains: (name) => this.classes.has(name),
    };
  }
  set textContent(value) { this._text = value; this.children = []; }
  get textContent() { return this._text; }
  append(...children) { this.children.push(...children); }
}

const fight = (hull, rigging, crew) => ({ status: "fighting", condition: { hull, rigging, crew } });

function fixture() {
  const state = {
    world: { ship: { x: 0, y: 0 }, encounters: [
      { id: "foe", type: "enemy", hullId: "frigate", x: 300, y: 400, combat: fight(50, 25, 75) },
    ] },
    runtimeShip: { id: "captain", name: "Our ship" },
    playerCombat: fight(80, 45, 92),
    escorts: [],
    fortCombat: null,
  };
  const els = { duelRoster: new Element(), duelPanel: new Element(), duelOurs: new Element(), duelTheirs: new Element() };
  const controls = { showDanger: true, fortFighting: false, closed: false, occupied: null, visible: true };
  const COMBAT = { engageRadiusM: 620 };
  const translations = {
    "sea.target.captain": "Captain", "sea.fort.name": "Yard", "sea.target.hostileSail": "Hostile sail",
    "sea.hull": "Hull", "sea.rigging": "Rigging", "sea.crew": "Crew", "sea.danger.unknown": "Unknown danger",
  };
  const t = (key, vars) => key === "sea.duel.distance" ? `${vars.distance} m`
    : key === "sea.danger.title" ? `Danger: ${vars.danger}` : translations[key] ?? key;
  let created = 0;
  const document = { createElement: (tag) => { created += 1; return new Element(tag); } };
  // S326: the view reports the fight's state instead of hiding the panel; the fixture records it so
  // the tests can ask "is it minimised?" the way the player would see it.
  let folded = false;
  const onFight = (engaged) => { folded = !engaged; };
  const dependencies = {
    state, els, t, fmtInt: new Intl.NumberFormat("en-US"), COMBAT, onFight,
    portClosed: () => controls.closed,
    fortInFight: () => controls.fortFighting,
    activeFortPosition: () => ({ x: 0, y: 0 }),
    encounterVisible: () => controls.visible,
    localisedHull: (id) => id === "frigate" ? { name: "Translated frigate" } : null,
    occupiedFortCombatant: () => controls.occupied,
    dangerVisible: () => controls.showDanger,
    document,
  };
  return {
    state, els, controls, COMBAT, dependencies, folded: () => folded,
    update: createDuelPanel(dependencies), created: () => created,
  };
}

function assertRow(row, { side, id, name, danger, distance, bars }) {
  assert.equal(row.tag, "div");
  assert.equal(row.className, `duel-row is-${side}`);
  assert.deepEqual(row.dataset, { shipId: id });
  assert.equal(row.children.length, 2);
  const [head, tracks] = row.children;
  assert.equal(head.className, "duel-head");
  assert.deepEqual(head.children.map((child) => child.className), ["duel-name", "duel-danger", "duel-distance"]);
  assert.equal(head.children[0].textContent, name);
  assert.equal(head.children[1].textContent, String(danger));
  assert.equal(head.children[1].title, `Danger: ${danger}`);
  assert.deepEqual(head.children[1].dataset, { danger: String(danger) });
  assert.equal(head.children[2].textContent, distance);
  assert.equal(tracks.className, "duel-bars");
  assert.deepEqual(tracks.children.map((bar) => [bar.className, bar.title, bar.children[0].className, bar.children[0].style.width]), bars);
}

test("no world or roster leaves the current DOM and signature untouched; no enemy hides and resets", () => {
  const f = fixture();
  f.update();
  const row = f.els.duelOurs.children[0];
  const count = f.created();
  const world = f.state.world;
  f.state.world = null;
  f.update();
  assert.equal(f.els.duelPanel.classList.contains("is-hidden"), false);
  assert.equal(f.els.duelOurs.children[0], row);
  f.state.world = world;
  f.els.duelRoster = null;
  f.update();
  f.els.duelRoster = new Element();
  f.update();
  assert.equal(f.created(), count);
  assert.equal(f.els.duelOurs.children[0], row);
  f.state.world.encounters = [];
  f.update();
  // S326: without a fight the panel is FOLDED, not hidden. The player asked to keep it in sight.
  assert.equal(f.els.duelPanel.classList.contains("is-hidden"), false, "the panel stays on the screen");
  assert.equal(f.folded(), true, "and it is minimised, not gone");
  assert.equal(f.els.duelOurs.children[0], row);
  f.state.world.encounters = world.encounters = [{ id: "foe", type: "enemy", hullId: "frigate", x: 300, y: 400, combat: fight(50, 25, 75) }];
  f.update();
  assert.equal(f.els.duelPanel.classList.contains("is-hidden"), false);
  assert.equal(f.folded(), false, "a fight unfolds the panel");
  assert.notEqual(f.els.duelOurs.children[0], row);
});

test("both columns paint translated names, exact bars, distance and danger", () => {
  const f = fixture();
  f.els.duelPanel.classList.add("is-hidden");
  f.update();
  assert.equal(f.els.duelPanel.classList.contains("is-hidden"), false);
  assert.equal(f.els.duelOurs.children.length, 1);
  assert.equal(f.els.duelTheirs.children.length, 1);
  assertRow(f.els.duelOurs.children[0], { side: "ours", id: "captain", name: "Our ship", danger: 202, distance: "0 m", bars: [
    ["duel-bar duel-bar-hull", "Hull: 80 %", "duel-fill duel-fill-hull", "80%"],
    ["duel-bar duel-bar-rigging", "Rigging: 45 %", "duel-fill duel-fill-rigging", "45%"],
    ["duel-bar duel-bar-crew", "Crew: 92 %", "duel-fill duel-fill-crew", "92%"],
  ] });
  assertRow(f.els.duelTheirs.children[0], { side: "theirs", id: "foe", name: "Translated frigate", danger: 135, distance: "500 m", bars: [
    ["duel-bar duel-bar-hull", "Hull: 50 %", "duel-fill duel-fill-hull", "50%"],
    ["duel-bar duel-bar-rigging", "Rigging: 25 %", "duel-fill duel-fill-rigging", "25%"],
    ["duel-bar duel-bar-crew", "Crew: 75 %", "duel-fill duel-fill-crew", "75%"],
  ] });
});

test("signature avoids rebuilds and changed conditions and danger visibility rebuild", () => {
  const f = fixture();
  f.update();
  const row = f.els.duelOurs.children[0];
  const count = f.created();
  f.update();
  assert.equal(f.created(), count);
  assert.equal(f.els.duelOurs.children[0], row);
  f.state.playerCombat.condition.hull = 40;
  f.update();
  assert.notEqual(f.els.duelOurs.children[0], row);
  assert.equal(f.els.duelOurs.children[0].children[1].children[0].children[0].style.width, "40%");
  assert.equal(f.els.duelOurs.children[0].children[0].children[1].textContent, "142");
  f.controls.showDanger = false;
  f.update();
  assert.deepEqual(f.els.duelOurs.children[0].children[0].children.map((el) => el.className), ["duel-name", "duel-distance"]);
});

test("live radius and encounter visibility govern the roster; fort sides retain their guards", () => {
  const f = fixture();
  f.COMBAT.engageRadiusM = 499;
  f.update();
  // S326: out of reach there is no fight, so the panel is minimised but still on the screen.
  assert.equal(f.els.duelPanel.classList.contains("is-hidden"), false, "the panel stays visible");
  assert.equal(f.folded(), true, "and it is folded, not hidden");
  f.COMBAT.engageRadiusM = 500;
  f.state.fortCombat = fight(90, 60, 30);
  f.controls.fortFighting = true;
  f.controls.occupied = fight(70, 50, 40);
  f.update();
  assert.deepEqual(f.els.duelOurs.children.map((row) => row.dataset.shipId), ["captain", "fort"]);
  assert.deepEqual(f.els.duelTheirs.children.map((row) => row.dataset.shipId), ["fort", "foe"]);
  assert.equal(f.els.duelOurs.children[1].children[0].children[0].textContent, "Yard");
  f.controls.closed = true;
  f.controls.visible = false;
  f.update();
  assert.deepEqual(f.els.duelOurs.children.map((row) => row.dataset.shipId), ["captain"]);
  assert.deepEqual(f.els.duelTheirs.children.map((row) => row.dataset.shipId), ["fort"]);
  f.controls.occupied = null;
  f.update();
  // S326: with nothing left to fight the panel minimises, it does not disappear.
  assert.equal(f.els.duelPanel.classList.contains("is-hidden"), false, "the panel stays visible");
  assert.equal(f.folded(), true, "and folds away");
});

test("danger visibility is read again for each row, not captured from the signature", () => {
  const f = fixture();
  const readings = [true, false, true];
  let calls = 0;
  f.dependencies.dangerVisible = () => { calls += 1; return readings.shift(); };
  const update = createDuelPanel(f.dependencies);
  update();
  assert.equal(calls, 3);
  assert.deepEqual(f.els.duelOurs.children[0].children[0].children.map((el) => el.className), ["duel-name", "duel-distance"]);
  assert.deepEqual(f.els.duelTheirs.children[0].children[0].children.map((el) => el.className), ["duel-name", "duel-danger", "duel-distance"]);
});

/* ------------------------------------------------------------------ S411 */

test("S411: the panel lists the selected captain's hulls and no other captain's", () => {
  const f = fixture();
  // The selected captain: her own hull plus one escort of hers.
  f.state.escorts = [{ id: "escort", name: "Her escort", x: 100, y: 0, combat: fight(70, 60, 80) }];
  // Another captain afloat, parked, with her own hull and her own escort. Her hulls are on the
  // water and they may even be fighting — the panel of the selected captain must not list them.
  f.state.squadrons = [
    {
      id: "other-captain",
      ship: { id: "other-captain", name: "Other captain", x: 200, y: 200 },
      escorts: [{ id: "other-escort", name: "Other escort", x: 260, y: 200, combat: fight(50, 50, 50) }],
    },
  ];
  f.state.captainCombat = new Map([["other-captain", fight(40, 40, 40)]]);
  f.update();
  const ids = f.els.duelOurs.children.map((row) => row.dataset.shipId);
  assert.deepEqual(ids, ["captain", "escort"], `the panel must list only her hulls, it listed ${ids}`);
  assert.ok(!ids.includes("other-captain"), "another captain's hull is not hers to show");
  assert.ok(!ids.includes("other-escort"), "another captain's escort is not hers to show");
});

test("S411: choosing another captain moves the panel to HER hulls", () => {
  const f = fixture();
  f.state.escorts = [{ id: "escort-a", name: "Escort A", x: 100, y: 0, combat: fight(70, 60, 80) }];
  f.update();
  assert.deepEqual(f.els.duelOurs.children.map((row) => row.dataset.shipId), ["captain", "escort-a"]);

  // The helm changes hands: the sea swaps the runtime ship and the escorts (S155-E). The panel
  // follows the selection, because the selection IS the helm.
  f.state.runtimeShip = { id: "capB", name: "Numancia" };
  f.state.playerCombat = fight(90, 90, 90);
  f.state.escorts = [{ id: "escort-b", name: "Escort B", x: 50, y: 50, combat: fight(60, 60, 60) }];
  f.update();
  assert.deepEqual(
    f.els.duelOurs.children.map((row) => row.dataset.shipId),
    ["capB", "escort-b"],
    "the panel must show the hulls of the captain who now holds the helm",
  );
});
