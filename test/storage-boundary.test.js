import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const root = fileURLToPath(new URL("../src/", import.meta.url));

/** Code lines only: comments may talk about the browser's storage, code must not touch it. */
function codeLines(file) {
  return readFileSync(file, "utf8").split("\n").filter((line) => !/^\s*(\/\/|\*|\/\*)/.test(line));
}

test("G7: nothing in src/model touches the browser's storage", () => {
  const dir = join(root, "model");
  for (const name of readdirSync(dir, { recursive: true }).filter((entry) => entry.endsWith(".js"))) {
    const hit = codeLines(join(dir, name)).find((line) => /\b(localStorage|sessionStorage)\b/.test(line));
    assert.equal(hit, undefined, `src/model/${name} uses the browser's storage: ${hit}`);
  }
});

test("G7: the two storage adapters live in src/storage", () => {
  for (const name of ["catalogue-storage.js", "settings-storage.js"]) {
    assert.ok(existsSync(join(root, "storage", name)), `src/storage/${name} is missing`);
    assert.equal(existsSync(join(root, "model", name)), false, `src/model/${name} should have moved`);
  }
});

test("G7: the model does not depend on the storage layer", () => {
  const dir = join(root, "model");
  for (const name of readdirSync(dir, { recursive: true }).filter((entry) => entry.endsWith(".js"))) {
    const hit = codeLines(join(dir, name)).find((line) => /\bfrom\s+["'][^"']*\/storage\//.test(line));
    assert.equal(hit, undefined, `src/model/${name} imports from the storage layer: ${hit}`);
  }
});
