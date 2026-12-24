// Simultaneous claims (24 Dec 2026, JS47): two players claim the same prize back-to-back for 1 Line, 2 Lines and Full House.
// Both must get a clear reply: the winner gets the win, the second gets "Just pipped at the post! …". Never silent, never a double award.
import test from "node:test";
import assert from "node:assert/strict";
import WebSocket from "ws";
import { ticketNumbers } from "../shared/bingo.js";
import { createBingoServer } from "../server/index.js";

const { server, rooms } = createBingoServer();
await new Promise(r => server.listen(0, "127.0.0.1", r));
const WS = "ws://127.0.0.1:" + server.address().port + "/ws";
const sleep = ms => new Promise(r => setTimeout(r, ms));
function client() {
  const ws = new WebSocket(WS); const all = [];
  ws.on("message", d => all.push(JSON.parse(String(d))));
  return { ws, all, open: new Promise(r => ws.on("open", r)), send: m => ws.send(JSON.stringify(m)) };
}

async function setup() {
  const host = client(); await host.open; host.send({ t: "host" });
  await sleep(60);
  const code = [...rooms.keys()].at(-1);
  const a = client(), b = client(); await a.open; await b.open;
  a.send({ t: "join", room: code, name: "Alice", count: 1 });
  b.send({ t: "join", room: code, name: "Bob", count: 1 });
  await sleep(80);
  host.send({ t: "speed", speed: "manual" }); host.send({ t: "start" });
  await sleep(60);
  return { host, a, b, room: rooms.get(code) };
}

for (const stage of [1, 2, 3]) {
  const label = stage === 3 ? "Full House" : stage === 2 ? "2 Lines" : "1 Line";
  test("simultaneous " + label + " claims: winner awarded once, second player told who pipped them", async () => {
    const { host, a, b, room } = await setup();
    room.stage = stage;
    // Make both human tickets complete for this prize: call every number on both tickets.
    const humans = [...room.players.values()].filter(p => !p.isHouse);
    assert.equal(humans.length, 2);
    room.called = [...new Set(humans.flatMap(p => p.tickets.flatMap(ticketNumbers)))];
    room.status = "playing";
    clearTimeout(room.houseTimer); room.houseTimer = null;
    for (const h of [...room.players.values()].filter(p => p.isHouse)) room.players.delete(h.pid); // no House Player interference
    a.all.length = 0; b.all.length = 0; host.all.length = 0;
    // back-to-back claims in the same tick
    a.send({ t: "claim", stage });
    b.send({ t: "claim", stage });
    await sleep(250);
    const wins = host.all.filter(m => m.t === "win" && m.stage === stage);
    const aRes = a.all.filter(m => m.t === "claim_result" || m.t === "win");
    const bRes = b.all.filter(m => m.t === "claim_result" || m.t === "win");
    assert.equal(wins.length, 1, "exactly one win broadcast (no double award), got " + wins.length);
    assert.equal(room.winners.filter(w => w.stage === stage).length, 1, "one winner recorded for " + label);
    const winnerName = wins[0].name;
    const loser = winnerName === "Alice" ? b : a;
    const loserRes = loser.all.find(m => m.t === "claim_result");
    assert.ok(aRes.length > 0, "Alice got a reply");
    assert.ok(bRes.length > 0, "Bob got a reply");
    assert.ok(loserRes, "second player got a claim_result");
    assert.equal(loserRes.ok, false);
    assert.equal(loserRes.pipped, true, "second player told they were pipped: " + JSON.stringify(loserRes));
    assert.match(loserRes.msg, new RegExp("Just pipped at the post! " + winnerName + " claimed " + label));
    if (stage === 3) assert.equal(room.status, "over"); else assert.equal(room.stage, stage + 1);
    // a late third claim after the prize is gone also gets a reply
    loser.all.length = 0;
    loser.send({ t: "claim", stage });
    await sleep(150);
    const late = loser.all.find(m => m.t === "claim_result");
    assert.ok(late && late.msg, "late claim still gets a clear reply");
    console.log("  " + label + ": winner " + winnerName + "; second player reply: " + loserRes.msg + " | late reply: " + late.msg);
    a.ws.close(); b.ws.close(); host.ws.close();
  });
}

test.after(() => { server.closeAllConnections?.(); server.close(); setTimeout(() => process.exit(process.exitCode || 0), 200).unref(); });
