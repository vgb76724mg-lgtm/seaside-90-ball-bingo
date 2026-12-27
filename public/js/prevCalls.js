// "LAST CALLS" strip: the previous called numbers, newest on the left, pinned right above the bingo cards.
// Used by solo /play and the multiplayer phone /ticket. Updated automatically from TicketView.refresh().
import { ballColour } from "/js/drum.js";
export const PREV_CALLS_MAX = 14; // last 14 balls fit in two tidy rows on a 390px iPhone

export function prevCallsHTML() {
  return '<div class="pcHead"><span class="pcLbl">◀ LAST CALLS</span><span class="pcCards"></span><span class="pcCount">0/90</span></div>' +
    '<div class="pcNums"><span class="pcEmpty">Previous calls appear here…</span></div>';
}

/** Paint every .prevCalls strip on the page. called = balls in call order (oldest first). */
export function paintPrevCalls(called, ticketCount) {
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
