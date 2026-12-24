// Sound engine: Web Audio chimes/gong/fanfare + seaside organ loop + caller voice (voice slots -> TTS fallback). No external files needed.
const KEY = "bingo90.audio.v1";
const DEFAULTS = { music: 0.25, voice: 1, sfx: 0.8, master: 0.85, muted: false };
export const settings = Object.assign({}, DEFAULTS, safeJSON(localStorage.getItem(KEY)));
function safeJSON(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }
let duckFactor = 1;
const audioListeners = new Set();
export function subscribeAudio(fn) { audioListeners.add(fn); return () => audioListeners.delete(fn); }
function effMaster() { return settings.muted ? 0 : Math.max(0, Math.min(1, typeof settings.master === "number" ? settings.master : 0.85)); }
function targetMusicGain() { return settings.music * effMaster() * 0.28 * duckFactor; }
export function duckMusic(on) {
  duckFactor = on ? 0.3 : 1;
  if (musicGain && ctx) {
    try { musicGain.gain.setTargetAtTime(targetMusicGain(), ctx.currentTime, on ? 0.08 : 0.28); } catch {}
  }
}
export function saveSettings() {
  localStorage.setItem(KEY, JSON.stringify(settings));
  if (musicGain && ctx) {
    try { musicGain.gain.setTargetAtTime(targetMusicGain(), ctx.currentTime, 0.06); } catch { musicGain.gain.value = targetMusicGain(); }
  }
  audioListeners.forEach((fn) => { try { fn(); } catch {} });
}

let ctx = null, musicGain = null, musicTimer = null, musicStep = 0;
let iosKicked = false;
export function unlock() {
  try {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC(); musicGain = ctx.createGain(); musicGain.gain.value = targetMusicGain(); musicGain.connect(ctx.destination); }
    if (ctx.state !== "running") { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
    // iOS WebKit: a 1-sample silent buffer started inside the tap wakes the audio hardware cleanly.
    if (!iosKicked || ctx.state !== "running") {
      iosKicked = true;
      try { const b = ctx.createBuffer(1, 1, 22050); const src = ctx.createBufferSource(); src.buffer = b; src.connect(ctx.destination); src.start(0); } catch {}
    }
  } catch { ctx = null; }
}
// First tap anywhere (touch, pointer or click) unlocks Web Audio on iPhone / X's WKWebView.
if (typeof window !== "undefined") {
  const EVS = ["touchstart", "touchend", "pointerdown", "click"];
  const firstTap = () => { unlock(); if (ctx && ctx.state === "running") EVS.forEach((ev) => window.removeEventListener(ev, firstTap, true)); };
  EVS.forEach((ev) => window.addEventListener(ev, firstTap, { capture: true, passive: true }));
  // Coming back from the background can leave iOS audio suspended/interrupted: resume on the next tap.
  const reTap = () => { if (ctx && ctx.state !== "running") { iosKicked = false; unlock(); } };
  EVS.forEach((ev) => window.addEventListener(ev, reTap, { capture: true, passive: true }));
}
function tone(freq, dur, { type = "sine", vol = 0.3, when = 0, out = null, attack = 0.01 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out || ctx.destination); o.start(t); o.stop(t + dur + 0.05);
}
const sv = () => settings.sfx * effMaster();
export function chime() { if (!sv()) return; [1318.5, 1046.5, 1568].forEach((f, i) => tone(f, 0.9, { type: "triangle", vol: 0.22 * sv(), when: i * 0.12 })); }
export function gong() { if (!sv()) return; [98, 147, 196.5, 262].forEach((f, i) => tone(f, 2.2, { type: "sine", vol: 0.25 * sv() / (i + 1), attack: 0.005 })); }
export function dab() { if (!sv()) return; tone(220, 0.12, { type: "square", vol: 0.08 * sv() }); tone(110, 0.18, { type: "sine", vol: 0.25 * sv() }); }
export function erase() { if (!sv()) return; tone(520, 0.09, { type: "sine", vol: 0.16 * sv() }); tone(760, 0.12, { type: "sine", vol: 0.12 * sv(), when: 0.06 }); }
export function tick() { if (!sv()) return; tone(1800, 0.04, { type: "square", vol: 0.04 * sv() }); }
export function buzz() { if (!sv()) return; tone(122, 0.18, { type: "sine", vol: 0.22 * sv() }); tone(88, 0.22, { type: "triangle", vol: 0.14 * sv(), when: 0.16 }); }
export function fanfare(stage = 1) {
  if (!sv()) return;
  const notes = [523.3, 659.3, 784, 1046.5, 784, 1046.5];
  notes.forEach((f, i) => { tone(f, 0.35, { type: "square", vol: 0.09 * sv(), when: i * 0.14 }); tone(f / 2, 0.35, { type: "triangle", vol: 0.12 * sv(), when: i * 0.14 }); });
  if (stage >= 3) [1046.5, 1318.5, 1568, 2093].forEach((f, i) => tone(f, 0.7, { type: "triangle", vol: 0.1 * sv(), when: 0.9 + i * 0.1 }));
}
// Cheerful seaside-organ waltz loop (original): I - vi - IV - V in C, oom-pah-pah.
const CHORDS = [[261.6, 329.6, 392], [220, 261.6, 329.6], [174.6, 220, 261.6], [196, 246.9, 293.7]];
const MELODY = [784, 659.3, 784, 880, 784, 659.3, 698.5, 659.3, 587.3, 659.3, 698.5, 784];
export function startMusic() {
  unlock(); if (!ctx || musicTimer) return;
  audioListeners.forEach((fn) => { try { fn(); } catch {} });
  const beat = 0.36;
  musicTimer = setInterval(() => {
    if (!settings.music) return;
    const bar = Math.floor(musicStep / 3) % 4, b = musicStep % 3, ch = CHORDS[bar];
    if (b === 0) tone(ch[0] / 2, beat * 0.9, { type: "triangle", vol: 0.5, out: musicGain });
    else ch.forEach(f => tone(f, beat * 0.6, { type: "sine", vol: 0.14, out: musicGain }));
    if (musicStep % 2 === 0) tone(MELODY[(musicStep / 2) % MELODY.length], beat * 1.5, { type: "triangle", vol: 0.2, out: musicGain });
    musicStep++;
  }, beat * 1000);
}
export function stopMusic() { clearInterval(musicTimer); musicTimer = null; audioListeners.forEach((fn) => { try { fn(); } catch {} }); }
export const musicPlaying = () => !!musicTimer;

// ---- Hollow plastic bingo balls (100% original procedural WebAudio): balls rattling in the cage
// ("taka-taka-clack-clack") then the drawn ball pops into the chute ("POP!"). Each hit is a short
// noise click exciting 3 hollow-shell resonances (~900-2400 Hz, inharmonic ratios) with a fast decay.
// Pitch, timing and level are randomised per hit so no two draws rattle the same way.
let noiseBuf = null, ballBus = null;
export const ballSfxLog = [];
function getNoise() {
  if (noiseBuf) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 0.05);
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
function getBallBus() {
  if (ballBus) return ballBus;
  ballBus = ctx.createGain(); ballBus.gain.value = 1;
  const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 500;
  ballBus.connect(hp); hp.connect(ctx.destination);
  return ballBus;
}
function plasticHit(t, base, level, ring = 0.07) {
  const out = getBallBus();
  const src = ctx.createBufferSource(); src.buffer = getNoise();
  const click = ctx.createBiquadFilter(); click.type = "bandpass"; click.frequency.value = base * 1.3; click.Q.value = 1.2;
  const cg = ctx.createGain();
  cg.gain.setValueAtTime(level * 0.9, t); cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.012);
  src.connect(click); click.connect(cg); cg.connect(out); src.start(t); src.stop(t + 0.05);
  [[1, 1], [1.62, 0.55], [2.41, 0.3]].forEach(([ratio, amp], i) => {
    const f = Math.min(base * ratio, 5200);
    const o = ctx.createOscillator(); o.type = "sine"; o.frequency.setValueAtTime(f, t);
    const bp = ctx.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = f; bp.Q.value = 6;
    const g = ctx.createGain();
    const d = ring * (1 - i * 0.22);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(level * amp, 0.0002), t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(bp); bp.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02);
  });
}
/**
 * Play the cage rattle + chute pop. lead = seconds from now until the ball appears on screen,
 * so the POP lands exactly as the ball pops out. Respects the SFX volume (0 = silent).
 */
export function ballTumble(lead = 0.6) {
  if (!sv()) return false;
  unlock();
  if (!ctx) return false;
  const now = ctx.currentTime, hits = [];
  const n = 7 + Math.floor(Math.random() * 3);
  const span = Math.max(0.25, lead - 0.06);
  for (let i = 0; i < n; i++) {
    const frac = i / n;
    const when = 0.01 + frac * span * 0.92 + (Math.random() - 0.5) * 0.05;
    const base = 950 + Math.random() * 950; // shell fundamental
    const level = (0.16 + Math.random() * 0.12) * (0.7 + 0.3 * frac) * sv();
    plasticHit(now + Math.max(0, when), base, level, 0.05 + Math.random() * 0.04);
    hits.push(+when.toFixed(3));
  }
  // Chute pop: a bigger hollow "thock" with a quick downward pitch bend, plus a light shell ring.
  const tp = now + lead, pb = 1250 + Math.random() * 250;
  const o = ctx.createOscillator(); o.type = "sine";
  o.frequency.setValueAtTime(pb * 1.35, tp); o.frequency.exponentialRampToValueAtTime(pb * 0.8, tp + 0.07);
  const pg = ctx.createGain();
  pg.gain.setValueAtTime(0.0001, tp); pg.gain.exponentialRampToValueAtTime(0.42 * sv(), tp + 0.003); pg.gain.exponentialRampToValueAtTime(0.0001, tp + 0.16);
  o.connect(pg); pg.connect(getBallBus()); o.start(tp); o.stop(tp + 0.2);
  plasticHit(tp, pb * 1.1, 0.3 * sv(), 0.14);
  plasticHit(tp + 0.035, 1900 + Math.random() * 400, 0.08 * sv(), 0.06); // little bounce in the chute
  ballSfxLog.push({ at: Math.round(performance.now()), lead, hits: hits.length, ctxState: ctx.state });
  if (ballSfxLog.length > 50) ballSfxLog.shift();
  return true;
}

// ---- Voice slots: drop MP3s in /voice/ and map them in /voice/voiceSlots.json (or the Host Settings drawer). Keys: "1".."90", eyesDown, win1, win2, win3, bogus, checking.
const SLOT_KEY = "bingo90.voiceSlots.v1";
export let voiceSlots = {};
export async function loadVoiceSlots() {
  let base = {};
  try { const r = await fetch("/voice/voiceSlots.json", { cache: "no-store" }); if (r.ok) base = await r.json(); } catch {}
  voiceSlots = Object.assign({}, base.slots || {}, safeJSON(localStorage.getItem(SLOT_KEY)));
  return voiceSlots;
}
export function setVoiceSlots(obj) { voiceSlots = obj || {}; localStorage.setItem(SLOT_KEY, JSON.stringify(voiceSlots)); }

let britVoice = null;
function pickVoice() {
  if (!("speechSynthesis" in window)) return null;
  const vs = speechSynthesis.getVoices();
  britVoice = vs.find(v => /en[-_]GB/i.test(v.lang) && /male|daniel|george|arthur|oliver/i.test(v.name)) || vs.find(v => /en[-_]GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
  return britVoice;
}
if ("speechSynthesis" in window) { pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
let slotAudio = null;
export function speak(text, slot) {
  if (!settings.voice) return;
  const url = slot != null && voiceSlots[String(slot)];
  if (url) {
    try { if (slotAudio) slotAudio.pause(); slotAudio = new Audio(url); slotAudio.volume = Math.min(1, settings.voice * effMaster()); duckMusic(true); slotAudio.onended = () => duckMusic(false); slotAudio.onerror = () => duckMusic(false); slotAudio.play().catch(() => { duckMusic(false); tts(text); }); return; } catch {}
  }
  tts(text);
}
function tts(text) {
  try {
    if (!("speechSynthesis" in window)) { chime(); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = britVoice || pickVoice(); u.lang = "en-GB"; u.rate = 0.88; u.pitch = 1.0; u.volume = Math.min(1, settings.voice * effMaster());
    duckMusic(true); u.onend = () => duckMusic(false); u.onerror = () => duckMusic(false);
    speechSynthesis.speak(u);
  } catch {}
}

if (typeof window !== "undefined") { window.__bingoSfx = { ballSfxLog, settings }; }
