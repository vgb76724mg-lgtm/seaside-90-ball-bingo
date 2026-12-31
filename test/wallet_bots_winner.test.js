// Acid Wallet + house-bot wallets + winner broadcast + reserved names (25 Dec 2026, JS47). LOCAL tests only.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import WebSocket from "ws";
import { ticketNumbers } from "../shared/bingo.js";
import { createBingoServer, isReservedOwnerName } from "../server/index.js";
import { TICKET_COST, PRIZE_SPLIT, PRIZE_FLOORS, prizeFor } from "../shared/house/houseBots.js";

process.env.BINGO_HOUSE_REACT_MS = process.env.BINGO_HOUSE_REACT_MS || "60000"; // keep House Players from claiming during scripted tests
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function boot(env = {}) {
  for (const [k, v] of Object.entries(env)) process.env[k] = v;
  const srv = createBingoServer();
  await new Promise(r => srv.server.listen(0, "127.0.0.1", r));
  const WS = "ws://127.0.0.1:" + srv.server.address().port + "/ws";
  const client = () => {
    const ws = new WebSocket(WS); const all = [];
    ws.on("message", d => all.push(JSON.parse(String(d))));
    return { ws, all, open: new Promise(r => ws.on("open", r)), send: m => ws.send(JSON.stringify(m)), last: t => [...all].reverse().find(m => m.t === t) };
  };
  return { ...srv, client, port: srv.server.address().port };
}

test("house-bot economics: 250 fun tokens a ticket, 20/30/50 split, floors 850/1700/5000, 10% house cut", () => {
  assert.equal(TICKET_COST, 250);
  assert.deepEqual(PRIZE_SPLIT, { line1: 0.20, line2: 0.30, fullHouse: 0.50 });
  assert.deepEqual(PRIZE_FLOORS, { line1: 850, line2: 1700, fullHouse: 5000 });
  assert.equal(prizeFor(1000, "line1"), 850); // floor applies on a small pot
  assert.equal(prizeFor(4000, "fullHouse"), 5000); // floor; 50% of the 90% prize pot would be 1,800
});

test("36 house-bot wallets: SVG avatars, no plain Gav/Gavin, each pays 250 into the live pot", async () => {
  const roster = JSON.parse(fs.readFileSync(new URL("../shared/house/roster.json", import.meta.url)));
  assert.equal(roster.bots.length, 36);
  assert.ok(roster.bots.every(b => !isReservedOwnerName(b.name)), "no house bot is plain Gav or Gavin");
  for (const b of roster.bots) assert.ok(fs.existsSync(new URL("../public/avatars/house/" + b.id + ".svg", import.meta.url)), "svg for " + b.id);

  const S = await boot();
  const host = S.client(); await host.open; host.send({ t: "host" }); host.send({ t: "pubAutoFill", on: false }); host.send({ t: "pubClear" }); await sleep(80);
  const code = [...S.rooms.keys()].at(-1); const room = S.rooms.get(code);
  host.send({ t: "housebots", count: 36 }); await sleep(80);
  const house = [...room.players.values()].filter(p => p.isHouse && !p.isPub);
  assert.equal(house.length, 36, "owner dial sets 36 House Players");
  assert.ok(house.every(p => p.avatarSrc === "/avatars/house/" + p.botId + ".svg"), "each House Player shows its own SVG avatar");
  assert.ok(house.every(p => !isReservedOwnerName(p.name)));
  const lobby = host.last("state");
  assert.equal(lobby.pot, 36 * 250, "projected pot = 36 bots x 250");
  const before = Object.fromEntries(S.hallWallets.listBots().map(b => [b.id, b.balance]));
  host.send({ t: "speed", speed: "manual" }); host.send({ t: "start" }); await sleep(100);
  const st = host.last("state");
  assert.equal(st.locked, true, "pot locked at Eyes Down");
  assert.equal(st.pot, 9000);
  assert.deepEqual(st.prizes, { line1: 1620, line2: 2430, fullHouse: 5000 });
  for (const h of house) assert.equal(before[h.botId] - S.hallWallets.getBotProfile(h.botId).balance >= 0, true);
  const paid = house.map(h => before[h.botId] - S.hallWallets.getBotProfile(h.botId).balance);
  // bots below the top-up threshold get a fun refill first, so check the recorded buy-in entries instead
  const entries = room.potInfo.entries;
  assert.equal(entries.length, 36);
  assert.ok(entries.every(e => e.isHouseBot && e.paid === 250), "every house bot paid 250");
  assert.equal(entries.reduce((s, e) => s + e.paid, 0), st.pot);
  assert.ok(paid.length === 36);
  const api = await (await fetch("http://127.0.0.1:" + S.port + "/api/house-bots")).json();
  assert.equal(api.bots.length, 36); assert.equal(api.audit.ok, true);
  assert.ok(api.bots.every(b => !isReservedOwnerName(b.name)));
  host.ws.close(); S.server.close();
});

test("human tickets also pay 250 each; prizes follow the split with floors", async () => {
  const S = await boot();
  const host = S.client(); await host.open; host.send({ t: "host" }); host.send({ t: "pubAutoFill", on: false }); host.send({ t: "pubClear" }); await sleep(60);
  const code = [...S.rooms.keys()].at(-1); const room = S.rooms.get(code);
  host.send({ t: "housebots", count: 0 }); await sleep(40);
  const a = S.client(); await a.open; a.send({ t: "join", room: code, name: "Alice", count: 2 }); await sleep(80);
  host.send({ t: "start" }); await sleep(80);
  assert.equal(host.last("state").pot, 500);
  assert.deepEqual(host.last("state").prizes, { line1: 850, line2: 1700, fullHouse: 5000 }, "floors on a tiny pot");
  assert.equal(room.potInfo.entries[0].paid, 500);
  host.ws.close(); a.ws.close(); S.server.close();
});

async function rigWin(S, room, stage) {
  room.stage = stage; room.status = "playing";
  const humans = [...room.players.values()].filter(p => !p.isHouse);
  room.called = [...new Set(humans.flatMap(p => p.tickets.flatMap(ticketNumbers)))];
  clearTimeout(room.houseTimer); room.houseTimer = null;
}

test("winner payload (name, avatar, prize, bot/human) reaches the TV and every player phone", async () => {
  const S = await boot();
  const host = S.client(); await host.open; host.send({ t: "host" }); host.send({ t: "pubAutoFill", on: false }); host.send({ t: "pubClear" }); await sleep(60);
  const code = [...S.rooms.keys()].at(-1); const room = S.rooms.get(code);
  const a = S.client(), b = S.client(); await a.open; await b.open;
  a.send({ t: "join", room: code, name: "Alice", count: 2 });
  b.send({ t: "join", room: code, name: "Bob", count: 2 });
  await sleep(100);
  host.send({ t: "speed", speed: "manual" }); host.send({ t: "start" }); await sleep(80);
  await rigWin(S, room, 1);
  host.all.length = 0; a.all.length = 0; b.all.length = 0;
  a.send({ t: "claim", stage: 1 }); await sleep(200);
  for (const [who, c] of [["TV", host], ["Alice phone", a], ["Bob phone", b]]) {
    const w = c.all.find(m => m.t === "win");
    assert.ok(w, who + " received the win broadcast");
    assert.equal(w.name, "Alice");
    assert.ok(w.avatar, who + " got the avatar");
    assert.equal(w.prize, prizeFor(w.pot, "line1"));
    assert.equal(w.isHouse, false);
    assert.equal(w.winners.length, 1);
    assert.equal(w.winners[0].name, "Alice");
  }
  host.ws.close(); a.ws.close(); b.ws.close(); S.server.close();
});

test("simultaneous winners share the prize and the shared win reaches TV and all phones", async () => {
  const S = await boot({ BINGO_SIMUL_CLAIM_MS: "400" });
  const host = S.client(); await host.open; host.send({ t: "host" }); host.send({ t: "pubAutoFill", on: false }); host.send({ t: "pubClear" }); await sleep(60);
  const code = [...S.rooms.keys()].at(-1); const room = S.rooms.get(code);
  const a = S.client(), b = S.client(); await a.open; await b.open;
  a.send({ t: "join", room: code, name: "Alice", count: 1 });
  b.send({ t: "join", room: code, name: "Bob", count: 1 });
  await sleep(100);
  host.send({ t: "speed", speed: "manual" }); host.send({ t: "start" }); await sleep(80);
  await rigWin(S, room, 2);
  host.all.length = 0; a.all.length = 0; b.all.length = 0;
  a.send({ t: "claim", stage: 2 });
  b.send({ t: "claim", stage: 2 });
  await sleep(700);
  const wins = host.all.filter(m => m.t === "win");
  assert.equal(wins.length, 1, "one shared win broadcast");
  assert.equal(wins[0].simultaneous, true);
  assert.deepEqual(wins[0].winners.map(w => w.name).sort(), ["Alice", "Bob"]);
  assert.equal(room.winners.filter(w => w.stage === 2).length, 2);
  for (const [who, c] of [["Alice", a], ["Bob", b]]) assert.ok(c.all.some(m => m.t === "win" && m.winners.length === 2), who + " phone sees both winners");
  delete process.env.BINGO_SIMUL_CLAIM_MS;
  host.ws.close(); a.ws.close(); b.ws.close(); S.server.close();
});

test("reserved names: plain Gav/Gavin blocked unless owner phone with PIN 4444; extended names allowed", async () => {
  assert.equal(isReservedOwnerName(" Gav "), true);
  assert.equal(isReservedOwnerName("GAVIN"), true);
  assert.equal(isReservedOwnerName("Gav B"), false);
  assert.equal(isReservedOwnerName("Gavin 2"), false);
  const S = await boot();
  const host = S.client(); await host.open; host.send({ t: "host" }); host.send({ t: "pubAutoFill", on: false }); host.send({ t: "pubClear" }); await sleep(60);
  const code = [...S.rooms.keys()].at(-1);
  const x = S.client(); await x.open; x.send({ t: "join", room: code, name: " gavin " }); await sleep(80);
  assert.equal(x.last("error").code, "reserved_name");
  assert.match(x.last("error").msg, /reserved/i);
  const y = S.client(); await y.open; y.send({ t: "join", room: code, name: "Gav", owner: true, ownerPin: "0000" }); await sleep(80);
  assert.equal(y.last("error").code, "reserved_name", "wrong PIN does not unlock");
  const o = S.client(); await o.open; o.send({ t: "join", room: code, name: "Gav", owner: true, ownerPin: "4444" }); await sleep(80);
  assert.equal(o.last("tickets").name, "Gav", "owner phone keeps plain Gav");
  const e = S.client(); await e.open; e.send({ t: "join", room: code, name: "Gav B" }); await sleep(80);
  assert.equal(e.last("tickets").name, "Gav B");
  e.send({ t: "rename", name: "Gavin" }); await sleep(80);
  assert.equal(e.last("error").code, "reserved_name", "rename to plain Gavin blocked");
  for (const c of [host, x, y, o, e]) c.ws.close();
  S.server.close();
});

test("selfie sprite from the Acid Wallet is carried to the TV player list", async () => {
  const S = await boot();
  const host = S.client(); await host.open; host.send({ t: "host" }); host.send({ t: "pubAutoFill", on: false }); host.send({ t: "pubClear" }); await sleep(60);
  const code = [...S.rooms.keys()].at(-1);
  const selfie = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
  const a = S.client(); await a.open; a.send({ t: "join", room: code, name: "Selfie Sal", selfie }); await sleep(80);
  const p = host.last("state").players.find(q => q.name === "Selfie Sal");
  assert.equal(p.avatarSrc, selfie);
  host.ws.close(); a.ws.close(); S.server.close();
});
