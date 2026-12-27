import { aoa, addFairgroundControl, mountBingoVolumePill } from "/js/aoaBingo.js?v=nmw1";
import { TicketView } from "/js/ticket-view.js?v=fit7";
import { ballColour } from "/js/drum.js";
import * as A from "/js/audio.js?v=nmw1";
import { winOverlay, toast, hintOnce, winnerBanner } from "/js/fx.js";
import { AVATARS, avatarById } from "/shared/avatars.js";
import { paintAutoLook } from "/js/autoDabLook.js";
import { STAGES, BANTER } from "/shared/bingo.js";
import { handleFalseCallBeat, quietFalseCallToast } from "/js/false-call.js?v=nmw1";
import { setupOptionsMenu, paintCounts } from "/js/options.js?v=fit5";
import { celebrateWin, stopWinLights, mountWinLightsToggle } from "/js/winLights.js?v=dab8";
import { bindInviteButton } from "/js/inviteShare.js?v=sh2";
import { playTicketsCall } from "/js/caller-clips.js?v=nmw1";
import { mountTicketsPopup, TICKETS_DELAY_MS, ticketsDelayMs } from "/js/ticketsPopup.js?v=tk4";
import { bingoKnock } from "./bingoHaptics.js?v=hap1";
import { saveProfile } from "/js/aoaProfile.js";
import { mountJoinWallet, mountGameWallet, paintGameWallet, winnerCelebration, creditWinOnce, getProfile, ownerBits, isReservedOwnerName, RESERVED_NAME_MSG } from "/js/aoaWalletUI.js?v=fh1";

const $ = id => document.getElementById(id);
const qs = new URLSearchParams(location.search);
let room = (qs.get("room") || "").toUpperCase();
// One-time upgrade (24 Dec 2026): returning phones that saved the old 1-ticket default move to 2 tickets once.
// The flag is set straight away, so whatever the player picks afterwards is saved and kept as before.
const DEFAULT2_FLAG = "bingo_default2_v1";
let default2Pending = false;
try {
  if (!localStorage.getItem(DEFAULT2_FLAG)) {
    for (const k of ["bingo90.solo", "bingo90.me"]) {
      const o = JSON.parse(localStorage.getItem(k) || "null");
      if (o && typeof o === "object" && o.count === 1) { o.count = 2; localStorage.setItem(k, JSON.stringify(o)); }
    }
    localStorage.setItem(DEFAULT2_FLAG, "pending"); // stays "pending" until the live seat itself shows 2 tickets
    default2Pending = true; // a live seat kept from before may still hold 1 ticket on the server
  } else if (localStorage.getItem(DEFAULT2_FLAG) === "pending") default2Pending = true;
} catch {}
const store = JSON.parse(localStorage.getItem("bingo90.me") || "{}");
let me = { name: store.name || "", avatar: store.avatar || AVATARS[Math.floor(Math.random() * AVATARS.length)].id, count: store.count || 2, auto: store.auto ?? false };
let pid = room ? localStorage.getItem("bingo90.pid." + room) : null;
let ws = null, state = null, joined = false, gameId = null;
A.settings.voice = 0; // the TV does the talking; phones do dabs + fanfare
let opts = null, maxTickets = 6;

const tv = new TicketView($("tickets"), { onDab: () => { A.unlock(); A.dab(); aoa.playBrightClink(); } });
tv.onUndab = () => A.erase();
function saveMe() { localStorage.setItem("bingo90.me", JSON.stringify(me)); }

// ---- join screen
if (!room) $("codeBox").hidden = false;
$("nameIn").value = me.name;
function selNames() { document.querySelectorAll(".nm").forEach(b => b.classList.toggle("sel", b.dataset.n === me.name)); }
document.querySelectorAll(".nm").forEach(b => b.onclick = () => { me.name = b.dataset.n; $("nameIn").value = me.name; selNames(); });
$("nameIn").oninput = () => { me.name = $("nameIn").value.trim(); selNames(); };
const ap = $("avatarPick");
if (ap) { for (const a of AVATARS) { const b = document.createElement("button"); b.className = "avatar-pick"; b.dataset.id = a.id; b.innerHTML = '<img alt="" src="' + a.img + '"><span>' + a.name + "</span>"; b.onclick = () => { me.avatar = a.id; selAv(); }; ap.appendChild(b); } }
function selAv() { if (!ap) return; ap.querySelectorAll(".avatar-pick").forEach(b => b.classList.toggle("sel", b.dataset.id === me.avatar)); }
function selCnt() { paintCounts(me.count, maxTickets); document.querySelectorAll(".tkN").forEach(b => { b.classList.toggle("sel", +b.dataset.c === me.count); b.disabled = +b.dataset.c > maxTickets; }); }
document.querySelectorAll(".cnt").forEach(b => b.onclick = () => { default2Pending = false; try { if (localStorage.getItem(DEFAULT2_FLAG) === "pending") localStorage.setItem(DEFAULT2_FLAG, "1"); } catch {} me.count = +b.dataset.c; selCnt(); });
document.querySelectorAll(".cnt2").forEach(b => b.onclick = () => {
  const c = +b.dataset.c;
  if (state && state.canChangeTickets === false) { toast("Eyes down! You can change your tickets for the next game 🎟", 2600); return; }
  if (c > maxTickets) { toast("The host allows up to " + maxTickets + " ticket" + (maxTickets === 1 ? "" : "s") + " each", 2400); return; }
  default2Pending = false; try { if (localStorage.getItem(DEFAULT2_FLAG) === "pending") localStorage.setItem(DEFAULT2_FLAG, "1"); } catch {} send({ t: "tickets", count: c });
});
function requestCount(c) {
  default2Pending = false; try { if (localStorage.getItem(DEFAULT2_FLAG) === "pending") localStorage.setItem(DEFAULT2_FLAG, "1"); } catch {}
  c = Math.max(1, Math.min(6, c | 0));
  if (c === me.count) return;
  if (state && state.canChangeTickets === false) { toast("Eyes down! You can change your tickets for the next game 🎟", 2600); return; }
  if (c > maxTickets) { toast("The host allows up to " + maxTickets + " ticket" + (maxTickets === 1 ? "" : "s") + " each", 2400); return; }
  A.unlock(); aoa.playBrightClink();
  send({ t: "tickets", count: c });
}
$("tkPick").addEventListener("click", e => { const b = e.target.closest(".tkN"); if (!b) return; A.unlock(); aoa.playBrightClink(); requestCount(+b.dataset.c); });
// Between-games nudge: − / + add or drop tickets (24 Dec 2026, JS47).
$("bgMinus").onclick = () => requestCount(me.count - 1);
$("bgPlus").onclick = () => requestCount(me.count + 1);
let nudgeWasShown = false;
// Between-games "TICKETS!" shout + temporary 1–6 drop-down picker, ~3.5s after Full House (26 Dec 2026, JS47).
// Joined phones normally leave the calling to the TV (settings.voice = 0), so the shout plays here unless this
// phone is muted / master volume is down, matching the /play behaviour cleanly.
let ticketsTimer = null;
const ticketsPopup = mountTicketsPopup({ getCount: () => me.count, getMax: () => maxTickets, onPick: c => requestCount(c) });
window.__bingoTicketsPopup = ticketsPopup;
function clearTicketsMoment() { clearTimeout(ticketsTimer); ticketsTimer = null; ticketsPopup.hide(); }
function playTicketTicketsCall() {
  if (A.settings.muted || A.settings.callerOn === false || (typeof A.settings.master === "number" && A.settings.master <= 0)) return false;
  const v = A.settings.voice;
  if (!v) A.settings.voice = 1;
  try { return playTicketsCall(); } finally { A.settings.voice = v; }
}
function syncBetweenNudge() {
  const n = $("bgNudge"); if (!n) return;
  n.hidden = !(state && state.status === "over" && state.canChangeTickets !== false);
  // Bring the nudge into view once when the game ends (after the win overlay/banner), so players see it.
  const over = !!(state && state.status === "over" && state.canChangeTickets !== false);
  if (over && !nudgeWasShown) {
    nudgeWasShown = true;
    clearTimeout(ticketsTimer);
    ticketsTimer = setTimeout(() => {
      ticketsTimer = null;
      if (n.hidden || !(state && state.status === "over")) return; // a new game started early
      n.scrollIntoView({ behavior: "smooth", block: "center" });
      playTicketTicketsCall();
      ticketsPopup.show();
    }, ticketsDelayMs());
  }
  if (!over) { nudgeWasShown = false; clearTicketsMoment(); }
  else if (ticketsPopup.visible) ticketsPopup.paint();
  $("bgPlaying").textContent = "Playing " + me.count + " ticket" + (me.count === 1 ? "" : "s");
  $("bgMinus").disabled = me.count <= 1;
  $("bgPlus").disabled = me.count >= maxTickets;
}
selNames(); selAv(); selCnt();
// QR join card (26 Dec 2026, JS47): one simple step — type your name (required), pick a look if you like, JOIN.
// Their Acid Wallet is created quietly in the background; no Guest route, so everyone in the hall has a name.
function qrChosenLook() {
  const sel = document.querySelector("#aoaWalletCard .wcCast button.sel");
  if (!sel) return {};
  if (sel.dataset.s === "selfie") { const img = sel.querySelector("img"); return { selfie: img ? img.src : undefined, useSelfie: true }; }
  return { sprite: sel.dataset.s, useSelfie: false };
}
function qrNudge(msg) {
  const n = document.getElementById("qrNameNudge"); if (n) { n.textContent = msg; n.hidden = false; }
  const inp = document.getElementById("wcName"); if (inp) { inp.focus(); inp.classList.add("needsName"); }
}
function qrJoinWithName() {
  const inp = document.getElementById("wcName");
  const nm = String(inp ? inp.value : "").trim().slice(0, 16);
  if (!nm) { qrNudge("Pop your name in so everyone knows who's playing!"); return false; }
  const res = saveProfile({ name: nm, ...qrChosenLook() });
  if (!res.ok) { qrNudge(res.msg || RESERVED_NAME_MSG); if (walletUI && res.reserved) walletUI.showError(res.msg); return false; }
  me.name = res.profile.name; saveMe(); qrSignin = false;
  return true;
}
$("joinBtn").onclick = () => {
  A.unlock();
  if (qrSignin && room && !getProfile().hasProfile) {
    if (!qrJoinWithName()) return;
    connect(); return;
  }
  if (!room) { room = $("codeIn").value.trim().toUpperCase(); if (room.length !== 4) { $("err").textContent = "Type the 4 letters shown on the TV"; return; } pid = localStorage.getItem("bingo90.pid." + room); }
  const wpNow = getProfile();
  // Name typed into the Acid Wallet card but not saved yet still counts as their chosen name.
  const wcName = document.getElementById("wcName");
  if (!wpNow.hasProfile && wcName && wcName.value.trim()) me.name = wcName.value.trim().slice(0, 16);
  if (wpNow.hasProfile && (!me.name || me.name === avatarById(me.avatar).name)) me.name = wpNow.name;
  if (!me.name) me.name = avatarById(me.avatar).name;
  if (isReservedOwnerName(me.name) && !wpNow.owner) { $("err").textContent = RESERVED_NAME_MSG; walletUI.openEditor(); walletUI.showError(RESERVED_NAME_MSG); return; }
  saveMe(); connect();
};

function connect() {
  ws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws");
  ws.onopen = () => { const wp = getProfile(); ws.send(JSON.stringify({ t: "join", room, name: me.name, avatar: me.avatar, count: me.count, pid, selfie: wp.selfie || undefined, walletSprite: wp.sprite, ...ownerBits() })); };
  ws.onmessage = e => handle(JSON.parse(e.data));
  ws.onclose = () => { if (joined) setTimeout(connect, 1500); };
}
const send = m => ws && ws.readyState === 1 && ws.send(JSON.stringify(m));

function showGame() {
  if (joined) return; joined = true; aoa.playTokenDrop(); // brass token drop on joining the game / getting tickets
  $("joinScreen").hidden = true; $("gameScreen").hidden = false;
  window.scrollTo(0, 0); // the join form is long: start the game view at the top so the LAST CALLS strip sits above Ticket 1
  try { navigator.wakeLock && navigator.wakeLock.request("screen").catch(() => {}); } catch {}
  hintOnce("dab", "Tap a number to dab it — tap again to undo");
}
function paintMe() { const a = avatarById(me.avatar); const wp = getProfile(); const img = $("me").querySelector("img"); img.src = wp.selfie || a.img; img.style.imageRendering = wp.selfie ? "pixelated" : ""; $("me").lastChild.textContent = me.name; paintGameWallet(); }
function renderStages(stage, status) {
  const el = $("stages"); el.innerHTML = "";
  [1, 2, 3].forEach((s, i) => {
    if (i) { const a = document.createElement("span"); a.className = "arrow"; a.textContent = "→"; el.appendChild(a); }
    const d = document.createElement("span"); d.className = "stage" + (s < stage || status === "over" ? " done" : s === stage ? " now" : ""); d.textContent = STAGES[s]; el.appendChild(d);
  });
}
function setBall(n, pop) { const c = $("cur"); c.textContent = n ?? "–"; c.style.setProperty("--c", n ? ballColour(n) : "#ffd23f"); if (pop) { c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop"); } }
// Claim / Bingo works for the whole live game (24 Dec 2026, JS47): enabled from Eyes Down until Full House ends,
// disabled only before the game starts and after it ends. The glow still shows when a real win is on the cards.
function claimGameOn() { return !!state && (state.status === "playing" || (state.status === "waiting" && state.called.length > 0)); }
function updateClaim() {
  const c = $("claim"), on = claimGameOn();
  c.classList.toggle("ready", on && tv.canClaim(state.stage));
  c.disabled = !on; c.setAttribute("aria-disabled", on ? "false" : "true");
}

// Finish the one-time 2-ticket upgrade for a seat kept from before (the server remembers its old 1 ticket).
// Only while tickets can be changed (before Eyes Down / between games); mid-game it waits for the next between-games moment.
let default2ServerCount = null;
function applyDefault2(serverCount) {
  if (serverCount != null) default2ServerCount = serverCount;
  serverCount = default2ServerCount;
  if (!default2Pending) return;
  if (serverCount == null) return;
  if (serverCount !== 1) { default2Pending = false; try { if (localStorage.getItem(DEFAULT2_FLAG) === "pending") localStorage.setItem(DEFAULT2_FLAG, "1"); } catch {} return; }
  if (!state) return; // wait for the room state so we know whether tickets can change
  if (state.canChangeTickets === false) return;
  default2Pending = false; try { if (localStorage.getItem(DEFAULT2_FLAG) === "pending") localStorage.setItem(DEFAULT2_FLAG, "1"); } catch {}
  send({ t: "tickets", count: 2 });
}
function handle(m) {
  if (window.__pubBots) window.__pubBots.onMessage(m);
  if (m.t === "error") { $("err").textContent = m.msg; if (m.code === "reserved_name") { walletUI.openEditor(); walletUI.showError(m.msg); } joined = false; $("joinScreen").hidden = false; $("gameScreen").hidden = true; if (!qs.get("room")) { room = ""; } return; }
  if (m.t === "tickets") {
    if (m.gameId != null && m.gameId !== gameId) { if (gameId != null) { tv.clearDabs(); stopWinLights(); } gameId = m.gameId; }
    pid = m.pid; localStorage.setItem("bingo90.pid." + room, pid);
    me.name = m.name; me.avatar = m.avatar; me.count = m.count; saveMe(); selCnt(); paintMe();
    applyDefault2(m.tickets.length);
    syncBetweenNudge();
    tv.setTickets(m.tickets); showGame(); updateClaim(); document.body.classList.toggle("manyTk", m.tickets.length >= 2);
  } else if (m.t === "state") {
    if (m.gameId != null && m.gameId !== gameId) { if (gameId != null) { tv.clearDabs(); stopWinLights(); } gameId = m.gameId; }
    if (m.status === "over" && state && state.status !== "over") window.__bingoFeedback?.onGameEnd?.(); // OLL-349
    { const active = m.status === "playing" || (m.status === "waiting" && (m.called || []).length > 0);
      const ph = active ? "play" : "interval";
      if (document.body.dataset.bingoPhase !== ph) { document.body.dataset.bingoPhase = ph; try { window.dispatchEvent(new CustomEvent("bingo90:phase", { detail: ph })); } catch {} } }
    state = m; if (Number.isFinite(m.highlightDelayMs)) { try { localStorage.setItem("bingo90.highlightDelayMs", String(m.highlightDelayMs)); } catch {} tv.setHighlightDelay(m.highlightDelayMs); try { window.dispatchEvent(new CustomEvent("bingo90:highlightDelay", { detail: m.highlightDelayMs })); } catch {} } tv.stage = m.stage; tv.setCalled(m.called, { ended: m.status === "over" }); if (m.speed) tv.setCallInterval(({ slow: 8500, medium: 6300, brisk: 4500, manual: 0 })[m.speed] ?? (Number(m.speed) || 0)); renderStages(m.stage, m.status);
    if (default2Pending) applyDefault2(null);
    paintHall(m);
    maxTickets = m.maxTickets || 6; selCnt();
    $("changeT").classList.toggle("locked", m.canChangeTickets === false);
    $("tkPick").hidden = m.canChangeTickets === false; // OLL-347: picker only before Eyes Down / between games
    syncBetweenNudge();
    $("changeLbl").textContent = m.canChangeTickets === false ? "🎟 My tickets (change for the next game):" : "🎟 My tickets (change between games):";
    setBall(m.current); $("callerImg").src = avatarById(m.caller).img;
    paintWaiting();
    updateClaim();
  } else if (m.t === "ball") { setBall(m.n, true); $("callTxt").textContent = m.call; bingoKnock(60); } // knock only above 50% volume (bingoHaptics.js)
  else if (m.t === "eyesdown") { $("callTxt").textContent = m.line; window.BingoAoa?.startBell(); }
  else if (m.t === "count_result") { if (!m.ok) { toast(m.msg, 2800); selCnt(); } else if (m.nextGame) toast("Fresh tickets for the next game ✔", 1800); }
  else if (m.t === "claim_result" && !m.ok) {
    if (m.falseCall) return; // the hall-wide FALSE CALL banner + crowd lap covers it (no duplicate toast)
    if (m.quiet) { A.playFalseCallPart1(); window.BingoAoa?.miss(); quietFalseCallToast(toast, m.msg); return; } // quick invalid claim: Part 1 buzzer only
    A.falseCallTwoParts(); toast(m.msg === BANTER.bogus ? "Not yet — false call! 🙈 " + m.msg : m.msg, 3000);
  }
  else if (m.t === "falsecall") { handleFalseCallBeat(m, { eyesDownSound: false }); } // phones hear the crowd lap; the TV calls "Eyes down!"
  else if (m.t === "freshstart") { toast("📲 " + m.name + " joined — fresh game, new tickets for everyone!", 3200); }
  else if (m.t === "win") {
    window.BingoTurns?.winStage?.(m.stage); A.winSound(m.stage); window.BingoAoa?.win(m.stage); celebrateWin(m.stage, 6500); aoa.playTillKaChing(m.stage >= 3 ? 6 : m.stage >= 2 ? 5 : 4);
    const mine = m.pid === pid;
    const winners = Array.isArray(m.winners) && m.winners.length ? m.winners : [{ pid: m.pid, prize: m.prize }];
    const iWon = winners.some(w => w.pid === pid);
    if (iWon) tv.flashWin(m.ticketIndex ?? 0, m.stage);
    if (iWon) { const w = winners.find(w => w.pid === pid); creditWinOnce(m.gameId ?? gameId, m.stage, w.prize ?? m.prize ?? 0, "Bingo · " + m.stageName); }
    winnerCelebration(m, { mine: iWon, ms: 6000, avatarFallback: id => avatarById(id).img });
  }
}
const HALL_HOST = "#gameScreen .bar";
// OLL-347: compact hall badge "👥 24 in hall" (House Players make up the numbers) — no long player list on phones.
function paintHall(m) {
  let el = document.getElementById("hallBadge");
  if (!el) { el = document.createElement("span"); el.id = "hallBadge"; el.dataset.testid = "hall-badge";
    el.style.cssText = "font:700 12px/1.2 system-ui,sans-serif;padding:3px 7px;border-radius:999px;background:#fff4c2;color:#3a2208;border:1px solid #c9a227;white-space:nowrap;flex:0 0 auto";
    const host = document.querySelector(HALL_HOST); if (!host) return; host.appendChild(el); }
  const n = m.hallCount ?? (m.players || []).length;
  el.textContent = "👥 " + n + " in hall"; el.title = (m.humanCount ?? "") + " real player" + (m.humanCount === 1 ? "" : "s") + " + " + (m.houseCount ?? 0) + " House Players";
}
$("auto").onclick = () => { me.auto = !me.auto; saveMe(); paintAuto(); tv.setAuto(me.auto); };
function paintAuto() { paintAutoLook($("auto"), me.auto); }
paintAuto(); tv.autoDab = me.auto; updateClaim();
function applyOpts(o) {
  opts = o;
  tv.setOptions({ autoSort: o.autoSort, togo: o.togo, big: o.big, lastCalled: o.lastCalled });
  flashAuto();
}
function flashAuto() {
  // "Flash Auto-Dab when the tickets are full": every called number on your tickets is dabbed -> the button glows.
  $("auto").classList.toggle("flashFull", !!(opts && opts.flashAuto && state && state.called.length && tv.allDabbed()));
}
tv.onChange = () => flashAuto();
const optionsMenu = setupOptionsMenu($("optsBtn"), "bingo90.opts", applyOpts);
mountWinLightsToggle(optionsMenu.menu.querySelector(".optsCard"), { before: optionsMenu.menu.querySelector(".optsClose") });
{ const ct = $("changeT"); ct.hidden = false; optionsMenu.menu.querySelector(".optsClose").before(ct); }
$("undo").onclick = () => { A.unlock(); if (!tv.undoLast()) toast("Nothing to undo yet", 1200); };
$("claim").onclick = () => {
  A.unlock();
  if (!claimGameOn()) { toast(state && state.status === "over" ? "That game's finished — wait for the host to start the next one 🎟" : "Hold on — the game starts when the host presses Eyes Down! 🎱", 2200); return; }
  send({ t: "claim", stage: state ? state.stage : undefined });
};
window.__bingoPhone = { tv, get state() { return state; }, get pid() { return pid; } };
// In-game join QR / text link (JS47): this ticket's current room, or the Hub if not in a room.
window.__aoaJoinLink = () => (room ? { url: location.origin + "/ticket?room=" + room, inRoom: true } : { url: "", inRoom: false });
// OLL-346: an invite link /ticket?room=XXXX drops straight onto a live ticket — no code entry, no name/avatar wall.
// New arrivals send no name, so the server seats them as "Player N" (never "You"); a phone that already sat here rejoins its seat.
// 26 Dec 2026 (JS47): a brand-new phone scanning the TV QR (no saved Acid Wallet, no seat in this room yet) now sees the
// simple "what is your name?" card first (room code already known, so no code box). A name is required.
// Returning phones (saved Acid Wallet, or already seated here) still drop straight onto their live ticket.
let qrSignin = false;
if (room) {
  const wpAuto = getProfile();
  const reservedBlocked = wpAuto.hasProfile && isReservedOwnerName(wpAuto.name) && !wpAuto.owner;
  if (!wpAuto.hasProfile && !pid) {
    qrSignin = true;
    $("joinScreen").hidden = false; $("gameScreen").hidden = true;
    document.body.classList.add("qrSignin");
    const sn = $("soloNote"); if (sn) sn.innerHTML = "You're joining Room <b>" + room + "</b> on the TV. Pop in your name, then tap <b>JOIN THE GAME</b>.";
  } else {
    $("joinScreen").hidden = true; if (!pid) me.name = "";
    if (wpAuto.hasProfile && !reservedBlocked) me.name = wpAuto.name; else if (wpAuto.hasProfile) $("joinScreen").hidden = false;
    if ($("joinScreen").hidden) connect();
  }
}

// One-tap Invite Friend: shares this room's ticket join link with mates.
bindInviteButton($("inviteFriend"), "Seaside 90-Ball Bingo", () => (room ? location.origin + "/ticket?room=" + room : ""));

// 🎡 Fairground on/off inside the ticket options menu (phones)
{ const slot = document.getElementById("aoaFairRow"); if (slot) addFairgroundControl(slot, false); }
mountBingoVolumePill(document.getElementById("bingoVolSlot"), { showMusic: false });
import "/js/freePill.js"; // OLL-345: FREE PLAY pill auto-hides after 30 min of play

// OLL-345: a friend who arrived while 2+ others were mid-game sits at the table with a fresh ticket, pulling a cheeky 😠 until the next game.
function paintWaiting() {
  const mine = !!(state && pid && (state.players || []).some(q => q.pid === pid && q.waiting));
  let el = $("waitNext");
  if (!el) { el = document.createElement("div"); el.id = "waitNext"; el.className = "waitNext"; el.setAttribute("role", "status"); $("callTxt").after(el); }
  el.textContent = "😠 You're in! Seated with a fresh ticket — you join in from the next game.";
  el.hidden = !mine;
  $("tickets").classList.toggle("waitingNext", mine);
}

// ---- Acid Wallet profile pickup (25 Dec 2026, JS47) ----
const walletUI = mountJoinWallet({
  host: $("codeBox"), // before the code box, so the wallet card stays visible when the QR already knows the room (26 Dec 2026)
  nameInput: $("nameIn"),
  onSaved(p) { me.name = p.name; if (!p.selfie && p.sprite) { /* cast sprite choice stays local to the wallet */ } saveMe(); $("err").textContent = "";
    // QR sign-in card: "SAVE & PLAY" means just that — join this room with the saved name straight away.
    if (qrSignin && !joined && room) { qrSignin = false; connect(); } },
});
{
  const wp = getProfile();
  if (wp.hasProfile) { me.name = wp.name; $("nameIn").value = wp.name; selNames(); }
  mountGameWallet(document.querySelector("#gameScreen .bar"), () => {
    // Switch player: back to the join card editor; the seat stays, the new name is sent on save.
    $("gameScreen").hidden = true; $("joinScreen").hidden = false; walletUI.openEditor();
    const back = document.createElement("button");
  });
  // If a saved profile is the reserved owner name on a non-owner phone, ask to add to it.
  if (wp.hasProfile && isReservedOwnerName(wp.name) && !wp.owner) { walletUI.openEditor(); walletUI.showError(RESERVED_NAME_MSG); }
}
if (qrSignin) {
  const sn = $("soloNote"); if (sn) sn.innerHTML = "Joining Room <b>" + room + "</b> — what's your name?";
  const card = document.getElementById("aoaWalletCard");
  if (card) {
    const tidy = () => {
      const head = card.querySelector(".wcHead"); if (head && head.textContent !== "✏️ YOUR NAME") head.textContent = "✏️ YOUR NAME";
      const lab = card.querySelector('label[for="wcName"]'); if (lab && lab.textContent !== "Your name") lab.textContent = "Your name";
      card.querySelectorAll("label").forEach(l => { if (/Your sprite/.test(l.textContent)) l.innerHTML = 'Pick your look <small style="font-weight:400">(optional selfie)</small>'; });
      const inp = card.querySelector("#wcName");
      if (inp && !inp.dataset.qrBound) {
        inp.dataset.qrBound = "1";
        inp.placeholder = "Type your name";
        inp.addEventListener("input", () => { const n = document.getElementById("qrNameNudge"); if (n) n.hidden = true; inp.classList.remove("needsName"); });
        inp.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("joinBtn").click(); } });
        if (!document.getElementById("qrNameNudge")) {
          const n = document.createElement("p"); n.id = "qrNameNudge"; n.className = "qrNameNudge"; n.hidden = true; n.setAttribute("role", "alert");
          inp.after(n);
        }
      }
    };
    tidy();
    new MutationObserver(tidy).observe(card, { childList: true });
    const inp = card.querySelector("#wcName"); if (inp) setTimeout(() => inp.focus({ preventScroll: true }), 150);
  }
}
// Returning wallet profile on an invite link: send the saved name instead of arriving as "Player N".
{
  const wp = getProfile();
  if (room && wp.hasProfile && !(isReservedOwnerName(wp.name) && !wp.owner)) { me.name = wp.name; }
  else if (room && wp.hasProfile) { $("joinScreen").hidden = false; }
}
// After switching player, saving sends a rename if already seated.
document.addEventListener("click", e => {
  if (e.target && e.target.id === "wcSave") setTimeout(() => {
    const wp = getProfile();
    if (joined && wp.hasProfile) { me.name = wp.name; saveMe(); send({ t: "rename", name: wp.name, selfie: wp.selfie || null, ...ownerBits() }); $("joinScreen").hidden = true; $("gameScreen").hidden = false; paintMe(); }
  }, 0);
});

// ---- Pub Hall House Bots strip on joined /ticket phones (26 Dec 2026, JS47) ----
import("/js/pubBots.js?v=pub1").then(({ mountPubBots }) => {
  const stages = document.getElementById("stages");
  const ui = mountPubBots({ where: "ticket", send: () => {}, stripHost: stages ? stages.parentNode : document.getElementById("gameScreen") });
  if (stages) stages.after(ui.strip);
  window.__pubBots = ui;
  if (state) ui.onMessage(state);
});

// Tickets 1–6 strip: keep it clear of the sticky top bar (Invite / ⚙️ / caller row) when the page is scrolled,
// so the pills never slide underneath and get their tops clipped (26 Dec 2026, JS47).
{
  const bar = document.querySelector("#gameScreen .bar");
  const syncBar = () => { if (bar) document.documentElement.style.setProperty("--ticketBarH", Math.ceil(bar.getBoundingClientRect().height) + "px"); };
  if (bar && window.ResizeObserver) new ResizeObserver(syncBar).observe(bar);
  syncBar(); window.addEventListener("resize", syncBar);
}

// Highlight delay set on this phone's owner dial -> share it with the whole room (TV + every ticket) (JS47).
window.addEventListener("bingo90:highlightDelaySet", (e) => { try { send({ t: "highlightDelay", ms: Number(e.detail), pin: "4444" }); } catch {} });

// ---- Glisten-then-nudge for blocked Bingo buttons (Gavin, 26 Dec 2026, JS47) ----
(function aoaBingoBlockedWatch() {
  const G = window.aoaGlistenNudge; if (!G) return;
  const gameOn = () => { const c = $("claim"); return !!c && !c.disabled; };
  G.watch({
    scope: () => document.getElementById("gameScreen") || document.body,
    blocked: (t) => {
      const u = t.closest("#undo");
      if (u && !(tv.history && tv.history.length)) return u;
      return null;
    },
    describe: (b) => {
      const open = tv.openCalledCells ? tv.openCalledCells() : [];
      const claim = $("claim");
      const key = "btn|" + b.id + "|" + (gameOn() ? 1 : 0) + "|" + tv.calledList.length + "|" + open.length;
      if (b.id === "claim") {
        const dock = $("dockCall");
        if (open.length) return { key, targets: open, message: "Tap a glowing called number!" };
        if (dock && !dock.disabled) return { key, targets: [dock], message: "Press ▶ Eyes Down! to start the game" };
        return { key, targets: [], message: "Hold on — the game starts when the host presses Eyes Down!" };
      }
      if (b.id === "undo") {
        if (open.length) return { key, targets: open, message: "Nothing to undo — tap a glowing called number!" };
        return { key, targets: [], message: "Nothing to undo yet" };
      }
      // ticket-count steppers at their limit, pager ends, etc.
      if (open.length) return { key, targets: open, message: "Tap a glowing called number!" };
      if (claim && !claim.disabled) return { key, targets: [claim], message: "Tap BINGO! CLAIM when your line is complete!" };
      return null;
    },
  });
})();
