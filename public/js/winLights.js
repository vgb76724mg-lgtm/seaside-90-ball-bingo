// Fairground win celebration (26 Dec 2026, JS47): chasing coloured marquee bulbs round the screen edges +
// flashing/spinning 🚨 sirens flanking the winner announcement on every 1 Line / 2 Lines / Full House win.
// Lightweight CSS animations only, pointer-events: none, respects prefers-reduced-motion, and has a
// "Win lights & sirens" ON/OFF toggle (default ON) in ⚙️ Settings / Host Settings.
const KEY = "bingo90.winLights.v1";
export function winLightsOn() { try { return localStorage.getItem(KEY) !== "off"; } catch { return true; } }
export function setWinLights(on) {
  try { localStorage.setItem(KEY, on ? "on" : "off"); } catch {}
  if (!on) stopWinLights();
  document.querySelectorAll("[data-winlights-toggle]").forEach(paintToggle);
}
function paintToggle(b) { const on = winLightsOn(); b.classList.toggle("on", on); b.setAttribute("aria-checked", on ? "true" : "false"); const sw = b.querySelector(".sw"); if (sw) sw.textContent = on ? "ON" : "OFF"; }

let layer = null, stopTimer = null, watch = null, rafId = 0;
const COLOURS = ["#ffd23f", "#ff3fa4", "#22e0ff", "#7dff3f", "#ff3b30"];

function buildBulbs(el) {
  const W = innerWidth, H = innerHeight;
  const size = Math.max(12, Math.min(26, Math.round(Math.min(W, H) * 0.028)));
  const inset = Math.round(size * 0.75);
  const step = size * 1.9;
  const nx = Math.max(4, Math.round((W - inset * 2) / step));
  const ny = Math.max(3, Math.round((H - inset * 2) / step));
  const pts = [];
  for (let i = 0; i < nx; i++) pts.push([inset + (W - inset * 2) * i / nx, inset]);
  for (let i = 0; i < ny; i++) pts.push([W - inset, inset + (H - inset * 2) * i / ny]);
  for (let i = 0; i < nx; i++) pts.push([W - inset - (W - inset * 2) * i / nx, H - inset]);
  for (let i = 0; i < ny; i++) pts.push([inset, H - inset - (H - inset * 2) * i / ny]);
  pts.forEach(([x, y], i) => {
    const b = document.createElement("i");
    b.className = "fgBulb";
    b.style.cssText = "left:" + (x - size / 2).toFixed(1) + "px;top:" + (y - size / 2).toFixed(1) + "px;width:" + size + "px;height:" + size + "px;--bc:" + COLOURS[i % COLOURS.length] + ";animation-delay:-" + ((i % 4) * 0.14).toFixed(2) + "s";
    el.appendChild(b);
  });
}

function placeSirens() {
  if (!layer) return;
  const card = document.querySelector(".win-overlay .win-card") || (!document.getElementById("winnerBanner")?.hidden ? document.getElementById("winnerBanner") : null);
  const sirens = layer.querySelectorAll(".fgSiren");
  if (!card) { sirens.forEach(s => s.classList.add("fgEdge")); return; }
  const r = card.getBoundingClientRect();
  const sw = sirens[0] ? sirens[0].offsetWidth : 60;
  const narrow = r.left < sw + 8 || innerWidth - r.right < sw + 8;
  sirens.forEach((s, i) => {
    s.classList.toggle("fgEdge", narrow);
    if (narrow) { s.style.left = ""; s.style.top = ""; s.style.right = ""; return; }
    const cy = r.top + r.height / 2;
    s.style.top = Math.round(cy - s.offsetHeight / 2) + "px";
    if (i === 0) { s.style.left = Math.round(r.left - sw - 10) + "px"; s.style.right = "auto"; }
    else { s.style.left = Math.round(r.right + 10) + "px"; s.style.right = "auto"; }
  });
}

export function stopWinLights() {
  clearTimeout(stopTimer); stopTimer = null;
  if (watch) { watch.disconnect(); watch = null; }
  cancelAnimationFrame(rafId);
  window.removeEventListener("resize", placeSirens);
  if (layer) { layer.remove(); layer = null; }
}

/** Start the celebration. stage 1/2/3 (Full House gets extra punch). ms = safety auto-clean. */
export function celebrateWin(stage = 1, ms = 7000) {
  stopWinLights();
  // Gavin (26 Dec 2026): the 1 Line win is NOT the big celebration — no bulbs, no sirens. 2 Lines = gentle bulb twinkle only.
  if (stage < 2) return null;
  if (!winLightsOn() || typeof document === "undefined") return null;
  layer = document.createElement("div");
  layer.className = "fgWinLights" + (stage >= 3 ? " fgFull" : " fgTwo fgGentle");
  layer.dataset.testid = "win-lights";
  layer.dataset.stage = String(stage);
  layer.setAttribute("aria-hidden", "true");
  buildBulbs(layer);
  for (let i = 0; i < (stage >= 3 ? 2 : 0); i++) { // 🚨 sirens only on Full House
    const s = document.createElement("div");
    s.className = "fgSiren " + (i ? "fgSirenR" : "fgSirenL");
    s.dataset.testid = "win-siren";
    s.innerHTML = '<span class="fgHalo"></span><span class="fgLamp">🚨</span>';
    layer.appendChild(s);
  }
  document.body.appendChild(layer);
  // The winner card pops in with a scale animation; place the sirens once it has landed and keep them beside it.
  placeSirens();
  [60, 250, 600].forEach(d => setTimeout(placeSirens, d));
  window.addEventListener("resize", placeSirens);
  // Clean up when the winner announcement goes away (overlay removed / banner hidden).
  let seen = !!document.querySelector(".win-overlay");
  watch = new MutationObserver(() => {
    const ov = document.querySelector(".win-overlay");
    if (ov) { seen = true; rafId = requestAnimationFrame(placeSirens); }
    else if (seen) {
      const keep = layer && layer._keepUntil ? layer._keepUntil - Date.now() : 0;
      if (keep > 0) { clearTimeout(stopTimer); stopTimer = setTimeout(stopWinLights, keep); }
      else stopWinLights();
    }
  });
  watch.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] });
  // Full House big celebration (Gavin, 27 Dec 2026): keep the flashing bulbs + sirens going for the whole celebration
  // (owner dial "hold", default 16 s), even after the winner card has gone.
  let hold = ms;
  if (stage >= 3) {
    try { const h = window.BingoTurns && window.BingoTurns.holdMs ? window.BingoTurns.holdMs() : 0; if (h > 0) hold = Math.max(ms, h); } catch {}
    layer.dataset.holdMs = String(hold);
  }
  const startedAt = Date.now();
  stopTimer = setTimeout(stopWinLights, hold);
  if (stage >= 3 && hold > ms) {
    // re-arm: the overlay watcher below may ask to stop early; keep going until the hold ends
    layer._keepUntil = startedAt + hold;
  }
  return layer;
}

/** Add the ON/OFF toggle into a settings host (⚙️ options menu card, TV Host Settings drawer, sound settings). */
export function mountWinLightsToggle(host, { before = null } = {}) {
  if (!host || host.querySelector("[data-winlights-toggle]")) return null;
  const b = document.createElement("button");
  b.type = "button"; b.className = "optRow winLightsRow"; b.dataset.winlightsToggle = "1"; b.dataset.testid = "win-lights-toggle";
  b.setAttribute("role", "switch");
  b.innerHTML = '<span><b>🚨 Win lights & sirens</b><small>Full House: chasing bulbs + 🚨 sirens · 2 Lines: gentle twinkle</small></span><span class="sw"></span>';
  b.onclick = () => setWinLights(!winLightsOn());
  if (before && before.parentNode === host) host.insertBefore(b, before); else host.appendChild(b);
  paintToggle(b);
  return b;
}
if (typeof window !== "undefined") window.__bingoWinLights = { celebrateWin, stopWinLights, winLightsOn, setWinLights };
