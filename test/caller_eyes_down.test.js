import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import module from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const pubDir = path.join(root, "public");

// Resolve browser-style /js/... imports to public/js/... for direct execution in Node tests.
module.registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith("/js/")) {
      const [clean, query] = specifier.split("?");
      const full = pathToFileURL(path.join(pubDir, clean.slice(1))).href + (query ? "?" + query : "");
      return { url: full, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});

function installBrowserMocks() {
  const spoken = [];
  const cancelled = [];
  const audioCreated = [];
  const storage = new Map();
  const listeners = new Map();

  globalThis.localStorage = {
    getItem: (k) => (storage.has(k) ? storage.get(k) : null),
    setItem: (k, v) => storage.set(k, String(v)),
    removeItem: (k) => storage.delete(k),
  };

  globalThis.SpeechSynthesisUtterance = class SpeechSynthesisUtterance {
    constructor(text) {
      this.text = text;
      this.lang = "";
      this.rate = 1;
      this.pitch = 1;
      this.volume = 1;
      this.voice = null;
      this.onend = null;
      this.onerror = null;
    }
  };

  const synth = {
    speaking: false,
    pending: false,
    paused: false,
    getVoices: () => [{ name: "Daniel", lang: "en-GB" }, { name: "Martha", lang: "en-GB" }],
    addEventListener: () => {},
    resume: () => { synth.paused = false; },
    cancel: () => { cancelled.push(Date.now()); synth.speaking = false; synth.pending = false; },
    speak: (u) => { spoken.push(u); synth.speaking = true; },
  };
  globalThis.speechSynthesis = synth;

  globalThis.Audio = class MockAudio {
    constructor(src = "") {
      this.src = src;
      this.preload = "";
      this.playsInline = false;
      this.muted = false;
      this.paused = true;
      this.volume = 1;
      this.currentTime = 0;
      this.playCalls = 0;
      audioCreated.push(this);
    }
    play() { this.playCalls++; this.paused = false; return Promise.resolve(); }
    pause() { this.paused = true; }
  };

  globalThis.window = {
    speechSynthesis: synth,
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, new Set());
      listeners.get(ev).add(fn);
    },
    removeEventListener: (ev, fn) => { listeners.get(ev)?.delete(fn); },
  };

  const makeEl = (tag) => {
    const el = {
      tagName: tag.toUpperCase(),
      className: "",
      dataset: {},
      textContent: "",
      title: "",
      attrs: {},
      children: [],
      classList: {
        _set: new Set(),
        toggle(c, on) { if (on) this._set.add(c); else this._set.delete(c); },
        contains(c) { return this._set.has(c); },
      },
      setAttribute(k, v) { this.attrs[k] = String(v); },
      getAttribute(k) { return this.attrs[k]; },
      appendChild(child) { this.children.push(child); return child; },
      querySelector(sel) { return sel === ".callerToggle" ? this.children.find((c) => c.className === "callerToggle") || null : null; },
      onclick: null,
    };
    return el;
  };
  globalThis.document = { createElement: makeEl };

  return { spoken, cancelled, audioCreated, synth, makeEl };
}

test("armCallerForStart speaks synchronously on Eyes Down and deduplicates server eyesdown broadcast", async () => {
  const env = installBrowserMocks();
  const CV = await import("/js/caller-voice.js?v=dab4");

  assert.equal(CV.callerOn(), true, "caller defaults to ON at game start");

  // Simulate pressing Eyes Down (#dockCall or #start)
  const line = "Eyes down, look in! We're playing for one line — any one line!";
  const ok = CV.armCallerForStart(line);
  assert.equal(ok, true, "armCallerForStart returns true when caller is ON");
  assert.equal(env.spoken.length, 1, "speaks synchronously inside the Eyes Down tap");
  assert.equal(env.spoken[0].text, line, "speaks the real opener line, not an empty/whitespace string");
  assert.ok(env.spoken[0].volume > 0, "utterance is audible (volume > 0) so iOS Safari unlocks speechSynthesis");

  // Server WebSocket { t: "eyesdown" } arrives right after: must NOT double-speak or cancel!
  const dup = CV.callOpener(line);
  assert.equal(dup, false, "duplicate server eyesdown broadcast is ignored inside dedupe window");
  assert.equal(env.spoken.length, 1, "does not speak Eyes down twice");
  assert.equal(env.cancelled.length, 0, "does not cancel the in-progress Eyes down utterance");

  // After New Game (stopCaller), pressing Eyes Down again speaks fresh
  CV.stopCaller();
  env.synth.speaking = false;
  const ok2 = CV.armCallerForStart(line);
  assert.equal(ok2, true, "speaks again on next game's Eyes Down");
  assert.equal(env.spoken.length, 2);

  // If the player turns Caller OFF via the pill, Eyes Down respects OFF
  const host = env.makeEl("div");
  const pill = CV.mountCallerToggle(host);
  assert.equal(pill.textContent, "🎙️ Caller ON", "Caller pill reflects ON at game start");

  pill.onclick({ stopPropagation() {} }); // toggle OFF
  assert.equal(CV.callerOn(), false);
  assert.equal(pill.textContent, "🔇 Caller OFF");
  const mutedStart = CV.armCallerForStart(line);
  assert.equal(mutedStart, false, "Eyes Down does not override player turning Caller OFF");
  assert.equal(env.spoken.length, 2, "no speech when Caller is OFF");

  // Toggling Caller back ON via the pill speaks synchronously via the same path
  pill.onclick({ stopPropagation() {} }); // toggle ON
  assert.equal(CV.callerOn(), true);
  assert.equal(pill.textContent, "🎙️ Caller ON");
  assert.equal(env.spoken.length, 3, "toggling Caller pill ON speaks synchronously");
  assert.equal(env.spoken[2].text, "Eyes down, caller on!");
  CV.stopCaller();
});

test("caller-clips reuses a single <audio> element instead of creating new Audio() per clip", async () => {
  const env = installBrowserMocks();
  const CC = await import("/js/caller-clips.js?v=dab4");

  CC.unlockCallerClips();
  const afterUnlock = env.audioCreated.length;
  assert.ok(afterUnlock <= 1, "unlockCallerClips creates at most one shared <audio> element");

  assert.equal(CC.playEyesDown(), true);
  assert.equal(CC.playTicketsCall(), true);
  assert.equal(CC.playOpener(), true);
  assert.equal(env.audioCreated.length, afterUnlock, "subsequent clip plays reuse the same unlocked <audio> element");
});

test("all audio/caller modules share unified ?v=dab4 cache-buster and wire Start/Eyes Down directly", () => {
  const filesToCheck = [
    "public/play.html",
    "public/ticket.html",
    "public/tv.html",
    "public/js/play.js",
    "public/js/ticket.js",
    "public/js/tv.js",
    "public/js/caller-voice.js",
    "public/js/caller-clips.js",
    "public/js/false-call.js",
    "public/js/aoaBingo.js",
  ];
  for (const rel of filesToCheck) {
    const src = fs.readFileSync(path.join(root, rel), "utf8");
    for (const mod of ["audio.js", "caller-voice.js", "caller-clips.js", "false-call.js", "aoaBingo.js"]) {
      const matches = [...src.matchAll(new RegExp("/js/" + mod.replace(".", "\\.") + "\\?v=([a-z0-9]+)", "g"))];
      for (const m of matches) {
        assert.equal(m[1], "dab4", rel + " imports " + mod + " with unified ?v=dab4 (got ?v=" + m[1] + ")");
      }
    }
  }

  const playSrc = fs.readFileSync(path.join(root, "public/js/play.js"), "utf8");
  assert.match(playSrc, /CV\.armCallerForStart\(/, "play.js arms caller synchronously on Eyes Down");
  assert.doesNotMatch(playSrc, /\$\("start"\)\.click\(\)/, "dockCall calls startGame() directly without synthetic .click()");

  const tvSrc = fs.readFileSync(path.join(root, "public/js/tv.js"), "utf8");
  assert.match(tvSrc, /CV\.armCallerForStart\(/, "tv.js arms caller synchronously on Start / Eyes Down");
});
