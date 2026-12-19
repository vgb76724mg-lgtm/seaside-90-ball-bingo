// Multi-ticket upgrade tests: counts 1–6 validity, no duplicates within a player's set, server-side count validation,
// host max-tickets dial, and changing ticket count only between games.
import test from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { generateTickets, generateStrip, isValidTicket, ticketNumbers, isValidCount, ticketToGo } from "../shared/bingo.js";
import { createBingoServer } from "../server/index.js";

test("counts 1–6: every ticket valid, right count, no duplicate numbers within a player's set", () => {
  for (const n of [1, 2, 3, 4, 5, 6]) {
    for (let s = 0; s < 300; s++) {
      const ts = generateTickets(n);
      assert.equal(ts.length, n, "count " + n);
      assert.ok(ts.every(isValidTicket), "valid tickets for count " + n);
      const nums = ts.flatMap(ticketNumbers);
      assert.equal(nums.length, 15 * n);
      assert.equal(new Set(nums).size, nums.length, "no duplicates across a player's " + n + " tickets");
    }
  }
});

test("6 tickets = a full strip covering 1–90 exactly once", () => {
  for (let s = 0; s < 200; s++) {
    const all = generateTickets(6).flatMap(ticketNumbers).sort((a, b) => a - b);
    assert.deepEqual(all, Array.from({ length: 90 }, (_, i) => i + 1));
  }
  assert.equal(generateStrip().length, 6);
});

test("isValidCount accepts only integers 1–6", () => {
  for (const n of [1, 2, 3, 4, 5, 6]) assert.ok(isValidCount(n));
  for (const n of [0, 7, -1, 2.5, "4", null, undefined, NaN, true, [3]]) assert.equal(isValidCount(n), false, String(n));
});

test("ticketToGo: stage-aware numbers needed", () => {
  const [t] = generateTickets(1);
  const row = i => t[i].filter(n => n != null);
  assert.equal(ticketToGo(t, [], 1), 5);
  assert.equal(ticketToGo(t, row(0).slice(0, 4), 1), 1);
  assert.equal(ticketToGo(t, row(0), 1), 0);
  assert.equal(ticketToGo(t, row(0), 2), 5);
  assert.equal(ticketToGo(t, [...row(0), ...row(1)], 2), 0);
  assert.equal(ticketToGo(t, [...row(0), ...row(1)], 3), 5);
});

// ---------- server ----------
const { server, rooms } = createBingoServer();
await new Promise(r => server.listen(0, "127.0.0.1", r));
const WS = "ws://127.0.0.1:" + server.address().port + "/ws";
function client() {
  const ws = new WebSocket(WS); const q = []; const waiters = [];
  ws.on("message", d => { const m = JSON.parse(String(d)); const i = waiters.findIndex(w => w.pred(m)); if (i >= 0) { const w = waiters.splice(i, 1)[0]; w.res(m); } else q.push(m); });
  return {
    ws, open: new Promise(r => ws.on("open", r)),
    send: m => ws.send(JSON.stringify(m)),
    wait: (pred, ms = 3000) => new Promise((res, rej) => { const i = q.findIndex(pred); if (i >= 0) return res(q.splice(i, 1)[0]); const w = { pred, res }; waiters.push(w); setTimeout(() => rej(new Error("timeout")), ms); }),
    drain: () => { q.length = 0; },
  };
}

test("server rejects ticket counts 0, 7 and non-integers on join and on change; accepts 1–6", async () => {
  const host = client(); await host.open; host.send({ t: "host" });
  const code = (await host.wait(m => m.t === "hosted")).code;
  for (const bad of [0, 7, 2.5, "4", -1, 6.0001, null]) {
    const c = client(); await c.open; c.send({ t: "join", room: code, name: "Bad", count: bad });
    const e = await c.wait(m => m.t === "error");
    assert.equal(e.code, "bad_count", "join count " + JSON.stringify(bad));
    c.ws.close();
  }
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const c = client(); await c.open; c.send({ t: "join", room: code, name: "P" + n, count: n });
    const t = await c.wait(m => m.t === "tickets");
    assert.equal(t.tickets.length, n);
    assert.equal(new Set(t.tickets.flatMap(ticketNumbers)).size, 15 * n);
    if (n === 5) {
      for (const bad of [0, 7, 4.5, "3"]) {
        c.send({ t: "tickets", count: bad });
        const r = await c.wait(m => m.t === "count_result");
        assert.equal(r.ok, false); assert.equal(r.code, "bad_count");
      }
      c.send({ t: "tickets", count: 4 });
      const t4 = await c.wait(m => m.t === "tickets");
      assert.equal(t4.tickets.length, 4);
    }
    c.ws.close();
  }
  host.ws.close();
});

test("ticket count can't change mid-game (friendly next-game note) but can change between games; host max dial", async () => {
  const host = client(); await host.open; host.send({ t: "host" });
  const code = (await host.wait(m => m.t === "hosted")).code;
  const room = rooms.get(code);
  const p = client(); await p.open; p.send({ t: "join", room: code, name: "Grandma", count: 5 });
  await p.wait(m => m.t === "tickets");
  // host max dial
  host.send({ t: "maxtickets", max: 4 });
  const trimmed = await p.wait(m => m.t === "tickets");
  assert.equal(trimmed.tickets.length, 4, "player above the new max is trimmed between games");
  p.send({ t: "tickets", count: 6 });
  const over = await p.wait(m => m.t === "count_result");
  assert.equal(over.ok, false); assert.equal(over.code, "over_max");
  host.send({ t: "maxtickets", max: 9 }); // invalid dial ignored
  host.send({ t: "maxtickets", max: 6 });
  await host.wait(m => m.t === "state" && m.maxTickets === 6);
  p.send({ t: "tickets", count: 5 });
  assert.equal((await p.wait(m => m.t === "tickets")).tickets.length, 5);
  // mid-game
  host.send({ t: "speed", speed: "manual" }); host.send({ t: "start" }); host.send({ t: "next" });
  await p.wait(m => m.t === "state" && m.called.length === 1);
  p.drain();
  p.send({ t: "tickets", count: 2 });
  const locked = await p.wait(m => m.t === "count_result");
  assert.equal(locked.ok, false); assert.equal(locked.code, "mid_game"); assert.match(locked.msg, /next game/);
  assert.equal([...room.players.values()].find(p => !p.isHouse).tickets.length, 5);
  // play to full house
  let guard = 0;
  while (room.status !== "over" && guard++ < 200) {
    const pl = [...room.players.values()].find(p => !p.isHouse);
    host.send({ t: "next" });
    await new Promise(r => setTimeout(r, 5));
    if (room.status === "playing" && room.called.length > 5) { p.send({ t: "claim", stage: room.stage }); await new Promise(r => setTimeout(r, 5)); }
    void pl;
  }
  assert.equal(room.status, "over");
  p.send({ t: "tickets", count: 3 });
  const after = await p.wait(m => m.t === "tickets" && m.tickets.length === 3);
  assert.equal(after.count, 3, "between games (after Full House) the count can change");
  host.send({ t: "newgame" });
  const fresh = await p.wait(m => m.t === "tickets" && m.gameId === 2);
  assert.equal(fresh.tickets.length, 3);
  p.ws.close(); host.ws.close();
});

test.after(() => { server.closeAllConnections?.(); server.close(); setTimeout(() => process.exit(process.exitCode || 0), 200).unref(); });
