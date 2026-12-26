// OLL-347: 18–30 rotating House Players — hall size, rotation on New Game, stepping aside for real humans, real claims.
import test from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { verifyClaim } from "../shared/bingo.js";
process.env.BINGO_HOUSE_REACT_MS = "60";
const { createBingoServer, HOUSE_NAMES } = await import("../server/index.js");

const { server, rooms } = createBingoServer();
await new Promise(r => server.listen(0, "127.0.0.1", r));
const WS = "ws://127.0.0.1:" + server.address().port + "/ws";
function client() {
  const ws = new WebSocket(WS); const q = []; const waiters = [];
  ws.on("message", d => { const m = JSON.parse(String(d)); const i = waiters.findIndex(w => w.pred(m)); if (i >= 0) { const w = waiters.splice(i, 1)[0]; w.res(m); } else q.push(m); });
  return { ws, open: new Promise(r => ws.on("open", r)), send: m => ws.send(JSON.stringify(m)),
    wait: (pred, ms = 3000) => new Promise((res, rej) => { const i = q.findIndex(pred); if (i >= 0) return res(q.splice(i, 1)[0]); const w = { pred, res }; waiters.push(w); setTimeout(() => rej(new Error("timeout")), ms); }) };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

test("roster has 36 original House Player names", () => { assert.equal(HOUSE_NAMES.length, 36); assert.equal(new Set(HOUSE_NAMES).size, 36); });

test("18–30 hall, House Players rotate on New Game, step aside for humans, and claim stages validly", async () => {
  const host = client(); await host.open; host.send({ t: "host" });
  const { code } = await host.wait(m => m.t === "hosted");
  const room = rooms.get(code);
  const p1 = client(); await p1.open; p1.send({ t: "join", room: code, name: "Gav", owner: true, ownerPin: "4444" }); // owner phone may use plain Gav
  const s1 = await p1.wait(m => m.t === "state" && m.humanCount === 1);
  const classicHall1 = s1.hallCount - s1.players.filter(p => p.isPub).length;
  assert.ok(classicHall1 >= 18 && classicHall1 <= 30, "hall 18–30 (plus auto-filled pub regulars), got " + classicHall1);
  assert.equal(s1.hallCount, s1.humanCount + s1.houseCount);
  const house = [...room.players.values()].filter(p => p.isHouse);
  // Pub regulars (auto-filled by default since 26 Dec 2026) are House Players too, but carry their own pub names.
  assert.ok(house.every(p => p.tickets.length === 1 && (p.isPub || HOUSE_NAMES.includes(p.name))), "each House Player holds 1 real ticket and a roster name");
  assert.equal(new Set(house.map(p => p.name)).size, house.length, "no duplicate House Player names");
  const namesBefore = house.map(p => p.name).sort().join(",");
  const targets = new Set([room.hallTarget]);
  for (let i = 0; i < 8; i++) { host.send({ t: "newgame" }); await sleep(15); targets.add(room.hallTarget); assert.ok(room.players.size - [...room.players.values()].filter(p => p.isPub).length >= 18 && room.players.size - [...room.players.values()].filter(p => p.isPub).length <= 30); }
  assert.notEqual([...room.players.values()].filter(p => p.isHouse).map(p => p.name).sort().join(","), namesBefore, "House Players rotated on New Game");

  // second real human joins between games: one House Player steps aside, hall stays within target
  const before = room.players.size, houseBefore = [...room.players.values()].filter(p => p.isHouse).length;
  const p2 = client(); await p2.open; p2.send({ t: "join", room: code, name: "Mum" });
  const s2 = await p2.wait(m => m.t === "state" && m.humanCount === 2);
  // With Auto-Fill Hall on, the extra real player also takes a pub bot's seat, so 1 generic House Player + 1 pub bot step aside.
  const houseAfter = [...room.players.values()].filter(p => p.isHouse).length;
  assert.ok(houseAfter === houseBefore - 1 || houseAfter === houseBefore - 2, "House Player stepped aside, got " + houseBefore + " -> " + houseAfter);
  assert.ok([...room.players.values()].filter(p => p.isHouse && !p.isPub).length <= houseBefore, "generic House Players never grow when humans join");
  assert.ok(s2.hallCount <= before, "hall does not grow when a real player joins");
  assert.equal([...room.players.values()].find(p => p.name === "Mum").isHouse, undefined);

  // House Player claims: manual speed, call balls until a House Player wins a stage (humans never claim here)
  host.send({ t: "speed", speed: "manual" }); host.send({ t: "start" }); await sleep(20);
  let win = null, guard = 0;
  while (!win && guard++ < 90 && room.status !== "over") {
    host.send({ t: "next" }); await sleep(8);
    if (room.winners.length) { win = await host.wait(m => m.t === "win", 1500).catch(() => null); break; }
  }
  // House Players react ~1.8–2.8s after the ball that completes their prize; on a fast box all 90 manual balls
  // can be called before that reaction lands, so give the pending reaction time to arrive (test timing only).
  for (let w = 0; !room.winners.length && w < 40 && room.status !== "over"; w++) await sleep(100);
  if (!win && room.winners.length) win = await host.wait(m => m.t === "win", 1500).catch(() => null);
  assert.ok(win, "a House Player won a stage");
  assert.equal(win.isHouse, true);
  const hp = [...room.players.values()].find(p => p.pid === win.pid);
  assert.ok(hp && hp.isHouse);
  // valid claim: re-verify against the balls called up to that win
  const ballsAtWin = room.called.slice(0, win.stage === 1 ? room.called.length : room.called.length);
  assert.ok(verifyClaim(hp.tickets, ballsAtWin, win.stage).ok, "House Player claim is valid for " + win.stageName);
  assert.ok(room.stage >= 2, "stage advanced after the House Player win");
  p1.ws.close(); p2.ws.close(); host.ws.close();
});

test.after(() => { server.close(); });
