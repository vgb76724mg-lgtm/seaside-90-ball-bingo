// Arcades on Acid: Seaside 90-Ball Bingo v1 — Node + Express + ws. 100% free play-money fun points only.
import express from "express";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { qrSvgPath } from "../shared/qr.js";
import { makeDraw, generateTickets, verifyClaim, ticketToGo, isValidCount, CALLS, BANTER, STAGES } from "../shared/bingo.js";
import { AVATARS } from "../shared/avatars.js";
import { speedStatic, keepMediaCache } from "./speedStatic.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SPEEDS = { slow: 8500, medium: 6300, brisk: 4500, manual: 0 }; // slightly slower ball release (Gavin 19 Dec 2026)
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const AVATAR_IDS = AVATARS.map(a => a.id);
// OLL-347: 18–30 rotating House Players make up the numbers until real humans arrive (never called "bots" in the UI).
export const HOUSE_NAMES = ["Old Bo", "Karen", "Kim", "Prichard", "Tinfoil Terry", "Gav", "Itch", "Doris", "Big Trev", "Nana Pat", "Pier Pete", "Chippy Chas", "Seagull Sam", "Beryl", "Marge", "Arthur", "Shazza", "Baz", "Madge", "Reg", "Kev", "Dot", "Brenda", "Norm", "Gladys", "Sid", "Maureen", "Dave", "Tricia", "Ron", "Vera", "Colin", "Val", "Mick", "Joan", "Gerry"];
const HOUSE_REACT_MIN = Number(process.env.BINGO_HOUSE_REACT_MS || 1800);

export function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === "IPv4" && !a.internal) out.push(a.address);
  return out;
}

export function createBingoServer() {
  const app = express();
  const rooms = new Map();
  app.use(speedStatic([path.join(ROOT, "public")])); // lighter WebP avatars + 1-day image/audio cache (JS47)
  app.use("/shared", express.static(path.join(ROOT, "shared")));
  app.use(express.static(path.join(ROOT, "public"), { extensions: ["html"], setHeaders: keepMediaCache }));
  app.get("/favicon.ico", (_q, res) => res.redirect(301, "/favicon.svg"));
  // OLL-349: emoji feedback votes (in-memory, capped 200) + best-effort JSONL log on disk.
  const feedbackVotes = [];
  const FEEDBACK_MOODS = ["love", "happy", "meh", "grumpy"];
  app.post("/api/feedback", express.json({ limit: "4kb" }), (req, res) => {
    const b = req.body && typeof req.body === "object" ? req.body : {};
    const mood = String(b.mood || "");
    if (!FEEDBACK_MOODS.includes(mood) && !(mood === "note" && String(b.note == null ? "" : b.note).trim())) return res.status(400).json({ ok: false, error: "bad mood" });
    const str = (v, n) => String(v == null ? "" : v).trim().slice(0, n);
    const entry = { ts: new Date().toISOString(), mood, note: str(b.note, 180), page: str(b.page, 60), player: str(b.player, 24), room: str(b.room, 8) };
    feedbackVotes.push(entry);
    if (feedbackVotes.length > 200) feedbackVotes.splice(0, feedbackVotes.length - 200);
    import("node:fs").then(fs => { try { fs.appendFileSync("/tmp/seaside_bingo_feedback.jsonl", JSON.stringify(entry) + "\n"); } catch {} }).catch(() => {});
    res.json({ ok: true });
  });
  app.get("/api/feedback", (_q, res) => {
    const summary = { love: 0, happy: 0, meh: 0, grumpy: 0, note: 0 };
    for (const v of feedbackVotes) summary[v.mood]++;
    res.set("Cache-Control", "no-store").json({ count: feedbackVotes.length, summary, recent: feedbackVotes.slice(-50).reverse() });
  });
  app.get("/api/info", (_q, res) => res.json({ lan: lanAddresses() }));
  app.get("/qr.svg", (req, res) => {
    const text = String(req.query.text || "").slice(0, 200);
    if (!text) return res.status(400).send("missing text");
    const { size, d } = qrSvgPath(text);
    res.type("image/svg+xml").set("Cache-Control", "no-store").send(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + size + " " + size + '" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path fill="#000" d="' + d + '"/></svg>');
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: "/ws" });

  function newCode() {
    let c;
    do { c = Array.from({ length: 4 }, () => CODE_LETTERS[Math.floor(Math.random() * CODE_LETTERS.length)]).join(""); } while (rooms.has(c));
    return c;
  }
  function freshGame(room) {
    clearTimeout(room.houseTimer); room.houseTimer = null;
    room.gameId = (room.gameId || 0) + 1; room.draw = makeDraw(); room.called = []; room.stage = 1; room.status = "waiting"; room.winners = []; room.pausedUntil = 0;
    for (const p of room.players.values()) { p.tickets = generateTickets(p.count); p.waitingNext = false; }
    fillHouse(room); // fresh shuffled 18–30 hall, freshly rotated House Players
  }
  const humansOf = room => [...room.players.values()].filter(p => !p.isHouse);
  const houseOf = room => [...room.players.values()].filter(p => p.isHouse);
  function fillHouse(room) {
    for (const h of houseOf(room)) room.players.delete(h.pid);
    room.hallTarget = 18 + Math.floor(Math.random() * 13);
    const want = Math.max(0, room.hallTarget - humansOf(room).length);
    // Shuffle-bag rotation: every name is used before any repeats.
    const taken = new Set(humansOf(room).map(p => p.name));
    const names = [];
    while (names.length < want) {
      if (!room.houseBag || !room.houseBag.length) { room.houseBag = HOUSE_NAMES.slice(); for (let i = room.houseBag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [room.houseBag[i], room.houseBag[j]] = [room.houseBag[j], room.houseBag[i]]; } }
      const n = room.houseBag.pop(); if (!taken.has(n) && !names.includes(n)) names.push(n);
    }
    names.forEach((name, i) => {
      const pid = "house_" + Math.random().toString(36).slice(2, 10);
      room.players.set(pid, { pid, name, avatar: AVATAR_IDS[(i + Math.floor(Math.random() * AVATAR_IDS.length)) % AVATAR_IDS.length], count: 1, tickets: generateTickets(1), sockets: new Set(), lastClaim: 0, isHouse: true });
    });
  }
  /** A real human arrives: one House Player steps aside so humans always take priority. */
  function stepHouseAside(room) { const hs = houseOf(room); if (hs.length) room.players.delete(hs[Math.floor(Math.random() * hs.length)].pid); }
  function awardStage(room, p, res) {
    clearTimeout(room.houseTimer); room.houseTimer = null;
    const stage = room.stage;
    room.winners.push({ name: p.name, avatar: p.avatar, stage, stageName: STAGES[stage], ball: room.called.length });
    room.lastAward = { stage, name: p.name, pid: p.pid, gameId: room.gameId, at: Date.now() }; // for "pipped at the post" replies
    broadcast(room, { t: "win", pid: p.pid, name: p.name, avatar: p.avatar, stage, stageName: STAGES[stage], ticketIndex: res.ticketIndex, line: BANTER["win" + stage], isHouse: !!p.isHouse });
    if (stage >= 3) { room.status = "over"; room.stage = 4; clearTimeout(room.timer); }
    else { room.stage++; room.pausedUntil = Date.now() + 6000; schedule(room); }
    broadcast(room, publicState(room));
    if (room.status === "playing") checkHouseClaims(room); // the next prize may already be complete on the same balls
  }
  /** After each ball: if a House Player can validly claim the current prize, let it react after ~1.8–2.8s so a fast human can still beat it. */
  function checkHouseClaims(room) {
    if (room.status !== "playing" || room.houseTimer) return;
    const hp = houseOf(room).find(p => verifyClaim(p.tickets, room.called, room.stage).ok);
    if (!hp) return;
    const stage = room.stage, gameId = room.gameId;
    room.houseTimer = setTimeout(() => {
      room.houseTimer = null;
      if (room.status !== "playing" || room.stage !== stage || room.gameId !== gameId || !room.players.has(hp.pid)) return;
      const res = verifyClaim(hp.tickets, room.called, room.stage);
      if (res.ok) awardStage(room, hp, res);
    }, HOUSE_REACT_MIN + Math.random() * 1000);
  }
  function makeRoom() {
    const room = { code: newCode(), hosts: new Set(), players: new Map(), speed: "slow", timer: null, caller: "old_bo", maxTickets: 6 };
    freshGame(room); rooms.set(room.code, room); return room;
  }
  /** Between games = before the first ball, or after Full House while waiting for New Game. */
  const betweenGames = room => room.called.length === 0 || room.status === "over";
  /** Lowest "to go" across a player's tickets at the current stage (null once the game is over). */
  function playerToGo(room, p) {
    if (room.status === "over" || room.stage > 3) return null;
    return Math.min(...p.tickets.map(t => ticketToGo(t, room.called, room.stage)));
  }
  function publicState(room) {
    return {
      t: "state", code: room.code, called: room.called, current: room.called.at(-1) ?? null,
      stage: room.stage, stageName: STAGES[room.stage] || "Game over", status: room.status,
      speed: room.speed, winners: room.winners, caller: room.caller, gameId: room.gameId,
      maxTickets: room.maxTickets, canChangeTickets: betweenGames(room),
      hallCount: room.players.size, humanCount: humansOf(room).length, houseCount: houseOf(room).length,
      players: [...room.players.values()].map(p => ({ pid: p.pid, name: p.name, avatar: p.avatar, count: p.count, online: p.isHouse ? true : p.sockets.size > 0, isHouse: !!p.isHouse, waiting: !!p.waitingNext, togo: p.waitingNext ? null : playerToGo(room, p) })),
    };
  }
  const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
  function everyone(room) { const s = [...room.hosts]; for (const p of room.players.values()) s.push(...p.sockets); return s; }
  function broadcast(room, msg) { const data = JSON.stringify(msg); for (const ws of everyone(room)) if (ws.readyState === 1) ws.send(data); }
  function sendTickets(room, p) { for (const ws of p.sockets) send(ws, { t: "tickets", gameId: room.gameId, tickets: p.tickets, pid: p.pid, name: p.name, avatar: p.avatar, count: p.count }); }

  function schedule(room) {
    clearTimeout(room.timer); room.timer = null;
    const ms = SPEEDS[room.speed];
    if (room.status !== "playing" || !ms) return;
    room.timer = setTimeout(() => nextBall(room), Math.max(ms, room.pausedUntil - Date.now()));
  }
  function nextBall(room) {
    if (room.status !== "playing") return;
    if (room.called.length >= 90) { room.status = "over"; broadcast(room, publicState(room)); return; }
    const n = room.draw[room.called.length];
    room.called.push(n);
    broadcast(room, { t: "ball", n, count: room.called.length, call: CALLS[n] });
    broadcast(room, publicState(room));
    checkHouseClaims(room);
    schedule(room);
  }

  wss.on("connection", (ws) => {
    ws.isAlive = true;
    ws.on("pong", () => { ws.isAlive = true; });
    ws.on("message", (raw) => {
      let m; try { m = JSON.parse(String(raw)); } catch { return; }
      if (!m || typeof m.t !== "string") return;
      if (m.t === "host") {
        let room = m.room && rooms.get(String(m.room).toUpperCase());
        if (!room) room = makeRoom();
        room.hosts.add(ws); ws.room = room; ws.role = "host";
        send(ws, { t: "hosted", code: room.code }); send(ws, publicState(room));
        return;
      }
      if (m.t === "join") {
        const room = rooms.get(String(m.room || "").toUpperCase());
        if (!room) return send(ws, { t: "error", msg: "Room not found — scan the QR code on the TV again" });
        // A missing count means the default (1). Anything sent must be a whole number 1–6, else the join is rejected.
        if (m.count !== undefined && !isValidCount(m.count)) return send(ws, { t: "error", code: "bad_count", msg: "Pick between 1 and 6 tickets" });
        const count = Math.min(isValidCount(m.count) ? m.count : 1, room.maxTickets);
        const avatar = AVATAR_IDS.includes(m.avatar) ? m.avatar : AVATAR_IDS[humansOf(room).length % AVATAR_IDS.length];
        let p = m.pid && room.players.get(m.pid);
        const isNew = !p;
        const midGame = room.called.length > 0 && room.status === "playing";
        const humansBefore = humansOf(room).length;
        if (isNew) stepHouseAside(room);
        // OLL-345: never store "You" as a server-side name; unnamed players get "Player N".
        const cleanName = n => { const t = String(n || "").trim().slice(0, 16); return !t || /^you$/i.test(t) ? "" : t; };
        if (!p) {
          const pid = Math.random().toString(36).slice(2, 10);
          p = { pid, name: cleanName(m.name) || ("Player " + (humansOf(room).length + 1)), avatar, count, tickets: generateTickets(count), sockets: new Set(), lastClaim: 0 };
          room.players.set(pid, p);
        } else { if (cleanName(m.name)) p.name = cleanName(m.name); if (AVATAR_IDS.includes(m.avatar)) p.avatar = m.avatar; }
        p.sockets.add(ws); ws.room = room; ws.role = "player"; ws.player = p;
        // OLL-345: an invited friend arriving mid-game.
        let restarted = false;
        if (isNew && midGame) {
          if (humansBefore <= 1) {
            // Just one player was mid-game: restart into a fresh game straight away, everyone (incl. the newcomer) gets fresh tickets.
            clearTimeout(room.timer); freshGame(room); restarted = true;
            room.status = "playing"; room.pausedUntil = Date.now() + 3500; schedule(room); // fresh game starts straight away
            for (const q of room.players.values()) q.waitingNext = false;
          } else {
            // 2+ players already mid-game: seat the newcomer now with a fresh ticket, waiting (😠) for the next game.
            p.waitingNext = true; p.joinedGameId = room.gameId;
          }
        }
        if (restarted) { for (const q of room.players.values()) sendTickets(room, q); broadcast(room, { t: "freshstart", name: p.name }); }
        else sendTickets(room, p);
        send(ws, publicState(room)); broadcast(room, publicState(room));
        return;
      }
      const room = ws.room; if (!room) return;
      if (ws.role === "player") {
        const p = ws.player;
        if (m.t === "tickets") {
          if (!isValidCount(m.count)) { send(ws, { t: "count_result", ok: false, code: "bad_count", count: p.count, msg: "Pick between 1 and 6 tickets" }); return; }
          if (!betweenGames(room)) { send(ws, { t: "count_result", ok: false, code: "mid_game", count: p.count, msg: "Eyes down! You can change your tickets for the next game 🎟" }); return; }
          if (m.count > room.maxTickets) { send(ws, { t: "count_result", ok: false, code: "over_max", count: p.count, max: room.maxTickets, msg: "The host allows up to " + room.maxTickets + " ticket" + (room.maxTickets === 1 ? "" : "s") + " each" }); return; }
          p.count = m.count; p.tickets = generateTickets(p.count);
          sendTickets(room, p); broadcast(room, publicState(room));
          send(ws, { t: "count_result", ok: true, count: p.count, nextGame: room.status === "over" });
        } else if (m.t === "avatar" && AVATAR_IDS.includes(m.avatar)) {
          p.avatar = m.avatar; sendTickets(room, p); broadcast(room, publicState(room));
        } else if (m.t === "claim") {
          // Simultaneous claims (24 Dec 2026, JS47): never silently drop a claim. If the game just ended on Full House,
          // or the prize was claimed a split second ago by someone else, tell this player who beat them to it.
          const pippedMsg = a => "Just pipped at the post! " + a.name + " claimed " + (STAGES[a.stage] || "it") + " a split second first.";
          const recentAward = st => room.lastAward && room.lastAward.gameId === room.gameId && room.lastAward.stage === st ? room.lastAward : null;
          if (room.status !== "playing") {
            const a = room.status === "over" ? recentAward(3) : null;
            if (a && a.pid !== p.pid) send(ws, { t: "claim_result", ok: false, pipped: true, winner: a.name, stage: a.stage, msg: pippedMsg(a) });
            else if (a) send(ws, { t: "claim_result", ok: false, alreadyWon: true, msg: "You already won the Full House! 🏆 Wait for the next game." });
            else if (room.status === "over") send(ws, { t: "claim_result", ok: false, msg: "That game's finished — wait for the next one 🎟" });
            else send(ws, { t: "claim_result", ok: false, msg: "Hold on — the game starts at Eyes Down! 🎱" });
            return;
          }
          if (p.waitingNext) { send(ws, { t: "claim_result", ok: false, msg: "😠 You're in for the next game — hang tight!" }); return; }
          const spam = Date.now() - p.lastClaim < 1500; // rapid re-claims: still judged, but don't spam the TV
          p.lastClaim = Date.now();
          // A claim made for an earlier prize (e.g. a second player shouting just after someone won 1 Line)
          // must never be judged against the next prize.
          if (m.stage !== undefined && Number(m.stage) !== room.stage) {
            const a = recentAward(Number(m.stage));
            if (a && a.pid !== p.pid) { send(ws, { t: "claim_result", ok: false, stale: true, pipped: true, winner: a.name, stage: a.stage, msg: pippedMsg(a) }); return; }
            if (a) { send(ws, { t: "claim_result", ok: false, stale: true, alreadyWon: true, msg: "You already won " + (STAGES[a.stage] || "that prize") + "! 🏆 Eyes down for the next prize." }); return; }
            send(ws, { t: "claim_result", ok: false, stale: true, msg: BANTER.bogus });
            return;
          }
          for (const h of room.hosts) send(h, { t: "checking", name: p.name, line: BANTER.checking });
          const res = verifyClaim(p.tickets, room.called, room.stage);
          if (res.ok) {
            awardStage(room, p, res);
          } else {
            send(ws, { t: "claim_result", ok: false, msg: BANTER.bogus });
            if (!spam) for (const h of room.hosts) send(h, { t: "bogus", name: p.name, line: BANTER.bogus });
          }
        }
        return;
      }
      if (ws.role === "host") {
        if (m.t === "start") {
          if (room.status === "waiting") { room.status = "playing"; broadcast(room, { t: "eyesdown", line: BANTER.eyesDown }); broadcast(room, publicState(room)); room.pausedUntil = Date.now() + 3500; schedule(room); }
        } else if (m.t === "next") { if (room.status === "waiting") room.status = "playing"; clearTimeout(room.timer); nextBall(room); }
        else if (m.t === "speed" && SPEEDS[m.speed] !== undefined) { room.speed = m.speed; schedule(room); broadcast(room, publicState(room)); }
        else if (m.t === "caller" && AVATAR_IDS.includes(m.caller)) { room.caller = m.caller; broadcast(room, publicState(room)); }
        else if (m.t === "maxtickets") {
          if (!isValidCount(m.max)) return;
          room.maxTickets = m.max;
          // Only trim players while they can still change tickets; mid-game nobody's tickets change.
          if (betweenGames(room)) for (const p of room.players.values()) if (p.count > m.max) { p.count = m.max; p.tickets = generateTickets(p.count); sendTickets(room, p); }
          broadcast(room, publicState(room));
        }
        else if (m.t === "newgame") { clearTimeout(room.timer); for (const p of room.players.values()) if (p.count > room.maxTickets) p.count = room.maxTickets; freshGame(room); for (const p of room.players.values()) sendTickets(room, p); broadcast(room, publicState(room)); }
      }
    });
    ws.on("close", () => {
      const room = ws.room; if (!room) return;
      if (ws.role === "host") room.hosts.delete(ws);
      if (ws.role === "player") { ws.player.sockets.delete(ws); broadcast(room, publicState(room)); }
    });
  });
  const hb = setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); } }, 30000);
  server.on("close", () => { clearInterval(hb); for (const r of rooms.values()) { clearTimeout(r.timer); clearTimeout(r.houseTimer); } });
  return { app, server, wss, rooms };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 8090);
  const { server } = createBingoServer();
  server.listen(port, "0.0.0.0", () => {
    console.log("Seaside 90-Ball Bingo is running (free play-money fun points only):");
    console.log("  TV / host:  http://localhost:" + port + "/tv");
    console.log("  Solo play:  http://localhost:" + port + "/play");
    for (const ip of lanAddresses()) console.log("  On your Wi-Fi: http://" + ip + ":" + port + "/tv");
  });
  const stop = () => { server.close(); process.exit(0); };
  process.on("SIGINT", stop); process.on("SIGTERM", stop);
}
