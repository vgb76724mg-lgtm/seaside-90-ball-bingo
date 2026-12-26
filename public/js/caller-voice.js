// OLL-355: Seaside 90-Ball Bingo — original British caller voice + pub crowd call-and-response engine (JS47).
// Caller voice: browser Web Speech API (speechSynthesis), prefers a British English en-GB voice, lively pacing.
// Crowd: short Web Speech replies in a different (higher) voice + 100% original procedural Web Audio effects
// (duck quack, wolf whistle, knocks, clicks, drum, pub cheer/clap burst). No audio files, no recordings.
import { settings, saveSettings, unlock, duckMusic, subscribeAudio, voiceSlots } from "/js/audio.js?v=spk1";
import { callFor, callHTML } from "/js/caller-calls.js";

const hasTTS = () => typeof window !== "undefined" && "speechSynthesis" in window;
const effMaster = () => (settings.muted ? 0 : Math.max(0, Math.min(1, typeof settings.master === "number" ? settings.master : 0.85)));
export const callerOn = () => !!settings.voice && settings.callerOn !== false && effMaster() > 0;

// ---- Voices: British caller + a different British voice for the crowd where possible.
let callerVoice = null, crowdVoice = null;
function pickVoices() {
  if (!hasTTS()) return;
  const vs = speechSynthesis.getVoices();
  const gb = vs.filter((v) => /en[-_]GB/i.test(v.lang));
  callerVoice = gb.find((v) => /male|daniel|george|arthur|oliver|ryan/i.test(v.name)) || gb[0] || vs.find((v) => /^en/i.test(v.lang)) || null;
  crowdVoice = gb.find((v) => v !== callerVoice) || vs.find((v) => /^en/i.test(v.lang) && v !== callerVoice) || callerVoice;
}
if (hasTTS()) { pickVoices(); speechSynthesis.addEventListener?.("voiceschanged", pickVoices); }

// ---- iPhone / iOS Safari / X in-app browser unlock (24 Dec 2026, JS47) --------------------------------------
// iOS only lets speechSynthesis start if it was first primed by a speak() inside a real finger tap, and calling
// cancel() right before speak() on the same tick silently drops the new line. unlockCaller() primes speech +
// Web Audio on the first tap anywhere; speakAfterCancel() waits ~60ms after a cancel before speaking.
let cancelledAt = -1e9, speechPrimed = false;
function cancelTTSIfBusy() {
  try {
    if (!hasTTS()) return false;
    if (speechSynthesis.speaking || speechSynthesis.pending) { speechSynthesis.cancel(); return true; }
  } catch {}
  return false;
}
function speakAfterCancel(u, myGen) {
  const since = performance.now() - cancelledAt;
  if (since < 60) {
    timers.push(setTimeout(() => {
      if (myGen !== undefined && myGen !== gen) return;
      try { speechSynthesis.speak(u); } catch {}
    }, Math.max(20, 60 - since)));
  } else {
    try { speechSynthesis.speak(u); } catch {}
  }
}
function wakeSilent(c) {
  // A 1-sample silent buffer started inside the gesture wakes iOS WebKit audio.
  try { const b = c.createBuffer(1, 1, 22050); const src = c.createBufferSource(); src.buffer = b; src.connect(c.destination); src.start(0); } catch {}
}
// iOS also blocks HTML5 Audio started later (outside the tap). Playing a silent
// element once inside the Eyes Down / Caller tap unlocks later clip playback.
let silentAudio = null;
const SILENT_WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAAB9AAACABAAZGF0YQAAAAAA";
function primeHtmlAudio() {
  try {
    if (typeof Audio === "undefined") return;
    if (!silentAudio) { silentAudio = new Audio(SILENT_WAV); silentAudio.preload = "auto"; }
    silentAudio.muted = true;
    const p = silentAudio.play();
    if (p && p.then) p.then(() => { try { silentAudio.pause(); silentAudio.currentTime = 0; } catch {} }).catch(() => {});
  } catch {}
}
export function unlockCaller() {
  primeHtmlAudio();
  if (hasTTS()) {
    try {
      pickVoices();
      if (!speechPrimed && !speechSynthesis.speaking && !speechSynthesis.pending) {
        const u = new SpeechSynthesisUtterance(" ");
        u.volume = 0; u.rate = 2;
        speechSynthesis.speak(u); // must run synchronously inside the user gesture
        speechPrimed = true;
      } else if (speechSynthesis.speaking || speechSynthesis.pending) speechPrimed = true;
      if (speechSynthesis.paused) speechSynthesis.resume();
    } catch {}
  }
  try { unlock(); } catch {}
  try {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (AC) ctx = new AC(); }
    if (ctx) { if (ctx.state !== "running") ctx.resume().catch(() => {}); wakeSilent(ctx); }
  } catch {}
}
const GESTURES = ["touchstart", "touchend", "pointerdown", "click"];
function armFirstGestureUnlock() {
  if (typeof window === "undefined") return;
  const onFirst = () => {
    unlockCaller();
    GESTURES.forEach((ev) => window.removeEventListener(ev, onFirst, true));
  };
  GESTURES.forEach((ev) => window.addEventListener(ev, onFirst, { capture: true, passive: true }));
}
armFirstGestureUnlock();

// ---- Queue: only the newest call matters. Anything still talking is cancelled so calls never pile up or lag.
let gen = 0, timers = [], slotAudio = null, keepAlive = null;
const log = [];
function note(kind, text) { log.push({ t: Math.round(performance.now()), kind, text }); if (log.length > 60) log.shift(); }
function clearTimers() { timers.forEach(clearTimeout); timers = []; }
export function stopCaller() {
  gen++; clearTimers();
  if (keepAlive) { clearInterval(keepAlive); keepAlive = null; }
  // iOS WebKit: cancel() when nothing is talking can swallow the next speak(); only cancel if busy.
  if (cancelTTSIfBusy()) cancelledAt = performance.now();
  try { if (slotAudio) { slotAudio.pause(); slotAudio = null; } } catch {}
  stopFx();
  duckMusic(false);
}
function utter(text, { crowd = false } = {}) {
  const u = new SpeechSynthesisUtterance(text);
  const v = crowd ? crowdVoice : callerVoice;
  if (!v) pickVoices();
  if (v) u.voice = v;
  u.lang = "en-GB";
  u.rate = crowd ? 1.15 : 1.02;      // lively pub pace
  u.pitch = crowd ? 1.45 : 1.0;      // crowd sits higher and cheekier than the caller
  u.volume = Math.min(1, settings.voice * effMaster() * (crowd ? 0.85 : 1));
  return u;
}
// Chrome sometimes stalls long utterances; a gentle resume keeps the caller moving.
function armKeepAlive(myGen) {
  if (keepAlive) clearInterval(keepAlive);
  keepAlive = setInterval(() => {
    if (myGen !== gen || !hasTTS() || !speechSynthesis.speaking) { clearInterval(keepAlive); keepAlive = null; return; }
    try { speechSynthesis.resume(); } catch {}
  }, 4000);
}

/**
 * Speak a caller line, then (optionally) the crowd reply + effect.
 * slot: optional host voice-slot key (custom MP3 mapped by the host) — falls back to speech if it fails.
 */
export function callOut(text, { slot = null, crowd = null, fx = null, crowdFx = null } = {}) {
  stopCaller();
  const myGen = gen;
  if (fx) playFx(fx);
  if (!callerOn() || !text) { if (crowdFx && callerOn()) playFx(crowdFx); return; }
  duckMusic(true);
  const afterCaller = () => {
    if (myGen !== gen) return;
    if (crowdFx) playFx(crowdFx);
    if (crowd && callerOn() && hasTTS()) {
      timers.push(setTimeout(() => {
        if (myGen !== gen || !callerOn()) return;
        try { const c = utter(crowd, { crowd: true }); c.onend = c.onerror = () => { if (myGen === gen) duckMusic(false); }; speakAfterCancel(c, myGen); note("crowd", crowd); } catch { duckMusic(false); }
      }, 120));
    } else duckMusic(false);
  };
  const url = slot != null && voiceSlots[String(slot)];
  if (url) {
    try {
      slotAudio = new Audio(url); slotAudio.volume = Math.min(1, settings.voice * effMaster());
      slotAudio.onended = afterCaller; slotAudio.onerror = () => speakTTS(text, afterCaller, myGen);
      slotAudio.play().catch(() => speakTTS(text, afterCaller, myGen)); note("slot", url); return;
    } catch {}
  }
  speakTTS(text, afterCaller, myGen);
}
function speakTTS(text, done, myGen) {
  if (!hasTTS()) { done(); return; }
  try {
    const u = utter(text);
    let finished = false;
    const end = () => { if (finished) return; finished = true; done(); };
    u.onend = end;
    u.onerror = end;
    speakAfterCancel(u, myGen); note("caller", text);
    armKeepAlive(myGen);
    // Safety net: if the engine never fires onend (some mobile browsers), still let the crowd answer.
    const est = 700 + text.length * 62;
    timers.push(setTimeout(() => { if (myGen === gen && hasTTS() && !speechSynthesis.speaking) end(); }, est + 1500));
  } catch { done(); }
}

/** Ball call: British rhyme via speech, then the crowd call-and-response (voice + synth effect) where the call has one. */
export function callBall(n) {
  const c = callFor(n);
  if (!c) return;
  callOut(c.say, { slot: String(n), crowd: c.crowd, crowdFx: c.fx });
}
/** Eyes down / start of game. */
export function callOpener(text) { callOut(text, { slot: "eyesDown", fx: "drum" }); }
/** Win: caller announcement + pub crowd cheer/clap burst (Line / Two Lines / Full House). */
export function callWin(text, stage, slot) { callOut(text, { slot: slot || "win" + stage, crowdFx: stage >= 3 ? "cheerBig" : "cheer" }); }

// ---- Original Web Audio effects -------------------------------------------------------------------------
let ctx = null, fxNodes = [];
function ac() {
  unlock();
  try {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); }
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
  } catch { ctx = null; }
  return ctx;
}
function fxLevel() { return callerOn() ? Math.max(0, Math.min(1, settings.sfx)) * effMaster() : 0; }
function track(node) { fxNodes.push(node); if (fxNodes.length > 80) fxNodes.shift(); return node; }
function stopFx() { const t = ctx ? ctx.currentTime : 0; fxNodes.forEach((n) => { try { n.stop(t); } catch {} }); fxNodes = []; }
let noise = null;
function noiseBuf(c) {
  if (noise && noise.sampleRate === c.sampleRate) return noise;
  noise = c.createBuffer(1, Math.floor(c.sampleRate * 1.2), c.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}
// One nasal "quack": sawtooth with a quick downward bend through a band-pass "beak" formant.
function quack(c, t, lvl, base = 420) {
  const o = track(c.createOscillator()); o.type = "sawtooth";
  o.frequency.setValueAtTime(base * 1.25, t); o.frequency.exponentialRampToValueAtTime(base * 0.75, t + 0.16);
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 3.5;
  bp.frequency.setValueAtTime(1500, t); bp.frequency.exponentialRampToValueAtTime(900, t + 0.17);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35 * lvl, t + 0.015);
  g.gain.setValueAtTime(0.35 * lvl, t + 0.09); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  o.connect(bp); bp.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.24);
}
// Cheeky wolf whistle: rising slide, little wobble at the top, falling slide.
function whistle(c, t, lvl) {
  const o = track(c.createOscillator()); o.type = "sine";
  o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(2300, t + 0.32);
  o.frequency.setValueAtTime(2300, t + 0.42);
  o.frequency.exponentialRampToValueAtTime(1500, t + 0.55); o.frequency.exponentialRampToValueAtTime(2100, t + 0.75);
  const vib = c.createOscillator(); vib.frequency.value = 6; const vg = c.createGain(); vg.gain.value = 35;
  vib.connect(vg); vg.connect(o.frequency); vib.start(t + 0.3); vib.stop(t + 0.8); track(vib);
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.22 * lvl, t + 0.05);
  g.gain.setValueAtTime(0.22 * lvl, t + 0.7); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.82);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.85);
}
function knock(c, t, lvl) {
  const o = track(c.createOscillator()); o.type = "triangle"; o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(90, t + 0.08);
  const g = c.createGain(); g.gain.setValueAtTime(0.5 * lvl, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.12);
}
function clickTick(c, t, lvl) {
  const s = track(c.createBufferSource()); s.buffer = noiseBuf(c);
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 3200; bp.Q.value = 4;
  const g = c.createGain(); g.gain.setValueAtTime(0.4 * lvl, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035);
  s.connect(bp); bp.connect(g); g.connect(c.destination); s.start(t); s.stop(t + 0.05);
}
function drumHit(c, t, lvl) {
  const o = track(c.createOscillator()); o.type = "sine"; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(55, t + 0.25);
  const g = c.createGain(); g.gain.setValueAtTime(0.6 * lvl, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(g); g.connect(c.destination); o.start(t); o.stop(t + 0.4);
}
// Pub crowd: filtered noise "roar" swelling and fading, plus scattered hand claps.
function cheer(c, t, lvl, big = false) {
  const dur = big ? 2.2 : 1.3;
  const s = track(c.createBufferSource()); s.buffer = noiseBuf(c); s.loop = true;
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 1100; bp.Q.value = 0.7;
  const g = c.createGain();
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime((big ? 0.32 : 0.22) * lvl, t + 0.18);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(bp); bp.connect(g); g.connect(c.destination); s.start(t); s.stop(t + dur + 0.05);
  const claps = big ? 26 : 14;
  for (let i = 0; i < claps; i++) {
    const ct = t + 0.05 + Math.random() * (dur - 0.25);
    const cs = track(c.createBufferSource()); cs.buffer = noiseBuf(c);
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 900 + Math.random() * 1200;
    const cg = c.createGain(); const a = (0.18 + Math.random() * 0.18) * lvl * (1 - (ct - t) / (dur + 0.4));
    cg.gain.setValueAtTime(Math.max(a, 0.001), ct); cg.gain.exponentialRampToValueAtTime(0.0001, ct + 0.06);
    cs.connect(hp); hp.connect(cg); cg.connect(c.destination); cs.start(ct); cs.stop(ct + 0.08);
  }
  if (big) [523.3, 659.3, 784].forEach((f, i) => { // little "hooray" lift on Full House
    const o = track(c.createOscillator()); o.type = "triangle"; o.frequency.value = f;
    const og = c.createGain(); const st = t + 0.1 + i * 0.05;
    og.gain.setValueAtTime(0.0001, st); og.gain.exponentialRampToValueAtTime(0.08 * lvl, st + 0.05); og.gain.exponentialRampToValueAtTime(0.0001, st + 1.2);
    o.connect(og); og.connect(c.destination); o.start(st); o.stop(st + 1.3);
  });
}
export function playFx(name) {
  const lvl = fxLevel(); if (!lvl || !name) return false;
  const c = ac(); if (!c) return false;
  const t = c.currentTime + 0.02;
  try {
    if (name === "quack") quack(c, t, lvl);
    else if (name === "quack2") { quack(c, t, lvl, 440); quack(c, t + 0.26, lvl, 400); }
    else if (name === "whistle") whistle(c, t, lvl);
    else if (name === "knock") { knock(c, t, lvl); knock(c, t + 0.18, lvl); }
    else if (name === "click") { clickTick(c, t, lvl); clickTick(c, t + 0.14, lvl); }
    else if (name === "drum") { drumHit(c, t, lvl); drumHit(c, t + 0.2, lvl * 0.8); }
    else if (name === "cheer") cheer(c, t, lvl, false);
    else if (name === "cheerBig") cheer(c, t, lvl, true);
    else return false;
    note("fx", name); return true;
  } catch { return false; }
}

// ---- Caller display: rhyme + crowd badge -----------------------------------------------------------------
export function showCall(el, n, fallback = "") { if (el) el.innerHTML = callHTML(n, fallback); }
export function showLine(el, text) { if (el) { el.textContent = ""; const s = document.createElement("span"); s.className = "callRhyme"; s.textContent = text; el.appendChild(s); } }

// ---- Compact "🎙️ Caller ON/OFF" toggle pill --------------------------------------------------------------
let lastVoice = 1;
export function setCallerOn(on) {
  if (on) { settings.callerOn = true; if (!settings.voice) settings.voice = lastVoice || 1; if (settings.muted) settings.muted = false; }
  else { if (settings.voice) lastVoice = settings.voice; settings.callerOn = false; stopCaller(); }
  saveSettings();
}
export function mountCallerToggle(host) {
  if (!host || host.querySelector(".callerToggle")) return host && host.querySelector(".callerToggle");
  const b = document.createElement("button");
  b.type = "button"; b.className = "callerToggle"; b.dataset.testid = "caller-toggle";
  const paint = () => {
    const on = callerOn();
    b.textContent = on ? "🎙️ Caller ON" : "🔇 Caller OFF";
    b.classList.toggle("off", !on);
    b.setAttribute("aria-pressed", String(on));
    b.setAttribute("aria-label", on ? "Caller voice on — tap to mute the caller" : "Caller voice off — tap to hear the caller");
    b.title = b.getAttribute("aria-label");
  };
  b.onclick = (e) => {
    e.stopPropagation();
    unlockCaller(); // synchronous inside the tap so iPhone unlocks speech straight away
    const turningOn = !callerOn();
    setCallerOn(turningOn); paint();
    if (turningOn && callerOn() && hasTTS()) {
      // Short spoken check so the player hears the caller is working.
      try {
        const wasBusy = cancelTTSIfBusy(); if (wasBusy) cancelledAt = performance.now();
        const u = utter("Eyes down, caller on!");
        speakAfterCancel(u);
        note("caller", "Eyes down, caller on!");
      } catch {}
    }
  };
  subscribeAudio(paint);
  host.appendChild(b); paint();
  return b;
}

if (typeof window !== "undefined") window.__bingoCallerVoice = { log, callerOn, setCallerOn, unlockCaller, callBall, callOut, stopCaller, playFx, get voices() { return { caller: callerVoice && callerVoice.name, crowd: crowdVoice && crowdVoice.name }; } };
