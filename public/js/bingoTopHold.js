// Bingo top hold (Gavin, 27 Dec 2026, JS47). Separate, reversible layer for solo /play phones with 1-2 tickets.
// The solo page is taller than the screen (number board + bottom padding sit below the dock), so a small
// swipe or drag scrolls it down and the sticky top bar then covers the previous calls and the Ticket 1 header.
// (27 Dec 2026 later) The hold is removed: players can scroll normally again.
// Once the previous calls fill a second row, wasted spacing (header padding, previous-calls padding, ticket
// padding and the gap between tickets) is tightened so both tickets stay fully above the bottom buttons;
// ticket size itself is not changed. If both tickets still cannot fit, the hold is released so the player can
// scroll down to reach any covered tiles. 3+ tickets keep normal scrolling. No pause added.
// Remove this file + its <script> tag to revert.
(function () {
  "use strict";
  if (window.__bingoTopHold) return;
  const css = "@media (max-width:820px){" +
    "body.play.phone.btdTight header.ptop{padding-top:calc(3px + env(safe-area-inset-top))!important;padding-bottom:3px!important;margin-bottom:2px!important}" +
    "body.play.phone.btdTight .prevCalls{padding-top:1px!important;padding-bottom:1px!important}" +
    "body.play.phone.btdTight .prevCalls .pcHead{margin-bottom:2px!important}" +
    "body.play.phone.btdTight #tickets .ticket-wrap{padding-top:2px!important;padding-bottom:2px!important;margin-bottom:3px!important}" +
    "body.play.phone.btdTight #tickets .ticket-head{padding-bottom:1px!important}" +
    "body.play.phone.btdTight .prevCalls .pcBall{height:26px!important;max-height:26px!important;font-size:15px!important}" +
    "body.play.phone.btdTight .prevCalls .pcNums{gap:3px!important;row-gap:3px!important}" +
    "}";
  function wraps() { return [...document.querySelectorAll("#tickets .ticket-wrap")].filter(e => !e.hidden && e.getClientRects().length); }
  function fewTickets() {
    const b = document.body;
    if (!b || !b.classList.contains("play") || !b.classList.contains("phone")) return false;
    if (!matchMedia("(max-width:820px)").matches) return false;
    if (b.classList.contains("threeTk") || b.classList.contains("many")) return false;
    return wraps().length > 0;
  }
  function overflow() {
    const dock = document.querySelector(".dock");
    const w = wraps();
    if (!dock || !w.length || !dock.getClientRects().length) return 0;
    const last = w[w.length - 1].getBoundingClientRect().bottom + window.scrollY;
    return last - dock.getBoundingClientRect().top;
  }
  // Normal scrolling restored (Gavin, 27 Dec 2026): the old overflow lock and snap-to-top are removed.
  function sync() {
    const b = document.body;
    if (!fewTickets()) { b.classList.remove("btdTight"); return; }
    const over = overflow();
    const tight = b.classList.contains("btdTight");
    if (over > 0 && !tight) b.classList.add("btdTight");
    else if (tight && over < -14) b.classList.remove("btdTight");
  }
  // In-app browser top bar (X etc.) is drawn over the top of the page, so the header and previous calls
  // slid underneath it. In those browsers only, push the page down so the previous-calls strip starts
  // below the bar (about 120px from the screen top, measured from Gavin's 27 Dec screenshot), using the
  // spare space under the tickets. Safari / Chrome are unchanged.
  const INAPP = /Twitter|Instagram|FBAN|FBAV|FB_IAB|Messenger|Line\/|Snapchat|MicroMessenger|GSA\/|LinkedInApp|Pinterest|TikTok|BytedanceWebview|musical_ly|Reddit|WhatsApp|Telegram/i;
  const CLEAR_TOP = 122;
  function spaceForInAppBar() {
    const b = document.body;
    if (!b.classList.contains("play") || !matchMedia("(max-width:820px)").matches || !INAPP.test(navigator.userAgent)) return;
    const pc = document.getElementById("prevCalls");
    if (!pc || !pc.getClientRects().length) return;
    const cur = parseFloat(b.style.getPropertyValue("--btdInAppTop")) || 0;
    const docTop = pc.getBoundingClientRect().top + window.scrollY - cur;
    const need = Math.max(0, Math.ceil(CLEAR_TOP - docTop));
    if (need !== cur) {
      b.style.setProperty("--btdInAppTop", need + "px");
      b.style.setProperty("padding-top", "calc(" + need + "px + env(safe-area-inset-top, 0px))", "important");
    }
  }
  function boot() {
    if (!document.body) { document.addEventListener("DOMContentLoaded", boot, { once: true }); return; }
    const st = document.createElement("style"); st.id = "btdHoldStyle"; st.textContent = css; document.head.appendChild(st);
    window.addEventListener("resize", () => { sync(); spaceForInAppBar(); });
    setInterval(() => { sync(); spaceForInAppBar(); }, 500);
    sync(); spaceForInAppBar();
    window.__bingoTopHold = { sync, on: () => false };
  }
  boot();
})();
