// UK bingo caller clips: real CC0 Great Yarmouth caller + original seaside Tannoy win shouts (softer level, ~-18..-19 LUFS).
// Files live in /sfx/caller/. Credit: JS47.
import { settings, voiceSlots } from "/js/audio.js?v=spk1";

const BASE = "/sfx/caller/";
export const CALLER_CLIPS = {
  eyes_down: "eyes_down.mp3", off_we_go: "off_we_go.mp3",
  ball_4: "ball_4.mp3", ball_5: "ball_5.mp3", ball_7: "ball_7.mp3", ball_8: "ball_8.mp3", ball_11: "ball_11.mp3", ball_22: "ball_22.mp3",
  line: "line.mp3", two_lines: "two_lines.mp3", house: "house.mp3", bingo: "bingo.mp3", here: "here.mp3", tickets: "tickets.mp3",
};
export const BALL_CLIPS = { 4: "ball_4", 5: "ball_5", 7: "ball_7", 8: "ball_8", 11: "ball_11", 22: "ball_22" };

let current = null;
const bags = {};
const LAST = "bingo90.callerLast.";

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

export function stopCallerClip() {
  const a = current; current = null;
  if (!a) return;
  try { a.pause(); a.currentTime = 0; } catch {}
}

// Plays one caller clip. Returns true if playback was started (caller voice on + known key).
// Never overlaps: any caller clip still playing is stopped first. Autoplay blocks are swallowed quietly.
export function playCallerClip(key) {
  if (!settings.voice) return false;
  const file = CALLER_CLIPS[key];
  if (!file || typeof Audio === "undefined") return false;
  stopCallerClip();
  try {
    const a = new Audio(BASE + file);
    a.preload = "auto";
    a.volume = Math.min(1, Math.max(0, settings.voice));
    current = a;
    a.onended = () => { if (current === a) current = null; };
    a.onerror = () => { if (current === a) current = null; };
    const p = a.play();
    if (p && typeof p.catch === "function") p.catch(() => {});
    return true;
  } catch { return false; }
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
  try { for (const f of Object.values(CALLER_CLIPS)) { const a = new Audio(); a.preload = "auto"; a.src = BASE + f; } } catch {}
}
if (typeof window !== "undefined") window.__bingoCaller = { playEyesDown, playCallerClip, playOpener, playBallCall, playWinCall, stopCallerClip, CALLER_CLIPS };

// Between-games seaside ticket shout: just "TICKETS!" (25 Dec 2026, JS47).
export function playTicketsCall() {
  return playCallerClip("tickets");
}
