import { aoa, addFairgroundControl, mountBingoVolumePill } from "/js/aoaBingo.js?v=nmw1";
import { Drum, ballColour } from "/js/drum.js";
import { buildBoard, paintBoard } from "/js/board.js";
import * as A from "/js/audio.js?v=nmw1";
import * as CV from "/js/caller-voice.js?v=nmw1"; // OLL-355 British caller voice + crowd call-and-response (synth only)
import { winOverlay, toast, hintOnce, winnerBanner } from "/js/fx.js";
import { AVATARS, avatarById } from "/shared/avatars.js";
import { winnerCelebration } from "/js/aoaWalletUI.js?v=fh1";
import { STAGES, BANTER } from "/shared/bingo.js";
import { bindInviteButton } from "/js/inviteShare.js";
import { handleFalseCallBeat, mountFalseCallDials, loadFalseCallCfg } from "/js/false-call.js?v=nmw1";
import { getProfile } from "/js/aoaProfile.js";
import { celebrateWin, stopWinLights, mountWinLightsToggle } from "/js/winLights.js?v=dab8";
import { playTicketsCall } from "/js/caller-clips.js?v=nmw1";

const $ = id => document.getElementById(id);
const drum = new Drum($("drum"));
buildBoard($("board"));
let state = null, ws = null, code = new URLSearchParams(location.search).get("room") || sessionStorage.getItem("bingo90.room") || "";
let ballsSinceCaller = 0, base = location.origin;

async function resolveBase() {
  try {
    const info = await (await fetch("/api/info")).json();
    if (/^(localhost|127\.|\[::1\])/.test(location.hostname) && info.lan && info.lan.length) base = location.protocol + "//" + info.lan[0] + (location.port ? ":" + location.port : "");
  } catch {}
}
function joinUrl() { return base + "/ticket?room=" + code; }
function paintQR() {
  if (!code) return;
  $("code").textContent = code;
  $("qr").src = "/qr.svg?text=" + encodeURIComponent(joinUrl());
  $("url").textContent = joinUrl();
  // Same offline QR (local /qr.svg) on the start-menu opener card and the between-games card.
  for (const id of ["openerQr", "intervalQrImg", "cornerQrImg"]) { const el = $(id); if (el) el.src = $("qr").src; }
  for (const id of ["openerCode", "intervalCode"]) { const el = $(id); if (el) el.textContent = code; }
}
// Between-games / lobby interval: big "Scan to join next game" card once the game is over,
// shown after the Full House celebration has cleared; tucked away while balls are drawing.
let intervalTimer = null, lastStatus = null;
// Between-games "TICKETS!" shout on the TV, ~3.5s after Full House (26 Dec 2026, JS47). Respects caller/mute settings.
let tvTicketsTimer = null, tvTicketsStatus = null;
function updateTicketsShout(m) {
  const over = m.status === "over";
  if (!over) { clearTimeout(tvTicketsTimer); tvTicketsTimer = null; tvTicketsStatus = m.status; return; }
  if (tvTicketsStatus !== "over" && tvTicketsStatus !== null) {
    clearTimeout(tvTicketsTimer);
    tvTicketsTimer = setTimeout(() => { tvTicketsTimer = null; if (state && state.status === "over") playTicketsCall(); }, 3500);
  }
  tvTicketsStatus = m.status;
}
function updateIntervalQr(m) {
  const box = $("intervalQr"); if (!box) return;
  const over = m.status === "over";
  if (!over) { clearTimeout(intervalTimer); intervalTimer = null; box.hidden = true; lastStatus = m.status; return; }
  if (lastStatus !== "over") {
    clearTimeout(intervalTimer);
    const delay = lastStatus === null ? 0 : 7500; // let the winner overlay + banner finish first
    intervalTimer = setTimeout(() => { if (state && state.status === "over") box.hidden = false; }, delay);
  }
  lastStatus = m.status;
}
function connect() {
  ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws");
  ws.onopen = () => ws.send(JSON.stringify({ t: "host", room: code }));
  ws.onmessage = e => handle(JSON.parse(e.data));
  ws.onclose = () => setTimeout(connect, 1500);
}
const send = m => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));

function setCaller(id) {
  const a = avatarById(id);
  $("callerImg").src = a.img; $("callerName").textContent = a.name;
  document.querySelectorAll("#callerPick .avatar-pick").forEach(b => b.classList.toggle("sel", b.dataset.id === a.id));
}
function talk(text, slot) {
  CV.showLine($("bubble"), text);
  const c = $("caller"); c.classList.remove("talk"); void c.offsetWidth; c.classList.add("talk");
  CV.callOut(text, { slot });
}
// OLL-355: British caller rhyme (speech synthesis) + crowd call-and-response badge/voice/synth effect.
function talkBall(n, text) {
  CV.showCall($("bubble"), n, text);
  const c = $("caller"); c.classList.remove("talk"); void c.offsetWidth; c.classList.add("talk");
  CV.callBall(n);
}
function renderStages(stage, status) {
  const el = $("stages"); el.innerHTML = "";
  [1, 2, 3].forEach((s, i) => {
    if (i) { const a = document.createElement("span"); a.className = "arrow"; a.textContent = "→"; el.appendChild(a); }
    const d = document.createElement("span"); d.className = "stage" + (s < stage || status === "over" ? " done" : s === stage ? " now" : ""); d.textContent = STAGES[s]; el.appendChild(d);
  });
}
function renderPlayers(players) {
  const el = $("players"); el.innerHTML = "";
  if (!players.length) { el.textContent = "Waiting for players to scan in…"; return; }
  // OLL-347: with 18–30 in the hall, show the hall count + every real player + the House Players closest to winning.
  // Real human players pinned FIRST (26 Dec 2026, JS47): anyone who isn't a House Player / pub bot / bot leads the strip.
  const isBotP = p => !!(p.isHouse || p.isPub || p.isBot || p.bot);
  players = [...players.filter(p => !isBotP(p)), ...players.filter(p => isBotP(p))];
  const house = players.filter(p => isBotP(p));
  let shown = players;
  if (house.length) {
    const humans = players.filter(p => !isBotP(p));
    const near = house.filter(p => !p.waiting).sort((a, b) => (a.togo ?? 99) - (b.togo ?? 99)).slice(0, 6);
    const head = document.createElement("span"); head.className = "badge hallCount"; head.dataset.testid = "hall-count";
    head.textContent = "👥 " + players.length + " in hall · " + humans.length + " real player" + (humans.length === 1 ? "" : "s") + " + " + house.length + " House Players";
    el.appendChild(head);
    shown = [...humans, ...near];
  }
  if (!house.length) {
    const head = document.createElement("span"); head.className = "badge hallCount"; head.dataset.testid = "hall-count";
    head.textContent = "👥 " + players.length + " in hall";
    el.appendChild(head);
  }
  const chips = [];
  for (const p of shown) {
    const a = avatarById(p.avatar), b = document.createElement("span");
    b.className = "badge" + (p.online ? "" : " off"); b.dataset.kind = isBotP(p) ? "bot" : "human"; b.innerHTML = '<img alt="" src="' + (p.avatarSrc || a.img) + '"><span></span>';
    b.lastChild.textContent = p.name + " ×" + (p.count || 1) + (p.waiting ? " 😠 next game" : ""); if (p.waiting) b.classList.add("waitingNext"); b.title = (p.count || 1) + " ticket" + (p.count === 1 ? "" : "s"); el.appendChild(b);
    chips.push(b);
  }
  // 40-player tidy (24 Dec 2026, JS47): never let a name badge be clipped by the bottom bar — hide the overflow cleanly behind a "+N more" pill.
  fitPlayerChips(el, chips, players.length);
  lastPlayersForFit = players;
}
let lastPlayersForFit = null, fitQueued = false;
function fitPlayerChips(el, chips, total) {
  el.querySelectorAll(".morePill").forEach(x => x.remove());
  chips.forEach(c => { c.hidden = false; });
  const foot = document.querySelector("footer.controls");
  const limit = (foot ? foot.getBoundingClientRect().top : innerHeight) - 6;
  const box = el.getBoundingClientRect();
  if (!chips.length || box.bottom <= limit && chips.every(c => c.getBoundingClientRect().bottom <= limit)) return;
  const more = document.createElement("span"); more.className = "badge morePill"; more.dataset.testid = "players-more";
  el.appendChild(more);
  let visible = chips.length;
  const fits = () => el.getBoundingClientRect().bottom <= limit && [...el.children].every(c => c.hidden || c.getBoundingClientRect().bottom <= limit);
  // Hide bot badges from the end first, so real players are never tucked behind "+N more" while a bot is still showing.
  while (visible > 0 && !fits()) {
    let idx = -1;
    for (let i = visible - 1; i >= 0; i--) if (chips[i].dataset.kind !== "human") { idx = i; break; }
    if (idx < 0) idx = visible - 1;
    chips[idx].hidden = true; const [gone] = chips.splice(idx, 1); chips.push(gone); visible--;
    more.textContent = "+" + (total - visible) + " more";
  }
  if (visible === chips.length) more.remove();
}
window.addEventListener("resize", () => { if (fitQueued || !lastPlayersForFit) return; fitQueued = true; requestAnimationFrame(() => { fitQueued = false; renderPlayers(lastPlayersForFit); }); });
function renderOneToGo(m) {
  const el = $("oneToGo");
  const all = m.status === "playing" && m.called.length ? m.players.filter(p => p.togo === 1).map(p => p.name) : [];
  const names = all.length > 4 ? [...all.slice(0, 4), (all.length - 4) + " more"] : all;
  el.hidden = !names.length;
  el.textContent = names.length ? "🔥 " + names.join(" & ") + (all.length > 1 ? " are" : " is") + " 1 to go!" : "";
}
document.querySelectorAll("#maxPick .mx").forEach(b => b.onclick = () => send({ t: "maxtickets", max: +b.dataset.m }));
function showBall(n) {
  const b = $("bigball"); b.textContent = n ?? "–"; b.style.setProperty("--c", n ? ballColour(n) : "#ffd23f");
  b.classList.remove("pop"); void b.offsetWidth; b.classList.add("pop");
}
function handle(m) {
  if (window.__pubBots) window.__pubBots.onMessage(m);
  if (m.t === "state" && window.__aoaPaintPot) window.__aoaPaintPot(m);
  if (m.t === "hosted") { code = m.code; sessionStorage.setItem("bingo90.room", code); paintQR(); send({ t: "falsecallcfg", cfg: loadFalseCallCfg() }); }
  else if (m.t === "state") {
    if (window.__bingoTvHlPaint) setTimeout(window.__bingoTvHlPaint, 0);
    const first = !state;
    // Between rounds / New Game opens (gameId changes after a finished or running game): seaside calliope + 3 bell dings.
    if (state && m.gameId != null && state.gameId != null && m.gameId !== state.gameId) { stopWinLights(); A.betweenRoundsBell(); }
    state = m;
    { const active = m.status === "playing" || (m.status === "waiting" && (m.called || []).length > 0);
      const ph = active ? "play" : "interval";
      if (document.body.dataset.bingoPhase !== ph) { document.body.dataset.bingoPhase = ph; try { window.dispatchEvent(new CustomEvent("bingo90:phase", { detail: ph })); } catch {} } }
    updateIntervalQr(m);
    updateTicketsShout(m);
    renderStages(m.stage, m.status); renderPlayers(m.players); paintBoard($("board"), m.called); renderOneToGo(m);
    document.querySelectorAll("#maxPick .mx").forEach(b => b.classList.toggle("sel", +b.dataset.m === (m.maxTickets || 6)));
    $("count").textContent = m.called.length + " / 90 called";
    if (first) { showBall(m.current); drum.setCalled(m.called); }
    document.querySelectorAll(".spd").forEach(b => b.classList.toggle("sel", b.dataset.speed === m.speed));
    setCaller(m.caller);
    $("start").disabled = m.status !== "waiting";
    const rec = $("recent"); rec.innerHTML = "";
    m.called.slice(-6, -1).reverse().forEach(n => { const s = document.createElement("span"); s.textContent = n; s.style.setProperty("--c", ballColour(n)); rec.appendChild(s); });
    if (m.status === "waiting" && !m.called.length) { drum.setCalled([]); showBall(null); CV.stopCaller(); }
  }
  else if (m.t === "eyesdown") { A.gong(); window.BingoAoa?.startBell(); CV.showLine($("bubble"), m.line + " " + BANTER.line1); { const c = $("caller"); c.classList.remove("talk"); void c.offsetWidth; c.classList.add("talk"); } CV.callOpener(m.line + " " + BANTER.line1); drum.kick(); }
  else if (m.t === "ball") {
    drum.kick(); A.tick(); A.ballTumble(0.7); // hollow bingo balls rattle in the cage, chute-pop lands with the ball
    setTimeout(() => {
      drum.setCalled(state ? [...state.called] : [m.n]); showBall(m.n); A.chime();
      setTimeout(() => talkBall(m.n, m.call), 450);
      if ($("rotate").checked && ++ballsSinceCaller >= 10) { ballsSinceCaller = 0; const i = AVATARS.findIndex(a => a.id === (state && state.caller)); send({ t: "caller", caller: AVATARS[(i + 1) % AVATARS.length].id }); }
    }, 700);
  }
  else if (m.t === "falsecall") { handleFalseCallBeat(m, { eyesDownSound: true }); }
  else if (m.t === "checking" || m.t === "bogus") { /* legacy beats retired: false calls use the snappy falsecall flow (JS47) */ }
  else if (m.t === "freshstart") { toast("📲 " + m.name + " joined — fresh game, everyone gets new tickets!", 3200); }
  else if (m.t === "win") {
    window.BingoTurns?.winStage?.(m.stage); A.winSound(m.stage); window.BingoAoa?.win(m.stage); celebrateWin(m.stage, 7000); if (m.stage >= 3) { aoa.playCashDrawer(); aoa.playCoinTrough(12); } else aoa.playCoinClink(3);
    if (m.stage >= 2) aoa.playCoinCascade(m.stage >= 3); else aoa.playCoinClink(3);
    { const winText = m.line + " " + m.name + " wins " + m.stageName + "!" + (m.stage === 1 ? " " + BANTER.line2 : m.stage === 2 ? " " + BANTER.full : "");
      // OLL-355: spoken winner announcement + pub crowd cheer/clap burst (bigger on Full House).
      CV.showLine($("bubble"), winText); CV.callWin(winText, m.stage); }
    winnerCelebration(m, { ms: 6500, avatarFallback: id => avatarById(id).img });
  }
}

// controls
$("start").onclick = () => { A.unlock(); CV.armCallerForStart(BANTER.eyesDown + " " + BANTER.line1); aoa.playTokenDrop(); send({ t: "start" }); };
$("next").onclick = () => { A.unlock(); CV.unlockCaller(); send({ t: "next" }); };
document.querySelectorAll(".spd").forEach(b => b.onclick = () => send({ t: "speed", speed: b.dataset.speed }));
$("newgame").onclick = () => { if (confirm("Start a brand new game? Everyone gets fresh tickets.")) send({ t: "newgame" }); };
$("caller").onclick = () => { const i = AVATARS.findIndex(a => a.id === (state && state.caller)); send({ t: "caller", caller: AVATARS[(i + 1) % AVATARS.length].id }); };
$("settingsBtn").onclick = () => $("drawer").classList.add("open");
$("closeDrawer").onclick = () => $("drawer").classList.remove("open");
document.querySelectorAll("[data-vol]").forEach(inp => { inp.value = Math.round(A.settings[inp.dataset.vol] * 100); inp.oninput = () => { A.settings[inp.dataset.vol] = inp.value / 100; A.saveSettings(); }; });
$("musicToggle").onclick = () => { if (A.musicPlaying()) A.stopMusic(); else A.startMusic(); $("musicToggle").textContent = "Music: " + (A.musicPlaying() ? "on" : "off"); };
const pick = $("callerPick");
for (const a of AVATARS) { const b = document.createElement("button"); b.className = "avatar-pick"; b.dataset.id = a.id; b.innerHTML = '<img alt="" src="' + a.img + '"><span>' + a.name + "</span>"; b.onclick = () => send({ t: "caller", caller: a.id }); pick.appendChild(b); }
A.loadVoiceSlots().then(s => { $("slots").value = JSON.stringify(s, null, 1); });
$("saveSlots").onclick = () => { try { A.setVoiceSlots(JSON.parse($("slots").value || "{}")); toast("Voice slots saved ✔"); } catch { toast("That isn't valid JSON — check the commas and quotes"); } };
$("openHall").onclick = () => { A.unlock(); CV.unlockCaller(); A.startMusic(); $("musicToggle").textContent = "Music: " + (A.musicPlaying() ? "on" : "off"); $("opener").remove(); talk("Welcome to the seaside bingo hall! Scan the QR code to grab your ticket.", "welcome"); hintOnce("tvcaller", "Tip: tap the caller to swap who's calling"); };
window.__bingoTV = { get state() { return state; }, get code() { return code; }, joinUrl };
// Owner dials for the false-call moment, inside Host Settings behind the Owner PIN (persisted locally, synced to the room).
const fcDials = mountFalseCallDials($("drawer"), { sendCfg: cfg => send({ t: "falsecallcfg", cfg }), isOwner: () => { try { return !!getProfile().owner; } catch { return false; } }, getServerCfg: () => state && state.falseCall });
resolveBase().then(() => { paintQR(); connect(); });

// One-tap Invite Friend: shares the phone ticket join link for this hall.
bindInviteButton($("inviteFriend"), "Seaside 90-Ball Bingo", () => (code ? location.origin + "/ticket?room=" + code : ""));

addFairgroundControl(document.querySelector(".aoaFairSlot"));
mountBingoVolumePill($("bingoVolSlot"), { showMusic: true });
mountWinLightsToggle($("drawer"), { before: $("drawer").querySelector("h3") });
CV.mountCallerToggle($("bingoVolSlot").parentElement); // OLL-355 caller voice ON/OFF pill in the TV top bar

// OLL-334: 1-tap 📱 QR — pops the same clean centred join card open/closed at any time (e.g. a late mate walks in).
(() => {
  const btn = $("tvQrBtn"), box = $("intervalQr");
  if (!btn || !box) return;
  let forced = false;
  const sync = () => { btn.classList.toggle("on", forced || !box.hidden || !!$("opener")); btn.setAttribute("aria-pressed", String(forced || !box.hidden)); };
  btn.onclick = () => {
    if ($("opener")) return; // start menu already shows its own single QR
    window.scrollTo(0, 0); // OLL-334: portrait hall may be scrolled; keep the header + QR in view
    forced = box.hidden ? true : false;
    box.hidden = !forced;
    if (forced) { const k = $("intervalKicker"); if (k) k.textContent = "SCAN WITH PHONE TO PLAY"; }
    sync();
  };
  new MutationObserver(sync).observe(box, { attributes: true, attributeFilter: ["hidden"] });
  sync();
})();

// OLL-334: once the caller is drawing (Eyes Down), the tall portrait hall scrolls down and cuts the top off the
// side join QR. Tuck the side QR away while playing (late joiners use the header 📱 QR button) and keep the top in view.
(() => {
  const join = document.querySelector(".join"); if (!join) return;
  const narrow = () => matchMedia("(max-width: 820px), (orientation: portrait)").matches;
  let wasPlaying = false;
  setInterval(() => {
    const playing = !!state && (state.status === "playing" || state.status === "running" || state.status === "drawing");
    const popOpen = $("intervalQr") && !$("intervalQr").hidden;
    // 26 Dec 2026 (JS47): big QR until Eyes Down; while balls are drawing the big side QR shrinks into the corner badge
    // (landscape TV and portrait phone alike). Back to big when the game ends / returns to the lobby.
    join.classList.toggle("qrTucked", playing || popOpen); // never two QRs at once
    const cq = $("cornerQr");
    if (cq) cq.hidden = !(playing && !popOpen && !$("opener"));
    if (playing && !wasPlaying && narrow()) window.scrollTo(0, 0);
    wasPlaying = playing;
  }, 400);
})();

// ---- Live pot + prizes (Acid Wallet fun chips) and House Player count dial (25 Dec 2026, JS47) ----
{
  const fmt = n => Math.round(Number(n) || 0).toLocaleString("en-GB");
  const pot = document.createElement("div"); pot.id = "potBoard"; pot.dataset.testid = "pot-board";
  pot.style.cssText = "margin:6px auto 2px;padding:6px 10px;border-radius:14px;background:linear-gradient(160deg,#1b1240,#0d1f3d);border:3px solid #ffd23f;color:#fff;text-align:center;font:800 14px/1.25 system-ui,sans-serif;max-width:100%;box-sizing:border-box";
  const join = document.querySelector(".join"); join.insertBefore(pot, join.querySelector(".players"));
  const qrImg = document.querySelector(".qrCard img"); if (qrImg) qrImg.style.maxHeight = "24vmin";
  // House Player avatar strip: the hall list can be squeezed out under the QR + pot, so show the bots here.
  const botStrip = m => {
    // Real human players pinned FIRST on the visible hall strip (26 Dec 2026, JS47), then House Players / pub bots.
    const isBotP = p => !!(p.isHouse || p.isPub || p.isBot || p.bot);
    const all = m.players || [];
    const humans = all.filter(p => !isBotP(p)), hs = all.filter(p => isBotP(p));
    if (!all.length) return "";
    const shown = [...humans, ...hs].slice(0, Math.max(12, humans.length));
    return '<div data-testid="house-bot-strip" style="display:flex;flex-wrap:wrap;gap:4px;justify-content:center;margin-top:5px">' +
      shown.map(p => '<span data-kind="' + (isBotP(p) ? "bot" : "human") + '" title="' + String(p.name).replace(/"/g, "") + '" style="display:inline-flex;flex-direction:column;align-items:center;width:44px"><img alt="" src="' + (p.avatarSrc || (isBotP(p) ? "/avatars/house/" + p.avatar + ".svg" : avatarById(p.avatar).img)) + '" style="width:34px;height:34px;border-radius:50%;background:#fff;border:2px solid #ffd23f"><span style="font-size:9px;max-width:44px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + String(p.name).replace(/</g, "") + "</span></span>").join("") +
      (all.length > shown.length ? '<span data-testid="house-bot-more" style="align-self:center;font-size:12px;color:#ffd23f">+' + (all.length - shown.length) + "</span>" : "") + "</div>";
  };
  const paintPot = m => {
    if (m.pot == null) return;
    const pr = m.prizes || {};
    pot.innerHTML = '<div style="font-size:clamp(16px,2.2vw,24px);color:#ffd23f">🏆 POT 🪙 ' + fmt(m.pot) + ' fun chips' + (m.locked ? "" : ' <small style="opacity:.75">(so far)</small>') + '</div>' +
      '<div style="display:flex;gap:8px;justify-content:center;flex-wrap:wrap;font-size:clamp(12px,1.4vw,16px)"><span>1 Line ' + fmt(pr.line1) + '</span><span>· 2 Lines ' + fmt(pr.line2) + '</span><span>· Full House ' + fmt(pr.fullHouse) + '</span></div>' +
      '<div style="font-size:11px;opacity:.75">🎟 250 fun tokens a ticket · fun tokens only</div>' + botStrip(m);
  };
  // House Player count dial in Host Settings (lobby controls)
  const drawer = document.getElementById("drawer");
  const box = document.createElement("div"); box.id = "houseDial";
  box.innerHTML = '<h3>House Players</h3><div class="maxPick" id="housePick"></div><p class="small" id="houseNote">Auto = classic 18–30 hall. Pick a fixed number (0–36) so a solo player or small table gets a lively full-pot game. Changes apply between games.</p>';
  const anchor = drawer.querySelector("#maxPick").parentNode === drawer ? drawer.querySelector("#maxNote") : drawer.querySelector("#maxNote");
  anchor.after(box);
  const pick = box.querySelector("#housePick");
  for (const v of ["auto", 0, 6, 12, 18, 24, 30, 36]) {
    const b = document.createElement("button"); b.className = "btn mx hp"; b.dataset.h = v; b.textContent = v === "auto" ? "Auto" : v;
    b.onclick = () => send({ t: "housebots", count: v === "auto" ? null : v });
    pick.appendChild(b);
  }
  window.__aoaPaintPot = m => { paintPot(m); pick.querySelectorAll(".hp").forEach(b => b.classList.toggle("sel", m.houseBots == null ? b.dataset.h === "auto" : +b.dataset.h === m.houseBots)); };
}

// ---- 1-tap Pub Hall House Bots on the TV (26 Dec 2026, JS47) ----
import("/js/pubBots.js?v=pub1").then(({ mountPubBots }) => {
  const ui = mountPubBots({ where: "tv", send, controlsHost: document.getElementById("drawer"), stripHost: document.querySelector(".booth"),
    ownerHost: document.getElementById("drawer"), isOwner: () => { try { return !!getProfile().owner; } catch { return false; } } });
  window.__pubBots = ui;
  if (state) ui.onMessage(state);
});
// TV: keep the pub strip inside the caller booth, just above the controls, and re-fit the hall badges.
{
  const fit = () => { const strip = document.getElementById("pubStrip"), recent = document.getElementById("recent");
    if (strip && recent && strip.previousElementSibling !== recent) recent.after(strip);
    window.dispatchEvent(new Event("resize")); };
  setTimeout(fit, 300); setTimeout(fit, 1500);
}

// Corner QR badge: tap it to pop the full-size join card for latecomers (same as the header 📱 QR button).
{ const cq = $("cornerQr"); if (cq) cq.onclick = () => { const btn = $("tvQrBtn"); if (btn) btn.click(); }; }
// Portrait host bar height -> corner badge sits just above the sticky ▶ Eyes Down! bar.
{
  const f = document.querySelector("footer.controls");
  const sync = () => { if (f) document.documentElement.style.setProperty("--tvBarH", Math.ceil(f.getBoundingClientRect().height) + "px"); };
  if (f && window.ResizeObserver) new ResizeObserver(sync).observe(f);
  sync(); window.addEventListener("resize", sync);
}

// ---------- TV Host Settings: owner Highlight delay slider (PIN 4444), same room setting as the phone ticket options (JS47) ----------
(function mountTvHighlightDelay() {
  const box = $("tvHlDelay"); if (!box) return;
  let unlocked = false;
  try { unlocked = sessionStorage.getItem("bingo90.highlightDelayOwner") === "1"; } catch {}
  const fmt = (ms) => { const t = (ms / 1000).toFixed(1); return (t.endsWith(".0") ? t.slice(0, -2) : t) + "s" + (ms === 5000 ? " (default)" : ""); };
  const paint = () => {
    $("tvHlPinBtn").hidden = unlocked;
    $("tvHlDial").hidden = !unlocked;
    if (unlocked) { $("tvHlPinRow").hidden = true; $("tvHlPinRow").style.display = "none"; }
    const ms = state && Number.isFinite(state.highlightDelayMs) ? state.highlightDelayMs : 5000;
    if (document.activeElement !== $("tvHlRange")) $("tvHlRange").value = String(ms / 1000);
    $("tvHlOut").textContent = fmt(ms);
  };
  $("tvHlPinBtn").onclick = () => { $("tvHlPinRow").hidden = false; $("tvHlPinRow").style.display = "flex"; $("tvHlPin").focus(); };
  const unlock = () => {
    if (String($("tvHlPin").value || "").trim() !== "4444") { $("tvHlPinErr").textContent = "Wrong PIN"; return; }
    unlocked = true; try { sessionStorage.setItem("bingo90.highlightDelayOwner", "1"); } catch {}
    $("tvHlPinErr").textContent = ""; $("tvHlPin").value = ""; paint();
  };
  $("tvHlPinGo").onclick = unlock;
  $("tvHlPin").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); unlock(); } };
  const push = () => {
    if (!unlocked) return;
    const ms = Math.max(0, Math.min(10000, Math.round(parseFloat($("tvHlRange").value) * 1000 / 500) * 500));
    $("tvHlOut").textContent = fmt(ms);
    send({ t: "highlightDelay", ms, pin: "4444" });
  };
  $("tvHlRange").oninput = push;
  $("tvHlRange").onchange = push;
  window.__bingoTvHlPaint = paint;
  paint();
})();


// ---- 1-tap ⛶ Fullscreen toggle (TV top bar), same as Neon Pub Quiz TV. Hidden when the browser can't do fullscreen. Credit: JS47 ----
(function aoaTvFullscreen() {
  const btn = document.getElementById("fsBtn");
  if (!btn || btn.__aoaFsWired) return;
  btn.__aoaFsWired = true;
  const el = document.documentElement;
  const supported = !!(el.requestFullscreen || el.webkitRequestFullscreen);
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  if (!supported) { btn.hidden = true; return; }
  btn.hidden = false;
  btn.classList.remove("hidden");
  const paint = () => {
    const on = !!fsEl();
    btn.textContent = on ? "🗗 Exit fullscreen" : "⛶ Fullscreen";
    btn.setAttribute("aria-label", on ? "Exit fullscreen" : "Fullscreen");
    btn.title = on ? "Exit fullscreen" : "Fullscreen";
    btn.setAttribute("aria-pressed", String(on));
    btn.classList.toggle("on", on);
  };
  btn.addEventListener("click", () => {
    try {
      if (fsEl()) { const ex = document.exitFullscreen || document.webkitExitFullscreen; if (ex) Promise.resolve(ex.call(document)).catch(() => {}); }
      else { const rq = el.requestFullscreen || el.webkitRequestFullscreen; if (rq) Promise.resolve(rq.call(el)).catch(() => {});
      }
    } catch { /* ignore */ }
  });
  document.addEventListener("fullscreenchange", paint);
  document.addEventListener("webkitfullscreenchange", paint);
  paint();
})();
