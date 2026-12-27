// Arcades on Acid — Acid Wallet profile UI for Seaside Bingo phones (join card, wallet chip, "Switch player", winner celebration). Credit: JS47.
// Fun chips only · zero cash-out · no real-world value.
import {
  getProfile, saveProfile, unlockOwner, ownerBits, isReservedOwnerName, RESERVED_NAME_MSG, CAST, castSrc,
  selfieToSprite, fmtChips, addChips,
} from "/js/aoaProfile.js";

const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const CSS = `
.aoaWalletCard{margin:10px auto;max-width:420px;padding:12px;border-radius:18px;background:linear-gradient(160deg,#1b1240,#0d1f3d);border:3px solid #ffd23f;color:#fff;box-shadow:0 0 18px #ff4f9a66;text-align:center}
.aoaWalletCard .wcHead{font-weight:900;letter-spacing:.08em;color:#ffd23f;font-size:14px}
.aoaWalletCard .wcRow{display:flex;align-items:center;justify-content:center;gap:12px;margin:8px 0}
.aoaWalletCard .wcAv{width:72px;height:72px;border-radius:16px;object-fit:cover;border:3px solid #fff;background:#fff;image-rendering:pixelated}
.aoaWalletCard .wcName{font-size:24px;font-weight:900;line-height:1.1}
.aoaWalletCard .wcChips{font-size:16px;font-weight:800;color:#7cf06b}
.aoaWalletCard .wcNote{font-size:13px;opacity:.85}
.aoaWalletCard label{display:block;text-align:left;font-weight:800;margin:8px 0 4px}
.aoaWalletCard input[type=text],.aoaWalletCard input[type=password]{width:100%;box-sizing:border-box;font-size:20px;padding:10px;border-radius:12px;border:3px solid #18c3b8;min-height:48px}
.aoaWalletCard .wcCast{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin:6px 0}
.aoaWalletCard .wcCast button{padding:3px;border-radius:12px;border:3px solid transparent;background:#ffffff14;color:#fff;font-size:11px;font-weight:700;min-height:64px}
.aoaWalletCard .wcCast button.sel{border-color:#ffd23f;background:#ffd23f33}
.aoaWalletCard .wcCast img{width:44px;height:44px;object-fit:contain;display:block;margin:0 auto}
.aoaWalletCard .wcBtns{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin-top:8px}
.aoaWalletCard .wcBtns .btn,.aoaWalletCard .wcBtns label.btn{font-size:15px;padding:.5em .8em;min-height:44px;cursor:pointer}
.aoaWalletCard .wcErr{color:#ffb3c7;font-weight:800;margin-top:6px;min-height:1.2em}
.aoaWalletCard .wcOwnerRow{display:flex;gap:6px;margin-top:6px}
.aoaWalletCard .wcLink{background:none;border:none;color:#9fe8ff;text-decoration:underline;font-size:14px;cursor:pointer;padding:6px}
.aoaChip{display:inline-flex;align-items:center;gap:4px;font:800 12px/1.2 system-ui,sans-serif;padding:3px 7px;border-radius:999px;background:#12351f;color:#9dffb0;border:1px solid #2aa34c;white-space:nowrap;flex:0 0 auto}
.aoaSwitch{background:none;border:none;color:#ffe08a;text-decoration:underline;font:700 12px system-ui,sans-serif;padding:2px 4px;cursor:pointer;flex:0 0 auto}
body.tv .aoaSwitch{color:#9fe8ff}
.win-card .win-avatar{width:min(26vmin,150px);height:min(26vmin,150px);object-fit:contain;image-rendering:pixelated;border-radius:18px;background:#fff;border:4px solid #fff}
.win-card .win-prize{font-weight:900;font-size:clamp(22px,5.5vmin,44px);margin-top:6px;color:#7a1f00}
.win-card .win-who{display:flex;gap:14px;justify-content:center;flex-wrap:wrap;margin:6px 0}
.win-card .win-who .ww{display:flex;flex-direction:column;align-items:center;gap:4px;font-weight:900;font-size:clamp(18px,4vmin,32px)}
.win-card .win-tag{display:inline-block;font-size:.55em;padding:1px 8px;border-radius:999px;background:#1b1240;color:#ffd23f;vertical-align:middle}
.win-card .win-fun{font-size:clamp(12px,2.4vmin,16px);opacity:.8;margin-top:4px}
.winner-banner .wb-row{display:flex;align-items:center;justify-content:center;gap:10px}
.winner-banner .wb-av{width:clamp(40px,9vw,84px);height:clamp(40px,9vw,84px);object-fit:contain;border-radius:12px;background:#fff;image-rendering:pixelated}
.winner-banner .wb-prize{font-weight:900;font-size:clamp(16px,4.4vw,30px)}
`;
function injectCSS() { if (document.getElementById("aoaWalletCSS")) return; const s = document.createElement("style"); s.id = "aoaWalletCSS"; s.textContent = CSS; document.head.appendChild(s); }

export function avatarSrcFor(p) {
  if (!p) return castSrc("perp_boy");
  if (p.avatarSrc) return p.avatarSrc;
  if (p.selfie) return p.selfie;
  const a = String(p.avatar || "");
  if (a.startsWith("data:image/")) return a;
  if (/^[a-z0-9_]+$/.test(a)) return "/avatars/house/" + a + ".svg";
  return castSrc("perp_boy");
}

/**
 * Join-screen wallet card.
 * opts: { host: element to insert before, onSaved(profile), compact }
 * Returns { refresh, openEditor, profile }
 */
export function mountJoinWallet(opts) {
  injectCSS();
  const card = document.createElement("div");
  card.className = "aoaWalletCard"; card.id = "aoaWalletCard"; card.dataset.testid = "acid-wallet-card";
  opts.host.parentNode.insertBefore(card, opts.host);
  let editing = false;
  let draft = null;

  function castGrid(sel, selfie) {
    let h = '<div class="wcCast" role="group" aria-label="Pick your sprite">';
    if (selfie) h += '<button type="button" data-s="selfie" class="' + (sel === "selfie" ? "sel" : "") + '"><img alt="" src="' + selfie + '"><span>My selfie</span></button>';
    for (const c of CAST) h += '<button type="button" data-s="' + c.id + '" class="' + (sel === c.id ? "sel" : "") + '"><img alt="" src="' + castSrc(c.id) + '"><span>' + esc(c.name) + "</span></button>";
    return h + "</div>";
  }

  function renderSaved(p) {
    card.innerHTML = '<div class="wcHead">👛 SAVED ON THIS PHONE</div>' +
      '<div class="wcRow"><img class="wcAv" alt="" src="' + esc(p.avatarSrc) + '"><div style="text-align:left"><div class="wcName" data-testid="wallet-name">' + esc(p.name) + (p.owner ? ' <span style="font-size:13px;color:#ffd23f">👑 owner</span>' : "") + '</div>' +
      '<div class="wcChips" data-testid="wallet-chips">🪙 ' + fmtChips(p.chips) + ' Acid Chips</div><div class="wcNote">Welcome back! Your profile is picked up automatically.</div></div></div>' +
      '<button type="button" class="wcLink" id="wcSwitch" data-testid="switch-player">Switch player / edit</button>' +
      '<div class="wcErr" id="wcErr"></div>';
    card.querySelector("#wcSwitch").onclick = () => { editing = true; render(); };
  }

  function renderEditor(p) {
    draft = draft || { name: p.name || "", sprite: p.selfie ? "selfie" : p.sprite, selfie: p.selfie || null };
    card.innerHTML = '<div class="wcHead">👛 ' + (p.hasProfile ? "SWITCH PLAYER" : "PICK YOUR NAME") + '</div>' +
      '<label for="wcName">Player name</label><input type="text" id="wcName" maxlength="16" autocomplete="off" placeholder="Your nickname" value="' + esc(draft.name) + '">' +
      '<label>Your sprite <small style="font-weight:400">(optional selfie)</small></label>' + castGrid(draft.sprite, draft.selfie) +
      '<div class="wcBtns"><label class="btn teal">🤳 Selfie → sprite<input type="file" id="wcSelfie" accept="image/*" capture="user" hidden></label>' +
      '<button type="button" class="btn sun" id="wcSave" data-testid="wallet-save">' + (p.hasProfile ? "SAVE PLAYER" : "SAVE & PLAY ▶") + '</button></div>' +
      '<div class="wcErr" id="wcErr" role="alert"></div>' +
      '<button type="button" class="wcLink" id="wcOwner">Owner? Unlock with PIN</button>' +
      '<div class="wcOwnerRow" id="wcOwnerRow" hidden><input type="password" id="wcPin" inputmode="numeric" maxlength="12" placeholder="Owner PIN"><button type="button" class="btn" id="wcPinGo">Unlock</button></div>' +
      '<div class="wcNote">Fun chips only · zero cash-out · no real-world value. Photos stay on this phone; only the pixel sprite is shared.</div>';
    const err = card.querySelector("#wcErr");
    card.querySelector("#wcName").oninput = e => { draft.name = e.target.value; };
    card.querySelectorAll(".wcCast button").forEach(b => b.onclick = () => { draft.sprite = b.dataset.s; card.querySelectorAll(".wcCast button").forEach(x => x.classList.toggle("sel", x === b)); });
    card.querySelector("#wcSelfie").onchange = async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      try { draft.selfie = await selfieToSprite(f); draft.sprite = "selfie"; renderEditor(getProfile()); }
      catch { err.textContent = "Sorry, couldn't read that picture — try another."; }
    };
    card.querySelector("#wcOwner").onclick = () => { const r = card.querySelector("#wcOwnerRow"); r.hidden = !r.hidden; if (!r.hidden) card.querySelector("#wcPin").focus(); };
    card.querySelector("#wcPinGo").onclick = () => {
      const res = unlockOwner(card.querySelector("#wcPin").value);
      if (!res.ok) { err.textContent = res.msg; return; }
      draft.name = res.profile.name || "Gav"; renderEditor(getProfile()); card.querySelector("#wcErr").textContent = "Owner phone unlocked ✓";
    };
    card.querySelector("#wcSave").onclick = () => {
      const nm = String(draft.name || "").trim();
      const useSelfie = draft.sprite === "selfie" && !!draft.selfie;
      const res = saveProfile({ name: nm, sprite: useSelfie ? undefined : draft.sprite, selfie: draft.selfie || undefined, useSelfie });
      if (!res.ok) { err.textContent = res.msg; card.querySelector("#wcName").focus(); return; }
      editing = false; draft = null; render();
      opts.onSaved && opts.onSaved(getProfile());
    };
  }

  function render() {
    const p = getProfile();
    if (p.hasProfile && !editing) renderSaved(p); else renderEditor(p);
    // keep the plain name box in sync but out of the way
    if (opts.nameInput) opts.nameInput.value = p.name || opts.nameInput.value;
  }
  render();
  return {
    refresh: render,
    openEditor() { editing = true; render(); card.scrollIntoView({ block: "center" }); },
    showError(msg) { const e = card.querySelector("#wcErr"); if (e) e.textContent = msg; },
    get editing() { return editing; },
  };
}

/** Small chip balance + Switch player link in the phone game bar. */
export function mountGameWallet(bar, onSwitch) {
  injectCSS();
  if (!bar || document.getElementById("aoaChipBal")) return;
  const chip = document.createElement("span"); chip.className = "aoaChip"; chip.id = "aoaChipBal"; chip.dataset.testid = "wallet-chip-balance";
  const sw = document.createElement("button"); sw.type = "button"; sw.className = "aoaSwitch"; sw.id = "aoaSwitchPlayer"; sw.dataset.testid = "switch-player-game"; sw.textContent = "Switch player";
  sw.onclick = () => onSwitch && onSwitch();
  const me = bar.querySelector("#me");
  if (me && me.nextSibling) { bar.insertBefore(chip, me.nextSibling); bar.insertBefore(sw, chip.nextSibling); }
  else { bar.appendChild(chip); bar.appendChild(sw); }
  paintGameWallet();
}
export function paintGameWallet() {
  const chip = document.getElementById("aoaChipBal"); if (!chip) return;
  const p = getProfile();
  chip.textContent = "🪙 " + fmtChips(p.chips);
  chip.title = fmtChips(p.chips) + " Acid Chips · fun chips only";
}

/** Credit a bingo prize to this phone's Acid Wallet once per game+stage. */
export function creditWinOnce(gameId, stage, amount, label) {
  const k = "bingo90.credited." + gameId + "." + stage;
  try { if (localStorage.getItem(k)) return false; localStorage.setItem(k, "1"); } catch {}
  addChips(amount, label || "Bingo win");
  paintGameWallet();
  return true;
}

/** Crisp celebration overlay: avatar(s), name(s), prize, House Player tag. */
export function winnerCelebration(m, { mine = false, ms = 6000, avatarFallback } = {}) {
  injectCSS();
  document.querySelectorAll(".win-overlay.aoaWin").forEach(e => e.remove());
  const winners = Array.isArray(m.winners) && m.winners.length ? m.winners : [{ pid: m.pid, name: m.name, avatar: m.avatar, avatarSrc: m.avatarSrc, prize: m.prize, isHouse: m.isHouse }];
  const stageName = m.stageName || "";
  const el = document.createElement("div"); el.className = "win-overlay aoaWin"; el.dataset.testid = "winner-celebration";
  const title = m.stage === 3 ? "FULL HOUSE!" : "BINGO! " + stageName;
  const who = winners.map(w => {
    const src = w.avatarSrc || w.selfie || (avatarFallback ? avatarFallback(w.avatar) : avatarSrcFor(w));
    return '<div class="ww"><img class="win-avatar" alt="" src="' + esc(src) + '"><div>' + esc(w.name) + (w.isHouse ? ' <span class="win-tag">House Player</span>' : "") + "</div>" +
      (winners.length > 1 && w.prize != null ? '<div style="font-size:.7em">🪙 ' + fmtChips(w.prize) + "</div>" : "") + "</div>";
  }).join("");
  const prize = m.prizeTotal != null ? m.prizeTotal : m.prize;
  el.innerHTML = '<div class="win-card"><div class="win-title"></div><div class="win-who">' + who + '</div><div class="win-sub"></div>' +
    (prize != null ? '<div class="win-prize" data-testid="winner-prize">🪙 ' + fmtChips(prize) + " fun chips" + (winners.length > 1 ? " · shared" : "") + "</div>" : "") +
    '<div class="win-fun">Fun chips only · no real-world value</div></div>';
  el.querySelector(".win-title").textContent = (mine ? "YOU WIN! " : "") + title + (winners.length > 1 ? " · " + winners.length + " WINNERS!" : "");
  el.querySelector(".win-sub").textContent = (mine ? "Well done " : "") + winners.map(w => w.name).join(" & ") + (mine ? "!" : " wins " + stageName + "!") + " 🎉";
  el.addEventListener("click", () => el.remove());
  document.body.appendChild(el);
  if (m.stage === 3) { try { const h = window.BingoTurns && window.BingoTurns.holdMs ? window.BingoTurns.holdMs() : 0; if (h > ms) ms = h; } catch {} } // Full House: card stays for the big celebration
  setTimeout(() => el.remove(), ms);
  // Single winner card only (25 Dec 2026, JS47): the old top pink/yellow banner is never shown alongside it.
  const b = document.getElementById("winnerBanner");
  if (b) { clearTimeout(b._t); b.hidden = true; b.classList.remove("flash"); }
  return el;
}

export { getProfile, saveProfile, ownerBits, isReservedOwnerName, RESERVED_NAME_MSG };
