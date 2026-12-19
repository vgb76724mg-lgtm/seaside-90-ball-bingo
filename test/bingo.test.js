import test from "node:test";
import assert from "node:assert/strict";
import { generateStrip, generateTickets, makeDraw, verifyClaim, isValidTicket, ticketNumbers, COL_RANGES, CALLS, makeRng } from "../shared/bingo.js";
import { qrMatrix } from "../shared/qr.js";

test("UK 90-ball ticket: 3x9, 5 per row, 15 unique, column ranges, sorted vertically (500 strips)", () => {
  for (let s = 0; s < 500; s++) {
    const strip = generateStrip();
    assert.equal(strip.length, 6);
    for (const t of strip) {
      assert.equal(t.length, 3);
      for (const row of t) { assert.equal(row.length, 9); assert.equal(row.filter(n => n != null).length, 5); }
      const nums = ticketNumbers(t);
      assert.equal(nums.length, 15); assert.equal(new Set(nums).size, 15);
      for (let c = 0; c < 9; c++) {
        const col = [t[0][c], t[1][c], t[2][c]].filter(n => n != null);
        assert.ok(col.length >= 1, "every column has at least one number");
        for (const n of col) assert.ok(n >= COL_RANGES[c][0] && n <= COL_RANGES[c][1], "col " + c + " range " + n);
        for (let i = 1; i < col.length; i++) assert.ok(col[i] > col[i - 1], "sorted top-to-bottom");
      }
      assert.ok(isValidTicket(t));
    }
  }
});

test("6-ticket strip uses every number 1-90 exactly once", () => {
  for (let s = 0; s < 500; s++) {
    const all = generateStrip().flatMap(ticketNumbers).sort((a, b) => a - b);
    assert.deepEqual(all, Array.from({ length: 90 }, (_, i) => i + 1));
  }
});

test("1, 2, 3 and 6 ticket options: right count, no repeats across a player's tickets", () => {
  for (const n of [1, 2, 3, 6]) {
    const ts = generateTickets(n);
    assert.equal(ts.length, n);
    const nums = ts.flatMap(ticketNumbers);
    assert.equal(new Set(nums).size, nums.length);
  }
});

test("Fisher-Yates draw: 90 unique balls 1-90, roughly uniform, seedable", () => {
  const first = new Array(91).fill(0);
  for (let s = 0; s < 9000; s++) {
    const d = makeDraw();
    assert.equal(d.length, 90); assert.equal(new Set(d).size, 90);
    assert.ok(d.every(n => Number.isInteger(n) && n >= 1 && n <= 90));
    first[d[0]]++;
  }
  for (let n = 1; n <= 90; n++) assert.ok(first[n] > 40 && first[n] < 180, "first-ball count for " + n + " = " + first[n]);
  assert.deepEqual(makeDraw(makeRng(42)), makeDraw(makeRng(42)));
});

test("claims: 1 line, 2 lines, full house — accepts valid, rejects bogus", () => {
  const [t] = generateTickets(1);
  const r = i => t[i].filter(n => n != null);
  const [r0, r1, r2] = [r(0), r(1), r(2)];
  assert.equal(verifyClaim([t], [], 1).ok, false);
  assert.equal(verifyClaim([t], r0.slice(0, 4), 1).ok, false);
  assert.equal(verifyClaim([t], [r0[0], r1[0], r2[0], r0[1], r1[1]], 1).ok, false);
  assert.equal(verifyClaim([t], r0, 1).ok, true);
  assert.equal(verifyClaim([t], r2, 1).ok, true);
  assert.equal(verifyClaim([t], r0, 2).ok, false);
  assert.equal(verifyClaim([t], [...r0, ...r2], 2).ok, true);
  assert.equal(verifyClaim([t], [...r0, ...r1], 3).ok, false);
  assert.equal(verifyClaim([t], [...r0, ...r1, ...r2].slice(1), 3).ok, false);
  assert.equal(verifyClaim([t], [...r0, ...r1, ...r2], 3).ok, true);
  const others = Array.from({ length: 90 }, (_, i) => i + 1).filter(n => !ticketNumbers(t).includes(n));
  assert.equal(verifyClaim([t], others, 1).ok, false);
});

test("two lines must be on the SAME ticket", () => {
  const [a, b] = generateTickets(2);
  const called = [...a[0].filter(n => n != null), ...b[1].filter(n => n != null)];
  assert.equal(verifyClaim([a, b], called, 1).ok, true);
  assert.equal(verifyClaim([a, b], called, 2).ok, false);
});

test("90 original caller lines present", () => {
  for (let n = 1; n <= 90; n++) assert.ok(typeof CALLS[n] === "string" && CALLS[n].length > 3, "call " + n);
});

test("offline QR encoder gives a square matrix", () => {
  const m = qrMatrix("http://192.168.1.20:8090/ticket?room=ABCD");
  assert.ok(m.length >= 21 && m.every(row => row.length === m.length));
});
