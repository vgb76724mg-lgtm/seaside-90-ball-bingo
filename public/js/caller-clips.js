// UK bingo caller clips: real CC0 Great Yarmouth caller + original seaside Tannoy win shouts (softer level, ~-18..-19 LUFS).
// Files live in /sfx/caller/. Credit: JS47.
// iOS Safari / X WKWebView safe: plays MP3s via an unlocked Web Audio AudioContext (fetch + decodeAudioData +
// AudioBufferSourceNode) with a single reused unlocked <audio> element as fallback — never creates a fresh
// new Audio(url) inside an async WebSocket callback.
import { settings, voiceSlots } from "/js/audio.js?v=dab8";

const BASE = "/sfx/caller/";
export const CALLER_CLIPS = {
  eyes_down: "eyes_down.mp3", off_we_go: "off_we_go.mp3",
  ball_4: "ball_4.mp3", ball_5: "ball_5.mp3", ball_7: "ball_7.mp3", ball_8: "ball_8.mp3", ball_11: "ball_11.mp3", ball_22: "ball_22.mp3",
  line: "line.mp3", two_lines: "two_lines.mp3", house: "house.mp3", bingo: "bingo.mp3", here: "here.mp3", tickets: "tickets.mp3",
};
export const BALL_CLIPS = { 4: "ball_4", 5: "ball_5", 7: "ball_7", 8: "ball_8", 11: "ball_11", 22: "ball_22" };

const SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAAB9AAACABAAZGF0YQAAAAAA";
let clipCtx = null;
let currentSource = null;
let sharedEl = null;
let clipPlayGen = 0;
const bufferCache = new Map();
const pendingFetch = new Map();
const bags = {};
const LAST = "bingo90.callerLast.";

function effMaster() {
  return settings.muted ? 0 : Math.max(0, Math.min(1, typeof settings.master === "number" ? settings.master : 0.85));
}

function getClipCtx() {
  if (typeof window === "undefined") return null;
  try {
    if (!clipCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) clipCtx = new AC();
    }
    if (clipCtx && clipCtx.state === "suspended") clipCtx.resume().catch(() => {});
  } catch { clipCtx = null; }
  return clipCtx;
}

export function unlockCallerClips() {
  const c = getClipCtx();
  if (c) {
    try {
      if (c.state !== "running") c.resume().catch(() => {});
      const b = c.createBuffer(1, 1, 22050);
      const src = c.createBufferSource();
      src.buffer = b;
      src.connect(c.destination);
      src.start(0);
    } catch {}
  }
  try {
    if (typeof Audio !== "undefined") {
      if (!sharedEl) {
        sharedEl = new Audio(SILENT_WAV);
        sharedEl.preload = "auto";
        sharedEl.playsInline = true;
      }
      if (sharedEl.paused) {
        sharedEl.muted = true;
        const p = sharedEl.play();
        if (p && p.then) {
          p.then(() => {
            try { sharedEl.pause(); sharedEl.currentTime = 0; sharedEl.muted = false; } catch {}
          }).catch(() => { try { sharedEl.muted = false; } catch {} });
        } else {
          sharedEl.muted = false;
        }
      }
    }
  } catch {}
}

// Shuffle-bag: every option is used once before any repeats, and a new bag never starts with the previous pick.
function shuffleBag(name, items) {
  let bag = bags[name];
  if (!bag || !bag.length) {
    bag = items.slice();
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    let last = null; try { last = localStorage.getItem(LAST + name); } catch {}
    if (bag.length > 1 && bag[0] === last) { [bag[0], bag[1]] = [bag[1], bag[0]]; }
    bags[name] = bag;
  }
  const pick = bags[name].shift();
  try { localStorage.setItem(LAST + name, pick); } catch {}
  return pick;
}

function noteCallerClip(on) { try { window.dispatchEvent(new CustomEvent("bingo90:callerclip", { detail: !!on })); } catch {} }
export function stopCallerClip() {
  noteCallerClip(false);
  clipPlayGen++;
  const src = currentSource; currentSource = null;
  if (src) { try { src.stop(0); } catch {} }
  if (sharedEl) { try { sharedEl.pause(); sharedEl.currentTime = 0; } catch {} }
}

async function decodeClip(url, c) {
  if (bufferCache.has(url)) return bufferCache.get(url);
  if (pendingFetch.has(url)) return pendingFetch.get(url);
  const p = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      const buf = await c.decodeAudioData(arr.slice(0));
      bufferCache.set(url, buf);
      return buf;
    } catch { return null; }
    finally { pendingFetch.delete(url); }
  })();
  pendingFetch.set(url, p);
  return p;
}

function playViaSharedEl(url, vol) {
  if (typeof Audio === "undefined") return false;
  try {
    if (!sharedEl) { sharedEl = new Audio(); sharedEl.preload = "auto"; sharedEl.playsInline = true; }
    sharedEl.muted = false;
    sharedEl.src = url;
    sharedEl.volume = vol;
    sharedEl.currentTime = 0;
    sharedEl.onended = () => noteCallerClip(false);
    sharedEl.onerror = () => noteCallerClip(false);
    const p = sharedEl.play();
    if (p && typeof p.catch === "function") p.catch(() => noteCallerClip(false));
    noteCallerClip(true);
    return true;
  } catch { return false; }
}

// Plays one caller clip. Returns true if playback was started (caller voice on + known key).
// Never overlaps: any caller clip still playing is stopped first. Autoplay blocks are swallowed quietly.
export function playCallerClip(key) {
  if (!settings.voice || settings.callerOn === false || effMaster() <= 0) return false;
  const file = CALLER_CLIPS[key];
  if (!file) return false;
  stopCallerClip();
  const myGen = clipPlayGen;
  const url = BASE + file;
  const vol = Math.min(1, Math.max(0, settings.voice * effMaster()));
  const c = getClipCtx();
  if (c && typeof fetch === "function") {
    decodeClip(url, c).then((buf) => {
      if (myGen !== clipPlayGen) return;
      if (buf && c.state !== "closed") {
        try {
          if (c.state === "suspended") c.resume().catch(() => {});
          const src = c.createBufferSource();
          const g = c.createGain();
          g.gain.value = vol;
          src.buffer = buf;
          src.connect(g);
          g.connect(c.destination);
          currentSource = src;
          src.onended = () => { if (currentSource === src) { currentSource = null; noteCallerClip(false); } };
          src.start(0);
          noteCallerClip(true);
          return;
        } catch {}
      }
      playViaSharedEl(url, vol);
    }).catch(() => {
      if (myGen === clipPlayGen) playViaSharedEl(url, vol);
    });
    return true;
  }
  return playViaSharedEl(url, vol);
}

// Game start / new round: shuffle between "Eyes down, please" and "Off we go, for another game".
export function playOpener() {
  if (voiceSlots && voiceSlots.eyesDown) return false; // a custom host voice slot wins
  return playCallerClip(shuffleBag("opener", ["eyes_down", "off_we_go"]));
}

// Called ball: real Yarmouth call for 4, 5, 7, 8, 11, 22. Returns true when the clip replaces the spoken call.
export function playBallCall(n) {
  const key = BALL_CLIPS[n];
  if (!key || (voiceSlots && voiceSlots[String(n)])) { stopCallerClip(); return false; }
  if (!settings.voice) { stopCallerClip(); return false; }
  return playCallerClip(key);
}

// Win / claim: stage 1 = Line!/Here!, stage 2 = Two lines!/Here!, stage 3 = House!/Bingo! (helium)/Here!
const WIN_SETS = { 1: ["line", "here"], 2: ["two_lines", "here"], 3: ["house", "here"] };
export function playWinCall(stage) {
  const set = WIN_SETS[stage];
  if (!set) return false;
  if (voiceSlots && voiceSlots["win" + stage]) return false;
  return playCallerClip(shuffleBag("win" + stage, set));
}

// False-call resume (25 Dec 2026, JS47): the real Great Yarmouth "Eyes down" clip as the hall snaps back into play.
export function playEyesDown() {
  if (voiceSlots && voiceSlots.eyesDown) return false; // a custom host voice slot wins
  return playCallerClip("eyes_down");
}

// Warm the cache so the first call isn't late (no playback).
export function preloadCallerClips() {
  const c = getClipCtx();
  if (c && typeof fetch === "function") {
    for (const f of Object.values(CALLER_CLIPS)) decodeClip(BASE + f, c);
  }
}
if (typeof window !== "undefined") window.__bingoCaller = { playEyesDown, playCallerClip, playOpener, playBallCall, playWinCall, stopCallerClip, unlockCallerClips, CALLER_CLIPS };

// Between-games seaside ticket shout: just "TICKETS!" (25 Dec 2026, JS47).
export function playTicketsCall() {
  return playCallerClip("tickets");
}
