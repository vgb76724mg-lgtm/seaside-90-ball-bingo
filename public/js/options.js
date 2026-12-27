  // Save to Contacts: go straight to the inline vCard so iOS Safari opens the native Create New Contact card (no Share Sheet) (JS47).
  (function () {
    var VCF = "/arcades-on-acid.vcf";
    window.__aoaSaveContact = function (e) {
      if (e && (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || (typeof e.button === "number" && e.button !== 0))) return;
      if (e) e.preventDefault();
      window.location.href = VCF;
    };
  })();

import { loadHighlightDelay, clampHighlightDelay, HIGHLIGHT_DELAY_KEY, HIGHLIGHT_DELAY_DEFAULT_MS } from "/js/ticket-view.js?v=fit7";
import { shareInvite, inviteFeedback, showInviteFeedback, DEFAULT_BINGO_URL } from "/js/inviteShare.js?v=sh2";
import { hapticsOn, setHaptics } from "./bingoHaptics.js?v=hap1";

// Per-phone bingo display options (saved in localStorage) + the ⚙️ options menu.
export const DEFAULT_OPTS = { autoSort: false, togo: true, big: false, lastCalled: false, flashAuto: true };
const LABELS = [
  ["autoSort", "↕ Auto-sort", "Ticket closest to a win goes to the top"],
  ["togo", "🔢 “To-go” counts", "Show how many numbers each ticket needs"],
  ["big", "🔍 Big Numbers", "Fewer tickets per screen, bigger numbers"],
  ["lastCalled", "🎯 Highlight last number", "Ring the last called number on your tickets"],
  ["flashAuto", "✨ Flash Auto-Dab", "Auto-Dab button glows when you're all dabbed up"],
];
export function loadOpts(key) {
  let s = {}; try { s = JSON.parse(localStorage.getItem(key) || "{}"); } catch {}
  const o = { ...DEFAULT_OPTS }; for (const k of Object.keys(DEFAULT_OPTS)) if (typeof s[k] === "boolean") o[k] = s[k];
  return o;
}
export function saveOpts(key, o) { try { localStorage.setItem(key, JSON.stringify(o)); } catch {} }

/** Wire a ⚙️ button + menu. onChange(opts) is called after every toggle. */
export function setupOptionsMenu(btn, key, onChange) {
  const opts = loadOpts(key);
  const menu = document.createElement("div"); menu.className = "optsMenu"; menu.id = "optsMenu"; menu.hidden = true;
  menu.setAttribute("role", "dialog"); menu.setAttribute("aria-label", "Ticket options");
  menu.innerHTML = '<div class="optsCard"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:4px"><h2 style="margin:0">⚙️ Ticket options</h2><button type="button" class="optsCloseTop" aria-label="Close options" style="width:40px;height:40px;border-radius:50%;border:2px solid #ffd23f;background:#0b1f3a;color:#ffd23f;font-size:24px;font-weight:900;line-height:1;padding:0;cursor:pointer;flex:0 0 auto">×</button></div>' + LABELS.map(([k, label, hint]) =>
    '<button type="button" class="optRow" data-opt="' + k + '" role="switch"><span><b>' + label + '</b><small>' + hint + '</small></span><span class="sw"></span></button>').join("") +
    '<button type="button" class="optRow" id="optHaptics" role="switch" data-testid="opt-haptics"><span><b>📳 Phone knock</b><small>Little buzz on new balls and ticket picks. Always quiet at or below 50% volume</small></span><span class="sw"></span></button>' +
    '<div class="aoaFairRow" id="aoaFairRow" style="display:flex;justify-content:center;margin:8px 0"></div>' +
    '<button type="button" class="optsHubLink optsTxtFriend" id="optsTxtFriend" data-testid="menu-txt-friend" style="display:flex;align-items:center;justify-content:center;width:100%;min-height:46px;border-radius:14px;border:2px solid #7cf06b;background:#0d4d2b;color:#fff;font-weight:900;font-size:17px;margin:2px 0;cursor:pointer">💬 Txt a friend</button>' +
    '<a class="optsHubLink optsContactLink" id="optsContactLink" data-testid="menu-save-contact" href="/arcades-on-acid.vcf" style="display:flex;align-items:center;justify-content:center;min-height:46px;border-radius:14px;border:2px solid #ffd54f;background:#ffffff14;color:#fff;font-weight:900;font-size:17px;text-decoration:none;margin:2px 0">📇 Save Arcades on Acid to Contacts</a>' +
    '<button type="button" class="btn sun optsClose">Done ✔</button></div>';
  document.body.appendChild(menu);
  const paint = () => menu.querySelectorAll(".optRow[data-opt]").forEach(r => { const on = !!opts[r.dataset.opt]; r.classList.toggle("on", on); r.setAttribute("aria-checked", on); r.querySelector(".sw").textContent = on ? "ON" : "OFF"; });
  menu.querySelectorAll(".optRow[data-opt]").forEach(r => r.onclick = () => { opts[r.dataset.opt] = !opts[r.dataset.opt]; saveOpts(key, opts); paint(); onChange(opts); });
  const hapRow = menu.querySelector("#optHaptics");
  const paintHap = () => { if (!hapRow) return; const on = hapticsOn(); hapRow.classList.toggle("on", on); hapRow.setAttribute("aria-checked", on); hapRow.querySelector(".sw").textContent = on ? "ON" : "OFF"; };
  if (hapRow) hapRow.onclick = () => { setHaptics(!hapticsOn()); paintHap(); };
  paintHap();
  const close = () => { menu.hidden = true; };
  menu.querySelector(".optsClose").onclick = close;
  const closeTop = menu.querySelector(".optsCloseTop"); if (closeTop) closeTop.onclick = close;
  menu.onclick = e => { if (e.target === menu) close(); };
  const contactLink = menu.querySelector("#optsContactLink");
  // Native link navigation only (no preventDefault) so iOS opens the inline vCard contact card (JS47).
  const txtBtn = menu.querySelector("#optsTxtFriend");
  if (txtBtn) txtBtn.onclick = async () => {
    const topInv = document.getElementById("inviteFriend");
    menu.hidden = true;
    if (topInv) { topInv.click(); return; }
    const url = (window.__bingoSolo && window.__bingoSolo.room) ? (location.origin + "/ticket?room=" + window.__bingoSolo.room) : (location.origin ? location.origin + "/play" : DEFAULT_BINGO_URL);
    showInviteFeedback(inviteFeedback(await shareInvite("Seaside 90-Ball Bingo", url), url));
  };
  btn.onclick = () => {
    const opening = menu.hidden;
    if (opening) {
      try { window.__bingoTicketsPopup?.hide?.(); } catch {}
      try { window.__bingoFeedback?.close?.(false); } catch {}
    }
    menu.hidden = !menu.hidden;
    paint();
  };
  mountHighlightDelayDial(menu.querySelector(".optsCard"), menu.querySelector(".optsClose"));
  paint(); onChange(opts);
  return { opts, menu };
}

/** Owner-only "Highlight delay" dial (PIN 4444): 0s-10s in 0.5s steps, default 5.0s. Hidden from normal players. */
function mountHighlightDelayDial(card, before) {
  if (!card || card.querySelector("#hlDelayOwner")) return;
  const box = document.createElement("div"); box.id = "hlDelayOwner"; box.dataset.testid = "highlight-delay-owner";
  box.style.cssText = "margin:6px 0 2px;color:#fff;font-weight:800";
  box.innerHTML =
    '<button type="button" class="btn" id="hlPinBtn" style="width:100%;min-height:40px;font-size:15px;opacity:.85">\uD83D\uDD12 Owner PIN</button>' +
    '<div id="hlPinRow" hidden style="gap:6px;align-items:center;justify-content:center;margin-top:6px"><input type="password" id="hlPin" inputmode="numeric" maxlength="12" placeholder="Owner PIN" aria-label="Owner PIN" style="width:8em;font-size:18px;padding:6px 8px;border-radius:10px"> <button type="button" class="btn" id="hlPinGo">Unlock</button> <span id="hlPinErr" style="color:#ff9bb0;font-size:14px"></span></div>' +
    '<div id="hlDial" hidden style="margin-top:6px;padding:10px 12px;border-radius:16px;background:#ffffff14;border:2px solid #ffd23f88">' +
    '<label for="hlDelay" style="display:flex;justify-content:space-between;gap:8px;font-size:18px"><span>\u23F1 Highlight delay</span><output id="hlDelayOut" style="color:#ffd23f;font-weight:900"></output></label>' +
    '<input type="range" id="hlDelay" min="0" max="10" step="0.5" style="width:100%;min-height:40px" aria-label="Highlight delay in seconds">' +
    '<small style="display:block;color:#cfe;font-weight:700;font-size:13px">How long a newly called number waits before its helper ring lights up on the ticket. Tapping to dab always works straight away.</small></div>';
  card.insertBefore(box, before);
  const $ = id => box.querySelector("#" + id);
  let unlocked = false;
  try { unlocked = sessionStorage.getItem("bingo90.highlightDelayOwner") === "1"; } catch {}
  const paintDial = () => {
    const ms = loadHighlightDelay();
    $("hlDelay").value = String(ms / 1000);
    const secs = (ms / 1000).toFixed(1);
    $("hlDelayOut").textContent = (secs.endsWith(".0") ? secs.slice(0, -2) : secs) + "s" + (ms === HIGHLIGHT_DELAY_DEFAULT_MS ? " (default)" : "");
    $("hlPinBtn").hidden = unlocked;
    $("hlDial").hidden = !unlocked;
    if (unlocked) { $("hlPinRow").hidden = true; $("hlPinRow").style.display = "none"; }
  };
  $("hlPinBtn").onclick = () => { $("hlPinRow").hidden = false; $("hlPinRow").style.display = "flex"; $("hlPin").focus(); };
  const tryUnlock = () => {
    if (String($("hlPin").value || "").trim() !== "4444") { $("hlPinErr").textContent = "Wrong PIN"; return; }
    unlocked = true; try { sessionStorage.setItem("bingo90.highlightDelayOwner", "1"); } catch {}
    $("hlPinErr").textContent = ""; $("hlPin").value = ""; paintDial();
  };
  $("hlPinGo").onclick = tryUnlock;
  $("hlPin").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); tryUnlock(); } };
  $("hlDelay").oninput = () => {
    if (!unlocked) return;
    const ms = clampHighlightDelay(parseFloat($("hlDelay").value) * 1000);
    try { localStorage.setItem(HIGHLIGHT_DELAY_KEY, String(ms)); } catch {}
    try { window.dispatchEvent(new CustomEvent("bingo90:highlightDelay", { detail: ms })); } catch {}
    try { window.dispatchEvent(new CustomEvent("bingo90:highlightDelaySet", { detail: ms })); } catch {}
    paintDial();
  };
  window.addEventListener("bingo90:highlightDelay", () => paintDial());
  paintDial();
}

/** Ticket-count picker helper: paint selection, and disable counts above the host max. */
export function paintCounts(count, max = 6) {
  document.querySelectorAll(".cnt,.cnt2").forEach(b => {
    const c = +b.dataset.c;
    b.classList.toggle("sel", c === count);
    b.classList.toggle("overmax", c > max);
    b.setAttribute("aria-pressed", c === count);
  });
}
