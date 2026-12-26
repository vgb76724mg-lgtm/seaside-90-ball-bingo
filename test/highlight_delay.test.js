import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tv = fs.readFileSync(path.join(root, "public/js/ticket-view.js"), "utf8");
const opts = fs.readFileSync(path.join(root, "public/js/options.js"), "utf8");

test("Highlight delay defaults to 5.0s, clamped 0-10s in 0.5s steps", () => {
  assert.match(tv, /HIGHLIGHT_DELAY_DEFAULT_MS = 5000/);
  assert.match(tv, /HIGHLIGHT_DELAY_MAX_MS = 10000/);
  assert.match(tv, /Math\.round\(v \/ 500\) \* 500/);
});

test("Helper ring waits for the delay; dabbed numbers never ring; delay 0 keeps the old look", () => {
  assert.match(tv, /const ring = this\.highlightDelayMs <= 0 \? \(open && n !== last\) : \(open && this\._highlightReady\(n\)\)/);
  assert.match(tv, /const open = this\.called\.has\(n\) && !this\.dabbed\.has\(n\)/);
  // tapping is untouched: toggle() dabs straight away
  assert.match(tv, /cell\.addEventListener\("click", \(\) => this\.toggle\(n\)\)/);
});

test("Owner Highlight delay dial sits behind PIN 4444 in the ticket options menu", () => {
  assert.match(opts, /mountHighlightDelayDial/);
  assert.match(opts, /!== "4444"/);
  assert.match(opts, /min="0" max="10" step="0\.5"/);
  assert.match(opts, /Highlight delay/);
});

test("Highlight delay is capped just under the gap to the next ball (Brisk), stays 5.0s on Medium", () => {
  assert.match(tv, /_hlDelay\(\)/);
  assert.match(tv, /iv - 500/);
  assert.match(tv, /setCallInterval\(ms\)/);
});
