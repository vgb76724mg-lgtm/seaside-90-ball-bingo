// Seaside 90-Ball Bingo — shared low-volume bells / horns / whistles / crowd snippets
// + 6-track rotating original Perp Boy background tunes (JS47, 26 Dec 2026).
// Bed: /play and /tv only (the hall speakers). /ticket phones get the spaced snippets, so a phone
// beside the TV doesn't play a second, out-of-sync tune.
// The bed follows Bingo's mute, master volume, Music slider and Music on/off switch, and ducks
// smoothly while the British caller voice (speech, voice slots or recorded caller clips) is talking.
import { settings, subscribeAudio, musicPlaying, musicDucked, useSharedBed, startMusic } from "/js/audio.js?v=dab4";

const S = window.AoaSfx || null;
const script = document.querySelector('script[src*="bingoAoaSfx"]');
const wantBed = !!(script && script.dataset.bed === "1");
const path = location.pathname.replace(/\.html$/, "");
const isTv = path === "/tv" || path.endsWith("/tv");

function master() {
  if (settings.muted) return 0;
  const m = typeof settings.master === "number" ? settings.master : 0.85;
  return Math.max(0, Math.min(1, m));
}
function sfxLevel() {
  const s = typeof settings.sfx === "number" ? settings.sfx : 0.8;
  return master() * Math.max(0, Math.min(1, s));
}
function musicMix() {
  const m = typeof settings.music === "number" ? settings.music : 0.25;
  // Default Music slider (0.25) = the shared gentle 0.17 bed; slider scales it, 0 silences it.
  return Math.max(0, Math.min(1, m / 0.25));
}

let bedOn = false;       // bed requested
let userMusicOff = false; // player switched Music off
let gestured = false;

function syncBed() {
  if (!S || !wantBed) return;
  try { S.bedMusic(musicMix()); } catch {}
  try { S.bedSync(); } catch {}
}
const inGameplay = () => document.body && document.body.dataset.bingoPhase === "play";
function startBed() {
  if (!S || !wantBed || bedOn || userMusicOff || inGameplay()) return;
  bedOn = true;
  try { S.bedStart({ gain: 0.17 }); } catch {}
  syncBed();
}
function stopBed() {
  if (!S || !bedOn) return;
  bedOn = false;
  try { S.bedStop(); } catch {}
}

if (S) {
  S.configure({ level: () => sfxLevel(), musicLevel: () => master() });
}

if (wantBed) {
  useSharedBed(true);
  // TV label already reads "Music: on"; the hall opens with music, so match that once the host taps.
  const begin = () => {
    if (gestured) return;
    gestured = true;
    if (isTv && !musicPlaying() && !userMusicOff) { try { startMusic(); } catch {} }
    if (!isTv || musicPlaying()) startBed();
    syncLabels();
  };
  ["pointerdown", "touchend", "keydown", "click"].forEach((t) => document.addEventListener(t, begin, { capture: true, passive: true }));

  let wasPlaying = musicPlaying();
  subscribeAudio(() => {
    const playing = musicPlaying();
    if (playing && !wasPlaying) { userMusicOff = false; if (gestured) startBed(); }
    if (!playing && wasPlaying) { userMusicOff = true; stopBed(); }
    wasPlaying = playing;
    syncBed();
    syncLabels();
  });
}

function syncLabels() {
  if (!wantBed) return;
  const on = musicPlaying() || (bedOn && !userMusicOff);
  document.querySelectorAll("#musicToggle").forEach((b) => { b.textContent = "Music: " + (on ? "on" : "off"); });
}

// ---- duck while the caller speaks ----
let duckSpeech = false, duckClip = false, clipUntil = 0;
function applyDuck() {
  if (!S || !wantBed) return;
  const speaking = duckSpeech || duckClip || musicDucked() || (("speechSynthesis" in window) && speechSynthesis.speaking);
  try { S.bedDuck(!!speaking, 0.22); } catch {}
}
window.addEventListener("bingo90:duck", (e) => { duckSpeech = !!e.detail; applyDuck(); });
window.addEventListener("bingo90:callerclip", (e) => {
  duckClip = !!e.detail;
  clipUntil = duckClip ? performance.now() + 12000 : 0; // safety: never stay ducked if an end event is missed
  applyDuck();
});
if (wantBed) setInterval(() => {
  if (duckClip && clipUntil && performance.now() > clipUntil) duckClip = false;
  applyDuck();
}, 250);

// ---- spaced snippets ----
function play(name, opts) { try { return !!(S && S.play(name, opts)); } catch { return false; } }
let jackpotFlip = false;
const api = {
  bed: wantBed,
  startBell() { play("bell", { gain: 0.26, category: "bingoStart", cooldown: 8000 }); },
  oneToGo() { play("refWhistle", { gain: 0.26, category: "bingo1tg", cooldown: 12000 }); },
  win(stage) {
    stage = Number(stage) || 1;
    if (stage >= 3) {
      const second = jackpotFlip ? "airhorn" : "football";
      jackpotFlip = !jackpotFlip;
      try { S && S.playPair("jackpot", second, { gain: 0.32, gain2: 0.28 }); } catch {}
    } else {
      try { S && S.playPair("bellWin", "tennis", { gain: 0.28, gain2: 0.26 }); } catch {}
    }
  },
  miss() { try { S && S.playAlternate("bingoMiss", "clown", "slideDown", { gain: 0.22, category: "bingoMiss", cooldown: 7000 }); } catch {} },
  state() { return S ? S.state() : null; },
};
window.BingoAoa = api;

// 1 to go: whistle once when any ticket / the TV banner first shows "1 to go".
let wasOne = false;
function scanOneToGo() {
  let on = false;
  const banner = document.getElementById("oneToGo");
  if (banner && !banner.hidden && /1 to go/i.test(banner.textContent || "")) on = true;
  if (!on) {
    document.querySelectorAll(".togo").forEach((el) => {
      if (!el.hidden && /^\s*1 to go\s*$/i.test(el.textContent || "")) on = true;
    });
  }
  if (on && !wasOne) api.oneToGo();
  wasOne = on;
}
if (typeof MutationObserver !== "undefined") {
  const mo = new MutationObserver(() => scanOneToGo());
  const boot = () => { if (document.body) mo.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden", "class"] }); scanOneToGo(); };
  if (document.body) boot(); else document.addEventListener("DOMContentLoaded", boot);
}

// ---- Music only on the Hub / in lobby + between-games intervals (Gavin, 27 Dec 2026) ----
// Active gameplay (Eyes Down until Full House): fade the rotating tune bed out and pause it.
// Back in the lobby / interval: fade it back in, unless the player switched Music off.
async function loadAudio() { try { return await import("/js/audio.js?v=dab4"); } catch { return null; } }
function applyPhase() {
  const playing = inGameplay();
  loadAudio().then((A) => { try { A && A.setGameplayQuiet && A.setGameplayQuiet(playing); } catch {} });
  try { window.dispatchEvent(new CustomEvent("bingo90:fairresync")); } catch {}
  if (!wantBed) return;
  if (playing) {
    if (bedOn) { bedOn = false; try { S && S.bedStop(); } catch {} }
  } else if (gestured && !userMusicOff && (!isTv || musicPlaying())) {
    startBed();
  }
  document.body.dataset.bingoMusic = playing ? "silent-gameplay" : (bedOn ? "interval" : "interval-off");
}
window.addEventListener("bingo90:phase", applyPhase);
if (document.body) applyPhase(); else document.addEventListener("DOMContentLoaded", applyPhase);
