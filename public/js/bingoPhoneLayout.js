// Bingo phone layout (Gavin, 27 Dec 2026, JS47). Isolated, reversible layer for solo /play and multiplayer /ticket phones.
// Approved layout:
//  - 1-2 tickets: larger full-size tickets (original default, cell aspect-ratio .82), the original 14 previous balls in
//    two rows, big ball-cage backdrop reaching down to the bottom dock, and a larger current ball below the tickets.
//  - 3+ tickets: previous calls shrink to 7 in one row; the current ball sits over the top of the pink BINGO! CLAIM
//    button (drawn as a pointer-events:none copy, so taps on the ball still press CLAIM).
//  - Solo: the white caller box becomes soft ghosted text so the cage shows through.
// Owner dials (behind the existing ball-cage Owner PIN in Ticket options): previous balls for 1-2 tickets / for 3+ tickets,
// big current-ball size (1-2 tickets), layout on/off. Remove this file + its <script> tags to revert.
(function () {
  if (window.__bingoPhoneLayout) return;
  const O_KEY = "bingo90.phoneLayout.owner";
  const O_DEF = { on: true, few: 14, many: 7, ball: 150 };
  const O_RANGE = { few: [7, 14], many: [3, 14], ball: [96, 180] };
  function load() {
    let s = {}; try { s = JSON.parse(localStorage.getItem(O_KEY) || "{}") || {}; } catch {}
    const o = { ...O_DEF };
    if (typeof s.on === "boolean") o.on = s.on;
    for (const k of ["few", "many", "ball"]) if (Number.isFinite(s[k])) o[k] = Math.max(O_RANGE[k][0], Math.min(O_RANGE[k][1], s[k]));
    return o;
  }
  function save() { try { localStorage.setItem(O_KEY, JSON.stringify(owner)); } catch {} }
  let owner = load();

  const css = `
@media (max-width:820px){
  /* larger full-size tickets for 1-2 tickets (same as the original default ticket) */
  body.phone.bplOn:not(.threeTk):not(.many) #tickets .ticket-wrap{padding:4px !important;margin:0 0 8px !important;border-radius:14px !important;box-shadow:0 6px 0 #0005 !important}
  body.phone.bplOn:not(.threeTk):not(.many) #tickets .ticket-head{font-size:clamp(16px,4.4vw,28px) !important;padding:0 4px 4px !important;line-height:normal !important}
  body.phone.bplOn:not(.threeTk):not(.many) #tickets .ticket{gap:3px !important}
  body.phone.bplOn:not(.threeTk):not(.many) #tickets .tcell{aspect-ratio:.82 !important;border-radius:6px !important}
  body.phone.bplOn:not(.threeTk):not(.many) #tickets .tcell.num{font-size:clamp(22px,8.8cqw,72px) !important}
  /* 3+ tickets: keep original ticket size (already restored), allow scrolling */
  body.phone.bplOn.threeTk #tickets .ticket-wrap, body.phone.bplOn.many #tickets .ticket-wrap{padding:4px !important;margin:0 0 12px !important;border-radius:14px !important;box-shadow:0 6px 0 #0005 !important}
  body.phone.bplOn.threeTk #tickets .ticket-head, body.phone.bplOn.many #tickets .ticket-head{font-size:clamp(16px,4.4vw,28px) !important;padding:0 4px 4px !important;line-height:normal !important}
  body.phone.bplOn.threeTk #tickets .ticket, body.phone.bplOn.many #tickets .ticket{gap:3px !important}
  body.phone.bplOn.threeTk #tickets .tcell, body.phone.bplOn.many #tickets .tcell{aspect-ratio:.82 !important;border-radius:6px !important}
  body.phone.bplOn.threeTk #tickets .tcell.num, body.phone.bplOn.many #tickets .tcell.num{font-size:clamp(22px,8.8cqw,72px) !important}
  /* solo: soften the white caller box into ghosted text */
  body.play.phone.bplOn #callTxt{background:transparent !important;color:rgba(255,255,255,.88) !important;box-shadow:none !important;border:0 !important;font-size:15px !important;padding:2px 6px !important;text-shadow:0 1px 3px #000,0 0 8px #000c,0 0 14px #000a}
  body.play.phone.bplOn .pcaller{background:transparent !important;box-shadow:none !important}
  /* solo 1-2 tickets: the enlarged ball covers the caller line, so the soft caller text moves into the free right end of the top header */
  body.play.phone.bplBig #callTxt{position:fixed !important;top:5px !important;right:6px !important;left:auto !important;max-width:34vw !important;z-index:37 !important;font-size:12px !important;line-height:1.15 !important;text-align:right !important;padding:0 !important;pointer-events:none}
  body.play.phone.bplBig #callerImg{visibility:hidden !important}
  /* 3+ tickets: real ball hidden, copy drawn over the CLAIM button */
  body.phone.bplOver #cur{visibility:hidden !important;pointer-events:none !important}
  body.phone.bplOver #claim{align-items:flex-end !important;padding-bottom:10px !important}
  #bplBallClone{position:fixed;z-index:45;pointer-events:none;margin:0;width:84px;height:84px;font-size:42px;border-width:5px;box-shadow:0 4px 14px #000a;animation:none !important}
  #bplBallClone[hidden]{display:none !important}
  body.phone.bplOn .prevCalls .pcBall.bplHide{display:none !important}
}`;

  const isPhone = () => matchMedia("(max-width:820px)").matches;
  function ticketCount() {
    const wraps = [...document.querySelectorAll("#tickets .ticket-wrap")].filter(e => !e.hidden && e.getClientRects().length);
    if (wraps.length) return wraps.length;
    if (document.body.classList.contains("many")) return 4;
    if (document.body.classList.contains("threeTk")) return 3;
    return document.body.classList.contains("twoTk") ? 2 : 1;
  }
  function inGame() {
    const gs = document.getElementById("gameScreen");
    if (gs && gs.hidden) return false;
    if (!document.body.classList.contains("play") && !gs) return false;
    return true;
  }
  function menuOpen() {
    if (document.documentElement.classList.contains("aoaPzOpen")) return true;
    for (const id of ["optsMenu", "aoaPauseMenu", "ticketsPopup", "tkPop"]) {
      const m = document.getElementById(id);
      if (m && !m.hidden && m.getClientRects().length) return true;
    }
    return false;
  }
  const setCls = (el, c, on) => { if (el.classList.contains(c) !== on) el.classList.toggle(c, on); };
  function setStyle(el, k, v) { if (el.style.getPropertyValue(k) !== v) { if (v === "") el.style.removeProperty(k); else el.style.setProperty(k, v, "important"); } }

  // previous calls: adaptive count
  function trimPrev(n, on) {
    const N = !on ? 14 : (n >= 3 ? owner.many : owner.few);
    for (const nums of document.querySelectorAll(".prevCalls .pcNums")) {
      [...nums.querySelectorAll(".pcBall")].forEach((b, i) => setCls(b, "bplHide", i >= N));
    }
  }

  // 1-2 tickets: larger current ball below the tickets
  const BIG_PROPS = ["position", "left", "top", "transform", "transform-origin", "z-index", "margin", "pointer-events"];
  let bigged = null;
  // the solo caller text lives inside a low stacking layer, so while it sits in the header it is moved to <body>
  let txtHome = null;
  function liftTxt(on) {
    const c = document.getElementById("callTxt"); if (!c) return;
    if (on) { if (c.parentNode !== document.body) { txtHome = { parent: c.parentNode, next: c.nextSibling }; document.body.appendChild(c); } }
    else if (txtHome && c.parentNode === document.body) { txtHome.parent.insertBefore(c, txtHome.next && txtHome.next.parentNode === txtHome.parent ? txtHome.next : null); txtHome = null; }
  }
  function clearBig() {
    liftTxt(false);
    if (document.body.classList.contains("bplBig")) document.body.classList.remove("bplBig");
    if (!bigged) return;
    for (const k of BIG_PROPS) bigged.style.removeProperty(k);
    bigged = null;
  }
  function placeBig(cur, n, on) {
    const dock = document.querySelector(".dock");
    const t = document.getElementById("tickets");
    if (!on || n > 2 || !cur || !dock || !t || !cur.getClientRects().length && !bigged) { clearBig(); return; }
    const wraps = [...t.querySelectorAll(".ticket-wrap")].filter(w => !w.hidden);
    const a = (wraps.length ? wraps[wraps.length - 1] : t).getBoundingClientRect().bottom;
    const z = dock.getBoundingClientRect().top;
    const gap = z - a;
    if (gap < 70) { clearBig(); return; } // no room below the tickets (e.g. scrolled / short screen): leave the ball in place
    const size = Math.min(owner.ball, gap - 16);
    const base = cur.offsetWidth || 96;
    const set = (k, v) => setStyle(cur, k, v);
    set("position", "fixed");
    set("left", Math.round((innerWidth - base) / 2) + "px");
    set("top", Math.round(a + (gap - base) / 2) + "px");
    set("transform", "scale(" + (size / base).toFixed(3) + ")");
    set("transform-origin", "center");
    set("z-index", "20");
    set("margin", "0");
    set("pointer-events", "none");
    bigged = cur;
    setCls(document.body, "bplBig", document.body.classList.contains("play"));
    liftTxt(document.body.classList.contains("play"));
  }

  // 3+ tickets: ball copy over the CLAIM button
  function placeOver(cur, n, on) {
    const claim = document.getElementById("claim");
    const active = on && n >= 3 && cur && claim && claim.getClientRects().length && inGame() && !menuOpen() &&
      getComputedStyle(claim).visibility !== "hidden";
    setCls(document.body, "bplOver", !!active);
    let clone = document.getElementById("bplBallClone");
    if (!active) {
      if (clone && !clone.hidden) clone.hidden = true;
      if (claim && claim.style.getPropertyValue("padding-top")) claim.style.removeProperty("padding-top");
      return;
    }
    const cr = claim.getBoundingClientRect();
    const size = 84;
    const left = Math.round(cr.left + cr.width / 2 - size / 2);
    const top = Math.round(cr.top - size * 0.42);
    if (!clone) { clone = document.createElement("div"); clone.id = "bplBallClone"; clone.setAttribute("aria-hidden", "true"); document.body.appendChild(clone); }
    const cn = "cur " + [...cur.classList].filter(c => c !== "cur" && c !== "pop").join(" ");
    if (clone.className !== cn.trim()) clone.className = cn.trim();
    if (clone.textContent !== cur.textContent) clone.textContent = cur.textContent;
    const col = getComputedStyle(cur).getPropertyValue("--c") || "#ffd23f";
    if (clone.style.getPropertyValue("--c") !== col) clone.style.setProperty("--c", col);
    if (clone.hidden) clone.hidden = false;
    if (clone.style.left !== left + "px") clone.style.left = left + "px";
    if (clone.style.top !== top + "px") clone.style.top = top + "px";
    const pt = Math.max(0, Math.round((top + size) - cr.top - 6)) + "px";
    if (claim.style.getPropertyValue("padding-top") !== pt) claim.style.setProperty("padding-top", pt, "important");
  }

  function update() {
    if (!document.body || !document.body.classList.contains("phone")) return;
    const phone = isPhone();
    const on = owner.on && phone && inGame();
    setCls(document.body, "bplOn", on);
    const n = ticketCount();
    setCls(document.body, "bplFew", on && n <= 2);
    trimPrev(n, on);
    const cur = document.getElementById("cur");
    try { placeBig(cur, n, on && !menuOpen()); } catch {}
    try { placeOver(cur, n, on); } catch {}
    if (!on || menuOpen()) { clearBig(); }
  }
  let queued = false;
  function queue() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { update(); } catch (e) {} }); }

  // owner dials inside the existing ball-cage PIN block
  function mountDial() {
    const host = document.getElementById("cageDials");
    if (!host || document.getElementById("bplDials")) return;
    const d = document.createElement("div"); d.id = "bplDials";
    d.style.cssText = "margin-top:8px;padding-top:6px;border-top:1px solid #ffffff33;color:#fff;font-weight:800";
    const row = (k, label) => '<label for="bpl_' + k + '" style="display:flex;justify-content:space-between;gap:8px;font-size:16px;margin-top:4px"><span>' + label + '</span><output id="bpl_' + k + '_out" style="color:#ffd23f;font-weight:900"></output></label><input type="range" id="bpl_' + k + '" min="' + O_RANGE[k][0] + '" max="' + O_RANGE[k][1] + '" step="1" style="width:100%;min-height:36px" aria-label="' + label + '">';
    d.innerHTML = '<button type="button" class="btn" id="bplOnBtn" style="width:100%;min-height:40px;font-size:15px">Approved phone layout</button>' +
      row("few", "Previous balls, 1–2 tickets") + row("many", "Previous balls, 3+ tickets") + row("ball", "Big current ball size (1–2 tickets)");
    host.appendChild(d);
    const paint = () => {
      d.querySelector("#bplOnBtn").textContent = "Approved phone layout: " + (owner.on ? "ON" : "OFF");
      for (const k of ["few", "many", "ball"]) { d.querySelector("#bpl_" + k).value = String(owner[k]); d.querySelector("#bpl_" + k + "_out").textContent = owner[k] + (k === "ball" ? "px" : ""); }
    };
    d.querySelector("#bplOnBtn").onclick = () => { owner.on = !owner.on; save(); paint(); queue(); };
    for (const k of ["few", "many", "ball"]) d.querySelector("#bpl_" + k).oninput = e => { owner[k] = Number(e.target.value); save(); paint(); queue(); };
    paint();
  }

  function boot() {
    if (!document.body) { document.addEventListener("DOMContentLoaded", boot, { once: true }); return; }
    const st = document.createElement("style"); st.id = "bplStyle"; st.textContent = css; document.head.appendChild(st);
    // Observers only watch class/hidden changes (never our own style writes on balls), plus a slow safety poll.
    const mo = new MutationObserver(queue);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    mo.observe(document.body, { attributes: true, attributeFilter: ["class"] });
    const tk = document.getElementById("tickets");
    if (tk) mo.observe(tk, { childList: true, subtree: true });
    const pc = document.querySelector(".prevCalls");
    for (const nums of document.querySelectorAll(".prevCalls .pcNums")) mo.observe(nums, { childList: true });
    const gs = document.getElementById("gameScreen");
    if (gs) mo.observe(gs, { attributes: true, attributeFilter: ["hidden"] });
    for (const id of ["optsMenu"]) { const m = document.getElementById(id); if (m) mo.observe(m, { attributes: true, attributeFilter: ["hidden"] }); }
    window.addEventListener("resize", queue);
    window.addEventListener("scroll", queue, { passive: true });
    document.addEventListener("click", () => setTimeout(queue, 60), true);
    window.addEventListener("storage", e => { if (e.key === O_KEY) { owner = load(); queue(); } });
    setInterval(() => { mountDial(); queue(); }, 400);
    mountDial(); queue();
    window.__bingoPhoneLayout = { update, ticketCount, state: () => ({ owner }) };
  }
  boot();
})();
