import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function loadTicketView() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bingo-tv-"));
  const src = fs.readFileSync(path.join(root, "public/js/ticket-view.js"), "utf8")
    .replace('from "/shared/bingo.js"', 'from ' + JSON.stringify(pathToFileURL(path.join(root, "shared/bingo.js")).href))
    .replace('from "/js/prevCalls.js"', 'from ' + JSON.stringify(pathToFileURL(path.join(root, "public/js/prevCalls.js")).href));
  const file = path.join(dir, "ticket-view.js");
  fs.writeFileSync(file, src);
  // prevCalls imports drum by absolute path
  const drum = fs.readFileSync(path.join(root, "public/js/drum.js"), "utf8");
  fs.writeFileSync(path.join(dir, "drum.js"), drum);
  const prev = fs.readFileSync(path.join(root, "public/js/prevCalls.js"), "utf8")
    .replace('from "/js/drum.js"', 'from "./drum.js"');
  fs.writeFileSync(path.join(dir, "prevCalls.js"), prev);
  const rewritten = fs.readFileSync(file, "utf8").replace(JSON.stringify(pathToFileURL(path.join(root, "public/js/prevCalls.js")).href), '"./prevCalls.js"');
  fs.writeFileSync(file, rewritten);
  return import(pathToFileURL(file).href);
}

const { TicketView } = await loadTicketView();

function ticketWith(nums) {
  // 3x9 ticket; put the numbers we care about in the first row, rest null
  const row = (a) => { const r = Array(9).fill(null); a.forEach((n, i) => { r[i] = n; }); return r; };
  return [row(nums.slice(0, 5)), row(nums.slice(5, 10)), row(nums.slice(10, 15))];
}

function view(nums) {
  const tv = new TicketView({ innerHTML: "" });
  tv.tickets = [ticketWith(nums)];
  tv.autoDab = true;
  return tv;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

test("Ball 1 is not auto-dabbed immediately or after 1200ms", async () => {
  const tv = view([11, 22, 33, 44, 55]);
  tv.setCalled([11]);
  assert.equal(tv.dabbed.has(11), false, "ball 1 not dabbed at 0ms");
  await sleep(1300);
  assert.equal(tv.dabbed.has(11), false, "ball 1 still not dabbed after 1200ms");
  tv.clearDabs();
});

test("Ball 2: ball 1 stays open at 0ms and 500ms, then auto-dabs at 1200ms; ball 2 stays open", async () => {
  const tv = view([11, 22, 33, 44, 55]);
  tv.setCalled([11]);
  await sleep(50);
  tv.setCalled([11, 22]);
  assert.equal(tv.dabbed.has(11), false, "ball 1 not dabbed when ball 2 arrives");
  // delayed reveal / state refresh with the same length must not dab early or reset the timer
  await sleep(500);
  tv.setCalled([11, 22]);
  assert.equal(tv.dabbed.has(11), false, "ball 1 not dabbed at 500ms");
  await sleep(800);
  assert.equal(tv.dabbed.has(11), true, "ball 1 auto-dabbed once 1200ms elapses as ball 2 is spoken");
  assert.equal(tv.dabbed.has(22), false, "ball 2 stays undabbed");
  tv.clearDabs();
});

test("manual dab before 1200ms sticks, and game end sweeps immediately", async () => {
  const tv = view([11, 22, 33, 44, 55]);
  tv.setCalled([11]);
  tv.setCalled([11, 22]);
  tv.toggle(11); // player spots and dabs ball 1 themselves
  assert.equal(tv.dabbed.has(11), true);
  await sleep(1300);
  assert.equal(tv.dabbed.has(11), true);
  assert.equal(tv.dabbed.has(22), false, "current ball still open after the delayed sweep");

  tv.setCalled([11, 22, 33]);
  assert.equal(tv.dabbed.has(22), false, "ball 2 not dabbed at the instant ball 3 arrives");
  tv.setCalled([11, 22, 33], { ended: true });
  assert.equal(tv.dabbed.has(22), true, "game end sweeps earlier missed balls immediately");
  assert.equal(tv.dabbed.has(33), true, "game end sweeps the final ball immediately");
  tv.clearDabs();
});

test("turning Auto-Dab off cancels a pending delayed sweep", async () => {
  const tv = view([11, 22, 33, 44, 55]);
  tv.setCalled([11]);
  tv.setCalled([11, 22]);
  tv.setAuto(false);
  await sleep(1300);
  assert.equal(tv.dabbed.has(11), false, "cancelled timer must not dab");
});

test("Highlight last number defaults off", () => {
  const opts = fs.readFileSync(path.join(root, "public/js/options.js"), "utf8");
  const tvsrc = fs.readFileSync(path.join(root, "public/js/ticket-view.js"), "utf8");
  assert.match(opts, /lastCalled: false/);
  assert.match(tvsrc, /lastCalled: false/);
  assert.match(tvsrc, /AUTO_DAB_NEXT_CALL_MS = 1200/);
});
