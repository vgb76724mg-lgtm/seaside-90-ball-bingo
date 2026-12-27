// Bingo ghosted caller tile (Gavin, 27 Dec 2026, JS47). Isolated, reversible layer for solo /play and multiplayer /ticket phones.
// Approved preview: previews/caller_more_ghosted.png.
//  - A faint ghosted close crop (head/shoulders) of the current caller sits on one unused blue blank ticket tile that is
//    fully in view. Used on 3+ tickets; on 1-2 tickets only when the existing caller picture is hidden or covered.
//  - Moves to another visible blank tile only when the current one scrolls away, gets covered (bottom dock, current ball,
//    menus) or the tickets change. Stable otherwise. Never sits on numbered tiles or over BINGO! CLAIM.
//  - Tap toggles the existing caller voice ON/OFF (window.__bingoCallerVoice). Never pauses Bingo.
//  - Glistens gently while the caller voice is off; when on, only now and again (random, owner dial 30-120 s).
//  - The old pause button is hidden during phone Bingo play; the gear (Ticket options, settings, Arcade Hub) stays reachable.
// Player dial: Ticket options "Caller on a spare tile". Owner dials (existing ball-cage PIN 4444): opacity, glisten gap,
// spare trip line. Remove this file + its <script> tags to revert.
(function () {
  "use strict";
  if (window.__bingoCallerTile) return;
  const P_KEY = "bingo90.callerTile.player";      // player on/off
  const O_KEY = "bingo90.callerTile.owner";       // owner dials
  const HINT_KEY = "bingo90.callerTile.hintSeen"; // first-time hint, once per phone
  const O_DEF = { opacity: 42, gapMin: 30, gapMax: 120, trip: false };
  const isPlay = document.body.classList.contains("play");

  const readJSON = (k) => { try { return JSON.parse(localStorage.getItem(k) || "{}") || {}; } catch { return {}; } };
  const writeJSON = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  let player = readJSON(P_KEY).on !== false;
  let owner = (() => { const s = readJSON(O_KEY); const o = { ...O_DEF };
    if (Number.isFinite(s.opacity)) o.opacity = Math.max(15, Math.min(85, s.opacity));
    if (Number.isFinite(s.gapMin)) o.gapMin = Math.max(10, Math.min(300, s.gapMin));
    if (Number.isFinite(s.gapMax)) o.gapMax = Math.max(o.gapMin, Math.min(600, s.gapMax));
    o.trip = s.trip === true; return o; })();

  const css = `
#bctTile{position:absolute;z-index:3;margin:0;padding:0;border:0;border-radius:6px;overflow:hidden;background:transparent;cursor:pointer;
  -webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:opacity .25s}
#bctTile[hidden]{display:none!important}
#bctTile img{position:absolute;left:-45%;top:-2%;width:190%;height:230%;object-fit:cover;object-position:50% 0%;pointer-events:none;
  filter:saturate(.9) brightness(1.08)}
#bctTile .bctShine{position:absolute;inset:0;pointer-events:none;border-radius:6px;opacity:0;
  background:linear-gradient(115deg,rgba(255,255,255,0) 30%,rgba(255,255,255,.75) 50%,rgba(255,255,255,0) 70%);
  background-size:260% 100%;background-position:130% 0}
#bctTile.bctOff{box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.28)}
#bctTile.bctGlint .bctShine{animation:bctSweep 1.5s ease-in-out 1}
#bctTile.bctGlint img{animation:bctLift 1.5s ease-in-out 1}
@keyframes bctSweep{0%{opacity:0;background-position:130% 0}25%{opacity:.8}100%{opacity:0;background-position:-40% 0}}
@keyframes bctLift{0%,100%{filter:saturate(.9) brightness(1.08)}50%{filter:saturate(1) brightness(1.45)}}
@media (prefers-reduced-motion:reduce){#bctTile.bctGlint .bctShine{animation:none}}
#bctHint{position:fixed;z-index:31;pointer-events:none;max-width:190px;padding:2px 6px;font:800 12px/1.25 system-ui,sans-serif;
  color:rgba(255,255,255,.9);text-shadow:0 1px 3px #000,0 0 8px #000b;text-align:center;transition:opacity .4s}
#bctHint[hidden]{display:none!important}
@media (max-width:820px){
  body.phone #aoaPauseBtn{display:none!important}
  body.play.phone.playClear #optsBtn, body.phone #optsBtn.aoaPzGearTucked{display:inline-flex!important;align-items:center;justify-content:center}
  body.phone .aoaPzHideDup{display:flex!important}
}
#bctPlayerRow .sw{min-width:44px}
`;

  let tile = null, pic = null, hint = null, current = null, audio = null, cvReady = null;

  function ensureTile() {
    if (tile) return tile;
    tile = document.createElement("button");
    tile.type = "button"; tile.id = "bctTile"; tile.hidden = true; tile.dataset.testid = "caller-tile";
    pic = document.createElement("img"); pic.alt = ""; pic.setAttribute("aria-hidden", "true");
    const shine = document.createElement("span"); shine.className = "bctShine";
    tile.append(pic, shine);
    tile.addEventListener("click", onTap);
    // iPhone: a click is dropped if the finger drifts and the page scrolls, or if the tile is moved
    // between touchstart and touchend. Toggle on pointerup instead when the press stayed on the tile,
    // and ignore the click that may follow. Hold the tile still while a finger is on it.
    tile.addEventListener("pointerdown", onPress);
    tile.addEventListener("pointerup", onRelease);
    tile.addEventListener("pointercancel", onCancel);
    document.body.appendChild(tile); // moved into its blank cell by place()
    return tile;
  }

  // ---- caller voice state (existing caller-voice layer) ----
  function loadVoice() {
    if (window.__bingoCallerVoice && audio) return Promise.resolve();
    if (!cvReady) cvReady = Promise.all([
      import("/js/audio.js?v=nmw1"),
      window.__bingoCallerVoice ? null : import("/js/caller-voice.js?v=nmw1")
    ]).then(([a]) => { audio = a; }).catch(() => {});
    return cvReady;
  }
  function voiceOn() {
    const cv = window.__bingoCallerVoice;
    if (!audio) return true;
    const s = audio.settings;
    const master = s.muted ? 0 : (typeof s.master === "number" ? s.master : 0.85);
    // Joined /ticket phones leave settings.voice at 0 (the TV calls), so there the caller's own on/off switch decides.
    if (!isPlay) return s.callerOn !== false && master > 0;
    return cv ? cv.callerOn() : (!!s.voice && s.callerOn !== false && master > 0);
  }
  let press = null, lastPointerToggle = 0, holding = false;
  function onPress(e) {
    holding = true;
    press = { id: e.pointerId, x: e.clientX, y: e.clientY, t: Date.now() };
  }
  function onCancel() { holding = false; press = null; queue(); }
  function onRelease(e) {
    holding = false;
    const p = press; press = null;
    queue();
    if (!p || p.id !== e.pointerId) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const moved = Math.hypot(e.clientX - p.x, e.clientY - p.y);
    if (moved > 14 || Date.now() - p.t > 1200) return;
    const r = tile.getBoundingClientRect();
    if (e.clientX < r.left - 8 || e.clientX > r.right + 8 || e.clientY < r.top - 8 || e.clientY > r.bottom + 8) return;
    lastPointerToggle = Date.now();
    onTap(e);
  }
  function onTap(e) {
    e.stopPropagation();
    if (e.type === "click" && Date.now() - lastPointerToggle < 700) return; // already toggled on pointerup
    const cv = window.__bingoCallerVoice;
    if (!cv || !audio) { loadVoice().then(() => { if (window.__bingoCallerVoice && audio) toggleVoice(); }); return; }
    toggleVoice();
  }
  function toggleVoice() {
    const cv = window.__bingoCallerVoice;
    try { cv.unlockCaller(); } catch {}
    const on = voiceOn();
    if (!isPlay) {
      const s = audio.settings;
      if (on) { s.callerOn = false; }
      else { s.callerOn = true; if (s.muted) s.muted = false; }
      audio.saveSettings();
    } else {
      cv.setCallerOn(!on);
    }
    // keep the existing Caller ON/OFF pill in step
    document.querySelectorAll(".callerToggle").forEach(b => {
      const nowOn = isPlay ? cv.callerOn() : voiceOn();
      b.textContent = nowOn ? "🎙️ Caller ON" : "🔇 Caller OFF";
      b.classList.toggle("off", !nowOn); b.setAttribute("aria-pressed", String(nowOn));
    });
    hideHint();
    paintVoice(true);
  }

  // ---- glisten ----
  let nextGlint = 0, glintTimer = null, offLoop = null, lastOn = null;
  function glint() {
    if (!tile || tile.hidden) return;
    tile.classList.remove("bctGlint"); void tile.offsetWidth; tile.classList.add("bctGlint");
    setTimeout(() => tile && tile.classList.remove("bctGlint"), 1600);
  }
  function scheduleOnGlint() {
    clearTimeout(glintTimer);
    const gap = (owner.gapMin + Math.random() * Math.max(0, owner.gapMax - owner.gapMin)) * 1000;
    nextGlint = Date.now() + gap;
    glintTimer = setTimeout(() => { if (voiceOn()) glint(); scheduleOnGlint(); }, gap);
  }
  function paintVoice(tapped) {
    const on = voiceOn();
    if (!tile) return;
    tile.classList.toggle("bctOff", !on);
    tile.setAttribute("aria-label", on ? "Caller voice on. Tap to switch the caller voice off" : "Caller voice off. Tap to switch the caller voice on");
    tile.setAttribute("aria-pressed", String(on));
    if (on !== lastOn || tapped) {
      clearInterval(offLoop);
      if (!on) { glint(); offLoop = setInterval(() => { if (!voiceOn()) glint(); }, 4500); }
      else if (lastOn === false) scheduleOnGlint();
      lastOn = on;
    }
  }

  // ---- placement ----
  const isPhone = () => matchMedia("(max-width:820px)").matches;
  function ticketCount() {
    return [...document.querySelectorAll("#tickets .ticket-wrap")].filter(e => !e.hidden && e.getClientRects().length).length;
  }
  function inGame() {
    const gs = document.getElementById("gameScreen");
    if (gs && gs.hidden) return false;
    return true;
  }
  function menuOpen() {
    if (document.documentElement.classList.contains("aoaPzOpen")) return true;
    for (const id of ["optsMenu", "aoaPauseMenu", "ticketsPopup", "tkPop"]) {
      const m = document.getElementById(id);
      if (m && !m.hidden && m.getClientRects().length) return true;
    }
    for (const m of document.querySelectorAll(".winner-banner, #winnerBanner, .winOverlay, .tkPopWrap")) {
      if (!m.hidden && m.getClientRects().length && getComputedStyle(m).display !== "none") return true;
    }
    return false;
  }
  function visibleRect(el) {
    if (!el || !el.getClientRects().length) return null;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.05) return null;
    return el.getBoundingClientRect();
  }
  // is the existing caller picture on screen and not covered?
  function existingCallerShown() {
    const img = document.getElementById("callerImg");
    const r = visibleRect(img);
    if (!r || r.width < 6 || r.height < 6) return false;
    if (r.bottom <= 0 || r.top >= innerHeight || r.right <= 0 || r.left >= innerWidth) return false;
    const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!hit && (hit === img || img.contains(hit));
  }
  function blockers() {
    const list = [];
    for (const sel of [".dock", ".prevCalls", "#bplBallClone", ".ptop"]) {
      const el = document.querySelector(sel); const r = visibleRect(el);
      if (r && r.width > 0 && r.height > 0) list.push(r);
    }
    const cur = document.getElementById("cur"); const cr = visibleRect(cur);
    if (cr && cr.width > 0) list.push(cr);
    const claim = document.getElementById("claim"); const cl = visibleRect(claim);
    if (cl) list.push(cl);
    return list;
  }
  const overlaps = (a, b) => a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
  function suitable(c, blocks) {
    const r = c.getBoundingClientRect();
    if (r.width < 14 || r.height < 14) return false;
    if (r.top < 2 || r.left < 0 || r.right > innerWidth || r.bottom > innerHeight - 2) return false;
    if (blocks.some(b => overlaps(r, b))) return false;
    const pts = [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]];
    for (const [fx, fy] of pts) {
      const hit = document.elementFromPoint(r.left + r.width * fx, r.top + r.height * fy);
      if (!hit) return false;
      if (hit === tile || tile.contains(hit)) continue;
      if (hit !== c && !c.contains(hit)) return false;
    }
    return true;
  }
  function pick(blocks) {
    const cells = [...document.querySelectorAll("#tickets .tcell.blank")].filter(c => suitable(c, blocks));
    if (!cells.length) return null;
    // preview order: topmost row first, then rightmost
    cells.sort((a, b) => { const x = a.getBoundingClientRect(), y = b.getBoundingClientRect(); return Math.round(x.top / 10) - Math.round(y.top / 10) || y.left - x.left; });
    return cells[0];
  }
  function callerSrc() {
    const img = document.getElementById("callerImg");
    return img && img.getAttribute("src") ? img.src : "";
  }
  function hide() { if (tile && !tile.hidden) tile.hidden = true; current = null; hideHint(); }

  function update() {
    if (!document.body) return;
    ensureTile();
    if (holding && tile && !tile.hidden) return; // keep the tile still under the finger so the tap lands
    const active = isPhone() && inGame() && player && !owner.trip && document.querySelector("#tickets .ticket-wrap");
    if (!active || menuOpen()) { hide(); return; }
    const n = ticketCount();
    if (n <= 2 && existingCallerShown()) { hide(); return; }
    const blocks = blockers();
    let cell = current && current.isConnected && current.classList.contains("blank") && suitable(current, blocks) ? current : null;
    if (!cell) cell = pick(blocks);
    if (!cell || !cell.classList.contains("blank") || /\d/.test(cell.textContent)) { hide(); return; }
    const moved = cell !== current;
    current = cell;
    // Attach the caller to the blank tile itself, so it scrolls and moves with that tile and can never
    // be left behind over a numbered tile (it used to be position:fixed over the page).
    if (tile.parentElement !== cell) cell.appendChild(tile);
    const set = (k, v) => { if (tile.style[k] !== v) tile.style[k] = v; };
    set("left", "0px"); set("top", "0px"); set("width", "100%"); set("height", "100%");
    const op = String(owner.opacity / 100);
    if (pic.style.opacity !== op) pic.style.opacity = op;
    const src = callerSrc();
    if (src && pic.src !== src) pic.src = src;
    if (tile.hidden) tile.hidden = false;
    paintVoice(false);
    if (moved) maybeHint();
    positionHint();
  }
  let queued = false;
  function queue() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { update(); } catch (e) {} }); }

  // ---- first-time hint (soft ghosted text, ~2 s, once per phone) ----
  let hintTimer = null;
  function maybeHint() {
    let seen = false; try { seen = localStorage.getItem(HINT_KEY) === "1"; } catch {}
    if (seen || !tile || tile.hidden) return;
    try { localStorage.setItem(HINT_KEY, "1"); } catch {}
    if (!hint) { hint = document.createElement("div"); hint.id = "bctHint"; hint.setAttribute("aria-hidden", "true"); document.body.appendChild(hint); }
    hint.textContent = "Tap the faint caller to turn the caller voice on or off";
    hint.hidden = false; hint.style.opacity = "1";
    positionHint();
    clearTimeout(hintTimer);
    hintTimer = setTimeout(hideHint, 2000);
  }
  function hideHint() { clearTimeout(hintTimer); if (hint && !hint.hidden) { hint.style.opacity = "0"; setTimeout(() => { if (hint) hint.hidden = true; }, 400); } }
  function positionHint() {
    if (!hint || hint.hidden || !tile || tile.hidden) return;
    const r = tile.getBoundingClientRect();
    const w = 180;
    hint.style.width = w + "px";
    hint.style.left = Math.round(Math.max(4, Math.min(innerWidth - w - 4, r.left + r.width / 2 - w / 2))) + "px";
    const below = r.bottom + 34 < innerHeight;
    hint.style.top = Math.round(below ? r.bottom + 3 : r.top - 32) + "px";
  }

  // ---- dials ----
  function mountPlayerDial() {
    const card = document.querySelector("#optsMenu .optsCard");
    if (!card || document.getElementById("bctPlayerRow")) return;
    const b = document.createElement("button");
    b.type = "button"; b.className = "optRow"; b.id = "bctPlayerRow"; b.setAttribute("role", "switch"); b.dataset.testid = "opt-caller-tile";
    b.innerHTML = '<span><b>👻 Caller on a spare tile</b><small>Faint caller on an unused blue tile. Tap it to turn the caller voice on or off</small></span><span class="sw"></span>';
    const paint = () => { b.classList.toggle("on", player); b.setAttribute("aria-checked", String(player)); b.querySelector(".sw").textContent = player ? "ON" : "OFF"; };
    b.onclick = (e) => { e.stopPropagation(); player = !player; writeJSON(P_KEY, { on: player }); paint(); queue(); };
    const close = card.querySelector(".optsClose");
    if (close) card.insertBefore(b, close); else card.appendChild(b);
    paint();
  }
  function mountOwnerDials() {
    const host = document.getElementById("cageDials");
    if (!host || document.getElementById("bctDials")) return;
    const d = document.createElement("div"); d.id = "bctDials";
    d.style.cssText = "margin-top:8px;padding-top:6px;border-top:1px solid #ffffff33;color:#fff;font-weight:800";
    const row = (k, label, min, max, step) => '<label for="bct_' + k + '" style="display:flex;justify-content:space-between;gap:8px;font-size:16px;margin-top:4px"><span>' + label + '</span><output id="bct_' + k + '_out" style="color:#ffd23f;font-weight:900"></output></label><input type="range" id="bct_' + k + '" min="' + min + '" max="' + max + '" step="' + step + '" style="width:100%;min-height:36px" aria-label="' + label + '">';
    d.innerHTML = row("opacity", "Caller tile see-through (opacity)", 15, 85, 1) +
      row("gapMin", "Glisten gap, shortest (caller on)", 10, 300, 5) +
      row("gapMax", "Glisten gap, longest (caller on)", 10, 600, 5) +
      '<label style="display:flex;gap:8px;align-items:center;margin-top:8px;font-size:15px"><input type="checkbox" id="bct_trip" style="width:22px;height:22px"> Spare trip line: switch the caller tile layer off</label>';
    host.appendChild(d);
    const save = () => writeJSON(O_KEY, owner);
    const paint = () => {
      for (const k of ["opacity", "gapMin", "gapMax"]) { d.querySelector("#bct_" + k).value = String(owner[k]); d.querySelector("#bct_" + k + "_out").textContent = owner[k] + (k === "opacity" ? "%" : " s"); }
      d.querySelector("#bct_trip").checked = owner.trip;
    };
    d.querySelector("#bct_opacity").oninput = e => { owner.opacity = Number(e.target.value); save(); paint(); queue(); };
    d.querySelector("#bct_gapMin").oninput = e => { owner.gapMin = Number(e.target.value); if (owner.gapMax < owner.gapMin) owner.gapMax = owner.gapMin; save(); paint(); scheduleOnGlint(); };
    d.querySelector("#bct_gapMax").oninput = e => { owner.gapMax = Math.max(owner.gapMin, Number(e.target.value)); save(); paint(); scheduleOnGlint(); };
    d.querySelector("#bct_trip").onchange = e => { owner.trip = !!e.target.checked; save(); queue(); };
    paint();
  }

  function boot() {
    if (!document.body) { document.addEventListener("DOMContentLoaded", boot, { once: true }); return; }
    const st = document.createElement("style"); st.id = "bctStyle"; st.textContent = css; document.head.appendChild(st);
    ensureTile();
    loadVoice().then(() => {
      paintVoice(false); scheduleOnGlint();
      if (audio && audio.subscribeAudio) audio.subscribeAudio(() => { paintVoice(false); });
      // the existing pill may be tapped: re-check shortly after any click
      document.addEventListener("click", () => setTimeout(() => paintVoice(false), 80), true);
    });
    const img = document.getElementById("callerImg");
    if (img) new MutationObserver(queue).observe(img, { attributes: true, attributeFilter: ["src", "style", "class"] });
    const tk = document.getElementById("tickets");
    if (tk) new MutationObserver(queue).observe(tk, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "hidden"] });
    new MutationObserver(queue).observe(document.body, { attributes: true, attributeFilter: ["class"] });
    window.addEventListener("scroll", queue, { passive: true, capture: true });
    window.addEventListener("resize", queue);
    window.addEventListener("storage", e => { if (e.key === O_KEY || e.key === P_KEY) location.reload(); });
    setInterval(() => { mountPlayerDial(); mountOwnerDials(); queue(); }, 500);
    mountPlayerDial(); queue();
    window.__bingoCallerTile = { update, state: () => ({ player, owner, on: voiceOn(), shown: !!tile && !tile.hidden, cell: current ? [...document.querySelectorAll("#tickets .tcell")].indexOf(current) : -1 }) };
  }
  boot();
})();
