import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createAppTranslator } from "../src/i18n/index.js";
import { drawShip } from "../src/ui/ship-canvas.js";

// Record all canvas calls and style assignments, including gradient stops and resizes.
function canvasDouble(clientWidth, width = 300, height = 150) {
  const trace = [];
  const gradient = {
    addColorStop(...args) { trace.push(["gradient.addColorStop", ...args]); },
  };
  const ctx = new Proxy({}, {
    get(_target, name) {
      if (name === "createLinearGradient") {
        return (...args) => { trace.push([name, ...args]); return gradient; };
      }
      return (...args) => trace.push([name, ...args]);
    },
    set(_target, name, value) {
      trace.push([`set ${name}`, value === gradient ? "gradient" : value]);
      return true;
    },
  });
  const canvas = {
    clientWidth,
    get width() { return width; },
    set width(value) { trace.push(["canvas.width", value]); width = value; },
    get height() { return height; },
    set height(value) { trace.push(["canvas.height", value]); height = value; },
    getContext(kind) { trace.push(["getContext", kind]); return ctx; },
  };
  return { canvas, trace };
}

const ship = (sides) => ({
  hull: { lengthM: 40, beamM: 9, maxPiecesPerSide: 12 },
  guns: { sides },
  budget: { draftM: 3.456 },
});
const formatter = new Intl.NumberFormat("es-ES", { maximumFractionDigits: 2 });
const translator = (language) => createAppTranslator(null, language).t;
const traceHash = (trace) => createHash("sha256").update(JSON.stringify(trace)).digest("hex");
const calls = (trace, name) => trace.filter((entry) => entry[0] === name);

// Hashes pin the complete ordered traces captured from the pre-extraction drawShip.
test("draws the complete hull and both gun rows with Spanish labels", () => {
  const { canvas, trace } = canvasDouble(900);
  drawShip(ship({ babor: 2, estribor: 3, swivel: 2 }), {
    canvas, t: translator("es"), fmtTwo: formatter, view: { devicePixelRatio: 1 },
  });
  assert.equal(canvas.width, 900);
  assert.equal(canvas.height, 300);
  assert.equal(calls(trace, "fillRect").length, 5);
  assert.equal(calls(trace, "strokeRect").length, 5);
  assert.equal(calls(trace, "arc").length, 2);
  assert.deepEqual(calls(trace, "fillText"), [
    ["fillText", "BABOR 2", 10, 278],
    ["fillText", "ESTRIBOR 3", 890, 18],
    ["fillText", "GIRATORIAS 2", 450, 278],
    ["fillText", "3,46 m de calado", 10, 18],
  ]);
  assert.equal(traceHash(trace), "b6b6f89b40bdd6e4963aa63124ae44a92b6960a9aa0c3149a7742076760697a5");
});

test("draws an unarmed scaled hull without swivel label", () => {
  const { canvas, trace } = canvasDouble(400);
  drawShip(ship({ babor: 0, estribor: 0, swivel: 0 }), {
    canvas, t: translator("en"), fmtTwo: formatter, view: { devicePixelRatio: 2 },
  });
  assert.equal(canvas.width, 800);
  assert.equal(canvas.height, 600);
  assert.equal(calls(trace, "fillRect").length, 0);
  assert.equal(calls(trace, "arc").length, 0);
  assert.deepEqual(calls(trace, "fillText"), [
    ["fillText", "PORT 0", 10, 278],
    ["fillText", "STARBOARD 0", 390, 18],
    ["fillText", "3,46 m draft", 10, 18],
  ]);
  assert.equal(traceHash(trace), "3d7d209f13631143135662388c787f3ff0d602bf93ecf5288f474102186d2fe4");
});

test("reads DPR on each redraw and avoids redundant backing-store resizes", () => {
  const { canvas, trace } = canvasDouble(501);
  const view = { devicePixelRatio: 1.25 };
  const options = { canvas, t: translator("en"), fmtTwo: formatter, view };
  const single = ship({ babor: 1, estribor: 0, swivel: 1 });
  drawShip(single, options);
  assert.equal(canvas.width, 626);
  assert.equal(canvas.height, 375);
  assert.equal(calls(trace, "fillRect").length, 1);
  assert.equal(calls(trace, "arc").length, 1);
  assert.deepEqual(calls(trace, "fillText")[2], ["fillText", "SWIVELS 1", 250.5, 278]);
  assert.equal(traceHash(trace), "cf78f88d521e9fc50a3c38eef4400c094272fd9f1bdac1838d9b9dca926f9d48");

  trace.length = 0;
  view.devicePixelRatio = 2;
  canvas.clientWidth = 320;
  drawShip(single, options);
  assert.equal(canvas.width, 640);
  assert.equal(canvas.height, 600);
  assert.deepEqual(calls(trace, "setTransform"), [["setTransform", 2, 0, 0, 2, 0, 0]]);
  assert.equal(traceHash(trace), "f485de909dc277a4542ad2eee8edbaf21551655d8e2839f354748f16687f7274");

  trace.length = 0;
  drawShip(single, options);
  assert.equal(calls(trace, "canvas.width").length, 0);
  assert.equal(calls(trace, "canvas.height").length, 0);
  assert.equal(traceHash(trace), "62930d1e4c9a59fc9c6f4298f69cf009baf28cd4df34e73893faa0b32989963e");
});

test("uses the fallback width and DPR when they are falsy", () => {
  const { canvas, trace } = canvasDouble(0, 900, 300);
  drawShip(ship({ babor: 0, estribor: 0, swivel: 0 }), {
    canvas, t: translator("es"), fmtTwo: formatter, view: { devicePixelRatio: 0 },
  });
  assert.equal(calls(trace, "canvas.width").length, 0);
  assert.equal(calls(trace, "canvas.height").length, 0);
  assert.deepEqual(calls(trace, "setTransform"), [["setTransform", 1, 0, 0, 1, 0, 0]]);
  assert.deepEqual(calls(trace, "clearRect"), [["clearRect", 0, 0, 900, 300]]);
  assert.equal(traceHash(trace), "cf935b03948151ae23397c0a443f2789c5ca09f6e8dd645644bb2bc4514646d3");
});
