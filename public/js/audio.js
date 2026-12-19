// Sound engine: Web Audio chimes/gong/fanfare + seaside organ loop + caller voice (voice slots -> TTS fallback). No external files needed.
const KEY = "bingo90.audio.v1";
const DEFAULTS = { music: 0.25, voice: 1, sfx: 0.8 };
export const settings = Object.assign({}, DEFAULTS, safeJSON(localStorage.getItem(KEY)));
function safeJSON(s) { try { return JSON.parse(s) || {}; } catch { return {}; } }
export function saveSettings() { localStorage.setItem(KEY, JSON.stringify(settings)); if (musicGain) musicGain.gain.value = settings.music * 0.35; }

let ctx = null, musicGain = null, musicTimer = null, musicStep = 0;
export function unlock() {
  try {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ctx = new AC(); musicGain = ctx.createGain(); musicGain.gain.value = settings.music * 0.35; musicGain.connect(ctx.destination); }
    if (ctx.state === "suspended") ctx.resume();
  } catch { ctx = null; }
}
function tone(freq, dur, { type = "sine", vol = 0.3, when = 0, out = null, attack = 0.01 } = {}) {
  if (!ctx) return;
  const t = ctx.currentTime + when, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(out || ctx.destination); o.start(t); o.stop(t + dur + 0.05);
}
const sv = () => settings.sfx;
export function chime() { if (!sv()) return; [1318.5, 1046.5, 1568].forEach((f, i) => tone(f, 0.9, { type: "triangle", vol: 0.22 * sv(), when: i * 0.12 })); }
export function gong() { if (!sv()) return; [98, 147, 196.5, 262].forEach((f, i) => tone(f, 2.2, { type: "sine", vol: 0.25 * sv() / (i + 1), attack: 0.005 })); }
export function dab() { if (!sv()) return; tone(220, 0.12, { type: "square", vol: 0.08 * sv() }); tone(110, 0.18, { type: "sine", vol: 0.25 * sv() }); }
export function erase() { if (!sv()) return; tone(520, 0.09, { type: "sine", vol: 0.16 * sv() }); tone(760, 0.12, { type: "sine", vol: 0.12 * sv(), when: 0.06 }); }
export function tick() { if (!sv()) return; tone(1800, 0.04, { type: "square", vol: 0.04 * sv() }); }
export function buzz() { if (!sv()) return; tone(130, 0.35, { type: "sawtooth", vol: 0.12 * sv() }); tone(98, 0.5, { type: "sawtooth", vol: 0.1 * sv(), when: 0.25 }); }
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
export function stopMusic() { clearInterval(musicTimer); musicTimer = null; }
export const musicPlaying = () => !!musicTimer;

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
    try { if (slotAudio) slotAudio.pause(); slotAudio = new Audio(url); slotAudio.volume = Math.min(1, settings.voice); slotAudio.play().catch(() => tts(text)); return; } catch {}
  }
  tts(text);
}
function tts(text) {
  try {
    if (!("speechSynthesis" in window)) { chime(); return; }
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.voice = britVoice || pickVoice(); u.lang = "en-GB"; u.rate = 0.88; u.pitch = 1.0; u.volume = Math.min(1, settings.voice);
    speechSynthesis.speak(u);
  } catch {}
}
