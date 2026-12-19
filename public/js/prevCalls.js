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
