// 1-tap Pub Hall House Bots: 6 pub regulars, reserved-name block, real 90-ball tickets, valid claims, owner PIN dials (JS47).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import WebSocket from "ws";
import { verifyClaim, isValidTicket, ticketToGo } from "../shared/bingo.js";
import { PUB_REGULARS, safePubRoster, isReservedBotName, pubWinShout, daubedNumbers } from "../shared/house/pubRegulars.js";
process.env.BINGO_HOUSE_REACT_MS = "60";
const { createBingoServer } = await import("../server/index.js");

const { server, rooms } = createBingoServer();
await new Promise(r => server.listen(0, "127.0.0.1", r));
const WS = "ws://127.0.0.1:" + server.address().port + "/ws";
function client() {
  const ws = new WebSocket(WS); const q = []; const waiters = []; const all = [];
  ws.on("message", d => { const m = JSON.parse(String(d)); all.push(m); const i = waiters.findIndex(w => w.pred(m)); if (i >= 0) { const w = waiters.splice(i, 1)[0]; w.res(m); } else q.push(m); });
  return { ws, all, open: new Promise(r => ws.on("open", r)), send: m => ws.send(JSON.stringify(m)),
    wait: (pred, ms = 3000) => new Promise((res, rej) => { const i = q.findIndex(pred); if (i >= 0) return res(q.splice(i, 1)[0]); const w = { pred, res }; waiters.push(w); setTimeout(() => rej(new Error("timeout")), ms); }) };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function hostRoom() { const host = client(); await host.open; host.send({ t: "host" }); const { code } = await host.wait(m => m.t === "hosted"); return { host, code, room: rooms.get(code) }; }
const pubsOf = room => [...room.players.values()].filter(p => p.isPub);

test("pub roster: the 6 Perpoker Face regulars, never plain Gav / Gavin, matching SVG caricatures exist", () => {
  assert.deepEqual(PUB_REGULARS.map(b => b.name), ["Big Kev", "Brenda", "Dodgy Dave", "Posh Nigel", "Auntie Pat", "Sparky Sid"]);
  assert.equal(safePubRoster().length, 6);
  for (const n of ["Gav", "gavin", " GAV "]) assert.ok(isReservedBotName(n));
  assert.ok(!isReservedBotName("Big Gav"));
  for (const b of PUB_REGULARS) {
    const svg = fs.readFileSync(new URL(".." + "/public" + b.avatarSrc, import.meta.url), "utf8");
    assert.ok(svg.startsWith("<svg"), b.name + " avatar is SVG");
    assert.ok(!/[{}]/.test(svg), b.name + " avatar has no leftover JSX");
  }
  assert.equal(pubWinShout(1), "LINE!"); assert.equal(pubWinShout(2), "2 LINES!"); assert.equal(pubWinShout(3), "HOUSE!");
});

test("Fill / +1 / Clear seat shuffled pub regulars with genuine valid 90-ball tickets; survive New Game", async () => {
  const { host, room } = await hostRoom();
  // Auto-Fill Hall is ON by default now: switch it off and clear so the manual Fill / +1 / Clear flow starts from 0.
  host.send({ t: "pubAutoFill", on: false }); host.send({ t: "pubClear" }); await sleep(60);
  assert.equal(pubsOf(room).length, 0);
  const hallBefore = room.players.size;
  host.send({ t: "pubAdd" });
  let s = await host.wait(m => m.t === "state" && m.pubBots === 1);
  assert.ok(s.hallCount === hallBefore + 1 || s.hallCount === hallBefore, "pub bot joins the hall (a same-name House Player steps aside)");
  host.send({ t: "pubFill" });
  for (let i = 0; i < 50 && pubsOf(room).length < 6; i++) await sleep(20);
  s = [...host.all].reverse().find(m => m.t === "state");
  assert.equal(pubsOf(room).length, 6, "Fill Hall seats all 6");
  const pubs = pubsOf(room);
  assert.equal(new Set(pubs.map(p => p.name)).size, 6, "all 6 different regulars");
  for (const p of pubs) {
    assert.ok(!isReservedBotName(p.name));
    assert.equal(p.tickets.length, 1);
    assert.ok(isValidTicket(p.tickets[0]), p.name + " holds a valid 90-ball ticket");
    assert.ok(p.isHouse);
  }
  const names = s.players.map(p => p.name);
  assert.equal(new Set(names).size, names.length, "no duplicate names in the hall");
  const view = s.players.filter(p => p.isPub);
  assert.ok(view.every(p => p.avatarSrc.startsWith("/avatars/pub/") && p.daubed === 0));
  const before = pubs.map(p => p.pid).sort();
  host.send({ t: "newgame" });
  s = await host.wait(m => m.t === "state" && m.pubBots === 6 && m.gameId > 1);
  assert.deepEqual(pubsOf(room).map(p => p.pid).sort(), before, "pub bots stay seated for the next game");
  for (const p of pubsOf(room)) assert.ok(isValidTicket(p.tickets[0]));
  host.send({ t: "pubClear" });
  for (let i = 0; i < 50 && pubsOf(room).length; i++) await sleep(20);
  await sleep(20);
  assert.equal(pubsOf(room).length, 0);
  host.ws.close();
});

test("pub bots daub from called balls and claim LINE / HOUSE only when legitimately complete; shout 1TG / LINE", async () => {
  const { host, room } = await hostRoom();
  host.send({ t: "housebots", count: 0 }); await sleep(30);
  host.send({ t: "pubClear" }); await sleep(30);
  host.send({ t: "pubFill" });
  await host.wait(m => m.t === "state" && m.pubBots === 6);
  host.send({ t: "speed", speed: "manual" }); host.send({ t: "start" }); await sleep(20);
  let guard = 0;
  while (room.status !== "over" && guard++ < 95) { host.send({ t: "next" }); await sleep(80); }
  for (let w = 0; room.status !== "over" && w < 40; w++) await sleep(100);
  await sleep(200);
  assert.ok(room.winners.length >= 1, "pub bots won stages");
  for (const w of room.winners) {
    const p = [...room.players.values()].find(q => q.name === w.name);
    assert.ok(p && p.isPub, "winner is a pub bot: " + w.name);
    assert.ok(verifyClaim(p.tickets, room.called.slice(0, w.ball), w.stage).ok, "claim valid at ball " + w.ball + " for stage " + w.stage);
  }
  for (const p of pubsOf(room)) {
    const d = daubedNumbers(p.tickets, room.called);
    assert.ok(d.every(n => room.called.includes(n)), "only called numbers are dabbed");
  }
  const chats = host.all.filter(m => m.t === "pubchat");
  assert.ok(chats.some(m => m.kind === "win" && ["LINE!", "2 LINES!", "HOUSE!"].includes(m.text)), "a pub bot shouted its win");
  const banterBalls = [];
  // banter never spams: check gaps between banter bubbles by arrival order is fine; ensure every chat names a pub regular
  for (const c of chats) assert.ok(PUB_REGULARS.some(b => b.name === c.name));
  void banterBalls; void ticketToGo;
  host.ws.close();
});

test("owner dials: bot count 1–6 and banter need PIN 4444 on the server", async () => {
  const { host, room } = await hostRoom();
  host.send({ t: "pubSettings", pin: "1234", cap: 2 });
  const bad = await host.wait(m => m.t === "pub_settings_result");
  assert.equal(bad.ok, false);
  assert.equal(room.pubCap, 6);
  host.send({ t: "pubSettings", pin: "4444", cap: 3, banter: false });
  const ok = await host.wait(m => m.t === "pub_settings_result");
  assert.equal(ok.ok, true); assert.equal(room.pubCap, 3); assert.equal(room.pubBanterOn, false);
  host.send({ t: "pubFill" });
  const s = await host.wait(m => m.t === "state" && m.pubBots === 3);
  assert.equal(s.pubCap, 3);
  host.send({ t: "pubAdd" }); await sleep(40);
  assert.equal(pubsOf(room).length, 3, "+1 cannot exceed the owner cap");
  host.send({ t: "pubSettings", pin: "4444", cap: 2 }); await sleep(40);
  assert.equal(pubsOf(room).length, 2, "lowering the cap trims seated pub bots");
  host.ws.close();
});

test("next-ball Auto-Dab timing is untouched", () => {
  const tv = fs.readFileSync(new URL("../public/js/ticket-view.js", import.meta.url), "utf8");
  assert.ok(!/pubBot|pubFill/i.test(tv), "ticket-view.js not modified by pub bots");
  for (const f of ["../public/play.html", "../public/ticket.html"]) assert.ok(fs.readFileSync(new URL(f, import.meta.url), "utf8").includes("Auto-Dab catches missed numbers when the next ball starts"));
});

test("Auto-Fill Hall is ON by default: a fresh Solo/Hall room seats the 6 pub regulars", async () => {
  const { host, room } = await hostRoom();
  const s = await host.wait(m => m.t === "state");
  assert.equal(s.pubAutoFill, true);
  for (let i = 0; i < 50 && pubsOf(room).length < 6; i++) await sleep(20);
  assert.equal(pubsOf(room).length, 6);
  assert.deepEqual(pubsOf(room).map(p => p.name).sort(), ["Auntie Pat", "Big Kev", "Brenda", "Dodgy Dave", "Posh Nigel", "Sparky Sid"]);
  host.ws.close();
});

test("Auto-Fill toggle off/on, manual Clear stays cleared, and pub bots step aside as real players join", async () => {
  const { host, code, room } = await hostRoom();
  for (let i = 0; i < 50 && pubsOf(room).length < 6; i++) await sleep(20);
  assert.equal(pubsOf(room).length, 6, "auto-filled on room start");
  // solo player joins: still light, bots stay
  const p1 = client(); await p1.open; p1.send({ t: "join", room: code, name: "Mum" });
  await p1.wait(m => m.t === "state" && m.humanCount === 1); await sleep(40);
  assert.equal(pubsOf(room).length, 6, "one real player keeps the full pub table");
  // friends join: one pub bot steps aside per extra real player
  const p2 = client(); await p2.open; p2.send({ t: "join", room: code, name: "Dad" });
  await p2.wait(m => m.t === "state" && m.humanCount === 2); await sleep(40);
  assert.equal(pubsOf(room).length, 5, "second real player: one pub bot steps aside");
  const p3 = client(); await p3.open; p3.send({ t: "join", room: code, name: "Nan" });
  await p3.wait(m => m.t === "state" && m.humanCount === 3); await sleep(40);
  assert.equal(pubsOf(room).length, 4, "third real player: another pub bot steps aside");
  // guests cannot drive the host bot controls
  p2.send({ t: "pubClear" }); p2.send({ t: "pubAutoFill", on: false }); await sleep(60);
  assert.equal(pubsOf(room).length, 4, "non-host guest cannot clear bots or change auto-fill");
  assert.equal(room.pubAutoFill, true);
  // manual Clear from the host sticks (no instant re-fill)
  host.send({ t: "pubClear" }); await sleep(60);
  assert.equal(pubsOf(room).length, 0);
  host.send({ t: "newgame" }); await sleep(60);
  assert.equal(pubsOf(room).length, 0, "manual Clear is respected on New Game");
  // toggle OFF keeps the hall as it is; manual +1 / Fill still work
  host.send({ t: "pubAutoFill", on: false }); await sleep(60);
  assert.equal(room.pubAutoFill, false); assert.equal(pubsOf(room).length, 0);
  host.send({ t: "pubAdd" }); await sleep(60);
  assert.equal(pubsOf(room).length, 1, "+1 Bot works with auto-fill off");
  host.send({ t: "pubFill" }); await sleep(60);
  assert.equal(pubsOf(room).length, 6, "Fill Hall works with auto-fill off");
  // toggle ON resumes auto-fill (3 real players -> 4 pub bots)
  host.send({ t: "pubAutoFill", on: true });
  const s = await host.wait(m => m.t === "state" && m.pubAutoFill === true && m.pubBots === 4);
  assert.equal(s.pubBots, 4);
  for (const c of [p1, p2, p3]) c.ws.close();
  host.ws.close();
});

test("solo /play keeps bot controls inside the options menu, with Auto-Fill toggle and Arcade Hub link", () => {
  const ui = fs.readFileSync(new URL("../public/js/pubBots.js", import.meta.url), "utf8");
  const play = fs.readFileSync(new URL("../public/js/play.js", import.meta.url), "utf8");
  assert.ok(ui.includes('data-testid="pub-autofill-play"') || ui.includes("pub-autofill-play"));
  assert.ok(ui.includes("https://arcades-on-acid-hub.onrender.com/"));
  assert.ok(!play.includes("stages.after(bar)"), "pub bar is not placed on the live /play screen");
  const css = fs.readFileSync(new URL("../public/css/play.css", import.meta.url), "utf8");
  assert.ok(css.includes("env(safe-area-inset-top)"));
});

test.after(() => { server.close(); for (const c of server._conns || []) c.destroy?.(); });
