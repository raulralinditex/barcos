import test from "node:test";
import assert from "node:assert/strict";

import { escapeHtml } from "../src/ui/escape.js";

test("escapeHtml escapes each HTML text and attribute metacharacter", () => {
  for (const [input, expected] of [
    ["&", "&amp;"],
    ["<", "&lt;"],
    [">", "&gt;"],
    ['"', "&quot;"],
    ["'", "&#39;"],
  ]) assert.equal(escapeHtml(input), expected);
});

test("escapeHtml renders markup and attribute breakouts as literal text", () => {
  assert.equal(escapeHtml('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
  assert.equal(escapeHtml('\"><script>'), '&quot;&gt;&lt;script&gt;');
  assert.equal(escapeHtml('" onmouseover="x'), '&quot; onmouseover=&quot;x');
  assert.equal(escapeHtml("' onmouseover='x"), '&#39; onmouseover=&#39;x');
});

test("escapeHtml coerces values without decoding entities or changing Unicode", () => {
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
  assert.equal(escapeHtml(42), "42");
  assert.equal(escapeHtml("&lt;"), "&amp;lt;");
  assert.equal(escapeHtml("Santa María — 船"), "Santa María — 船");
  assert.equal(escapeHtml("Golden Hind & Co."), "Golden Hind &amp; Co.");
});
