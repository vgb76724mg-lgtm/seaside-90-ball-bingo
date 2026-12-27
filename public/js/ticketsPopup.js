import { bingoKnock } from "./bingoHaptics.js?v=hap1";
// Between-games "TICKETS!" drop-down 1–6 ticket picker for /play and /ticket phones (26 Dec 2026, JS47).
// Fixed overlay near the top of the phone: no layout shift, sits under Settings (75) and the Welcome Card (9000).
export const TICKETS_DELAY_MS = 3500;   // right as the Full House siren tails off
/** Full House big celebration (27 Dec 2026): don't drop the TICKETS! picker / shout on top of the celebration. */
export function ticketsDelayMs() {
  try { const h = window.BingoTurns && window.BingoTurns.holdMs ? window.BingoTurns.holdMs() : 0; return h > 0 ? Math.max(TICKETS_DELAY_MS, h + 500) : TICKETS_DELAY_MS; } catch { return TICKETS_DELAY_MS; }
}
export const TICKETS_POPUP_MS = 9500;   // auto-dismiss if untouched

export function mountTicketsPopup({ getCount, getMax = () => 6, onPick }) {
  let el = document.getElementById("tkPop");
  if (!el) {
    el = document.createElement("div");
    el.className = "tkPop"; el.id = "tkPop"; el.hidden = true;
    el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "TICKETS! Pick tickets for the next game");
    el.dataset.testid = "tickets-popup";
    el.innerHTML = '<div class="tkPopCard">' +
      '<div class="tkPopHead"><div><div class="tkPopTitle">🎟 TICKETS!</div><div class="tkPopSub" id="tkPopSub">Tap 1–6 for next game</div></div>' +
      '<button type="button" class="tkPopX" id="tkPopX" aria-label="Dismiss tickets picker">×</button></div>' +
      '<div class="tkPopRow">' + [1, 2, 3, 4, 5, 6].map(n => '<button type="button" class="tkPopN" data-c="' + n + '" aria-label="' + n + ' ticket' + (n === 1 ? "" : "s") + '">' + n + "</button>").join("") + "</div>" +
      '<div class="tkPopOk" id="tkPopOk" hidden aria-live="polite"></div></div>';
    document.body.appendChild(el);
  }
  const sub = el.querySelector("#tkPopSub"), ok = el.querySelector("#tkPopOk");
  let autoT = null, hideT = null, visible = false;
  function paint() {
    const cur = getCount(), max = getMax() || 6;
    el.querySelectorAll(".tkPopN").forEach(b => {
      const n = +b.dataset.c;
      b.classList.toggle("sel", n === cur);
      b.setAttribute("aria-pressed", n === cur ? "true" : "false");
      b.disabled = n > max;
    });
    sub.textContent = "Tap 1–" + max + " for next game · now " + cur;
  }
  function onOutside(e) {
    if (!visible) return;
    const card = el.querySelector(".tkPopCard");
    if (card && !card.contains(e.target)) hide();
  }
  function hide() {
    clearTimeout(autoT); clearTimeout(hideT); autoT = hideT = null;
    document.removeEventListener("pointerdown", onOutside, true);
    if (!visible && el.hidden) return;
    visible = false;
    el.classList.remove("show");
    hideT = setTimeout(() => { if (!visible) el.hidden = true; }, 320);
  }
  function show() {
    // Never stack on top of Settings or Welcome Card.
    const opts = document.getElementById("optsMenu");
    if (opts && !opts.hidden) return;
    const wel = document.getElementById("aoaWelcome");
    if (wel && !wel.hidden && getComputedStyle(wel).display !== "none") return;
    // Close feedback popup if it happens to be open so modals never stack.
    try { window.__bingoFeedback?.close?.(false); } catch {}
    clearTimeout(autoT); clearTimeout(hideT);
    ok.hidden = true;
    paint();
    el.hidden = false;
    void el.offsetWidth;
    el.classList.add("show");
    visible = true;
    setTimeout(() => { if (visible) document.addEventListener("pointerdown", onOutside, true); }, 50);
    autoT = setTimeout(hide, TICKETS_POPUP_MS);
  }
  el.querySelector("#tkPopX").onclick = () => hide();
  el.querySelector(".tkPopRow").onclick = e => {
    const b = e.target.closest(".tkPopN"); if (!b || b.disabled || !visible) return;
    const n = +b.dataset.c;
    try { onPick(n); } catch {}
    paint();
    el.querySelectorAll(".tkPopN").forEach(x => x.classList.toggle("sel", +x.dataset.c === n));
    ok.textContent = "✔ " + n + " ticket" + (n === 1 ? "" : "s") + " for the next game";
    ok.hidden = false;
    clearTimeout(autoT);
    clearTimeout(hideT); hideT = setTimeout(hide, 1100);
    bingoKnock(25); // knock only above 50% volume (bingoHaptics.js)
  };
  return { show, hide, paint, get visible() { return visible; }, el };
}
