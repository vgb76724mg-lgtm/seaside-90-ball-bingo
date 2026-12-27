// Seaside 90-Ball Bingo — shared low-volume bells / horns / whistles / crowd snippets
// + 6-track rotating original Perp Boy background tunes (JS47, 26 Dec 2026).
// Bed: /play and /tv only (the hall speakers). /ticket phones get the spaced snippets, so a phone
// beside the TV doesn't play a second, out-of-sync tune.
// The bed follows Bingo's mute, master volume, Music slider and Music on/off switch, and ducks
// smoothly while the British caller voice (speech, voice slots or recorded caller clips) is talking.
import "/js/bingoAudioTurns.js?v=nmw1"; // caller / sound-lap turn-taking layer (sets window.BingoTurns)
import { settings, subscribeAudio, musicPlaying, musicDucked, useSharedBed, startMusic, bgMusicMode, setBgMusicMode, bgMusicAllowed } from "/js/audio.js?v=nmw1";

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
  if (!bgMusicAllowed()) return; // central Bingo background-music switch (default off)
  if (!S || !wantBed || bedOn || userMusicOff || (inGameplay() && bgMusicMode() !== "on")) return;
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
      // Full House stays the full big celebration, plus the comic buzzer, queued to play in turn (27 Dec 2026).
      try { S && S.play("buzzer", { gain: 0.28, force: true, important: true }); } catch {}
    } else {
      // 1 Line / 2 Lines (Gavin, 27 Dec 2026: bells, buzzers, horn win laps sprinkled, wins only, one at a time):
      // ONE varied short win lap from the shared original pack, never one heard in the last few line wins.
      // It goes through the turn-taking layer as a win sound, so it waits for the caller and plays in full.
      // Dial (localStorage "bingo90.lineWinSfx"): { on: true, gain: 0.28, avoidLast: 4 }.
      const W = { on: true, gain: 0.28, avoidLast: 4 };
      try { Object.assign(W, JSON.parse(localStorage.getItem("bingo90.lineWinSfx") || "{}") || {}); } catch {}
      if (W.on === false) { try { S && S.playPair("bellWin", "tennis", { gain: 0.28, gain2: 0.26 }); } catch {} return; }
      const bag = ["bellWin", "bell", "airhorn", "buzzer", "clown"];
      let h = []; try { h = JSON.parse(localStorage.getItem("bingo90.lineWinHist") || "[]") || []; } catch {}
      let name = null;
      for (let n = Math.min(Math.max(3, Number(W.avoidLast) || 4), bag.length - 1); n >= 0 && !name; n--) {
        const recent = h.slice(-n);
        const ok = bag.filter((x) => !recent.includes(x));
        if (ok.length) name = ok[Math.floor(Math.random() * ok.length)];
      }
      h.push(name); while (h.length > 8) h.shift();
      try { localStorage.setItem("bingo90.lineWinHist", JSON.stringify(h)); } catch {}
      try { S && S.play(name, { gain: Number(W.gain) || 0.28, force: true, important: true, lineWin: true }); } catch {}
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
async function loadAudio() { try { return await import("/js/audio.js?v=nmw1"); } catch { return null; } }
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
  if (playing && bgMusicMode() === "on" && gestured && !userMusicOff && wantBed) startBed(); // owner chose "on" = music during play too
  if (!bgMusicAllowed() && bedOn) { bedOn = false; try { S && S.bedStop(); } catch {} }
  document.body.dataset.bingoMusic = !bgMusicAllowed() ? (bgMusicMode() === "off" ? "off" : "silent-gameplay") : (bedOn ? (playing ? "gameplay-on" : "interval") : "interval-off");
}
window.addEventListener("bingo90:phase", applyPhase);
if (document.body) applyPhase(); else document.addEventListener("DOMContentLoaded", applyPhase);

// ---- Owner dial: Bingo background music (behind the existing Owner PIN 4444) ----
// Sits inside the unlocked owner Highlight-delay panel on /play + /ticket (options menu) and /tv (host settings).
// Choices: Off (default) / Intervals only / On. Stored in localStorage "bingo90.bgMusicMode" on this device.
(function mountBgMusicOwnerDial() {
  const LABELS = { off: "Off", intervals: "Intervals only", on: "On" };
  const unlockedNow = () => { try { return sessionStorage.getItem("bingo90.highlightDelayOwner") === "1"; } catch { return false; } };
  function build(host) {
    if (host.querySelector("[data-bgmusic-owner]")) return;
    const box = document.createElement("div");
    box.dataset.bgmusicOwner = "1";
    box.dataset.testid = "bgmusic-owner";
    box.style.cssText = "margin-top:10px;padding-top:8px;border-top:1px dashed #ffd23f66;color:#fff;font-weight:800";
    box.innerHTML = '<div style="margin-bottom:6px">\uD83C\uDFB5 Background music</div><div style="display:flex;gap:6px;flex-wrap:wrap">' +
      Object.keys(LABELS).map((m) => '<button type="button" class="btn" data-bgmusic="' + m + '" style="min-height:40px;flex:1 1 auto">' + LABELS[m] + "</button>").join("") +
      '</div><small style="display:block;margin-top:6px;color:#cfe;font-weight:700;font-size:13px">Off = no background music. Intervals only = lobby and between games. Caller, bells, whistles and win sounds are never affected.</small>' +
      '<div style="margin-top:10px;padding-top:8px;border-top:1px dashed #ffd23f66">\uD83D\uDD14 Effects only when they fit</div><div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="btn" data-turns="on" style="min-height:40px;flex:1 1 auto">On (skip if caller talking)</button><button type="button" class="btn" data-turns="off" style="min-height:40px;flex:1 1 auto">Off (old overlap)</button></div>' +
      '<div style="margin-top:10px;padding-top:8px;border-top:1px dashed #ffd23f66" data-party-box>🎉 Full House big celebration</div>' +
      '<div style="display:flex;gap:6px;margin-top:6px"><button type="button" class="btn" data-party="on" style="min-height:40px;flex:1 1 auto">On (the lot)</button><button type="button" class="btn" data-party="off" style="min-height:40px;flex:1 1 auto">Off (one sound)</button></div>' +
      '<label style="display:block;margin-top:8px;font-size:14px">Celebration length: <b data-party-len></b> s <input type="range" min="8" max="24" step="1" data-party-hold style="width:100%"></label>' +
      '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px"><button type="button" class="btn" data-party-part="winLap" style="min-height:40px;flex:1 1 auto">Win lap</button><button type="button" class="btn" data-party-part="jackpot" style="min-height:40px;flex:1 1 auto">Jackpot, horns & cheers</button><button type="button" class="btn" data-party-part="coins" style="min-height:40px;flex:1 1 auto">Till & coins</button></div>' +
      '<small style="display:block;margin-top:6px;color:#cfe;font-weight:700;font-size:13px">Full House: flashing bulbs + sirens straight away, then the win lap, jackpot, horn / cheer and coins one after another once the caller has announced it. Flashing bulbs: the “Win lights & sirens” switch in Settings.</small>';
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-bgmusic]");
      if (!b || !unlockedNow()) return;
      setBgMusicMode(b.dataset.bgmusic);
      applyPhase();
      paint();
    });
    box.addEventListener("click", (e) => {
      const T = window.BingoTurns; if (!T || !T.setParty || !unlockedNow()) return;
      const b = e.target.closest("[data-party]");
      if (b) { T.setParty({ on: b.dataset.party === "on" }); paint(); return; }
      const pb = e.target.closest("[data-party-part]");
      if (pb) { const k = pb.dataset.partyPart; T.setParty({ [k]: T.party()[k] === false }); paint(); }
    });
    box.addEventListener("input", (e) => {
      const r = e.target.closest("[data-party-hold]");
      if (!r || !unlockedNow() || !window.BingoTurns || !window.BingoTurns.setParty) return;
      window.BingoTurns.setParty({ holdMs: Number(r.value) * 1000 });
      paint();
    });
    box.addEventListener("click", (e) => {
      const b = e.target.closest("[data-turns]");
      if (!b || !unlockedNow() || !window.BingoTurns) return;
      window.BingoTurns.configure({ enabled: b.dataset.turns === "on" });
      paint();
    });
    host.appendChild(box);
  }
  function paint() {
    const mode = bgMusicMode();
    document.querySelectorAll("[data-bgmusic-owner]").forEach((box) => {
      const host = box.parentElement;
      const hide = !unlockedNow() || !!(host && host.hidden);
      if (box.hidden !== hide) box.hidden = hide; // only write on change, so the attribute observer cannot loop
      box.querySelectorAll("[data-bgmusic]").forEach((b) => {
        const on = b.dataset.bgmusic === mode;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
        b.style.outline = on ? "3px solid #ff4f9a" : "";
      });
      const turnsOn = !window.BingoTurns || window.BingoTurns.config().enabled !== false;
      const P = window.BingoTurns && window.BingoTurns.party ? window.BingoTurns.party() : { on: true, holdMs: 16000 };
      const mark = (b, on) => { b.classList.toggle("on", on); b.setAttribute("aria-pressed", String(on)); b.style.outline = on ? "3px solid #ff4f9a" : ""; };
      box.querySelectorAll("[data-party]").forEach((b) => mark(b, (b.dataset.party === "on") === (P.on !== false)));
      box.querySelectorAll("[data-party-part]").forEach((b) => mark(b, P[b.dataset.partyPart] !== false));
      const hr = box.querySelector("[data-party-hold]");
      if (hr && document.activeElement !== hr) hr.value = String(Math.round((Number(P.holdMs) || 16000) / 1000));
      const hl = box.querySelector("[data-party-len]");
      if (hl && hl.textContent !== String(Math.round((Number(P.holdMs) || 16000) / 1000))) hl.textContent = String(Math.round((Number(P.holdMs) || 16000) / 1000));
      box.querySelectorAll("[data-turns]").forEach((b) => {
        const on = (b.dataset.turns === "on") === turnsOn;
        b.classList.toggle("on", on);
        b.setAttribute("aria-pressed", String(on));
        b.style.outline = on ? "3px solid #ff4f9a" : "";
      });
    });
  }
  function scan() {
    ["hlDial", "tvHlDial"].forEach((id) => { const h = document.getElementById(id); if (h) build(h); });
    paint();
  }
  const boot = () => {
    scan();
    if (typeof MutationObserver !== "undefined") new MutationObserver(() => scan()).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
  };
  if (document.body) boot(); else document.addEventListener("DOMContentLoaded", boot);
  window.addEventListener("bingo90:bgmusic", () => { applyPhase(); paint(); });
  window.addEventListener("storage", (e) => { if (!e.key || e.key === "bingo90.bgMusicMode") { applyPhase(); paint(); } });
})();
