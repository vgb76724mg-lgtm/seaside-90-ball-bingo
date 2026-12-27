// Phone knock layer (Gavin, 26 Dec 2026): the spring / haptic knock turns down or mutes once the volume is at or below halfway.
// Silent when sound is muted, master volume <= 50%, or the player switched "Phone knock" OFF in Ticket options. Own isolated layer (JS47).
export const HAPTIC_KEY = "bingo90.haptics";
export function hapticsOn() { try { return localStorage.getItem(HAPTIC_KEY) !== "off"; } catch { return true; } }
export function setHaptics(on) { try { localStorage.setItem(HAPTIC_KEY, on ? "on" : "off"); } catch {} }
export function hapticAllowed() {
  try {
    if (!hapticsOn()) return false;
    const s = JSON.parse(localStorage.getItem("bingo90.audio.v1") || "{}") || {};
    if (s.muted === true) return false;
    const m = typeof s.master === "number" && isFinite(s.master) ? s.master : 0.85;
    return m > 0.5;
  } catch { return false; }
}
export function bingoKnock(ms) {
  if (!hapticAllowed()) return false;
  try { if (navigator.vibrate) { navigator.vibrate(ms); return true; } } catch {}
  return false;
}
