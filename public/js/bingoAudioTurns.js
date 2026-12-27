// Seaside 90-Ball Bingo — audio coordination layer (Gavin, 27 Dec 2026: "claps .. wins !! Buzzes sirens horns" clashing with the caller;
// 12:34: "Just use effect when they fit — wins etc").
// One isolated layer between the caller voice and the sound effects (claps, wins, buzzes, sirens/whistles, horns, bells, crowd):
//  - Minor effects only play when they fit: if the caller is talking they are skipped, and if the caller starts while one is
//    playing it is stopped (never resumed later, so it can't clash with the next call).
//  - Win celebrations (line / full house) are kept: they wait for a short settle so the win announcement can start, then play
//    right after the caller finishes announcing the win. A win sound the caller cuts off is replayed once afterwards.
//  - Line wins (1 Line / 2 Lines) stay small: only ONE win sound plays per line win; the extra win snippets / coin sounds
//    fired at the same moment are skipped so they don't stack.
//  - Full House (stage 3) = the BIG celebration (Gavin, 27 Dec 2026 12:42: "on a house call big Win !! Our flashing bulbs,
//    buzzers, horns the lot !!"). Every Full House sound (fairground win lap, jackpot, horn / crowd cheer, till, cash drawer,
//    coin trough, coin cascade) is KEPT and played one after another, in the order asked, starting after the caller has
//    announced the Full House (plus the crowd cheer). Nothing is dropped; a sound the caller cuts off is replayed.
//    The flashing bulbs + sirens are visual and start straight away (winLights.js).
//  - Caller calls are never delayed or dropped.
//  - Background music is not part of this layer (it has its own off switch in audio.js, default off).
// Adjustable: localStorage "bingo90.audioTurns" = JSON { enabled, winSettleMs, winGapMs, winMaxWaitMs, winGroupMs, gapMs },
// or window.BingoTurns.configure({...}). enabled=false restores the old overlap (owner dial "Effects only when they fit").

const KEY = "bingo90.audioTurns";
const DEFAULTS = { enabled: true, winSettleMs: 700, winGapMs: 350, winMaxWaitMs: 20000, winGroupMs: 2500, gapMs: 150 };
// Full House big celebration settings (owner dials behind PIN 4444), localStorage "bingo90.fullHouseParty":
//   on: big celebration (false = old "one sound per win"), holdMs: how long the bulbs / sirens / winner card stay,
//   cheerWaitMs: extra wait after the caller so the Full House crowd cheer finishes first,
//   winLap, jackpot, coins: which parts of the big celebration play.
const PKEY = "bingo90.fullHouseParty";
const PARTY_DEFAULTS = { on: true, holdMs: 16000, cheerWaitMs: 2000, winLap: true, jackpot: true, coins: true };
function readParty() { try { return Object.assign({}, PARTY_DEFAULTS, JSON.parse(localStorage.getItem(PKEY) || "{}") || {}); } catch { return Object.assign({}, PARTY_DEFAULTS); } }
let party = readParty();
const BIG_LABELS = new Set(["lap:win", "snippet:jackpot", "snippet:airhorn", "snippet:football", "synth:fanfare3"]);
function partOf(label) {
  if (label === "lap:win" || label === "synth:fanfare3") return "winLap";
  if (/^snippet:(jackpot|airhorn|football)$/.test(label)) return "jackpot";
  if (/^fair:/.test(label)) return "coins";
  return null;
}
const cfg = Object.assign({}, DEFAULTS, readCfg());
function readCfg() { try { return JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch { return {}; } }

const now = () => (window.performance ? performance.now() : Date.now());
const log = [];
function note(e) { e.at = Math.round(now()); log.push(e); if (log.length > 80) log.shift(); }

let clipOn = false, clipUntil = 0;
let duckOn = false, duckUntil = 0;
let callerHoldUntil = 0; // short grace after the caller stops
const live = new Set();  // lap handles currently sounding
let winHold = null;      // { start, label, at, replays } win celebration waiting for its moment
let winPlayingUntil = 0; // estimated end of the win celebration now sounding
let winGroupUntil = 0;   // until then, further win sounds belong to the same win and are skipped
let bigWin = false;      // the current win group is a Full House big celebration
let bigQueue = [];       // Full House sounds waiting their turn: [{ start, label, at, replays, replay }]
let bigStageAt = 0;      // when the Full House win was signalled by the page
let bigDoneAt = 0;       // when the last Full House sound finished
let currentImportant = null; // important handle now sounding
let lastLineAt = -1e9;       // when the last line-win clap was asked for

function bigActive() { return party.on !== false && (bigWin || now() - bigStageAt < 1500); }
function bigBusy() { return bigWin && (!!winHold || bigQueue.length > 0 || now() < winPlayingUntil || [...live].some((h) => h.important)); }

function ttsBusy() {
  try { return "speechSynthesis" in window && (speechSynthesis.speaking || speechSynthesis.pending); } catch { return false; }
}
export function callerBusy() {
  const t = now();
  if (clipOn && t < clipUntil) return true;
  if (duckOn && t < duckUntil) return true;
  if (ttsBusy()) return true;
  return t < callerHoldUntil;
}

/** Caller started (or is talking): stop minor effects; a win celebration cut off is kept and replayed once after the caller. */
function stopLapsForCaller() {
  for (const h of [...live]) {
    let playing = false; try { playing = h.isPlaying(); } catch {}
    if (!playing) { if (!h.important) live.delete(h); continue; }
    try { h.stop(); } catch {}
    live.delete(h);
    if (h.important && h.restart && (h.replays || 0) < (h.big ? 3 : 1) && !winHold) {
      winHold = { replay: h.restart, label: h.label, at: now(), replays: (h.replays || 0) + 1, big: !!h.big };
      winPlayingUntil = 0;
      note({ lap: h.label, cutByCaller: true, replayAfterCaller: true });
    } else note({ lap: h.label, stopped: "caller talking" });
  }
}

let pumpTimer = null;
function schedulePump(ms = 120) {
  if (pumpTimer) return;
  pumpTimer = setTimeout(() => { pumpTimer = null; pump(); }, ms);
}
function pump() {
  if (!cfg.enabled) {
    if (winHold) { const w = winHold; winHold = null; try { w.start(); } catch {} }
    while (bigQueue.length) { const w = bigQueue.shift(); try { w.start(0); } catch {} }
    return;
  }
  if (!winHold && bigQueue.length && !callerBusy() && now() >= winPlayingUntil && ![...live].some((h) => h.important)) {
    winHold = bigQueue.shift(); // next Full House sound takes its turn
  }
  if (!winHold) return;
  const t = now();
  const big = !!winHold.big;
  if (callerBusy()) {
    // Win sounds are never dropped (a fast / manual caller can stay busy past winMaxWaitMs): keep waiting for a gap.
    schedulePump(120); return;
  }
  if (!winHold.replays && t - winHold.at < cfg.winSettleMs) { schedulePump(80); return; } // let the win announcement start first
  if (big && !winHold.replays && t < callerHoldUntil + (party.cheerWaitMs || 0) && t - winHold.at < cfg.winMaxWaitMs) { schedulePump(100); return; } // let the Full House crowd cheer finish
  if (t < winPlayingUntil) { schedulePump(120); return; }
  const w = winHold; winHold = null;
  note({ lap: w.label, playedAfterCaller: Math.round(t - w.at), replay: !!w.replays, big });
  try { if (w.replays && w.replay) w.replay(w.replays); else w.start(0); } catch {}
}

/**
 * Ask to start a sound effect. start(replayCount) must begin the sound now. Returns "now" | "waiting" | "skipped".
 * opts: { important: true for win sounds, label }
 */
export function lapTurn(start, opts = {}) {
  const label = opts.label || "lap";
  if (!cfg.enabled) { note({ lap: label, played: "now" }); start(0); return "now"; }
  if (opts.important) {
    const t = now();
    const inGroup = !!(winHold || t < winPlayingUntil || t < winGroupUntil || bigQueue.length || (bigWin && [...live].some((h) => h.important)));
    const big = party.on !== false && (BIG_LABELS.has(label) || (inGroup && bigActive()));
    if (big) {
      const part = partOf(label);
      if (part && party[part] === false) { note({ lap: label, skipped: "owner switched off " + part }); return "skipped"; }
      bigWin = true;
      if (inGroup) {
        bigQueue.push({ start, label, at: t, replays: 0, big: true });
        note({ lap: label, queued: "Full House big celebration, plays in turn" });
        schedulePump(80);
        return "queued";
      }
      winHold = { start, label, at: t, replays: 0, big: true };
      note({ lap: label, waiting: "Full House: for caller to finish the win announcement" });
      schedulePump(80);
      return "waiting";
    }
    if (inGroup) {
      // A later, separate line win (2 Lines) whose own clap is still to come must not be lost: keep it and play it after the current one.
      if (label === "lap:line" && t - lastLineAt > 1500) {
        lastLineAt = t;
        bigQueue.push({ start, label, at: t, replays: 0, big: false });
        note({ lap: label, queued: "later line win, plays after the current celebration" });
        schedulePump(80);
        return "queued";
      }
      if (label === "lap:line") lastLineAt = t;
      // 27 Dec 2026 (Gavin: bells, buzzers, horn win laps sprinkled, wins only, one at a time): the ONE sprinkled line-win lap
      // is kept and plays in turn after the line-win clap, never on top of it or the caller.
      if (/^snippet:linewin:/.test(label)) {
        bigQueue.push({ start, label, at: t, replays: 0, big: false });
        note({ lap: label, queued: "sprinkled line-win lap, plays after the line-win sound" });
        schedulePump(80);
        return "queued";
      }
      note({ lap: label, skipped: "one win celebration already kept" }); return "skipped";
    }
    if (label === "lap:line") lastLineAt = t;
    winHold = { start, label, at: t, replays: 0 };
    note({ lap: label, waiting: "for caller to finish the win announcement" });
    schedulePump(80);
    return "waiting";
  }
  if (bigBusy() && party.on !== false) { note({ lap: label, skipped: "Full House celebration playing" }); return "skipped"; }
  if (callerBusy()) { note({ lap: label, skipped: "caller talking" }); return "skipped"; } // minor effect: doesn't fit now
  note({ lap: label, played: "now" }); start(0); return "now";
}

/** Register an effect that is sounding. handle: { label, important, restart, replays, isPlaying(), stop() } */
export function lapStarted(handle, durationMs) {
  live.add(handle);
  if (handle.important) {
    currentImportant = handle;
    if (bigWin) handle.big = true;
    winPlayingUntil = now() + (durationMs > 0 ? durationMs : 2500);
    winGroupUntil = Math.max(winGroupUntil, winPlayingUntil + cfg.winGroupMs);
  }
  if (cfg.enabled && callerBusy()) stopLapsForCaller();
  schedulePump(150);
}
export function lapEnded(handle) {
  live.delete(handle);
  if (handle && handle.important && ![...live].some((h) => h.important)) {
    winPlayingUntil = Math.min(winPlayingUntil, now());
    if (bigWin && !winHold && !bigQueue.length) { bigDoneAt = now(); bigWin = false; winGroupUntil = now() + 400; }
    else winGroupUntil = Math.min(winGroupUntil, now() + cfg.winGroupMs);
  }
  schedulePump(cfg.gapMs);
}

/** HTMLMediaElement effect (shared snippet pack). */
export function mediaLap(audio, begin, opts = {}) {
  return lapTurn((replays) => {
    const handle = {
      label: opts.label || "snippet", important: !!opts.important, replays: replays || 0,
      isPlaying: () => !audio.paused && !audio.ended,
      stop: () => audio.pause(),
    };
    handle.restart = (n) => { handle.replays = n || 1; begin(); attach(handle); };
    function attach(h) {
      const done = () => { audio.removeEventListener("ended", done); lapEnded(h); };
      audio.addEventListener("ended", done);
      const dur = isFinite(audio.duration) && audio.duration > 0 ? audio.duration * 1000 : 2500;
      lapStarted(h, dur + 150);
    }
    begin();
    attach(handle);
  }, opts);
}

/** Web Audio buffer effect (fairground win / line laps). Stopping ends it; a kept win is replayed from the start. */
export function bufferLap(actx, makeSource, opts = {}) {
  // makeSource(offsetSec, onEnded) -> { src, durationSec }
  return lapTurn((replays) => {
    let playing = false, src = null, dur = 0;
    const handle = {
      label: opts.label || "lap", important: !!opts.important, replays: replays || 0,
      isPlaying: () => playing,
      stop: () => {
        if (!playing) return;
        playing = false;
        const s = src; src = null;
        if (s) { s.onended = null; try { s.stop(0); } catch {} }
      },
    };
    handle.restart = (n) => { handle.replays = n || 1; begin(); lapStarted(handle, Math.max(0, (dur || 3) * 1000) + 150); };
    function begin() {
      const made = makeSource(0, () => { if (playing) { playing = false; lapEnded(handle); } });
      src = made.src; dur = made.durationSec || dur;
      playing = true;
    }
    begin();
    lapStarted(handle, Math.max(0, (dur || 3) * 1000) + 150);
  }, opts);
}

/** Synth effect with no pause support (buzz / fanfare / coin sounds). */
export function synthLap(play, durationMs, opts = {}) {
  return lapTurn((replays) => {
    play();
    const ms = durationMs || 1200;
    const until = now() + ms;
    const handle = { label: opts.label || "synth", important: !!opts.important, replays: replays || 0, isPlaying: () => now() < until, stop: () => {} };
    handle.restart = (n) => { handle.replays = n || 1; play(); lapStarted(handle, ms); };
    lapStarted(handle, ms);
  }, opts);
}

if (typeof window !== "undefined") {
  window.addEventListener("bingo90:callerclip", (e) => {
    clipOn = !!(e && e.detail);
    clipUntil = clipOn ? now() + 15000 : 0;
    if (clipOn) stopLapsForCaller(); else callerHoldUntil = now() + cfg.gapMs;
    schedulePump(80);
  });
  window.addEventListener("bingo90:duck", (e) => {
    duckOn = !!(e && e.detail);
    duckUntil = duckOn ? now() + 20000 : 0;
    if (duckOn) stopLapsForCaller(); else callerHoldUntil = Math.max(callerHoldUntil, now() + cfg.winGapMs);
    schedulePump(80);
  });
  setInterval(() => { if (bigWin && !winHold && !bigQueue.length && now() >= winPlayingUntil && ![...live].some((h) => h.important && h.isPlaying())) { bigDoneAt = now(); bigWin = false; } if (winHold || bigQueue.length) pump(); else if (cfg.enabled && callerBusy() && live.size) stopLapsForCaller(); }, 200);
  window.BingoTurns = {
    lapTurn, lapStarted, lapEnded, mediaLap, bufferLap, synthLap, callerBusy,
    configure(o) { Object.assign(cfg, o || {}); try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch {} },
    config: () => Object.assign({}, cfg),
    state: () => ({ callerBusy: callerBusy(), winWaiting: winHold ? winHold.label : null, bigQueued: bigQueue.map((w) => w.label), live: [...live].map((h) => h.label), log: log.slice() }),
    /** Page says a win happened (stage 1/2/3). Stage 3 opens the Full House big celebration. */
    winStage(stage) {
      stage = Number(stage) || 1;
      if (stage >= 3) { bigStageAt = now(); if (party.on !== false) bigWin = true; }
      else { bigStageAt = 0; bigWin = false; bigQueue = bigQueue.filter((w) => !w.big); } // keep a line win still waiting its turn // a line win is never the big celebration
      party = readParty();
    },
    party: () => Object.assign({}, party),
    setParty(o) { party = Object.assign({}, party, o || {}); try { localStorage.setItem(PKEY, JSON.stringify(party)); } catch {} try { window.dispatchEvent(new CustomEvent("bingo90:party")); } catch {} return Object.assign({}, party); },
    /** Milliseconds the Full House lights / winner card should stay (0 = leave as before). */
    holdMs() { party = readParty(); return party.on === false ? 0 : Math.max(6000, Math.min(30000, Number(party.holdMs) || 16000)); },
  };
  window.addEventListener("storage", (e) => { if (!e.key || e.key === PKEY) party = readParty(); });
}
