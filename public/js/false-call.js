// Seaside 90-Ball Bingo — pub / bingo-hall FALSE CALL moment (25 Dec 2026, JS47).
// Shared by the TV host, room phones (/ticket) and Solo /play (live room + offline fallback).
// Snappy 2-beat flow (Gavin, 25 Dec 2026): straight to "false_call" (flash + shuffled crowd grumble/groan + banter line),
// then "false_call_resume" ("Eyes down!" lap) as the slight pause ends. No "checking the card" beat on a false call.
// Sounds are 100% original procedural Web Audio (no recordings, no TTS). Custom host voice slots
// (bogus / falseCallResume / eyesDown in voiceSlots.json) still win when mapped.
import { settings, unlock, voiceSlots, falseCallTwoParts } from "/js/audio.js?v=dab4";
import { playCallerClip } from "/js/caller-clips.js?v=dab4";

export const FALSE_CALL_DEFAULTS = { pauseOn: true, pauseMs: 2000, cooldownMs: 20000, houseBot: true, eyesDownResume: true, maxFalseCallsPerGame: 4 };
export const FALSE_CALL_LIMITS = { pauseMs: [800, 4000, 200], cooldownMs: [5000, 60000, 5000] };
const CFG_KEY = "bingo90.falseCall.v1";

export const BANTER_LINES = [
  "False call! Check your numbers, love!",
  "Ooh, unlucky — not quite a line!",
  "False alarm! Put the dabber down a sec!",
  "Too keen! Still missing one!",
  "Nice try — nearly had us!",
  "Ooh, not quite, sweetheart — eyes down!",
];
export const REACTIONS = ["crowd_ohh", "sad_brass", "buzzer_murmur", "wah_wah", "pub_laugh_tut"];

// ---- Owner dials (persisted per device) ----
export function loadFalseCallCfg() {
  let o = {};
  try { o = JSON.parse(localStorage.getItem(CFG_KEY) || "{}") || {}; } catch {}
  return normaliseCfg(o, FALSE_CALL_DEFAULTS);
}
export function saveFalseCallCfg(cfg) { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch {} }
export function normaliseCfg(src, base = FALSE_CALL_DEFAULTS) {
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

// ---- Shuffle-bag: every option used once before any repeat; a new bag never starts with the last pick ----
const bags = {};
function shuffleBag(name, items) {
  let bag = bags[name];
  if (!bag || !bag.length) {
    bag = items.slice();
    for (let i = bag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [bag[i], bag[j]] = [bag[j], bag[i]]; }
    let last = null; try { last = localStorage.getItem("bingo90.falseCallLast." + name); } catch {}
    if (bag.length > 1 && bag[0] === last) [bag[0], bag[1]] = [bag[1], bag[0]];
    bags[name] = bag;
  }
  const pick = bags[name].shift();
  try { localStorage.setItem("bingo90.falseCallLast." + name, pick); } catch {}
  return pick;
}
export const nextReaction = () => shuffleBag("reaction", REACTIONS);
export const nextBanter = () => shuffleBag("banter", BANTER_LINES);

// ---- Web Audio ----
let ctx = null, noise = null;
const effMaster = () => (settings.muted ? 0 : Math.max(0, Math.min(1, typeof settings.master === "number" ? settings.master : 0.85)));
const sfxLevel = () => Math.max(0, Math.min(1, settings.sfx || 0)) * effMaster();
const callerOn = () => !!settings.voice && settings.callerOn !== false && effMaster() > 0;
function ac() {
  try { unlock(); } catch {}
  try {
    if (!ctx) { const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null; ctx = new AC(); }
    if (ctx.state !== "running") { const p = ctx.resume(); if (p && p.catch) p.catch(() => {}); }
  } catch { ctx = null; }
  return ctx;
}
function noiseBuf(c) {
  if (noise && noise.sampleRate === c.sampleRate) return noise;
  noise = c.createBuffer(1, Math.floor(c.sampleRate * 2), c.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noise;
}
function env(g, t, peak, attack, hold, release) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
  g.gain.setValueAtTime(Math.max(peak, 0.0002), t + attack + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + release);
}
// Crowd voice-ish "ooh": band-passed noise + a few detuned formant tones gliding down.
function crowdOhh(c, t, lvl, { dur = 0.9, from = 520, to = 330, voices = 5 } = {}) {
  const n = c.createBufferSource(); n.buffer = noiseBuf(c);
  const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.Q.value = 2.2;
  bp.frequency.setValueAtTime(from * 1.6, t); bp.frequency.exponentialRampToValueAtTime(to * 1.6, t + dur);
  const ng = c.createGain(); env(ng, t, 0.16 * lvl, 0.12, dur * 0.35, dur * 0.55);
  n.connect(bp); bp.connect(ng); ng.connect(c.destination); n.start(t); n.stop(t + dur + 0.1);
  for (let i = 0; i < voices; i++) {
    const o = c.createOscillator(); o.type = i % 2 ? "triangle" : "sawtooth";
    const det = 1 + (i - voices / 2) * 0.035 + (Math.random() - 0.5) * 0.02;
    o.frequency.setValueAtTime(from * det, t); o.frequency.exponentialRampToValueAtTime(to * det, t + dur);
    const f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1400;
    const g = c.createGain(); env(g, t + i * 0.03, 0.07 * lvl, 0.1, dur * 0.3, dur * 0.55);
    o.connect(f); f.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.1);
  }
}
function brassNote(c, t, f0, f1, dur, lvl, wah = false) {
  const o = c.createOscillator(); o.type = "sawtooth";
  o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.Q.value = wah ? 6 : 2;
  if (wah) { lp.frequency.setValueAtTime(400, t); lp.frequency.exponentialRampToValueAtTime(2200, t + dur * 0.35); lp.frequency.exponentialRampToValueAtTime(500, t + dur); }
  else { lp.frequency.setValueAtTime(1800, t); lp.frequency.exponentialRampToValueAtTime(700, t + dur); }
  const vib = c.createOscillator(); vib.frequency.value = 5.5; const vg = c.createGain(); vg.gain.value = f0 * 0.012;
  vib.connect(vg); vg.connect(o.frequency); vib.start(t); vib.stop(t + dur + 0.05);
  const g = c.createGain(); env(g, t, 0.16 * lvl, 0.03, dur * 0.5, dur * 0.45);
  o.connect(lp); lp.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.08);
}
function buzzer(c, t, lvl, dur = 0.45) {
  for (const [f, type] of [[110, "square"], [116, "sawtooth"]]) {
    const o = c.createOscillator(); o.type = type; o.frequency.value = f;
    const lp = c.createBiquadFilter(); lp.type = "lowpass"; lp.frequency.value = 900;
    const g = c.createGain(); env(g, t, 0.11 * lvl, 0.01, dur * 0.7, dur * 0.3);
    o.connect(lp); lp.connect(g); g.connect(c.destination); o.start(t); o.stop(t + dur + 0.05);
  }
}
function laugh(c, t, lvl) {
  // Cheeky pub chuckle: short voiced "ha-ha-ha" pulses, pitch stepping down.
  [0, 0.17, 0.34, 0.5].forEach((d, i) => {
    const o = c.createOscillator(); o.type = "sawtooth";
    const f = 300 - i * 22;
    o.frequency.setValueAtTime(f * 1.15, t + d); o.frequency.exponentialRampToValueAtTime(f * 0.85, t + d + 0.11);
    const bp = c.createBiquadFilter(); bp.type = "bandpass"; bp.frequency.value = 950; bp.Q.value = 1.6;
    const g = c.createGain(); env(g, t + d, 0.13 * lvl, 0.012, 0.04, 0.07);
    o.connect(bp); bp.connect(g); g.connect(c.destination); o.start(t + d); o.stop(t + d + 0.15);
  });
}
function tut(c, t, lvl) {
  for (const d of [0, 0.22]) {
    const n = c.createBufferSource(); n.buffer = noiseBuf(c);
    const hp = c.createBiquadFilter(); hp.type = "highpass"; hp.frequency.value = 3500;
    const g = c.createGain(); env(g, t + d, 0.22 * lvl, 0.002, 0.005, 0.035);
    n.connect(hp); hp.connect(g); g.connect(c.destination); n.start(t + d); n.stop(t + d + 0.06);
  }
}
const REACTION_FN = {
  crowd_ohh: (c, t, l) => crowdOhh(c, t, l),
  sad_brass: (c, t, l) => { [[392, 370, 0.28], [349, 330, 0.28], [311, 262, 0.55]].forEach(([a, b, d], i) => brassNote(c, t + i * 0.27, a, b, d, l)); },
  buzzer_murmur: (c, t, l) => { buzzer(c, t, l); crowdOhh(c, t + 0.3, l * 0.8, { dur: 0.8, from: 420, to: 300, voices: 4 }); },
  wah_wah: (c, t, l) => { brassNote(c, t, 294, 294, 0.32, l, true); brassNote(c, t + 0.34, 277, 262, 0.5, l, true); },
  pub_laugh_tut: (c, t, l) => { laugh(c, t, l); tut(c, t + 0.72, l); },
};
export const falseCallLog = [];
function logIt(e) { falseCallLog.push({ at: Math.round(performance.now()), ...e }); if (falseCallLog.length > 60) falseCallLog.shift(); }

/** Play one shuffled pub/hall reaction. Respects SFX volume + master mute. */
export function playReaction(name) {
  const lvl = sfxLevel();
  logIt({ kind: "reaction", name, level: +lvl.toFixed(3) });
  if (!lvl) return false;
  const c = ac(); if (!c || !REACTION_FN[name]) return false;
  try { REACTION_FN[name](c, c.currentTime + 0.02, lvl); return true; } catch { return false; }
}
/** Soft "checking…" tick while the caller looks at the card. */
export function playChecking() {
  const lvl = sfxLevel(); if (!lvl) return false;
  const c = ac(); if (!c) return false;
  try {
    [0, 0.22].forEach((d, i) => {
      const o = c.createOscillator(); o.type = "triangle"; o.frequency.value = i ? 660 : 880;
      const g = c.createGain(); env(g, c.currentTime + 0.02 + d, 0.12 * lvl, 0.005, 0.03, 0.12);
      o.connect(g); g.connect(c.destination); o.start(c.currentTime + 0.02 + d); o.stop(c.currentTime + 0.25 + d);
    });
    return true;
  } catch { return false; }
}
let slotAudio = null;
function playSlot(key) {
  const url = voiceSlots && voiceSlots[key];
  if (!url || !callerOn()) return false;
  try {
    if (slotAudio) slotAudio.pause();
    slotAudio = new Audio(url); slotAudio.volume = Math.min(1, settings.voice * effMaster());
    slotAudio.play().catch(() => {});
    logIt({ kind: "slot", key, url });
    return true;
  } catch { return false; }
}
/** "Eyes down!" resume: custom falseCallResume / eyesDown slot wins, else the real Great Yarmouth "Eyes down" clip. */
export function playEyesDownResume() {
  if (!callerOn()) { logIt({ kind: "eyesDown", played: false, reason: "caller off" }); return false; }
  if (playSlot("falseCallResume") || playSlot("eyesDown")) return true;
  const ok = playCallerClip("eyes_down");
  logIt({ kind: "eyesDown", played: ok, clip: "eyes_down" });
  return ok;
}

// ---- Visual: one compact banner pinned over the caller strip (never over the tickets / board) ----
let hideTimer = null;
function bannerHost() {
  return document.querySelector("#gameScreen .callRow") || document.querySelector(".pcaller") || document.querySelector(".booth .bubble") || document.body;
}
function banner() {
  let el = document.getElementById("falseCallBanner");
  if (!el) {
    el = document.createElement("div"); el.id = "falseCallBanner"; el.dataset.testid = "false-call-banner";
    el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite"); el.hidden = true;
    el.innerHTML = '<div class="fcTitle"></div><div class="fcSub"></div>';
    const host = bannerHost();
    if (getComputedStyle(host).position === "static") host.style.position = "relative";
    host.appendChild(el);
  }
  return el;
}
function showBanner(kind, title, sub, ms) {
  const el = banner();
  el.className = "fc-" + kind; el.dataset.kind = kind;
  el.querySelector(".fcTitle").textContent = title;
  el.querySelector(".fcSub").textContent = sub || "";
  el.hidden = false;
  // Solo phone layout puts the caller strip above the tickets; if the player has scrolled past it, pin the banner on screen.
  el.classList.remove("fcFixed");
  const hr = el.parentElement.getBoundingClientRect();
  if (hr.top < 0 || hr.bottom > innerHeight || hr.bottom < 8) el.classList.add("fcFixed");
  clearTimeout(hideTimer); hideTimer = setTimeout(() => { el.hidden = true; }, ms);
}
export function hideFalseCallBanner() { const el = document.getElementById("falseCallBanner"); if (el) el.hidden = true; clearTimeout(hideTimer); }

/**
 * Handle one beat of the false-call flow.
 * m: { t: "falsecall", beat: "false_call"|"false_call_resume"|"cancel", name, pauseMs, eyesDownResume, paused }
 * opts.sound: play sounds on this screen (default true). opts.eyesDownSound: play the Eyes down clip here (TV/solo yes, room phones no — the TV calls).
 */
export function handleFalseCallBeat(m, opts = {}) {
  const sound = opts.sound !== false;
  const name = String(m.name || "Someone").slice(0, 20);
  const pauseMs = Number(m.pauseMs) || 2000;
  if (m.beat === "false_call") {
    try { window.BingoAoa?.miss(); } catch {}
    const line = m.line || nextBanter();
    const reaction = nextReaction();
    // 1st false call by that player this game: anonymous "FALSE CALL!"; 2nd onwards: "FALSE CALL! — Name".
    const reveal = m.revealName === true && !!m.name;
    showBanner("false", reveal ? "🙈 FALSE CALL! — " + name : "🙈 FALSE CALL!", line, m.paused === false ? 2600 : Math.max(700, pauseMs + 100));
    if (sound) {
      // Gavin-approved fairground lap in two parts (26 Dec 2026): Part 1 comic buzzer now, Part 2 pub crowd boo ~0.65 s later.
      // Replaces the old shuffled synth crowd reaction so they don't clash; a custom "bogus" voice slot still plays on top.
      falseCallTwoParts(0.65);
      if (playSlot("bogus")) logIt({ kind: "reaction", name: "slot:bogus" });
      else logIt({ kind: "reaction", name: "lap:buzzer+boo", replaced: reaction });
    }
    window.__bingoFalseCallLast = { name, line, reaction };
  } else if (m.beat === "false_call_resume") {
    showBanner("resume", "👀 Eyes down — carry on!", "", 1800);
    if (sound && opts.eyesDownSound !== false && m.eyesDownResume !== false) playEyesDownResume();
  } else if (m.beat === "cancel") hideFalseCallBanner();
  logIt({ kind: "beat", beat: m.beat, name });
}

/** Quiet own-phone buzz for a repeat false claim inside the cooldown (no hall pause). */
export function quietFalseCallToast(toast, msg) {
  const lvl = sfxLevel();
  if (lvl) { const c = ac(); if (c) { try { buzzer(c, c.currentTime + 0.01, lvl * 0.6, 0.18); } catch {} } }
  if (toast) toast(msg || "Not yet — check your numbers 🙈", 1800);
}

// ---- Owner dials UI (TV Host Settings drawer + Solo sound settings), behind the Owner PIN ----
export function mountFalseCallDials(host, { sendCfg = null, isOwner = null, pin = "4444", getServerCfg = null } = {}) {
  if (!host || host.querySelector("#falseCallDials")) return;
  const box = document.createElement("div"); box.id = "falseCallDials"; box.dataset.testid = "false-call-dials";
  box.innerHTML =
    '<h3>🙈 False calls <small>(pub / bingo-hall)</small></h3>' +
    '<div class="fcLock" id="fcLock"><button type="button" class="btn" id="fcPinBtn">🔒 Owner PIN to change</button>' +
    '<span class="fcPinRow" id="fcPinRow" hidden><input type="password" id="fcPin" inputmode="numeric" maxlength="12" placeholder="Owner PIN" style="width:8em"> <button type="button" class="btn" id="fcPinGo">Unlock</button></span>' +
    '<span class="small" id="fcPinErr"></span></div>' +
    '<div id="fcControls">' +
    '<label class="row"><input type="checkbox" data-fc="pauseOn"> Slight pause on a false call</label>' +
    '<label>Pause length <output id="fcPauseOut"></output><input type="range" min="0.8" max="4" step="0.2" data-fc="pauseMs"></label>' +
    '<label>Player false-call cooldown <output id="fcCoolOut"></output><input type="range" min="5" max="60" step="5" data-fc="cooldownMs"></label>' +
    '<label class="row"><input type="checkbox" data-fc="houseBot"> Cheeky House Player false calls</label>' +
    '<label>False Calls / Game <output id="fcMaxOut"></output><input type="range" min="0" max="8" step="1" data-fc="maxFalseCallsPerGame"></label>' +
    '<label class="row"><input type="checkbox" data-fc="eyesDownResume"> "Eyes down!" lap when play resumes</label>' +
    '</div><p class="small">A false claim briefly holds the balls, the hall hears a shuffled crowd reaction, then "Eyes down — carry on!". Repeat false claims inside the cooldown only buzz that player\'s own phone. House Players chip in with up to "False Calls / Game" cheeky false calls, 5–7 balls apart, never the same House Player twice in a row.</p>';
  host.appendChild(box);
  let unlocked = false;
  try { unlocked = sessionStorage.getItem("bingo90.falseCallOwner") === "1"; } catch {}
  if (isOwner && isOwner()) unlocked = true;
  let cfg = loadFalseCallCfg();
  const paint = () => {
    const srv = getServerCfg && getServerCfg();
    if (srv) cfg = normaliseCfg(srv, cfg);
    box.querySelector("#fcControls").querySelectorAll("[data-fc]").forEach(inp => {
      const k = inp.dataset.fc;
      if (inp.type === "checkbox") inp.checked = !!cfg[k];
      else if (k === "maxFalseCallsPerGame") inp.value = cfg[k];
      else inp.value = cfg[k] / 1000;
      inp.disabled = !unlocked;
    });
    box.querySelector("#fcPauseOut").textContent = (cfg.pauseMs / 1000).toFixed(1) + "s";
    box.querySelector("#fcCoolOut").textContent = Math.round(cfg.cooldownMs / 1000) + "s";
    box.querySelector("#fcMaxOut").textContent = String(cfg.maxFalseCallsPerGame ?? 4);
    box.querySelector("#fcLock").hidden = unlocked;
    box.classList.toggle("locked", !unlocked);
  };
  box.querySelector("#fcPinBtn").onclick = () => { box.querySelector("#fcPinRow").hidden = false; box.querySelector("#fcPin").focus(); };
  const tryPin = () => {
    if (String(box.querySelector("#fcPin").value || "").trim() !== pin) { box.querySelector("#fcPinErr").textContent = " Wrong owner PIN"; return; }
    unlocked = true; try { sessionStorage.setItem("bingo90.falseCallOwner", "1"); } catch {}
    box.querySelector("#fcPinErr").textContent = ""; paint();
  };
  box.querySelector("#fcPinGo").onclick = tryPin;
  box.querySelector("#fcPin").onkeydown = e => { if (e.key === "Enter") tryPin(); };
  box.querySelectorAll("[data-fc]").forEach(inp => inp.onchange = () => {
    if (!unlocked) return paint();
    const k = inp.dataset.fc;
    const patch = inp.type === "checkbox" ? { [k]: inp.checked } : k === "maxFalseCallsPerGame" ? { [k]: Math.round(Number(inp.value)) } : { [k]: Math.round(Number(inp.value) * 1000) };
    cfg = normaliseCfg({ ...cfg, ...patch }, cfg);
    saveFalseCallCfg(cfg);
    if (sendCfg) sendCfg(cfg);
    paint();
  });
  paint();
  return { paint, get cfg() { return cfg; } };
}

if (typeof window !== "undefined") window.__bingoFalseCall = { falseCallLog, nextReaction, nextBanter, REACTIONS, BANTER_LINES, loadFalseCallCfg };
