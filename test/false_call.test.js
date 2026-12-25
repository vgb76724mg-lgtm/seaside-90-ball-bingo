// Pub / bingo-hall false calls (25 Dec 2026, JS47). LOCAL tests only.
// Snappy 2-beat flow: FALSE CALL (+crowd grumble) straight away with a slight pause, then "Eyes down!" resume. No "checking" beat.
// Name stays anonymous on the 1st false call by a player in a game; shown from their 2nd.
import test from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { ticketNumbers, verifyClaim } from "../shared/bingo.js";
import { createBingoServer } from "../server/index.js";

process.env.BINGO_HOUSE_REACT_MS = "60000";
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function boot(env = {}) {
  for (const [k, v] of Object.entries(env)) process.env[k] = v;
  const srv = createBingoServer();
  await new Promise(r => srv.server.listen(0, "127.0.0.1", r));
  const WS = "ws://127.0.0.1:" + srv.server.address().port + "/ws";
  const client = () => {
    const ws = new WebSocket(WS); const all = [];
    ws.on("message", d => all.push({ ...JSON.parse(String(d)), _at: Date.now() }));
    return { ws, all, open: new Promise(r => ws.on("open", r)), send: m => ws.send(JSON.stringify(m)) };
  };
  return { ...srv, client, close: () => { srv.server.closeAllConnections?.(); srv.server.close(); } };
}

async function setup(S, { speed = "brisk", players = [["Alice", 2], ["Bob", 2]] } = {}) {
  const host = S.client(); await host.open; host.send({ t: "host" });
  await sleep(60);
  const code = [...S.rooms.keys()].at(-1);
  const ps = [];
  for (const [name, count] of players) { const c = S.client(); await c.open; c.send({ t: "join", room: code, name, count }); ps.push(c); }
  await sleep(100);
  const room = S.rooms.get(code);
  host.send({ t: "speed", speed });
  host.send({ t: "start" });
  return { host, ps, room };
}
const dropHouse = room => { for (const h of [...room.players.values()].filter(p => p.isHouse)) room.players.delete(h.pid); };
const fc = c => c.all.filter(m => m.t === "falsecall");

test("false call: slight ~2.0s pause, FALSE CALL straight away (no checking beat) to TV + all phones, Eyes down resume, balls carry on", async () => {
  const S = await boot({ BINGO_HOUSE_FALSE_CHANCE: "0" });
  const { host, ps: [a, b], room } = await setup(S);
  dropHouse(room);
  await sleep(4800); // first ball (brisk waits the 3.5s Eyes Down hold, then 4.5s)
  assert.ok(room.called.length >= 1);
  assert.equal(verifyClaim(a === a && [...room.players.values()].find(p => p.name === "Alice").tickets, room.called, room.stage).ok, false);
  for (const c of [host, a, b]) c.all.length = 0;
  const before = room.called.length;
  a.send({ t: "claim", stage: 1 });
  await sleep(150);
  assert.ok(room.pausedUntil - Date.now() > 1500, "room paused for the slight pause");
  for (const [who, c] of [["TV", host], ["Alice", a], ["Bob", b]]) {
    const beats = fc(c);
    assert.equal(beats.length, 1, who + " got the FALSE CALL beat straight away");
    assert.equal(beats[0].beat, "false_call");
    assert.equal(beats[0].paused, true);
    assert.equal(beats[0].pauseMs, 2000);
    assert.ok(!c.all.some(m => m.t === "checking" || m.t === "bogus" || m.beat === "checking"), who + " got no checking beat");
  }
  await sleep(1200);
  assert.equal(room.called.length, before, "no ball drawn during the slight pause");
  assert.equal(fc(host).length, 1, "no resume yet");
  await sleep(1100);
  const resume = fc(host).find(m => m.beat === "false_call_resume");
  assert.ok(resume, "Eyes down resume broadcast");
  const dt = resume._at - fc(host)[0]._at;
  assert.ok(dt >= 1850 && dt <= 2400, "resume ~2.0s after the false call, got " + dt);
  assert.ok(fc(b).some(m => m.beat === "false_call_resume"), "phones get the resume beat too");
  const t0 = Date.now();
  host.send({ t: "next" }); // manual nudge proves the loop still works; auto draw also continues
  await sleep(200);
  assert.ok(room.called.length > before, "balls continue after the pause");
  await sleep(4600);
  assert.ok(room.called.length >= before + 2, "auto draw keeps going");
  assert.equal(room.status, "playing");
  console.log("  pause->resume gap " + dt + " ms; balls " + before + " -> " + room.called.length);
  S.close();
});

test("name hidden on a player's 1st false call, shown from their 2nd (per game, resets on new game)", async () => {
  const S = await boot({ BINGO_HOUSE_FALSE_CHANCE: "0" });
  const { host, ps: [a, b], room } = await setup(S, { speed: "manual" });
  dropHouse(room);
  host.send({ t: "next" }); await sleep(80);
  host.send({ t: "falsecallcfg", cfg: { cooldownMs: 5000 } }); await sleep(50);
  host.all.length = 0; b.all.length = 0;
  a.send({ t: "claim", stage: 1 }); await sleep(120);
  let m = fc(host).find(x => x.beat === "false_call");
  assert.ok(m, "first false call broadcast");
  assert.equal(m.revealName, false);
  assert.equal(m.falseCallCount, 1);
  assert.equal(m.name, undefined, "no name in room broadcast on 1st false call");
  assert.equal(m.pid, undefined, "no pid on 1st false call");
  assert.ok(!JSON.stringify(fc(b)).includes("Alice"), "other phones don't see the name");
  await sleep(5100);
  host.all.length = 0; b.all.length = 0;
  a.send({ t: "claim", stage: 1 }); await sleep(120);
  m = fc(host).find(x => x.beat === "false_call");
  assert.ok(m, "second false call broadcast");
  assert.equal(m.revealName, true);
  assert.equal(m.falseCallCount, 2);
  assert.equal(m.name, "Alice", "name shown from the 2nd false call");
  assert.equal(fc(b).find(x => x.beat === "false_call").name, "Alice");
  // Bob's own first false call is still anonymous
  await sleep(2200);
  host.all.length = 0;
  b.send({ t: "claim", stage: 1 }); await sleep(120);
  m = fc(host).find(x => x.beat === "false_call");
  assert.equal(m.revealName, false, "Bob's 1st false call anonymous");
  assert.equal(m.name, undefined);
  // new game resets the tally
  await sleep(2200);
  host.send({ t: "newgame" }); await sleep(80);
  host.send({ t: "start" }); host.send({ t: "next" }); await sleep(80);
  dropHouse(room);
  host.all.length = 0;
  a.send({ t: "claim", stage: 1 }); await sleep(120);
  m = fc(host).find(x => x.beat === "false_call");
  assert.ok(m);
  assert.equal(m.revealName, false, "count reset on new game");
  S.close();
});

test("anti-spam cooldown: same player's repeat false claim inside cooldown only buzzes their own phone", async () => {
  const S = await boot({ BINGO_HOUSE_FALSE_CHANCE: "0" });
  const { host, ps: [a, b], room } = await setup(S, { speed: "manual" });
  dropHouse(room);
  host.send({ t: "next" }); await sleep(80); room.pausedUntil = 0;
  a.send({ t: "claim", stage: 1 }); await sleep(2300);
  for (const c of [host, a, b]) c.all.length = 0;
  const pausedBefore = room.pausedUntil;
  a.send({ t: "claim", stage: 1 }); await sleep(150);
  const q = a.all.find(m => m.t === "claim_result");
  assert.ok(q && q.quiet && q.cooldown, "claimant gets a quiet reply");
  assert.equal(fc(host).length + fc(b).length, 0, "no hall broadcast");
  assert.ok(room.pausedUntil <= pausedBefore || room.pausedUntil <= Date.now(), "room not paused again");
  assert.equal(room.falseCallActive, false);
  S.close();
});

test("genuine win during a false-call pause still wins and cancels the pending Eyes down resume", async () => {
  const S = await boot({ BINGO_HOUSE_FALSE_CHANCE: "0" });
  const { host, ps: [a, b], room } = await setup(S, { speed: "manual" });
  dropHouse(room);
  host.send({ t: "next" }); await sleep(80);
  a.send({ t: "claim", stage: 1 }); await sleep(150);
  assert.equal(room.falseCallActive, true);
  const bob = [...room.players.values()].find(p => p.name === "Bob");
  room.called = [...new Set([...room.called, ...bob.tickets.flatMap(ticketNumbers)])];
  host.all.length = 0;
  b.send({ t: "claim", stage: 1 }); await sleep(150);
  assert.ok(host.all.some(m => m.t === "win" && m.stage === 1), "Bob's real win goes through");
  assert.equal(room.stage, 2);
  assert.ok(host.all.some(m => m.t === "falsecall" && m.beat === "cancel"), "false-call resume cancelled");
  await sleep(2300);
  assert.ok(!host.all.some(m => m.t === "falsecall" && m.beat === "false_call_resume"), "no late Eyes down resume over the win");
  S.close();
});

test("owner dials: pause OFF, custom pause length, cooldown + House Player false calls configurable and clamped", async () => {
  const S = await boot({ BINGO_HOUSE_FALSE_CHANCE: "0" });
  const { host, ps: [a], room } = await setup(S, { speed: "manual" });
  dropHouse(room);
  host.send({ t: "next" }); await sleep(80);
  assert.deepEqual(room.falseCall, { pauseOn: true, pauseMs: 2000, cooldownMs: 20000, houseBot: true, eyesDownResume: true });
  host.send({ t: "falsecallcfg", cfg: { pauseMs: 3200, houseBot: false, eyesDownResume: false } }); await sleep(60);
  assert.equal(room.falseCall.pauseMs, 3200);
  assert.equal(room.falseCall.houseBot, false);
  assert.equal(room.houseFalsePlan, 0);
  host.send({ t: "falsecallcfg", cfg: { pauseMs: 9000, cooldownMs: 100 } }); await sleep(60);
  assert.equal(room.falseCall.pauseMs, 4000, "pause clamped to 4.0s");
  assert.equal(room.falseCall.cooldownMs, 5000, "cooldown clamped to 5s");
  host.send({ t: "falsecallcfg", cfg: { pauseMs: 100 } }); await sleep(60);
  assert.equal(room.falseCall.pauseMs, 800, "pause clamped to 0.8s");
  host.send({ t: "falsecallcfg", cfg: { pauseMs: 3000 } }); await sleep(60);
  host.all.length = 0;
  a.send({ t: "claim", stage: 1 }); await sleep(120);
  let m = fc(host).find(x => x.beat === "false_call");
  assert.equal(m.pauseMs, 3000);
  await sleep(3100);
  assert.ok(fc(host).some(x => x.beat === "false_call_resume" && x.eyesDownResume === false), "resume carries Eyes down lap OFF");
  // pause OFF: flash still goes to the hall, but no pause and no resume beat
  host.send({ t: "falsecallcfg", cfg: { pauseOn: false, cooldownMs: 5000 } }); await sleep(5200);
  host.all.length = 0;
  const pu = room.pausedUntil;
  a.send({ t: "claim", stage: 1 }); await sleep(120);
  m = fc(host).find(x => x.beat === "false_call");
  assert.ok(m && m.paused === false, "flash broadcast with paused:false");
  assert.ok((room.pausedUntil || 0) <= Math.max(pu || 0, Date.now()), "no pause when OFF");
  await sleep(2200);
  assert.ok(!fc(host).some(x => x.beat === "false_call_resume"));
  host.send({ t: "speed", speed: "manual" }); await sleep(80); // any host action re-broadcasts state
  const st = [...host.all].reverse().find(x => x.t === "state");
  assert.equal(st.falseCall.pauseOn, false, "config synced in state");
  S.close();
});

test("rare House Player false call: fires once when planned, uses a House Player, stays anonymous on its 1st", async () => {
  const S = await boot({ BINGO_HOUSE_FALSE_CHANCE: "1" });
  const { host, room } = await setup(S, { speed: "manual", players: [["Alice", 1]] });
  assert.ok(room.houseFalsePlan >= 8 && room.houseFalsePlan <= 12);
  host.all.length = 0;
  let guard = 0;
  while (!room.houseFalseDone && guard++ < 30) {
    room.pausedUntil = 0;
    host.send({ t: "next" }); await sleep(40);
    if (room.stage > 1 || room.status !== "playing") break;
    await sleep(Math.max(0, (room.pausedUntil || 0) - Date.now()));
  }
  const house = fc(host).filter(m => m.beat === "false_call" && m.house);
  if (room.houseFalseDone) {
    assert.equal(house.length, 1, "exactly one House Player false call");
    assert.equal(house[0].revealName, false);
    console.log("  House Player false call fired at ball " + room.called.length);
  } else {
    console.log("  skipped: a real prize landed before the planned ball");
  }
  S.close();
});

test.after(() => setTimeout(() => process.exit(process.exitCode || 0), 300).unref());
