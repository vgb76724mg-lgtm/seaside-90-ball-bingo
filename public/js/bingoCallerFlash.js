// Caller tile tap highlight (Gavin thumbs-up, 27 Dec 2026, JS47). Isolated layer for solo /play and multiplayer /ticket.
// When the faint caller tile is tapped: a stronger highlight on the tile and small temporary text
// "Caller on" with a green glisten, or "Caller off" with a red glisten, for about 1.6 s. Never pauses Bingo.
// Remove this file + its <script> tags to revert.
(function () {
  "use strict";
  if (window.__bingoCallerFlash) return;
  const css = `
#bcfLabel{position:fixed;z-index:47;pointer-events:none;font:900 14px/1.1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
  padding:1px 4px;white-space:nowrap;text-shadow:0 1px 3px #000,0 0 8px #000c;transition:opacity .35s;opacity:0}
#bcfLabel.on{color:#5dff8a}
#bcfLabel.off{color:#ff5a5a}
#bcfLabel.show{opacity:1;animation:bcfGlisten 1.6s ease-in-out 1}
#bcfLabel.on.show{text-shadow:0 1px 3px #000,0 0 6px #39ff7a,0 0 14px #39ff7acc}
#bcfLabel.off.show{text-shadow:0 1px 3px #000,0 0 6px #ff3b3b,0 0 14px #ff3b3bcc}
@keyframes bcfGlisten{0%{filter:brightness(1)}30%{filter:brightness(1.8)}60%{filter:brightness(1.1)}100%{filter:brightness(1)}}
#bctTile.bcfHiOn{box-shadow:0 0 0 3px #39ff7a,0 0 14px 4px #39ff7acc !important}
#bctTile.bcfHiOff{box-shadow:0 0 0 3px #ff3b3b,0 0 14px 4px #ff3b3bcc !important}
#bctTile.bcfHiOn img{filter:saturate(1.1) brightness(1.35) !important}
#bctTile.bcfHiOff img{filter:saturate(1.1) brightness(1.25) !important}
`;
  let label = null, timer = null, press = null, lastFlash = 0;
  function isOn() {
    const t = document.getElementById("bctTile");
    if (t) return t.getAttribute("aria-pressed") === "true";
    return true;
  }
  function flash() {
    const tile = document.getElementById("bctTile");
    if (!tile) return;
    const on = isOn();
    if (!label) { label = document.createElement("div"); label.id = "bcfLabel"; label.setAttribute("aria-hidden", "true"); document.body.appendChild(label); }
    label.textContent = on ? "Caller on" : "Caller off";
    label.classList.toggle("on", on); label.classList.toggle("off", !on);
    tile.classList.remove("bcfHiOn", "bcfHiOff"); void tile.offsetWidth;
    tile.classList.add(on ? "bcfHiOn" : "bcfHiOff");
    const place = () => {
      const t = document.getElementById("bctTile"); if (!t || !label) return;
      const r = t.getBoundingClientRect();
      label.style.visibility = "hidden"; label.hidden = false;
      const w = label.offsetWidth;
      let left = r.left - w - 6;
      if (left < 4) left = Math.min(innerWidth - w - 4, r.right + 6);
      let top = r.top - 18;
      const head = t.closest(".ticket-wrap") && t.closest(".ticket-wrap").querySelector(".ticket-head");
      if (head) { const hr = head.getBoundingClientRect(); top = hr.top + (hr.height - label.offsetHeight) / 2; }
      label.style.left = Math.round(left) + "px"; label.style.top = Math.round(Math.max(2, top)) + "px";
      label.style.visibility = "";
    };
    place();
    label.classList.remove("show"); void label.offsetWidth; label.classList.add("show");
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (label) label.classList.remove("show");
      tile.classList.remove("bcfHiOn", "bcfHiOff");
      const t2 = document.getElementById("bctTile"); if (t2) t2.classList.remove("bcfHiOn", "bcfHiOff");
    }, 1700);
    lastFlash = Date.now();
  }
  function schedule() { setTimeout(flash, 90); }
  function boot() {
    if (!document.body) { document.addEventListener("DOMContentLoaded", boot, { once: true }); return; }
    const st = document.createElement("style"); st.id = "bcfStyle"; st.textContent = css; document.head.appendChild(st);
    document.addEventListener("pointerdown", e => {
      const t = e.target.closest && e.target.closest("#bctTile");
      press = t ? { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now() } : null;
    }, true);
    document.addEventListener("pointerup", e => {
      const p = press; press = null;
      if (!p || p.id !== e.pointerId) return;
      if (Math.hypot(e.clientX - p.x, e.clientY - p.y) > 14 || Date.now() - p.t > 1200) return;
      const t = document.getElementById("bctTile"); if (!t) return;
      const r = t.getBoundingClientRect();
      if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return;
      schedule();
    }, true);
    document.addEventListener("click", e => {
      if (!(e.target.closest && e.target.closest("#bctTile"))) return;
      if (Date.now() - lastFlash < 800) return;
      schedule();
    }, true);
    window.__bingoCallerFlash = { flash };
  }
  boot();
})();
