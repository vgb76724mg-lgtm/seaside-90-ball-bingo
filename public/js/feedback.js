// Seaside 90-Ball Bingo — spaced-out emoji feedback pop-up (OLL-349). Self-contained, injects its own styles.
const MOODS = [["love", "😍", "Loved it"], ["happy", "😊", "Fun"], ["meh", "😐", "Okay"], ["grumpy", "😤", "Buggy"]];
const K_GAMES = "bingo_fb_games", K_DISMISS = "bingo_fb_dismiss_at", K_DONE = "bingo_fb_done_at";
const H = 3600e3;
const ls = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };
const CSS = [
"#bingoFb{position:fixed;left:50%;transform:translateX(-50%) translateY(12px);bottom:calc(70px + env(safe-area-inset-bottom,0px));width:calc(100vw - 20px);max-width:350px;z-index:73;background:linear-gradient(180deg,#0f2a4d,#0b1f3a);color:#fff8e1;border:2px solid #e3b93c;border-radius:16px;box-shadow:0 8px 28px rgba(0,0,0,.55);padding:10px 12px 12px;font:600 14px/1.3 system-ui,-apple-system,'Segoe UI',sans-serif;opacity:0;transition:opacity .25s,transform .25s;box-sizing:border-box}",
"#bingoFb.on{opacity:1;transform:translateX(-50%) translateY(0)}",
"#bingoFb *{box-sizing:border-box}",
"#bingoFb:focus-within,#bingoFb.typing{top:calc(10px + env(safe-area-inset-top, 0px));bottom:auto}",
"#bingoFb .fbHead{display:flex;align-items:center;justify-content:space-between;gap:8px}",
"#bingoFb .fbTitle{font:800 16px/1.2 Georgia,'Times New Roman',serif;color:#ffd95a}",
"#bingoFb .fbX{flex:0 0 auto;width:30px;height:30px;border-radius:50%;border:1px solid #e3b93c;background:transparent;color:#ffd95a;font-size:18px;line-height:1;cursor:pointer;padding:0}",
"#bingoFb .fbNudge{font-size:12.5px;color:#ffeec2;margin:3px 0 8px}",
"#bingoFb .fbRow{display:grid;grid-template-columns:repeat(4,1fr);gap:6px}",
"#bingoFb .fbMood{min-height:56px;border-radius:12px;border:2px solid #3b5a86;background:#16345c;color:#fff8e1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;cursor:pointer;padding:3px 0;font:700 11px system-ui,sans-serif}",
"#bingoFb .fbMood .e{font-size:26px;line-height:1.1}",
"#bingoFb .fbMood.sel{border-color:#ffd95a;background:#2a4f80;box-shadow:0 0 0 2px rgba(255,217,90,.35)}",
"#bingoFb .fbNoteRow{display:flex;gap:6px;margin-top:8px}",
"#bingoFb .fbNote{flex:1 1 auto;min-width:0;height:38px;border-radius:10px;border:1px solid #3b5a86;background:#fffaf0;color:#1a1a1a;padding:0 9px;font:500 16px system-ui,sans-serif;-webkit-user-select:text;user-select:text;touch-action:manipulation}",
"#bingoFb .fbSend{flex:0 0 auto;height:38px;padding:0 14px;border-radius:10px;border:2px solid #e3b93c;background:#e3b93c;color:#2a1a05;font:800 14px system-ui,sans-serif;cursor:pointer}",
"#bingoFb .fbSend:disabled{opacity:.45;cursor:default}",
"#bingoFb .fbThanks{text-align:center;font:800 17px/1.3 Georgia,serif;color:#ffd95a;padding:14px 4px}",
".fbGearBtn{display:block;margin:8px auto 6px;padding:8px 14px;border-radius:10px;border:2px solid #c9a227;background:#fff4c2;color:#3a2208;font:700 14px system-ui,sans-serif;cursor:pointer}"
].join("\n");
let card = null, sel = null, openTimer = null, autoCloseTimer = null;
function build() {
  if (card) return card;
  const st = document.createElement("style"); st.id = "bingoFbStyle"; st.textContent = CSS; document.head.appendChild(st);
  card = document.createElement("div"); card.id = "bingoFb"; card.hidden = true; card.setAttribute("role", "dialog"); card.setAttribute("aria-label", "Quick feedback");
  document.body.appendChild(card);
  return card;
}
function form() {
  sel = null;
  card.innerHTML = "<div class='fbHead'><div class='fbTitle'>How's Seaside Bingo feeling?</div><button type='button' class='fbX' aria-label='Close feedback'>×</button></div>"
    + "<div class='fbNudge'>Tap a face — takes 2 secs &amp; helps us polish it!</div>"
    + "<div class='fbRow'>" + MOODS.map(([m, e, l]) => "<button type='button' class='fbMood' data-mood='" + m + "' aria-pressed='false'><span class='e'>" + e + "</span><span>" + l + "</span></button>").join("") + "</div>"
    + "<div class='fbNoteRow'><input class='fbNote' type='text' enterkeyhint='send' maxlength='180' placeholder='Quick note? (optional)' aria-label='Quick note (optional)'><button type='button' class='fbSend' disabled>Send</button></div>";
  const send = card.querySelector(".fbSend");
  card.querySelector(".fbX").onclick = () => close(true);
  card.querySelectorAll(".fbMood").forEach(b => b.onclick = () => {
    sel = b.dataset.mood;
    card.querySelectorAll(".fbMood").forEach(x => { x.classList.toggle("sel", x === b); x.setAttribute("aria-pressed", x === b); });
    syncSend();
  });
  const inp = card.querySelector(".fbNote");
  const syncSend = () => { send.disabled = !(sel || (inp.value || "").trim()); };
  inp.addEventListener("input", syncSend);
  inp.addEventListener("focus", () => card.classList.add("typing"));
  inp.addEventListener("blur", () => card.classList.remove("typing"));
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); syncSend(); if (!send.disabled) submit(); } });
  send.onclick = submit;
}
function who() {
  const room = (new URLSearchParams(location.search).get("room") || "").toUpperCase().slice(0, 8);
  let player = "";
  try { const me = document.querySelector("#me span"); if (me) player = me.textContent.trim(); } catch {}
  if (!player) { try { player = JSON.parse(localStorage.getItem("bingo90.me") || "{}").name || ""; } catch {} }
  return { player: String(player).slice(0, 24), room };
}
async function submit() {
  const note = (card.querySelector(".fbNote").value || "").trim().slice(0, 180);
  if (!sel && !note) return;
  const mood = sel || "note";
  const { player, room } = who();
  ls.set(K_DONE, String(Date.now()));
  try { window.__aoa?.playBrightClink?.(); } catch {}
  try { await fetch("/api/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mood, note, page: location.pathname, player, room }) }); } catch {}
  card.innerHTML = "<div class='fbThanks'>Thanks! Feedback sent 🙌</div>";
  clearTimeout(autoCloseTimer); autoCloseTimer = setTimeout(() => close(false), 1200);
}
function otherModalOpen() {
  const tk = document.getElementById("tkPop");
  if (tk && !tk.hidden && tk.classList.contains("show")) return true;
  const om = document.getElementById("optsMenu");
  if (om && !om.hidden) return true;
  const wel = document.getElementById("aoaWelcome");
  if (wel && !wel.hidden && getComputedStyle(wel).display !== "none") return true;
  const wo = document.querySelector(".win-overlay");
  if (wo && !wo.hidden && getComputedStyle(wo).display !== "none") return true;
  return false;
}
function onOutside(e) {
  if (!card || card.hidden) return;
  if (!card.contains(e.target)) close(true);
}
let deferCount = 0;
function open(manual) {
  clearTimeout(openTimer); clearTimeout(autoCloseTimer);
  if (manual) {
    const om = document.getElementById("optsMenu"); if (om) om.hidden = true;
    try { window.__bingoTicketsPopup?.hide?.(); } catch {}
  } else if (otherModalOpen()) {
    if (deferCount++ < 10) openTimer = setTimeout(() => open(false), 1800);
    return;
  }
  deferCount = 0;
  if (!manual) ls.set(K_DISMISS, String(Date.now())); // OLL-357: 24h cooldown starts the moment it shows
  build(); form(); card.hidden = false;
  requestAnimationFrame(() => card.classList.add("on"));
  setTimeout(() => { if (card && !card.hidden) document.addEventListener("pointerdown", onOutside, true); }, 50);
}
function close(dismissed) {
  clearTimeout(openTimer);
  clearTimeout(autoCloseTimer);
  document.removeEventListener("pointerdown", onOutside, true);
  if (!card || card.hidden) return;
  if (dismissed) ls.set(K_DISMISS, String(Date.now()));
  card.classList.remove("on");
  setTimeout(() => { if (card && !card.classList.contains("on")) card.hidden = true; }, 260);
}
function onGameEnd() {
  const n = (parseInt(ls.get(K_GAMES) || "0", 10) || 0) + 1;
  ls.set(K_GAMES, String(n));
  if (!(n === 2 || (n > 2 && (n - 2) % 4 === 0))) return; // game 2, then 6, 10, 14...
  const now = Date.now();
  if (now - (+ls.get(K_DISMISS) || 0) < 24 * H) return;
  if (now - (+ls.get(K_DONE) || 0) < 72 * H) return;
  clearTimeout(openTimer); deferCount = 0;
  openTimer = setTimeout(() => { if (!card || card.hidden) open(false); }, 5000); // wait past TICKETS! window so modals never stack
}
window.__bingoFeedback = { open, onGameEnd, close: (d = true) => close(d) };
// "💬 Quick Feedback" inside the ⚙️ Ticket options panel (both /play and /ticket) — nothing added to the main play screen.
function gearBtn() {
  const menu = document.getElementById("optsMenu"); if (!menu || menu.querySelector(".fbGearBtn")) return;
  const cardEl = menu.querySelector(".optsCard") || menu;
  const b = document.createElement("button"); b.type = "button"; b.className = "fbGearBtn"; b.textContent = "💬 Quick Feedback";
  b.onclick = () => { menu.hidden = true; open(true); }; // manual open from gear: no cooldown stamp
  const done = cardEl.querySelector(".optsClose");
  if (done) cardEl.insertBefore(b, done); else cardEl.appendChild(b);
}
function init() {
  build();
  gearBtn();
  new MutationObserver(gearBtn).observe(document.body, { childList: true, subtree: true });
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init); else init();
