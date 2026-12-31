// Arcades on Acid: Seaside 90-Ball Bingo v1 — Node + Express + ws. 100% free play-money fun points only.
import express from "express";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WebSocketServer } from "ws";
import { installVenueWs } from "./aoaVenueSide.js";
import { qrSvgPath } from "../shared/qr.js";
import { aoaHouseReport } from "./aoaHouseBank.js";
import { mountTraffic } from "./aoaTrafficRelay.js"; // anonymous Players & Traffic relay (JS47) // House Bank reporter (JS47)
import { makeDraw, generateTickets, verifyClaim, ticketToGo, isValidCount, CALLS, BANTER, STAGES } from "../shared/bingo.js";
import { AVATARS } from "../shared/avatars.js";
import { speedStatic, keepMediaCache } from "./speedStatic.js";
import fs from "node:fs";
import { createHallWalletManager, TICKET_COST, PRIZE_SPLIT, PRIZE_FLOORS, prizesForPot, prizeFor, getEcon, setEcon, ticketCost, prizePotOf, houseCutOf } from "../shared/house/houseBots.js";
import fsEcon from "node:fs";
// Owner economics dials (PIN 4444): saved so they survive a restart.
const ECON_FILE = new URL("../data/econ.json", import.meta.url);
try { setEcon(JSON.parse(fsEcon.readFileSync(ECON_FILE, "utf8"))); } catch {}
const houseLedger = []; // 10% house cut per game, recorded as house
try { houseLedger.push(...JSON.parse(fsEcon.readFileSync(new URL("../data/house_ledger.json", import.meta.url), "utf8"))); } catch {}
import { safePubRoster, PUB_BY_KEY, PUB_MAX, pubWinShout, daubedNumbers, isReservedBotName } from "../shared/house/pubRegulars.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const SPEEDS = { slow: 8500, medium: 6300, brisk: 4500, manual: 0 }; // slightly slower ball release (Gavin 19 Dec 2026)
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const AVATAR_IDS = AVATARS.map(a => a.id);
// OLL-347: 18–30 rotating House Players make up the numbers until real humans arrive (never called "bots" in the UI).
export const HOUSE_NAMES = ["Old Bo", "Karen", "Kim", "Prichard", "Tinfoil Terry", "Gaz", "Itch", "Doris", "Big Trev", "Nana Pat", "Pier Pete", "Chippy Chas", "Seagull Sam", "Beryl", "Marge", "Arthur", "Shazza", "Baz", "Madge", "Reg", "Kev", "Dot", "Brenda", "Norm", "Gladys", "Sid", "Maureen", "Dave", "Tricia", "Ron", "Vera", "Colin", "Val", "Mick", "Joan", "Gerry"];
const HOUSE_REACT_MIN = Number(process.env.BINGO_HOUSE_REACT_MS || 1800);
// Acid Wallet + house-bot wallets (25 Dec 2026, JS47). Fun chips only · zero cash-out · no real-world value.
export const OWNER_PIN = process.env.BINGO_OWNER_PIN || "4444";
export const RESERVED_NAME_MSG = "Plain Gav / Gavin is reserved for the owner. Add something to it, like Gav B, Big Gav or Gavin 2.";
export function isReservedOwnerName(name) { const t = String(name || "").trim().toLowerCase(); return t === "gav" || t === "gavin"; }
export const SIMUL_CLAIM_MS = Number(process.env.BINGO_SIMUL_CLAIM_MS ?? 0);
// Pub / bingo-hall false call (25 Dec 2026, JS47): snappy 2-beat flow — immediate slight pause + "FALSE CALL!" flash with a
// shuffled crowd grumble, then the "Eyes down!" lap as the draw resumes. No "checking the card" beat. Owner dials via host message.
// 26 Dec 2026 (JS47): Gavin — "our new false call feature only works once? Make it work / kick in more!!"
// House Player false calls now happen several times a game (owner dial "False Calls / Game" 0–8, default 4),
// spaced 5–7 balls apart, rotating so the same House Player never shouts twice in a row.
export const FALSE_CALL_DEFAULTS = { pauseOn: true, pauseMs: 2000, cooldownMs: 20000, houseBot: true, eyesDownResume: true, maxFalseCallsPerGame: 4 };
const FALSE_CALL_LIMITS = { pauseMs: [800, 4000, 200], cooldownMs: [5000, 60000, 5000] };
export const HOUSE_FALSE_FIRST_BALL = 6;   // no House Player false call before ball 6
export const HOUSE_FALSE_GAP_BALLS = [5, 7]; // 5–7 balls between hall false calls (never back-to-back)
export const HOUSE_FALSE_BALL_CHANCE = 0.14; // lively per-ball chance once eligible
export function normaliseFalseCallCfg(src, base = FALSE_CALL_DEFAULTS) {
  const out = { ...base };
  if (!src || typeof src !== "object") return out;
  for (const k of ["pauseOn", "houseBot", "eyesDownResume"]) if (typeof src[k] === "boolean") out[k] = src[k];
  for (const k of ["pauseMs", "cooldownMs"]) {
    const v = Number(src[k]); if (!Number.isFinite(v)) continue;
    const [lo, hi, step] = FALSE_CALL_LIMITS[k];
    out[k] = Math.max(lo, Math.min(hi, Math.round(v / step) * step));
  }
  if (src.maxFalseCallsPerGame !== undefined && src.maxFalseCallsPerGame !== null && src.maxFalseCallsPerGame !== "") {
    const v = Number(src.maxFalseCallsPerGame);
    if (Number.isFinite(v)) out.maxFalseCallsPerGame = Math.max(0, Math.min(8, Math.round(v)));
  }
  return out;
}
// Per-ball chance of a House Player false call. BINGO_HOUSE_FALSE_CHANCE=0 switches them off (used by tests).
const houseFalseChance = () => { const v = Number(process.env.BINGO_HOUSE_FALSE_CHANCE ?? HOUSE_FALSE_BALL_CHANCE); return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : HOUSE_FALSE_BALL_CHANCE; };
const houseFalseGap = () => HOUSE_FALSE_GAP_BALLS[0] + Math.floor(Math.random() * (HOUSE_FALSE_GAP_BALLS[1] - HOUSE_FALSE_GAP_BALLS[0] + 1));
const simulMs = () => Math.max(0, Number(process.env.BINGO_SIMUL_CLAIM_MS ?? SIMUL_CLAIM_MS) || 0); // claims landing within this window share the prize
export const MAX_HOUSE_BOTS = 36;
export const DEFAULT_HOUSE_BOTS = process.env.BINGO_HOUSE_BOTS !== undefined && process.env.BINGO_HOUSE_BOTS !== "" ? Math.max(0, Math.min(MAX_HOUSE_BOTS, Number(process.env.BINGO_HOUSE_BOTS) || 0)) : null;
function loadRoster() {
  try {
    const d = JSON.parse(fs.readFileSync(path.join(ROOT, "shared", "house", "roster.json"), "utf8"));
    return (d.bots || []).filter(b => b && b.id && b.name && !isReservedOwnerName(b.name)).map(b => ({ ...b, avatarPath: "/avatars/house/" + b.id + ".svg" }));
  } catch { return HOUSE_NAMES.map(n => ({ id: n.toLowerCase().replace(/\W+/g, "_"), name: n, preferredTickets: 1 })); }
}
const ROSTER = loadRoster();
const ROSTER_BY_NAME = new Map(ROSTER.map(b => [b.name, b]));
const hallWallets = createHallWalletManager(ROSTER);
// 1-tap Pub Hall House Bots (26 Dec 2026, JS47): the 6 Perpoker Face pub regulars, seated on top of the hall.
const PUB_ROSTER = safePubRoster();
export { PUB_ROSTER };
const STAGE_KEY = { 1: "line1", 2: "line2", 3: "fullHouse" };
const ownerClaim = m => !!(m && (m.owner === true || m.owner === "1") && String(m.ownerPin || "") === OWNER_PIN);
const reservedBlocked = (name, m) => isReservedOwnerName(name) && !ownerClaim(m);
const safeSelfie = v => (typeof v === "string" && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) && v.length <= 16000) ? v : null;

export function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const a of list || []) if (a.family === "IPv4" && !a.internal) out.push(a.address);
  return out;
}

export function createBingoServer() {
  const app = express();
  const rooms = new Map();
  // 1-tap "Save to Contacts" card (vCard 3.0, CRLF line endings for iOS Contacts). Public Hub link only (JS47).
  const AOA_VCARD = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    "N:;Arcades on Acid — Bingo;;;",
    "FN:Arcades on Acid — Bingo",
    "ORG:Arcades on Acid",
    "URL:https://arcades-on-acid-hub.onrender.com/?game=bingo",
    "NOTE:Seaside Bingo & free pub arcade games — tap the link to pick your game! (JS47)",
    "END:VCARD",
    ""
  ].join("\r\n");
  app.get("/arcades-on-acid.vcf", (_req, res) => {
    res.setHeader("Content-Type", "text/vcard; charset=utf-8");
    res.setHeader("Content-Disposition", 'inline; filename="arcades-on-acid.vcf"');
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.send(AOA_VCARD);
  });

  app.use(speedStatic([path.join(ROOT, "public")])); // lighter WebP avatars + 1-day image/audio cache (JS47)
  app.use("/shared", express.static(path.join(ROOT, "shared")));
  app.use(express.static(path.join(ROOT, "public"), { extensions: ["html"], setHeaders: keepMediaCache }));
  // PLAYERS & TRAFFIC (JS47): light anonymous room snapshot; counts only, no names or wallet ids.
  const pmSeen = new Map();
  mountTraffic(app, "bingo", () => [...rooms.values()].map((room) => {
    const k = pmSeen.get(room.code) || { started: 0, finished: 0, st: "" };
    if (room.status === "playing" && k.st !== "playing") k.started++;
    if (room.status === "over" && k.st !== "over") k.finished++;
    k.st = room.status; pmSeen.set(room.code, k);
    const humans = [...room.players.values()].filter((p) => !p.isHouse && p.sockets && p.sockets.size > 0).length;
    return { code: room.code, players: humans, tvs: room.hosts.size, started: k.started, finished: k.finished, state: room.status === "playing" ? "playing" : "idle", venue: room.venueName || room.venue || "" };
  }));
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

// Hello TV (item 10 fold-in, JS47): public list of room codes currently open, for the Hub "Live TV game on right now" shortcut.
app.get("/api/live-tv", (_req, res) => {
  let codes = [];
  try { codes = [...rooms.keys()].map(String); } catch { codes = []; }
  res.set("Cache-Control", "no-store").json({ rooms: codes });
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
  // HOUSE BANK (JS47): Bingo has a house side (the pot and prize floors). Once per game, report real players' ticket money
  // as staked and the prizes paid to real players as paid out. House Players' tickets and prizes stay inside the house.
  function hbFlush(room) {
    const hb = room.hb;
    if (!hb || hb.done || !hb.bought) return;
    hb.done = true;
    if (hb.humans > 0) aoaHouseReport("bingo", room.code, hb.staked, hb.paid, { houseCut: hb.houseCut });
  }
  function freshGame(room) {
    hbFlush(room); room.hb = null;
    clearTimeout(room.houseTimer); room.houseTimer = null;
    room.gameId = (room.gameId || 0) + 1; room.draw = makeDraw(); room.called = []; room.stage = 1; room.status = "waiting"; room.winners = []; room.pausedUntil = 0;
    for (const p of room.players.values()) { p.tickets = generateTickets(p.count); p.waitingNext = false; }
    fillHouse(room); // fresh shuffled 18–30 hall, freshly rotated House Players
    room.potInfo = null; room.boughtIn = false; room.houseCutRecorded = false; room.pendingWin = null; clearTimeout(room.simulTimer); room.simulTimer = null;
    clearFalseCall(room); room.falseCallActive = false;
    for (const p of room.players.values()) p.lastFalseCall = 0;
    for (const p of room.players.values()) p.falseCallCount = 0; // per-game false-call tally (name shown from the 2nd)
    for (const p of pubOf(room)) { p.pubOneToGo = new Set(); p.pubLastLine = ""; }
    room.pubLastBanterBall = -99; room.pubLastBanterAt = 0;
    // Cheeky House Player false calls: several per game (up to maxFalseCallsPerGame), spaced out.
    room.houseFalseCount = 0;
    room.houseFalseStageCount = {};
    room.lastHallFalseBall = -99; // ball number of the last hall false call (House Player or player)
    room.hallFalseGap = houseFalseGap();
    room.lastHouseFalsePid = null;
    room.houseFalseLog = [];
  }
  const humansOf = room => [...room.players.values()].filter(p => !p.isHouse);
  const houseOf = room => [...room.players.values()].filter(p => p.isHouse);
  const pubOf = room => [...room.players.values()].filter(p => p.isPub);
  function fillHouse(room) {
    for (const h of houseOf(room)) if (!h.isPub) room.players.delete(h.pid);
    room.hallTarget = 18 + Math.floor(Math.random() * 13);
    // Owner dial: a fixed House Player count (0–36) keeps solo players and small tables lively; null = the classic 18–30 hall.
    const want = Number.isInteger(room.houseBots) ? room.houseBots : Math.max(0, room.hallTarget - humansOf(room).length);
    // Shuffle-bag rotation: every name is used before any repeats.
    const taken = new Set([...humansOf(room), ...pubOf(room)].map(p => p.name));
    const names = [];
    // Guard: pub regulars (auto-filled by default) can share a name with a roster House Player (e.g. Brenda),
    // so fewer than 36 names may be free. Stop once a full lap of the bag finds nobody new, instead of spinning forever.
    const maxNames = HOUSE_NAMES.filter(n => !taken.has(n)).length;
    const wantNames = Math.min(want, maxNames);
    while (names.length < wantNames) {
      if (!room.houseBag || !room.houseBag.length) { room.houseBag = HOUSE_NAMES.slice(); for (let i = room.houseBag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [room.houseBag[i], room.houseBag[j]] = [room.houseBag[j], room.houseBag[i]]; } }
      const n = room.houseBag.pop(); if (!taken.has(n) && !names.includes(n)) names.push(n);
    }
    names.forEach((name, i) => {
      const pid = "house_" + Math.random().toString(36).slice(2, 10);
      const bot = ROSTER_BY_NAME.get(name);
      room.players.set(pid, { pid, name, avatar: bot ? bot.id : AVATAR_IDS[(i + Math.floor(Math.random() * AVATAR_IDS.length)) % AVATAR_IDS.length], botId: bot ? bot.id : null, avatarSrc: bot ? bot.avatarPath : null, count: 1, tickets: generateTickets(1), sockets: new Set(), lastClaim: 0, isHouse: true });
    });
  }
  /** A real human arrives: one House Player steps aside so humans always take priority. */
  function stepHouseAside(room) { if (Number.isInteger(room.houseBots)) return; const hs = houseOf(room).filter(p => !p.isPub); if (hs.length) room.players.delete(hs[Math.floor(Math.random() * hs.length)].pid); }
  // ---------- pot: every ticket (human + House Player) pays TICKET_COST fun chips ----------
  function projectedPot(room) {
    let pot = 0;
    for (const p of room.players.values()) if (!p.waitingNext) pot += (p.tickets ? p.tickets.length : p.count || 1) * ticketCost();
    return pot;
  }
  function buyIn(room) {
    if (room.boughtIn) return;
    room.boughtIn = true;
    room.hb = { gameId: room.gameId, bought: true, humans: humansOf(room).filter(p => !p.waitingNext).length, staked: 0, paid: 0, done: false };
    for (const p of room.players.values()) if (!p.waitingNext && !p.isHouse) room.hb.staked += (p.tickets ? p.tickets.length : p.count || 1) * ticketCost();
    const parts = [];
    for (const p of room.players.values()) {
      if (p.waitingNext) continue;
      const tickets = p.tickets.length;
      if (p.isHouse && p.botId) parts.push({ id: p.botId, tickets });
      else parts.push({ id: "human_" + p.pid, name: p.name, tickets, human: true });
    }
    if (!parts.length) { room.potInfo = { pot: 0, prizes: prizesForPot(0), entries: [] }; return; }
    const game = hallWallets.buyInGame(parts);
    room.potInfo = { pot: game.pot, prizes: game.prizes, entries: game.entries, floorsApplied: game.floorsApplied, gameNo: game.gameNo };
    // 10% house cut recorded as house (House Bank ledger).
    if (!room.houseCutRecorded) {
      room.houseCutRecorded = true;
      const rec = { at: new Date().toISOString(), game: "bingo", room: room.code, gameNo: game.gameNo, ticketMoney: game.pot, prizePot: prizePotOf(game.pot), houseCut: houseCutOf(game.pot), houseCutPct: getEcon().houseCut, recordedAs: "house" };
      houseLedger.push(rec);
      // Keep the cut fixed at buy-in, even if the owner changes the rate mid-game.
      room.hb.houseCut = rec.houseCut;
      try { fsEcon.mkdirSync(new URL("../data/", import.meta.url), { recursive: true }); fsEcon.writeFileSync(new URL("../data/house_ledger.json", import.meta.url), JSON.stringify(houseLedger.slice(-2000))); } catch {}
    }
    for (const e of game.entries) {
      const p = [...room.players.values()].find(q => (q.isHouse ? q.botId : "human_" + q.pid) === e.id);
      if (p) { p.paid = e.paid; p.botBalance = e.balanceAfter; }
    }
  }
  function potView(room) {
    if (room.boughtIn && room.potInfo) { const pot = room.potInfo.pot; return { pot, prizePot: prizePotOf(pot), houseCut: houseCutOf(pot), prizes: room.potInfo.prizes, locked: true }; }
    const pot = projectedPot(room);
    return { pot, prizePot: prizePotOf(pot), houseCut: houseCutOf(pot), prizes: prizesForPot(pot), locked: false };
  }
  const winnerView = (p, prize) => ({ pid: p.pid, name: p.name, avatar: p.avatar, avatarSrc: p.selfie || p.avatarSrc || null, selfie: p.selfie || null, prize, isHouse: !!p.isHouse, isBot: !!p.isHouse, isPub: !!p.isPub });

  function awardStage(room, p, res) {
    // Simultaneous winners: a valid human claim opens a short window; other valid claims for the same prize inside it share the prize.
    if (!p.isHouse && simulMs() > 0 && !room.pendingWin) {
      room.pendingWin = { stage: room.stage, gameId: room.gameId, list: [{ p, res }] };
      room.simulTimer = setTimeout(() => { room.simulTimer = null; finalizeWin(room); }, simulMs());
      return;
    }
    if (room.pendingWin) {
      if (!room.pendingWin.list.some(x => x.p.pid === p.pid)) room.pendingWin.list.push({ p, res });
      return;
    }
    finalizeWin(room, [{ p, res }]);
  }
  function finalizeWin(room, list) {
    cancelFalseCallForWin(room);
    if (!list) { const pw = room.pendingWin; room.pendingWin = null; if (!pw) return; if (pw.gameId !== room.gameId || pw.stage !== room.stage) return; list = pw.list; }
    clearTimeout(room.houseTimer); room.houseTimer = null;
    const stage = room.stage;
    buyIn(room);
    const pv = potView(room);
    const total = prizeFor(pv.pot, STAGE_KEY[stage] || "line1");
    const share = Math.floor(total / list.length);
    const winners = list.map(({ p }) => winnerView(p, share));
    if (room.hb && room.hb.gameId === room.gameId) for (const { p } of list) if (!p.isHouse) room.hb.paid += share;
    for (const { p } of list) {
      room.winners.push({ name: p.name, avatar: p.avatar, avatarSrc: p.selfie || p.avatarSrc || null, stage, stageName: STAGES[stage], ball: room.called.length, prize: share, isHouse: !!p.isHouse });
      if (p.isHouse && p.botId) { try { p.botBalance = hallWallets.awardPrize(p.botId, STAGE_KEY[stage], share).balanceAfter; } catch {} }
    }
    const first = list[0];
    room.lastAward = { stage, name: winners.map(w => w.name).join(" & "), pid: first.p.pid, pids: winners.map(w => w.pid), gameId: room.gameId, at: Date.now() }; // for "pipped at the post" replies
    broadcast(room, { t: "win", pid: first.p.pid, name: winners.map(w => w.name).join(" & "), avatar: first.p.avatar, avatarSrc: winners[0].avatarSrc,
      stage, stageName: STAGES[stage], ticketIndex: first.res.ticketIndex, line: BANTER["win" + stage], isHouse: !!first.p.isHouse,
      prize: share, prizeTotal: total, pot: pv.pot, winners, simultaneous: winners.length > 1, gameId: room.gameId, funOnly: true });
    if (stage >= 3) { room.status = "over"; room.stage = 4; clearTimeout(room.timer); hbFlush(room); }
    else { room.stage++; room.pausedUntil = Date.now() + 6000; schedule(room); }
    pubAfterWin(room, stage, winners);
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
    const room = { code: newCode(), hosts: new Set(), players: new Map(), speed: "slow", timer: null, caller: "old_bo", maxTickets: 6, houseBots: DEFAULT_HOUSE_BOTS, falseCall: { ...FALSE_CALL_DEFAULTS }, falseCallTimers: [], pubCap: PUB_MAX, pubBanterOn: true, pubAutoFill: true, pubManual: false, pubBag: [], pubLastBanterBall: -99, pubLastBanterAt: 0, highlightDelayMs: 5000 };
    freshGame(room); syncPubAuto(room); rooms.set(room.code, room); return room;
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
      stage: room.stage, stageName: STAGES[room.stage] || "Game over", status: room.status, midJoinWait: room.midJoinWait !== false,
      speed: room.speed, winners: room.winners, caller: room.caller, gameId: room.gameId,
      maxTickets: room.maxTickets, canChangeTickets: betweenGames(room),
      hallCount: room.players.size, humanCount: humansOf(room).length, houseCount: houseOf(room).length,
      ...potView(room), ticketCost: ticketCost(), econ: getEcon(), houseBots: Number.isInteger(room.houseBots) ? room.houseBots : null, funOnly: true,
      falseCall: { ...room.falseCall }, falseCallPaused: !!room.falseCallActive,
      highlightDelayMs: Number.isFinite(room.highlightDelayMs) ? room.highlightDelayMs : 5000, pubBots: pubOf(room).length, pubCap: room.pubCap, pubBanterOn: !!room.pubBanterOn, pubAutoFill: room.pubAutoFill !== false,
      players: [...room.players.values()].map(p => ({ pid: p.pid, name: p.name, avatar: p.avatar, avatarSrc: p.selfie || p.avatarSrc || null, botBalance: p.isHouse ? botBal(p) : undefined, count: p.count, online: p.isHouse ? true : p.sockets.size > 0, isHouse: !!p.isHouse, isPub: !!p.isPub, pubKey: p.pubKey || undefined, daubed: p.isPub ? daubedNumbers(p.tickets, room.called).length : undefined, waiting: !!p.waitingNext, togo: p.waitingNext ? null : playerToGo(room, p) })),
    };
  }
  function botBal(p) { if (!p.botId) return null; try { return hallWallets.getBotProfile(p.botId).balance; } catch { return null; } }
  const send = (ws, msg) => { if (ws.readyState === 1) ws.send(JSON.stringify(msg)); };
  function everyone(room) { const s = [...room.hosts]; for (const p of room.players.values()) s.push(...p.sockets); return s; }
  function broadcast(room, msg) { const data = JSON.stringify(msg); for (const ws of everyone(room)) if (ws.readyState === 1) ws.send(data); }
  function sendTickets(room, p) { for (const ws of p.sockets) send(ws, { t: "tickets", gameId: room.gameId, tickets: p.tickets, pid: p.pid, name: p.name, avatar: p.avatar, count: p.count }); }

  // ---------- false calls ----------
  function clearFalseCall(room) { for (const t of room.falseCallTimers || []) clearTimeout(t); room.falseCallTimers = []; }
  const roomPaused = room => (room.pausedUntil || 0) > Date.now();
  const anyValidClaim = room => [...room.players.values()].some(p => !p.waitingNext && verifyClaim(p.tickets, room.called, room.stage).ok);
  /** Start the hall-wide false-call moment: slight pause now, FALSE CALL flash now, Eyes down resume when the pause ends. */
  function startFalseCall(room, p, { house = false } = {}) {
    const cfg = room.falseCall;
    clearFalseCall(room);
    const paused = !!cfg.pauseOn;
    const pauseMs = paused ? cfg.pauseMs : 0;
    if (paused) {
      room.pausedUntil = Math.max(room.pausedUntil || 0, Date.now() + pauseMs); // never shorten a longer win-celebration pause
      room.falseCallActive = true;
      schedule(room);
    }
    // Gavin (25 Dec 2026): "Name comes up on screen after 2nd false call" — the 1st false call by a player / House Player
    // stays anonymous in the room broadcast (no name, no pid); from their 2nd false call in the game the name is shown.
    // Spacing: any hall false call (player or House Player) starts a fresh 5–7 ball gap before the next House Player one.
    room.lastHallFalseBall = room.called.length; room.hallFalseGap = houseFalseGap();
    p.falseCallCount = (p.falseCallCount || 0) + 1;
    const revealName = p.falseCallCount >= 2;
    const base = { t: "falsecall", revealName, falseCallCount: p.falseCallCount, house, stage: room.stage, gameId: room.gameId, pauseMs, paused, eyesDownResume: !!cfg.eyesDownResume };
    if (revealName) { base.name = p.name; base.pid = p.pid; }
    broadcast(room, { ...base, beat: "false_call" });
    if (!paused) return;
    const gameId = room.gameId;
    room.falseCallTimers.push(setTimeout(() => {
      room.falseCallTimers = [];
      if (room.gameId !== gameId || !room.falseCallActive) return;
      room.falseCallActive = false;
      if (room.status !== "playing") return;
      broadcast(room, { ...base, beat: "false_call_resume", eyesDownResume: !!room.falseCall.eyesDownResume });
      broadcast(room, publicState(room));
    }, Math.max(0, room.pausedUntil - Date.now())));
  }
  /** A genuine win cancels any pending false-call resume so the celebration is never talked over. */
  function cancelFalseCallForWin(room) {
    if (!room.falseCallActive && !(room.falseCallTimers || []).length) return;
    clearFalseCall(room); room.falseCallActive = false;
    broadcast(room, { t: "falsecall", beat: "cancel" });
  }
  /** Cheeky House Player false calls (26 Dec 2026): up to maxFalseCallsPerGame per game (default 4), from ball 6,
   *  5–7 balls apart, a lively per-ball chance, at most ceil(cap/2) per prize stage so they spread across
   *  1 Line, 2 Lines and Full House. Never when a real win is on or the room is paused; rotates House Players. */
  function maybeHouseFalseCall(room) {
    const cfg = room.falseCall;
    const cap = Math.max(0, Math.min(8, Number(cfg.maxFalseCallsPerGame ?? FALSE_CALL_DEFAULTS.maxFalseCallsPerGame) || 0));
    if (!cfg.houseBot || cap <= 0 || houseFalseChance() <= 0) return;
    if ((room.houseFalseCount || 0) >= cap) return;
    if (room.status !== "playing" || room.stage > 3) return;
    const n = room.called.length;
    if (n < HOUSE_FALSE_FIRST_BALL) return;
    if (n - (room.lastHallFalseBall ?? -99) < (room.hallFalseGap || HOUSE_FALSE_GAP_BALLS[0])) return;
    const perStage = Math.max(1, Math.ceil(cap / 2));
    room.houseFalseStageCount = room.houseFalseStageCount || {};
    if ((room.houseFalseStageCount[room.stage] || 0) >= perStage) return;
    if (roomPaused(room) || room.pendingWin || room.falseCallActive) return;
    if (anyValidClaim(room)) return; // a real win is about to happen — don't step on it
    if (Math.random() >= houseFalseChance()) return;
    let hs = houseOf(room).filter(p => !p.waitingNext && !verifyClaim(p.tickets, room.called, room.stage).ok);
    if (!hs.length) return;
    // Rotate: never the same House Player twice in a row when another one is available.
    const others = hs.filter(p => p.pid !== room.lastHouseFalsePid);
    if (others.length) hs = others;
    const pick = hs[Math.floor(Math.random() * hs.length)];
    room.houseFalseCount = (room.houseFalseCount || 0) + 1;
    room.houseFalseStageCount[room.stage] = (room.houseFalseStageCount[room.stage] || 0) + 1;
    room.lastHouseFalsePid = pick.pid;
    (room.houseFalseLog = room.houseFalseLog || []).push({ ball: n, stage: room.stage, pid: pick.pid, name: pick.name });
    startFalseCall(room, pick, { house: true });
  }

  // ---------- 1-tap Pub Hall House Bots (JS47) ----------
  function shuffleBag(room) {
    const bag = PUB_ROSTER.map(b => b.key);
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    // never deal the same regular twice in a row across bag refills
    if (bag.length > 1 && bag[bag.length - 1] === room.pubLastDealt) [bag[0], bag[bag.length - 1]] = [bag[bag.length - 1], bag[0]];
    room.pubBag = bag;
  }
  function nextPubRegular(room) {
    const seated = new Set(pubOf(room).map(p => p.pubKey));
    for (let guard = 0; guard < 20; guard++) {
      if (!room.pubBag || !room.pubBag.length) shuffleBag(room);
      const k = room.pubBag.pop();
      if (!seated.has(k) && PUB_BY_KEY.has(k) && !isReservedBotName(PUB_BY_KEY.get(k).name)) { room.pubLastDealt = k; return PUB_BY_KEY.get(k); }
    }
    return null;
  }
  function seatPubBot(room) {
    const b = nextPubRegular(room);
    if (!b) return null;
    const pid = "pub_" + b.key + "_" + Math.random().toString(36).slice(2, 7);
    const p = { pid, name: b.name, avatar: b.key, botId: null, avatarSrc: b.avatarSrc, count: 1, tickets: generateTickets(1), sockets: new Set(), lastClaim: 0,
      isHouse: true, isPub: true, pubKey: b.key, pubOneToGo: new Set(), pubLastLine: "" };
    room.players.set(pid, p);
    // a generic House Player with the same name steps aside so nobody appears twice
    for (const h of houseOf(room)) if (!h.isPub && h.name === b.name) { room.players.delete(h.pid); break; }
    return p;
  }
  function setPubCount(room, want) {
    want = Math.max(0, Math.min(room.pubCap, PUB_MAX, Math.floor(want)));
    let pubs = pubOf(room);
    while (pubs.length > want) { const p = pubs.pop(); room.players.delete(p.pid); }
    while (pubs.length < want) { if (!seatPubBot(room)) break; pubs = pubOf(room); }
    if (room.houseTimer) { clearTimeout(room.houseTimer); room.houseTimer = null; }
    broadcast(room, publicState(room));
    if (room.status === "playing") checkHouseClaims(room);
  }
  // Auto-Fill Hall (ON by default, 26 Dec 2026): when real players are light, seat the Pub Regulars up to the owner bot count.
  // Each real player beyond the first takes a pub bot's seat, so bots step aside gracefully as friends join.
  function autoPubTarget(room) { return Math.max(0, room.pubCap - Math.max(0, humansOf(room).length - 1)); }
  function syncPubAuto(room, force) {
    if (room.pubAutoFill === false || (room.pubManual && !force)) return false;
    const want = autoPubTarget(room);
    let pubs = pubOf(room);
    if (pubs.length === want) return false;
    while (pubs.length > want) { const q = pubs.pop(); room.players.delete(q.pid); }
    while (pubs.length < want) { if (!seatPubBot(room)) break; pubs = pubOf(room); }
    if (room.status === "playing") checkHouseClaims(room);
    return true;
  }
  const pickLine = (arr, p) => { const pool = (arr || []).filter(x => x !== p.pubLastLine); const t = (pool.length ? pool : arr || [])[Math.floor(Math.random() * (pool.length || (arr || []).length || 1))] || ""; p.pubLastLine = t; return t; };
  function pubChat(room, p, text, kind) {
    if (!text) return;
    broadcast(room, { t: "pubchat", pid: p.pid, name: p.name, pubKey: p.pubKey, avatarSrc: p.avatarSrc, text, kind, ms: kind === "banter" ? 2600 : 2800, gameId: room.gameId });
  }
  /** After each ball: legitimate "1TG!" shout when a pub bot is one number from the current prize, plus occasional spaced banter. */
  function pubAfterBall(room) {
    const pubs = pubOf(room);
    if (!pubs.length || room.status !== "playing" || room.stage > 3) return;
    let shouted = false;
    for (const p of pubs) {
      if (p.waitingNext) continue;
      p.pubOneToGo = p.pubOneToGo || new Set();
      if (playerToGo(room, p) === 1 && !p.pubOneToGo.has(room.stage)) {
        p.pubOneToGo.add(room.stage);
        if (!shouted) { shouted = true; const b = PUB_BY_KEY.get(p.pubKey); pubChat(room, p, b && b.key === "pub_brenda" && Math.random() < 0.5 ? "1 to go!" : "1TG!", "onetogo"); }
      }
    }
    if (shouted || !room.pubBanterOn) return;
    const n = room.called.length;
    if (n < 2 || n - (room.pubLastBanterBall ?? -99) < 5) return; // never on every ball: at least 5 balls apart
    if (Date.now() - (room.pubLastBanterAt || 0) < 9000) return;
    if (Math.random() > 0.45) return;
    const p = pubs[Math.floor(Math.random() * pubs.length)];
    const b = PUB_BY_KEY.get(p.pubKey);
    room.pubLastBanterBall = n; room.pubLastBanterAt = Date.now();
    pubChat(room, p, pickLine(b.banter, p), "banter");
  }
  /** A pub bot that wins shouts LINE! / 2 LINES! / HOUSE!; otherwise a pub bot that missed out may mutter. */
  function pubAfterWin(room, stage, winners) {
    const pubs = pubOf(room);
    if (!pubs.length) return;
    const winPub = pubs.find(p => winners.some(w => w.pid === p.pid));
    if (winPub) { pubChat(room, winPub, pubWinShout(stage), "win"); return; }
    if (!room.pubBanterOn || Math.random() > 0.6) return;
    const p = pubs.find(q => q.pubKey === "pub_nigel") || pubs[Math.floor(Math.random() * pubs.length)];
    const b = PUB_BY_KEY.get(p.pubKey);
    setTimeout(() => { if (room.players.has(p.pid)) pubChat(room, p, pickLine(b.beaten, p), "beaten"); }, 3200);
  }

  function schedule(room) {
    clearTimeout(room.timer); room.timer = null;
    const ms = SPEEDS[room.speed];
    if (room.status !== "playing" || !ms) return;
    room.timer = setTimeout(() => nextBall(room), Math.max(ms, room.pausedUntil - Date.now()));
  }
  function nextBall(room) {
    if (room.status !== "playing") return;
    if (room.called.length >= 90) { room.status = "over"; hbFlush(room); broadcast(room, publicState(room)); return; }
    const n = room.draw[room.called.length];
    room.called.push(n);
    broadcast(room, { t: "ball", n, count: room.called.length, call: CALLS[n] });
    broadcast(room, publicState(room));
    checkHouseClaims(room);
    maybeHouseFalseCall(room);
    pubAfterBall(room);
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
        const midGame = room.status === "playing"; // item 8: eyes down counts even before the first ball
        const humansBefore = humansOf(room).length;
        if (isNew) stepHouseAside(room);
        // OLL-345: never store "You" as a server-side name; unnamed players get "Player N".
        const cleanName = n => { const t = String(n || "").trim().slice(0, 16); return !t || /^you$/i.test(t) ? "" : t; };
        if (reservedBlocked(cleanName(m.name), m)) return send(ws, { t: "error", code: "reserved_name", msg: RESERVED_NAME_MSG });
        if (!p) {
          const pid = Math.random().toString(36).slice(2, 10);
          p = { pid, name: cleanName(m.name) || ("Player " + (humansOf(room).length + 1)), avatar, count, tickets: generateTickets(count), sockets: new Set(), lastClaim: 0, selfie: safeSelfie(m.selfie), owner: ownerClaim(m) };
          room.players.set(pid, p);
        } else { if (cleanName(m.name)) p.name = cleanName(m.name); if (AVATAR_IDS.includes(m.avatar)) p.avatar = m.avatar; if (m.selfie !== undefined) p.selfie = safeSelfie(m.selfie); if (ownerClaim(m)) p.owner = true; }
        p.sockets.add(ws); ws.room = room; ws.role = "player"; ws.player = p;
        // OLL-345: an invited friend arriving mid-game.
        let restarted = false;
        if (isNew && midGame) {
          // In-game join QR (JS47): a friend scanning a player's QR joins this same live game with their own fresh ticket.
          // Never restart the game already under way (it used to restart when just one player was mid-game).
          // Waiting screen (item 8, JS47): default ON — a new mid-game joiner waits for the next game instead of getting tickets now.
          p.waitingNext = room.midJoinWait !== false;
        }
        if (restarted) { for (const q of room.players.values()) sendTickets(room, q); broadcast(room, { t: "freshstart", name: p.name }); }
        else sendTickets(room, p);
        if (isNew) syncPubAuto(room); // pub bots step aside for real players
        send(ws, publicState(room)); broadcast(room, publicState(room));
        return;
      }
      const room = ws.room; if (!room) return;
      if (m.t === "econGet") { send(ws, { t: "econ", econ: getEcon(), houseTotal: houseLedger.reduce((a, e) => a + e.houseCut, 0) }); return; }
      if (m.t === "econSet") {
        // Bingo economics owner dials (PIN 4444): ticket price, three prize floors, house cut %.
        if (String(m.pin || "") !== OWNER_PIN) { send(ws, { t: "econResult", ok: false, msg: "Wrong PIN" }); return; }
        const e = setEcon({ ticketCost: m.ticketCost, floors: m.floors, houseCut: m.houseCut });
        try { fsEcon.mkdirSync(new URL("../data/", import.meta.url), { recursive: true }); fsEcon.writeFileSync(ECON_FILE, JSON.stringify(e)); } catch {}
        for (const r of rooms.values()) broadcast(r, publicState(r));
        send(ws, { t: "econResult", ok: true, econ: e });
        return;
      }
      if (m.t === "midJoinWait") {
        // Waiting screen option (item 8, JS47), owner PIN 4444. Default: waiting screen for mid-game joiners.
        if (String(m.pin || "") !== OWNER_PIN) { send(ws, { t: "midJoinWaitResult", ok: false, msg: "Wrong PIN" }); return; }
        room.midJoinWait = m.wait !== false;
        send(ws, { t: "midJoinWaitResult", ok: true, wait: room.midJoinWait });
        broadcast(room, publicState(room));
        return;
      }
      if (m.t === "highlightDelay") {
        // Owner Highlight delay (PIN 4444), 0-10 s in 0.5 s steps: one room-wide setting shared by the TV drawer and phone ticket options (JS47).
        if (String(m.pin || "") !== OWNER_PIN) { send(ws, { t: "highlightDelayResult", ok: false, msg: "Wrong PIN" }); return; }
        const v = Number(m.ms);
        if (!Number.isFinite(v)) return;
        room.highlightDelayMs = Math.max(0, Math.min(10000, Math.round(v / 500) * 500));
        broadcast(room, publicState(room));
        return;
      }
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
          p.avatar = m.avatar; if (m.selfie !== undefined) p.selfie = safeSelfie(m.selfie); sendTickets(room, p); broadcast(room, publicState(room));
        } else if (m.t === "rename") {
          const nm = String(m.name || "").trim().slice(0, 16);
          if (reservedBlocked(nm, m)) { send(ws, { t: "error", code: "reserved_name", soft: true, msg: RESERVED_NAME_MSG }); return; }
          if (nm) p.name = nm;
          if (AVATAR_IDS.includes(m.avatar)) p.avatar = m.avatar;
          if (m.selfie !== undefined) p.selfie = safeSelfie(m.selfie);
          sendTickets(room, p); broadcast(room, publicState(room));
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
          const res = verifyClaim(p.tickets, room.called, room.stage);
          if (res.ok) {
            if (room.pendingWin && room.pendingWin.list.some(x => x.p.pid === p.pid)) return; // double tap inside the window
            awardStage(room, p, res);
          } else {
            // False call: no "checking" beat. Straight to the hall-wide FALSE CALL moment, unless this player is inside
            // their anti-spam cooldown (then only their own phone gets a quiet buzz).
            const cfg = room.falseCall;
            if (p.lastFalseCall && Date.now() - p.lastFalseCall < cfg.cooldownMs) {
              send(ws, { t: "claim_result", ok: false, quiet: true, cooldown: true, msg: "Not yet — check your numbers 🙈" });
              return;
            }
            p.lastFalseCall = Date.now();
            send(ws, { t: "claim_result", ok: false, falseCall: true, msg: BANTER.bogus });
            startFalseCall(room, p);
          }
        }
        return;
      }
      if (ws.role === "host") {
        if (m.t === "start") {
          if (room.status === "waiting") { buyIn(room); room.status = "playing"; broadcast(room, { t: "eyesdown", line: BANTER.eyesDown }); broadcast(room, publicState(room)); room.pausedUntil = Date.now() + 3500; schedule(room); }
        } else if (m.t === "next") { if (room.status === "waiting") { buyIn(room); room.status = "playing"; } clearTimeout(room.timer); nextBall(room); }
        else if (m.t === "speed" && SPEEDS[m.speed] !== undefined) { room.speed = m.speed; schedule(room); broadcast(room, publicState(room)); }
        else if (m.t === "pubFill") { room.pubManual = true; setPubCount(room, room.pubCap); }
        else if (m.t === "pubAdd") { room.pubManual = true; setPubCount(room, pubOf(room).length + 1); }
        else if (m.t === "pubClear") { room.pubManual = true; setPubCount(room, 0); }
        else if (m.t === "pubAutoFill") {
          // Host / solo Auto-Fill Hall toggle (lives in the ⚙️ menu). Switching it back ON re-fills the light hall.
          room.pubAutoFill = m.on !== false;
          if (room.pubAutoFill) { room.pubManual = false; syncPubAuto(room, true); }
          broadcast(room, publicState(room));
        }
        else if (m.t === "pubSettings") {
          // Owner dials: bot count 1–6 and banter on/off, checked server-side against the Owner PIN.
          if (String(m.pin || "") !== OWNER_PIN) { send(ws, { t: "pub_settings_result", ok: false, msg: "Wrong PIN" }); return; }
          if (m.cap !== undefined) { const c = Math.floor(Number(m.cap)); if (Number.isFinite(c)) room.pubCap = Math.max(1, Math.min(PUB_MAX, c)); }
          if (typeof m.banter === "boolean") room.pubBanterOn = m.banter;
          if (pubOf(room).length > room.pubCap) setPubCount(room, room.pubCap);
          syncPubAuto(room);
          send(ws, { t: "pub_settings_result", ok: true, pubCap: room.pubCap, pubBanterOn: room.pubBanterOn });
          broadcast(room, publicState(room));
        }
        else if (m.t === "housebots") {
          const n = m.count === null || m.count === "auto" ? null : Math.floor(Number(m.count));
          if (n !== null && (!Number.isFinite(n) || n < 0 || n > MAX_HOUSE_BOTS)) return;
          room.houseBots = n;
          if (betweenGames(room)) { fillHouse(room); for (const q of room.players.values()) sendTickets(room, q); }
          broadcast(room, publicState(room));
        }
        else if (m.t === "falsecallcfg") {
          // Owner dials (the TV/Solo UI keeps them behind the Owner PIN).
          room.falseCall = normaliseFalseCallCfg(m.cfg, room.falseCall);
          broadcast(room, publicState(room));
        }
        else if (m.t === "caller" && AVATAR_IDS.includes(m.caller)) { room.caller = m.caller; broadcast(room, publicState(room)); }
        else if (m.t === "maxtickets") {
          if (!isValidCount(m.max)) return;
          room.maxTickets = m.max;
          // Only trim players while they can still change tickets; mid-game nobody's tickets change.
          if (betweenGames(room)) for (const p of room.players.values()) if (p.count > m.max) { p.count = m.max; p.tickets = generateTickets(p.count); sendTickets(room, p); }
          broadcast(room, publicState(room));
        }
        else if (m.t === "newgame") { clearTimeout(room.timer); for (const p of room.players.values()) if (p.count > room.maxTickets) p.count = room.maxTickets; freshGame(room); syncPubAuto(room); for (const p of room.players.values()) sendTickets(room, p); broadcast(room, publicState(room)); }
      }
    });
    ws.on("close", () => {
      const room = ws.room; if (!room) return;
      if (ws.role === "host") room.hosts.delete(ws);
      if (ws.role === "player") { ws.player.sockets.delete(ws); broadcast(room, publicState(room)); }
    });
  });
  const hb = setInterval(() => { for (const ws of wss.clients) { if (!ws.isAlive) { ws.terminate(); continue; } ws.isAlive = false; ws.ping(); } }, 30000);
  app.get("/api/house-bots", (_q, res) => res.set("Cache-Control", "no-store").json({ ticketCost: ticketCost(), prizeSplit: PRIZE_SPLIT, prizeFloors: getEcon().floors, econ: getEcon(), houseLedger: houseLedger.slice(-50), houseTotal: houseLedger.reduce((a, e) => a + e.houseCut, 0), bots: hallWallets.listBots(), audit: hallWallets.audit(), funOnly: true }));
  server.on("close", () => { clearInterval(hb); for (const r of rooms.values()) { clearTimeout(r.timer); clearTimeout(r.houseTimer); clearTimeout(r.simulTimer); clearFalseCall(r); } });
  installVenueWs(wss, app, "bingo");
  return { app, server, wss, rooms, hallWallets };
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
