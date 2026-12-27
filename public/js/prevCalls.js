// "LAST CALLS" strip: the previous called numbers, newest on the left, pinned right above the bingo cards.
// Used by solo /play and the multiplayer phone /ticket. Updated automatically from TicketView.refresh().
import { ballColour, Drum } from "/js/drum.js";
export const PREV_CALLS_MAX = 14; // last 14 balls fit in two tidy rows on a 390px iPhone

export function prevCallsHTML() {
  return '<div class="pcHead"><span class="pcLbl">◀ LAST CALLS</span><span class="pcCards"></span><span class="pcCount">0/90</span></div>' +
    '<div class="pcNums"><span class="pcEmpty">Previous calls appear here…</span></div>';
}

/** Paint every .prevCalls strip on the page. called = balls in call order (oldest first). */
let lastCalledList = null, ticketDrum = null;
export function paintPrevCalls(called, ticketCount) {
  lastCalledList = called || [];
  if (ticketDrum) { try { ticketDrum.setCalled(lastCalledList); } catch {} }
  for (const el of document.querySelectorAll(".prevCalls")) {
    if (!el.firstChild) el.innerHTML = prevCallsHTML();
    const list = called || [];
    const count = el.querySelector(".pcCount");
    count.textContent = list.length + "/90";
    const cards = el.querySelector(".pcCards");
    const n = ticketCount || 0;
    cards.hidden = !(n > 2);
    cards.textContent = n > 2 ? n + " cards · scroll ↓" : "";
    const nums = el.querySelector(".pcNums");
    const key = list.join(",") + "|" + n;
    if (nums.dataset.key === key) continue;
    nums.dataset.key = key;
    nums.innerHTML = "";
    if (!list.length) { const e = document.createElement("span"); e.className = "pcEmpty"; e.textContent = "Previous calls appear here…"; nums.appendChild(e); continue; }
    list.slice(-PREV_CALLS_MAX).reverse().forEach((b, i) => {
      const s = document.createElement("span");
      s.className = "pcBall" + (i === 0 ? " newest" : "");
      s.textContent = b;
      s.style.setProperty("--c", ballColour(b));
      if (i === 0) s.title = "Newest call";
      nums.appendChild(s);
    });
  }
}

// ---- Phone layout (Gavin, 27 Dec 2026, JS47) ----
// 1) The "💬 Txt a friend" pill moves out of the top bar into the stepped-down notch right above Undo Dab
//    (between Auto-Dab and BINGO! CLAIM). Undo Dab is slightly shorter, bottom-aligned.
// 2) The LAST CALLS strip stays in its original place above Ticket 1, but sticks just BELOW the sticky top bar
//    instead of sliding underneath it and getting sliced.
const phoneMQ = typeof window !== "undefined" && window.matchMedia ? window.matchMedia("(max-width: 820px)") : null;
const inviteHome = new WeakMap();
function setTopVar() {
  const head = document.querySelector("body.play header.ptop") || document.querySelector("#gameScreen .bar");
  if (!head || head.offsetParent === null) return;
  const h = Math.round(head.getBoundingClientRect().bottom);
  if (h > 0) document.documentElement.style.setProperty("--bingoTopH", h + "px");
}
export function placeTxtFriend() {
  const phone = !!(phoneMQ && phoneMQ.matches);
  const btn = document.getElementById("inviteFriend");
  const undo = document.querySelector(".dock #undo");
  if (btn && undo) {
    if (!inviteHome.has(btn)) inviteHome.set(btn, { parent: btn.parentNode, next: btn.nextSibling });
    if (phone) {
      let mid = undo.parentElement && undo.parentElement.classList.contains("dockMid") ? undo.parentElement : null;
      if (!mid) {
        mid = document.createElement("div");
        mid.className = "dockMid";
        undo.parentNode.insertBefore(mid, undo);
        mid.appendChild(undo);
      }
      if (btn.parentNode !== mid) mid.insertBefore(btn, undo);
      btn.classList.add("inDock");
    } else {
      const home = inviteHome.get(btn);
      if (home && home.parent && btn.parentNode !== home.parent) {
        const next = home.next && home.next.parentNode === home.parent ? home.next : null;
        home.parent.insertBefore(btn, next);
      }
      btn.classList.remove("inDock");
    }
  }
  document.body.classList.toggle("txtInDock", phone && !!btn && !!undo);
  setTopVar();
}
if (typeof document !== "undefined") {
  const boot = () => { try { placeTxtFriend(); } catch {} };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot); else boot();
  window.addEventListener("load", boot);
  if (phoneMQ) { try { phoneMQ.addEventListener("change", boot); } catch { phoneMQ.addListener(boot); } }
  window.addEventListener("resize", boot);
  // /ticket reveals #gameScreen after joining: re-measure the top bar when it appears
  if (typeof MutationObserver !== "undefined") {
    const mo = new MutationObserver(() => setTopVar());
    const start = () => { if (document.body) mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["hidden", "class"] }); };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }
}

// ---- Stage pills inside the previous-calls panel (Gavin, 27 Dec 2026, JS47) ----
// Phone solo /play and multiplayer /ticket: the 1 Line / 2 Lines / Full House pills move into the top row of the
// previous-calls panel, in place of the "LAST CALLS" label (removed: the balls make it obvious). Smaller text, still
// readable; the ball count (e.g. 9/90) stays. The same #stages element moves, so its live stage painting is unchanged.
const stageHome = new WeakMap();
function stagesPlaceholder(st) {
  let ph = stageHome.get(st);
  if (!ph) { ph = document.createComment("stages home"); stageHome.set(st, ph); }
  if (!ph.parentNode) st.parentNode.insertBefore(ph, st);
  return ph;
}
export function placeStagePills() {
  const phone = !!(phoneMQ && phoneMQ.matches);
  const st = document.getElementById("stages");
  if (!st) return;
  const head = document.querySelector(".prevCalls .pcHead");
  if (phone && head) {
    const ph = stagesPlaceholder(st);
    // anything inserted right after #stages while it sits in the panel (e.g. the pub strip) goes back to its home
    if (st.parentNode === head) {
      let n = st.nextSibling;
      while (n && !(n.nodeType === 1 && (n.classList.contains("pcCards") || n.classList.contains("pcCount") || n.classList.contains("pcLbl")))) {
        const nx = n.nextSibling; ph.parentNode.insertBefore(n, ph.nextSibling); n = nx;
      }
    }
    let lbl = document.querySelector(".pcLbl");
    if (lbl && lbl.parentNode !== head) head.insertBefore(lbl, head.firstChild);
    if (st.parentNode !== head) head.insertBefore(st, lbl || head.firstChild);
    head.classList.add("pcStages");
  } else {
    const ph = stageHome.get(st);
    if (ph && ph.parentNode && st.previousSibling !== ph) ph.parentNode.insertBefore(st, ph.nextSibling);
    document.querySelectorAll(".pcHead.pcStages").forEach(h => h.classList.remove("pcStages"));
  }
}
let stageQueued = false;
function queueStages() { if (stageQueued) return; stageQueued = true; requestAnimationFrame(() => { stageQueued = false; try { placeStagePills(); } catch {} }); }
if (typeof document !== "undefined") {
  const sboot = () => { try { placeStagePills(); } catch {} };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", sboot); else sboot();
  window.addEventListener("load", sboot);
  window.addEventListener("resize", queueStages);
  if (phoneMQ) { try { phoneMQ.addEventListener("change", queueStages); } catch { phoneMQ.addListener(queueStages); } }
  if (typeof MutationObserver !== "undefined") {
    const start = () => { if (document.body) new MutationObserver(queueStages).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] }); };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }
}

// ---- Multiplayer /ticket phone: clear the top so the big drawn ball sits below the two tickets (Gavin, 27 Dec 2026, JS47) ----
// Model: the solo /play layout Gavin liked (previous calls, two tickets, caller strip, drum + big ball, bottom dock).
// On /ticket phones the top block (player name, chips, Switch player, caller, caller text, volume, hall count, other players)
// moves into the existing ⚙️ Ticket options menu, and the big current ball (#cur) moves below the tickets, big like solo.
// The ⚙️ button itself is hidden while the ghosted pause button is showing; the pause menu gets a "Ticket options" entry.
const tkHome = new WeakMap();
function tkRemember(el) { if (el && !tkHome.has(el)) tkHome.set(el, { parent: el.parentNode, next: el.nextSibling }); }
function tkRestore(el) {
  const h = el && tkHome.get(el);
  if (!h || !h.parent) return;
  const next = h.next && h.next.parentNode === h.parent ? h.next : null;
  if (el.parentNode !== h.parent || el.nextSibling !== next) h.parent.insertBefore(el, next);
}
const TK_INFO_IDS = ["me", "aoaChipBal", "aoaSwitchPlayer", "hallBadge", "callTxt", "bingoVolSlot"];
function ticketPhoneActive() {
  const g = document.getElementById("gameScreen");
  return !document.body.classList.contains("play") && !!g && !g.hidden && !!(phoneMQ && phoneMQ.matches);
}
export function arrangeTicketPhone() {
  const g = document.getElementById("gameScreen");
  if (!g || document.body.classList.contains("play")) return;
  const tickets = document.getElementById("tickets");
  const mini = g.querySelector(".callerMini");
  if (ticketPhoneActive() && tickets) {
    let info = document.getElementById("tkMenuInfo");
    if (!info) { info = document.createElement("div"); info.id = "tkMenuInfo"; info.className = "tkMenuInfo"; }
    for (const id of TK_INFO_IDS) {
      const el = document.getElementById(id);
      if (el && !info.contains(el)) { tkRemember(el); info.appendChild(el); }
    }
    const pub = document.getElementById("pubStrip");
    if (pub && !info.contains(pub)) { tkRemember(pub); info.appendChild(pub); }
    const menu = document.getElementById("optsMenu");
    const card = menu && menu.querySelector(".optsCard");
    if (card && info.parentNode !== card) {
      const h2row = card.firstElementChild;
      if (h2row && h2row.nextSibling) card.insertBefore(info, h2row.nextSibling); else card.appendChild(info);
    } else if (!card && !info.parentNode) info.hidden = true;
    if (card) info.hidden = false;
    let row = document.getElementById("ticketBallRow");
    if (!row) { row = document.createElement("div"); row.id = "ticketBallRow"; row.className = "pdrum ticketBallRow"; }
    if (row.previousElementSibling !== tickets || row.parentNode !== tickets.parentNode) tickets.parentNode.insertBefore(row, tickets.nextSibling);
    if (mini && mini.parentNode !== row) { tkRemember(mini); row.appendChild(mini); }
    // same spinning drum as solo, beside the big ball (Gavin liked drum + big ball below the two tickets)
    let dc = document.getElementById("ticketDrum");
    if (!dc) { dc = document.createElement("canvas"); dc.id = "ticketDrum"; dc.setAttribute("aria-hidden", "true"); }
    if (dc.parentNode !== row || row.firstElementChild !== dc) row.insertBefore(dc, row.firstChild);
    if (!ticketDrum) { try { ticketDrum = new Drum(dc); } catch {} }
    if (ticketDrum && lastCalledList) ticketDrum.setCalled(lastCalledList);
    placeTicketPause();
    document.body.classList.add("tkClear");
    // one menu opener: hide the gear while the pause button is on screen
    const pz = document.getElementById("aoaPauseBtn");
    const pzShown = !!(pz && !pz.hidden && getComputedStyle(pz).display !== "none");
    document.body.classList.toggle("tkPauseMenu", pzShown);
    const pm = document.getElementById("aoaPauseMenu");
    const pcard = pm && pm.querySelector(".aoaPzCard");
    if (pcard && !pcard.querySelector(".aoaPzOpts")) {
      const b = document.createElement("button");
      b.type = "button"; b.className = "aoaPzMain aoaPzOpts"; b.textContent = "⚙️ Ticket options";
      b.onclick = () => {
        const res = pm.querySelector(".aoaPzResume"); if (res) res.click();
        const gear = document.getElementById("optsBtn"); if (gear) gear.click();
      };
      const hub = pcard.querySelector(".aoaPzHub");
      if (hub) hub.after(b); else pcard.appendChild(b);
    }
  } else {
    if (!document.body.classList.contains("tkClear")) return;
    document.body.classList.remove("tkClear", "tkPauseMenu");
    for (const id of TK_INFO_IDS) { const el = document.getElementById(id); if (el && el.closest("#tkMenuInfo")) tkRestore(el); }
    const pub = document.getElementById("pubStrip"); if (pub && pub.closest("#tkMenuInfo")) tkRestore(pub);
    if (mini && mini.closest("#ticketBallRow")) tkRestore(mini);
    const dc = document.getElementById("ticketDrum"); if (dc) dc.remove();
    resetTicketPause();
  }
}
let tkQueued = false;
function queueTk() { if (tkQueued) return; tkQueued = true; requestAnimationFrame(() => { tkQueued = false; try { arrangeTicketPhone(); } catch (e) {} }); }
if (typeof document !== "undefined") {
  const tboot = () => { try { arrangeTicketPhone(); } catch {} };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", tboot); else tboot();
  window.addEventListener("load", tboot);
  window.addEventListener("resize", queueTk);
  if (phoneMQ) { try { phoneMQ.addEventListener("change", queueTk); } catch { phoneMQ.addListener(queueTk); } }
  if (typeof MutationObserver !== "undefined") {
    const start = () => { if (document.body) new MutationObserver(queueTk).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden", "class"] }); };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }
}

// ---- /ticket phones: pause button tucked into the previous-calls top row, right of the ball count (Gavin, 27 Dec 2026) ----
// It no longer needs a whole empty row above the panel, which frees height so the whole big ball shows above the dock.
let pzSaved = null;
function placeTicketPause() {
  const pz = document.getElementById("aoaPauseBtn");
  const head = document.querySelector("#gameScreen .prevCalls .pcHead");
  if (!pz || !head || pz.hidden) return;
  if (!pzSaved) pzSaved = { css: pz.style.cssText };
  const hr = head.getBoundingClientRect();
  const size = 32;
  pz.style.setProperty("--aoaPzSize", "28px");
  pz.style.setProperty("width", size + "px", "important");
  pz.style.setProperty("height", size + "px", "important");
  pz.style.setProperty("right", Math.max(2, Math.round(innerWidth - hr.right - 2)) + "px", "important");
  pz.style.setProperty("left", "auto", "important");
  pz.style.setProperty("top", Math.round(hr.top + hr.height / 2 - size / 2) + "px", "important");
  pz.dataset.tkTucked = "1";
}
function resetTicketPause() {
  const pz = document.getElementById("aoaPauseBtn");
  if (pz && pz.dataset.tkTucked) { if (pzSaved) pz.style.cssText = pzSaved.css; delete pz.dataset.tkTucked; pzSaved = null; }
}

// ---- Solo /play phones: remove fluff, move useful controls into Ticket options (Gavin, 27 Dec 2026, JS47) ----
// The "FREE PLAY · fun points only" + hall count row is hidden (hall count moves into the options menu), and the
// caller volume + Caller ON/OFF buttons move into the options menu, so the caller text stays on one line and the
// drum + big ball get more room. The pause button stays as the one small ghosted menu button (it opens Ticket options).
const playHome = new WeakMap();
function playRemember(el) { if (el && !playHome.has(el)) playHome.set(el, { parent: el.parentNode, next: el.nextSibling }); }
function playRestore(el) {
  const h = el && playHome.get(el);
  if (!h || !h.parent) return;
  const next = h.next && h.next.parentNode === h.parent ? h.next : null;
  if (el.parentNode !== h.parent || el.nextSibling !== next) h.parent.insertBefore(el, next);
}
function arrangePlayPhone() {
  if (!document.body.classList.contains("play")) return;
  const phone = !!(phoneMQ && phoneMQ.matches);
  const menu = document.getElementById("optsMenu");
  const card = menu && menu.querySelector(".optsCard");
  if (phone && card) {
    let box = document.getElementById("playMenuInfo");
    if (!box) { box = document.createElement("div"); box.id = "playMenuInfo"; box.className = "tkMenuInfo playMenuInfo"; }
    if (box.parentNode !== card) { const h2 = card.firstElementChild; if (h2 && h2.nextSibling) card.insertBefore(box, h2.nextSibling); else card.appendChild(box); }
    for (const id of ["hallBadge", "bingoVolSlot"]) {
      const el = document.getElementById(id);
      if (el && el.parentNode !== box) { playRemember(el); box.appendChild(el); }
    }
    const ct = document.querySelector(".callerToggle");
    if (ct && ct.parentNode !== box) { playRemember(ct); box.appendChild(ct); }
    document.body.classList.add("playClear");
  } else if (document.body.classList.contains("playClear")) {
    document.body.classList.remove("playClear");
    const box = document.getElementById("playMenuInfo");
    if (box) for (const el of [...box.children]) playRestore(el);
  }
}
let playQueued = false;
function queuePlay() { if (playQueued) return; playQueued = true; requestAnimationFrame(() => { playQueued = false; try { arrangePlayPhone(); } catch {} }); }
if (typeof document !== "undefined") {
  const pboot = () => { try { arrangePlayPhone(); } catch {} };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", pboot); else pboot();
  window.addEventListener("load", pboot);
  window.addEventListener("resize", queuePlay);
  if (phoneMQ) { try { phoneMQ.addEventListener("change", queuePlay); } catch { phoneMQ.addListener(queuePlay); } }
  if (typeof MutationObserver !== "undefined") {
    const start = () => { if (document.body) new MutationObserver(queuePlay).observe(document.body, { subtree: true, childList: true }); };
    if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
  }
}
