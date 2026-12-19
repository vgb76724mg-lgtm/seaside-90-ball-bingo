// OLL-345: the FREE PLAY pill on phone screens hides after 30 minutes of play on this phone.
// Play time (only while the page is visible) is banked in localStorage "bingo_caution_seen_at"; checked every 15s so it fades mid-session.
const PLAY_MS_KEY = "bingo_caution_seen_at";
const HIDE_AFTER_MS = 30 * 60 * 1000;
const read = () => { try { return Number(localStorage.getItem(PLAY_MS_KEY)) || 0; } catch { return 0; } };
const pills = [...document.querySelectorAll("body.phone .free")];
function hide() { for (const p of pills) { p.classList.add("freeGone"); setTimeout(() => { p.hidden = true; }, 600); } }
if (pills.length) {
  if (read() >= HIDE_AFTER_MS) { for (const p of pills) p.hidden = true; }
  else {
    let last = Date.now(), id = 0;
    const tick = () => {
      const now = Date.now();
      const add = document.visibilityState === "visible" ? Math.min(Math.max(now - last, 0), 60000) : 0;
      last = now;
      const total = read() + add;
      try { localStorage.setItem(PLAY_MS_KEY, String(total)); } catch { /* ignore */ }
      if (total >= HIDE_AFTER_MS) { hide(); clearInterval(id); }
    };
    id = setInterval(tick, 15000);
    document.addEventListener("visibilitychange", tick);
  }
}
