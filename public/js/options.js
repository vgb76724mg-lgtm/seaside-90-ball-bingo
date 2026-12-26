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
  menu.innerHTML = '<div class="optsCard"><h2>⚙️ Ticket options</h2>' + LABELS.map(([k, label, hint]) =>
    '<button type="button" class="optRow" data-opt="' + k + '" role="switch"><span><b>' + label + '</b><small>' + hint + '</small></span><span class="sw"></span></button>').join("") +
    '<div class="aoaFairRow" id="aoaFairRow" style="display:flex;justify-content:center;margin:8px 0"></div>' +
    '<a class="optsHubLink optsContactLink" id="optsContactLink" data-testid="menu-save-contact" href="/arcades-on-acid.vcf" download="Arcades-on-Acid.vcf" style="display:flex;align-items:center;justify-content:center;min-height:46px;border-radius:14px;border:2px solid #ffd54f;background:#ffffff14;color:#fff;font-weight:900;font-size:17px;text-decoration:none;margin:2px 0">📇 Save Arcades on Acid to Contacts</a>' +
    '<button type="button" class="btn sun optsClose">Done ✔</button></div>';
  document.body.appendChild(menu);
  const paint = () => menu.querySelectorAll(".optRow").forEach(r => { const on = !!opts[r.dataset.opt]; r.classList.toggle("on", on); r.setAttribute("aria-checked", on); r.querySelector(".sw").textContent = on ? "ON" : "OFF"; });
  menu.querySelectorAll(".optRow").forEach(r => r.onclick = () => { opts[r.dataset.opt] = !opts[r.dataset.opt]; saveOpts(key, opts); paint(); onChange(opts); });
  const close = () => { menu.hidden = true; };
  menu.querySelector(".optsClose").onclick = close;
  menu.onclick = e => { if (e.target === menu) close(); };
  btn.onclick = () => { menu.hidden = !menu.hidden; paint(); };
  paint(); onChange(opts);
  return { opts, menu };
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
