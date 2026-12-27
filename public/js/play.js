import { playTicketsCall } from "/js/caller-clips.js?v=nmw1";
import { mountTicketsPopup, TICKETS_DELAY_MS, ticketsDelayMs } from "/js/ticketsPopup.js?v=tk4";
import "/js/freePill.js"; // OLL-345: FREE PLAY pill auto-hides after 30 min of play
import { aoa, addFairgroundControl, mountBingoVolumePill } from "/js/aoaBingo.js?v=nmw1";
import { Drum, ballColour } from "/js/drum.js";
import { buildBoard, paintBoard } from "/js/board.js";
import { TicketView } from "/js/ticket-view.js?v=fit7";
import * as A from "/js/audio.js?v=nmw1";
import * as CV from "/js/caller-voice.js?v=nmw1"; // OLL-355 British caller voice + crowd call-and-response (synth only)
import { winOverlay, toast, hintOnce, winnerBanner } from "/js/fx.js";
import { AVATARS, avatarById } from "/shared/avatars.js";
import { bindInviteButton } from "/js/inviteShare.js?v=sh2";
import { makeDraw, generateTickets, verifyClaim, CALLS, BANTER, STAGES } from "/shared/bingo.js";
import { setupOptionsMenu, paintCounts } from "/js/options.js?v=fit5";
import { paintAutoLook } from "/js/autoDabLook.js";
import { winnerCelebration, creditWinOnce, getProfile, ownerBits } from "/js/aoaWalletUI.js?v=fh1";
import { handleFalseCallBeat, quietFalseCallToast, mountFalseCallDials, loadFalseCallCfg, nextBanter } from "/js/false-call.js?v=nmw1";
import { celebrateWin, stopWinLights, mountWinLightsToggle } from "/js/winLights.js?v=dab8";

const $ = id => document.getElementById(id);
{ const rq = (new URLSearchParams(location.search).get("room") || "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  if (rq) location.replace("/ticket?room=" + rq); }
const drum = new Drum($("drum")); buildBoard($("board"));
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
const saved = JSON.parse(localStorage.getItem("bingo90.solo") || "{}");
let me = { avatar: saved.avatar || "gav", count: saved.count || 2, auto: saved.auto ?? true, speed: saved.speed ?? 8500 };
// Old saved solo speeds (7s / 5s / 3.5s) map onto the slightly slower ball-release paces.
const OLD_SPEEDS = { 7000: 8500, 5000: 6300, 3500: 4500 };
if (OLD_SPEEDS[me.speed]) me.speed = OLD_SPEEDS[me.speed];
if (![8500, 6300, 4500, 0].includes(me.speed)) me.speed = 8500;
let caller = "old_bo", draw, called, stage, status, timer = null;
const live = { on: null, code: "", pid: null, host: null, me: null, gameId: null, queue: [], lastN: null };
const SPEED_NAMES = { 8500: "slow", 6300: "medium", 4500: "brisk", 0: "manual" };
const tv = new TicketView($("tickets"), { onDab: () => { A.dab(); aoa.playBrightClink(); } });
tv.onUndab = () => A.erase();
const save = () => localStorage.setItem("bingo90.solo", JSON.stringify(me));

let soloRounds = 0;
function newGame() {
  stopWinLights();
  if (soloRounds++ > 0 && live.on === false) A.betweenRoundsBell(); // offline solo: next round opens
  clearTimeout(timer); offlineClearFC(); offlineFC.count = 0; offlineFC.last = 0; draw = makeDraw(); called = []; stage = 1; status = "waiting";
  tv.stage = 1; tv.clearDabs(); tv.setTickets(generateTickets(me.count)); tv.setCalled([]);
  drum.setCalled([]); setBall(null); paint(); CV.stopCaller(); CV.showLine($("callTxt"), "Pick your tickets, then press Eyes Down!");
}
function paint() {
  // Music only in the lobby / between games (Gavin, 27 Dec 2026): active gameplay = Eyes Down until Full House.
  { const active = status === "playing" || (status === "waiting" && called && called.length > 0);
    const ph = active ? "play" : "interval";
    if (document.body.dataset.bingoPhase !== ph) { document.body.dataset.bingoPhase = ph; try { window.dispatchEvent(new CustomEvent("bingo90:phase", { detail: ph })); } catch {} } }
  paintBoard($("board"), called);
  const el = $("stages"); el.innerHTML = "";
  [1, 2, 3].forEach((s, i) => { if (i) { const a = document.createElement("span"); a.className = "arrow"; a.textContent = "→"; el.appendChild(a); } const d = document.createElement("span"); d.className = "stage" + (s < stage || status === "over" ? " done" : s === stage ? " now" : ""); d.textContent = STAGES[s]; el.appendChild(d); });
  document.querySelectorAll(".spd").forEach(b => b.classList.toggle("sel", +b.dataset.speed === me.speed));
  paintCounts(me.count, 6);
  document.querySelectorAll("#avatarPick .avatar-pick").forEach(b => b.classList.toggle("sel", b.dataset.id === me.avatar));
  paintAutoLook($("auto"), me.auto);
  $("callerImg").src = avatarById(caller).img;
  $("claim").classList.toggle("ready", status === "playing" && tv.canClaim(stage));
  syncClaimButton();
  syncDockCall();
  syncTicketPick();
}
// Follow-up polish: slim Tickets 1–6 picker only before play (pre-game + between games); hidden while a game is on, gear stays.
function syncTicketPick() {
  const row = $("ticketPick"); if (!row) return;
  const playing = status === "playing" || (status === "waiting" && called && called.length > 0);
  row.classList.toggle("midGame", !!playing);
  row.hidden = !!playing;
  // ⚙️ stays permanently in the sticky top bar (header.ptop) so it never jumps or gets hidden.
  const offer = $("tkOffer");
  if (offer) offer.textContent = "Tickets:"; // between games the nudge above says "add or drop tickets?"
  syncBetweenNudge();
}
// OLL-330: thumb-reach Start / Call / New Game in the fixed bottom dock (JS47).
function syncDockCall() {
  const dc = $("dockCall"); if (!dc) return;
  let label = "", act = "";
  if (status === "waiting") { label = "▶ Eyes Down!"; act = "start"; }
  // Follow-up polish: no "Call Next Ball" in the bottom bar during play (auto-call handles it; Manual keeps the Next Ball button below).
  else if (status === "over") { label = "▶ New Game"; act = "new"; }
  dc.hidden = !act;
  if (act) { dc.textContent = label; dc.dataset.act = act; }
  dc.classList.toggle("aoa-next-pulse", !!act);
}
function startGame() {
  A.unlock();
  if (status !== "waiting") { CV.unlockCaller(); return; }
  const openerLine = BANTER.eyesDown + " " + BANTER.line1;
  // Speak the real opener line synchronously inside the Eyes Down tap so iPhone Safari unlocks speechSynthesis
  // straight away (matching the Caller pill), and deduplicate the server's eyesdown broadcast right after.
  CV.armCallerForStart(openerLine);
  CV.showLine($("callTxt"), openerLine);
  if (live.on !== false) { liveSend({ t: "start" }); aoa.playTokenDrop(); return; }
  aoa.playTokenDrop(); status = "playing"; A.gong(); window.BingoAoa?.startBell(); paint(); schedule(2500);
}
function nextBallAction() {
  A.unlock(); CV.unlockCaller();
  if (live.on !== false) { liveSend({ t: "next" }); return; }
  clearTimeout(timer); nextBall();
}
function newGameAction() {
  A.unlock(); CV.unlockCaller(); aoa.playTokenDrop();
  if (live.on !== false) { liveSend({ t: "newgame" }); return; }
  newGame();
}
$("dockCall").onclick = () => {
  const act = $("dockCall").dataset.act;
  if (act === "start") startGame();
  else if (act === "next") nextBallAction();
  else if (act === "new") newGameAction();
};
function setBall(n) { const c = $("cur"); c.textContent = n ?? "–"; c.style.setProperty("--c", n ? ballColour(n) : "#ffd23f"); c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop"); }
function say(t, slot) { CV.showLine($("callTxt"), t); CV.callOut(t, { slot }); }
// OLL-355: British caller rhyme (speech synthesis) + crowd call-and-response badge/voice/synth effect.
function sayBall(n) { CV.showCall($("callTxt"), n, CALLS[n]); CV.callBall(n); }
function schedule(extra = 0) { clearTimeout(timer); if (live.on !== false) return; /* live room: the server calls the balls */ if (status === "playing" && me.speed) timer = setTimeout(nextBall, me.speed + extra); }
function nextBall() {
  if (status === "waiting") status = "playing";
  if (status !== "playing" || called.length >= 90) return;
  const n = draw[called.length]; called.push(n);
  drum.kick(); A.tick(); A.ballTumble(0.6); // hollow bingo balls rattle in the cage, chute-pop lands with the ball
  setTimeout(() => { drum.setCalled(called); setBall(n); A.chime(); tv.setCalled(called, { ended: status === "over" }); paint(); setTimeout(() => sayBall(n), 400); }, 600);
  if (called.length % 10 === 0) caller = AVATARS[(AVATARS.findIndex(a => a.id === caller) + 1) % AVATARS.length].id;
  schedule();
}
$("start").onclick = startGame;
$("next").onclick = nextBallAction;
$("newgame").onclick = newGameAction;
$("callerImg").onclick = () => { caller = AVATARS[(AVATARS.findIndex(a => a.id === caller) + 1) % AVATARS.length].id; if (live.on) liveSend({ t: "caller", caller }); paint(); };
document.querySelectorAll(".spd").forEach(b => b.onclick = () => { me.speed = +b.dataset.speed; tv.setCallInterval(me.speed); save(); if (live.on) liveSend({ t: "speed", speed: SPEED_NAMES[me.speed] }); paint(); schedule(); });
// Ticket count (pills 1–6 and the between-games − / + nudge). Between games (status "over") the finished game stays on screen
// and the nudge stays usable until ▶ New Game; offline solo swaps in fresh tickets for the new count without resetting.
function setTicketCount(c) {
  c = Math.max(1, Math.min(6, c | 0));
  if (called.length && status !== "over") { toast("Eyes down! You can change your tickets for the next game 🎟", 2600); return; }
  A.unlock(); aoa.playBrightClink();
  if (c === me.count) return;
  default2Pending = false; try { if (localStorage.getItem(DEFAULT2_FLAG) === "pending") localStorage.setItem(DEFAULT2_FLAG, "1"); } catch {} me.count = c; save();
  if (live.on !== false) { liveSendMe({ t: "tickets", count: me.count }); paint(); return; }
  if (status === "over") { tv.setTickets(generateTickets(me.count)); tv.setCalled(called || []); paint(); return; }
  newGame();
}
document.querySelectorAll(".cnt").forEach(b => b.onclick = () => setTicketCount(+b.dataset.c));
$("bgMinus").onclick = () => setTicketCount(me.count - 1);
$("bgPlus").onclick = () => setTicketCount(me.count + 1);
let nudgeWasShown = false;
// Between-games "TICKETS!" shout + temporary 1–6 drop-down picker, ~3.5s after Full House (26 Dec 2026, JS47).
let ticketsTimer = null;
const ticketsPopup = mountTicketsPopup({ getCount: () => me.count, getMax: () => 6, onPick: c => setTicketCount(c) });
window.__bingoTicketsPopup = ticketsPopup;
function clearTicketsMoment() { clearTimeout(ticketsTimer); ticketsTimer = null; ticketsPopup.hide(); }
function syncBetweenNudge() {
  const n = $("bgNudge"); if (!n) return;
  n.hidden = status !== "over";
  // Bring the nudge into view once when the game ends (after the win overlay/banner), so players see it.
  const over = status === "over";
  if (over && !nudgeWasShown) {
    nudgeWasShown = true;
    clearTimeout(ticketsTimer);
    ticketsTimer = setTimeout(() => {
      ticketsTimer = null;
      if (status !== "over" || n.hidden) return; // a new game started early: skip the shout + picker
      n.scrollIntoView({ behavior: "smooth", block: "center" });
      playTicketsCall();
      ticketsPopup.show();
    }, ticketsDelayMs());
  }
  if (!over) { nudgeWasShown = false; clearTicketsMoment(); }
  else if (ticketsPopup.visible) ticketsPopup.paint();
  $("bgPlaying").textContent = "Playing " + me.count + " ticket" + (me.count === 1 ? "" : "s");
  $("bgMinus").disabled = me.count <= 1;
  $("bgPlus").disabled = me.count >= 6;
}
$("auto").onclick = () => { me.auto = !me.auto; save(); tv.setAuto(me.auto); paint(); };
$("undo").onclick = () => { if (!tv.undoLast()) toast("Nothing to undo yet", 1200); };
// ---- Offline solo fallback: same snappy false-call moment, run locally (JS47) ----
const offlineFC = { count: 0, last: 0, timers: [], pausedUntil: 0, active: false };
function offlineClearFC() { offlineFC.timers.forEach(clearTimeout); offlineFC.timers = []; offlineFC.active = false; }
function offlineFalseCall() {
  const cfg = loadFalseCallCfg();
  if (offlineFC.last && Date.now() - offlineFC.last < cfg.cooldownMs) { quietFalseCallToast(toast, "Not yet — check your numbers 🙈"); return; }
  offlineFC.last = Date.now(); offlineFC.count++;
  const revealName = offlineFC.count >= 2;
  const paused = !!cfg.pauseOn, pauseMs = paused ? cfg.pauseMs : 0;
  const base = { t: "falsecall", revealName, falseCallCount: offlineFC.count, name: revealName ? avatarById(me.avatar).name : undefined, pauseMs, paused, eyesDownResume: cfg.eyesDownResume };
  if (paused) {
    clearTimeout(timer);
    offlineFC.pausedUntil = Date.now() + pauseMs; offlineFC.active = true;
    if (me.speed) timer = setTimeout(nextBall, pauseMs + me.speed); // slight pause, then the normal gap to the next ball
  }
  handleFalseCallBeat({ ...base, beat: "false_call" }, { eyesDownSound: true });
  if (!paused) return;
  offlineFC.timers.push(setTimeout(() => {
    offlineFC.timers = []; if (!offlineFC.active) return; offlineFC.active = false;
    if (status === "playing") handleFalseCallBeat({ ...base, beat: "false_call_resume" }, { eyesDownSound: true });
  }, pauseMs));
}
// Claim / Bingo works for the whole live game (24 Dec 2026, JS47): enabled from Eyes Down until Full House ends,
// disabled only before the game starts and after it ends. The glow still shows when a real win is on the cards.
function claimGameOn() { return status === "playing" || (status === "waiting" && called && called.length > 0); }
function syncClaimButton() { const c = $("claim"); const on = claimGameOn(); c.disabled = !on; c.setAttribute("aria-disabled", on ? "false" : "true"); }
$("claim").onclick = () => {
  A.unlock();
  if (!claimGameOn()) { toast(status === "over" ? "That game's finished — press ▶ New Game for the next one 🎟" : "Hold on — press ▶ Eyes Down! to start the game 🎱", 2200); return; }
  if (status !== "playing") status = "playing";
  if (live.on !== false) { liveSendMe({ t: "claim", stage }); return; }
  const res = verifyClaim(tv.tickets, called, stage);
  if (!res.ok) { offlineFalseCall(); paint(); return; }
  if (offlineFC.active) { offlineClearFC(); handleFalseCallBeat({ beat: "cancel" }); }
  window.BingoTurns?.winStage?.(stage); A.winSound(stage); const won = stage; window.BingoAoa?.win(won); aoa.playTillKaChing(stage >= 3 ? 6 : stage >= 2 ? 5 : 4);
  // Solo win: one centered card only (no duplicate top banner). JS47
  tv.flashWin(res.ticketIndex ?? 0, won);
  { let fhMs = 5500; if (won === 3) { try { const h = window.BingoTurns?.holdMs?.() || 0; if (h > fhMs) fhMs = h; } catch {} } // Full House: card stays for the big celebration
  winOverlay({ title: won === 3 ? "FULL HOUSE!" : "BINGO! " + STAGES[won], sub: avatarById(me.avatar).name + " wins " + STAGES[won] + "! 🎉 (fun points only)", avatarImg: avatarById(me.avatar).img, ms: fhMs }); }
  celebrateWin(won, 6000);
  CV.showLine($("callTxt"), BANTER["win" + won]); CV.callWin(BANTER["win" + won], won);
  if (won === 3) { status = "over"; clearTimeout(timer); tv.setEnded(true); window.__bingoFeedback?.onGameEnd?.(); } else { stage++; tv.stage = stage; tv.refresh(); schedule(5000); }
  paint();
};
const ap = $("avatarPick");
if (ap) { for (const a of AVATARS) { const b = document.createElement("button"); b.className = "avatar-pick"; b.dataset.id = a.id; b.innerHTML = '<img alt="" src="' + a.img + '"><span>' + a.name + "</span>"; b.onclick = () => { me.avatar = a.id; save(); if (live.on) liveSendMe({ t: "avatar", avatar: a.id }); paint(); }; ap.appendChild(b); } }
document.querySelectorAll("[data-vol]").forEach(inp => { inp.value = Math.round(A.settings[inp.dataset.vol] * 100); inp.oninput = () => { A.settings[inp.dataset.vol] = inp.value / 100; A.saveSettings(); }; });
$("musicToggle").onclick = () => { if (A.musicPlaying()) A.stopMusic(); else A.startMusic(); $("musicToggle").textContent = "Music: " + (A.musicPlaying() ? "on" : "off"); };
A.loadVoiceSlots();
tv.autoDab = me.auto; tv.setCallInterval(me.speed);
let opts = null;
function flashAuto() { $("auto").classList.toggle("flashFull", !!(opts && opts.flashAuto && called && called.length && tv.allDabbed())); }
tv.onChange = () => flashAuto();
setupOptionsMenu($("optsBtn"), "bingo90.opts", o => { opts = o; tv.setOptions({ autoSort: o.autoSort, togo: o.togo, big: o.big, lastCalled: o.lastCalled }); flashAuto(); });
newGame();
hintOnce("solocaller", "Tip: tap the caller to swap who's calling");
// In-game join QR / text link (JS47): current live room, or the Hub if this phone is not in a room.
window.__aoaJoinLink = () => (live.code ? { url: location.origin + "/ticket?room=" + live.code, inRoom: true } : { url: "", inRoom: false });
window.__bingoSolo = { tv, get called() { return called; }, get stage() { return stage; }, get room() { return live.code; }, get live() { return live.on; } };

// OLL-346: Solo /play is backed by a live server room, so Invite Friend texts a direct link into THIS game.
bindInviteButton(document.getElementById("inviteFriend"), "Seaside 90-Ball Bingo", () => (live.code ? location.origin + "/ticket?room=" + live.code : location.origin + "/play"));

addFairgroundControl(document.querySelector(".aoaFairSlot"));
mountBingoVolumePill($("bingoVolSlot"), { showMusic: true });
{ const om = document.querySelector("#optsMenu .optsCard"); mountWinLightsToggle(om || document.querySelector(".psettings"), { before: om ? om.querySelector(".optsClose") : null }); }
CV.mountCallerToggle(document.querySelector(".pcaller")); // OLL-355 caller voice ON/OFF pill, tucked in the caller banner

const HALL_HOST = "#subMeta";
// OLL-347: compact hall badge "👥 24 in hall" (House Players make up the numbers) — no long player list on phones.
function paintHall(m) {
  let el = document.getElementById("hallBadge");
  if (!el) { el = document.createElement("span"); el.id = "hallBadge"; el.dataset.testid = "hall-badge";
    el.style.cssText = "font:700 12px/1.2 system-ui,sans-serif;padding:3px 7px;border-radius:999px;background:#fff4c2;color:#3a2208;border:1px solid #c9a227;white-space:nowrap;flex:0 0 auto";
    const host = document.querySelector(HALL_HOST); if (!host) return; host.appendChild(el); }
  const n = m.hallCount ?? (m.players || []).length;
  el.textContent = "👥 " + n + " in hall"; el.title = (m.humanCount ?? "") + " real player" + (m.humanCount === 1 ? "" : "s") + " + " + (m.houseCount ?? 0) + " House Players";
}
// ---- OLL-346: live server room behind Solo /play -------------------------------------------------------------
// /play opens (or re-opens) a live room and sits this phone in it as Player 1 + host, so Eyes Down / Next Ball /
// Auto-call / New Game drive the server draw, and anyone arriving from the Invite link plays the same live draw.
function liveSend(m) { if (live.on === false) return; if (live.host && live.host.readyState === 1) live.host.send(JSON.stringify(m)); else live.queue.push(["host", m]); }
function liveSendMe(m) { if (live.on === false) return; if (live.me && live.me.readyState === 1) live.me.send(JSON.stringify(m)); else live.queue.push(["me", m]); }
function wsUrl() { return (location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws"; }
function flushQueue() {
  const q = live.queue; live.queue = [];
  for (const [who, m] of q) (who === "host" ? liveSend : liveSendMe)(m);
}
function showLiveBall(n) {
  drum.kick(); A.tick(); A.ballTumble(0.6);
  setTimeout(() => { drum.setCalled(called); setBall(n); A.chime(); tv.setCalled(called, { ended: status === "over" }); paint(); setTimeout(() => sayBall(n), 400); }, 600);
}
function ssGet(k) { try { return sessionStorage.getItem(k); } catch { return null; } }
function ssSet(k, v) { try { sessionStorage.setItem(k, v); } catch {} }
function onHostMsg(m) {
  if (window.__pubBots) window.__pubBots.onMessage(m);
  if (m.t === "hosted") {
    live.code = m.code; ssSet("bingo90.soloRoom", m.code);
    live.pid = ssGet("bingo90.soloPid." + m.code);
    joinAsPlayer();
    return;
  }
  if (m.t !== "state" || !live.code) return;
  if (live.on === null) { live.on = true; clearTimeout(timer); }
  if (m.gameId !== live.gameId) {
    const first = live.gameId === null; live.gameId = m.gameId; live.lastN = null;
    if (!first) { tv.clearDabs(); setBall(null); stopWinLights(); A.betweenRoundsBell(); } // next round opens
  }
  if (m.status === "over" && status !== "over") window.__bingoFeedback?.onGameEnd?.(); // OLL-349
  called = m.called.slice(); stage = m.stage; status = m.status; caller = m.caller || caller;
  if (Number.isFinite(m.highlightDelayMs)) { try { localStorage.setItem("bingo90.highlightDelayMs", String(m.highlightDelayMs)); } catch {} tv.setHighlightDelay(m.highlightDelayMs); try { window.dispatchEvent(new CustomEvent("bingo90:highlightDelay", { detail: m.highlightDelayMs })); } catch {} }
  paintHall(m);
  if (default2Pending && live.pid) applyDefault2(document.querySelectorAll("#tickets .ticket-wrap").length || null);
  tv.stage = stage; tv.setCalled(called, { ended: status === "over" }); drum.setCalled(called);
  if (m.current != null && m.current !== live.lastN) { live.lastN = m.current; setBall(m.current); }
  if (m.current == null) live.lastN = null;
  if (status === "waiting" && !called.length) { CV.stopCaller(); CV.showLine($("callTxt"), "New game — pick your tickets, then press Eyes Down!"); }
  paint();
}
function onMeMsg(m) {
  if (m.t === "error") { console.warn("solo room:", m.msg); return; }
  if (m.t === "tickets") {
    live.pid = m.pid; ssSet("bingo90.soloPid." + live.code, m.pid);
    tv.setTickets(m.tickets); tv.setCalled(called || []); paint();
    applyDefault2(m.tickets.length);
  } else if (m.t === "eyesdown") {
    A.gong(); window.BingoAoa?.startBell(); const line = m.line + " " + BANTER.line1;
    CV.showLine($("callTxt"), line); CV.callOpener(line);
  } else if (m.t === "ball") { showLiveBall(m.n); }
  else if (m.t === "freshstart") { toast("📲 " + m.name + " joined — fresh game, new tickets for everyone!", 3200); }
  else if (m.t === "count_result") { if (!m.ok) toast(m.msg, 2800); }
  else if (m.t === "claim_result" && !m.ok) {
    if (m.falseCall) return; // hall-wide FALSE CALL banner + crowd lap covers it
    if (m.quiet) { A.playFalseCallPart1(); window.BingoAoa?.miss(); quietFalseCallToast(toast, m.msg); return; } // quick invalid claim: Part 1 buzzer only
    A.falseCallTwoParts(); toast(m.msg === BANTER.bogus ? "Not yet — false call! 🙈 " + m.msg : m.msg, 3000);
  }
  else if (m.t === "falsecall") { handleFalseCallBeat(m, { eyesDownSound: true }); }
  else if (m.t === "win") {
    const won = m.stage;
    window.BingoTurns?.winStage?.(won); A.winSound(won); window.BingoAoa?.win(won); celebrateWin(won, 6500); aoa.playTillKaChing(won >= 3 ? 6 : won >= 2 ? 5 : 4);
    const winnersS = Array.isArray(m.winners) && m.winners.length ? m.winners : [{ pid: m.pid, prize: m.prize }];
    const iWonS = winnersS.some(w => w.pid === live.pid);
    if (m.pid === live.pid || iWonS) tv.flashWin(m.ticketIndex ?? 0, won);
    if (iWonS) { const w = winnersS.find(w => w.pid === live.pid); creditWinOnce(m.gameId, won, w.prize ?? m.prize ?? 0, "Bingo · " + m.stageName); }
    winnerCelebration(m, { mine: iWonS, ms: 6000, avatarFallback: id => avatarById(id).img });
    CV.showLine($("callTxt"), m.line || BANTER["win" + won]); CV.callWin(BANTER["win" + won], won);
  }
}
// Finish the one-time 2-ticket upgrade for a live seat kept from before (the server remembers its old 1 ticket).
// Only while tickets can be changed (before Eyes Down / between games); mid-game it waits for the next between-games moment.
function applyDefault2(serverCount) {
  if (!default2Pending) return;
  if (serverCount == null) return;
  if (serverCount !== 1) { default2Pending = false; try { if (localStorage.getItem(DEFAULT2_FLAG) === "pending") localStorage.setItem(DEFAULT2_FLAG, "1"); } catch {} return; }
  if (called && called.length && status !== "over") return;
  default2Pending = false; try { if (localStorage.getItem(DEFAULT2_FLAG) === "pending") localStorage.setItem(DEFAULT2_FLAG, "1"); } catch {}
  me.count = 2; save();
  liveSendMe({ t: "tickets", count: 2 });
}
function joinAsPlayer() {
  const ws = new WebSocket(wsUrl()); live.me = ws;
  ws.onopen = () => { const wpS = getProfile(); ws.send(JSON.stringify({ t: "join", room: live.code, name: wpS.hasProfile && !(/^gav(in)?$/i.test(wpS.name) && !wpS.owner) ? wpS.name : "", avatar: me.avatar, count: me.count, pid: live.pid, selfie: wpS.selfie || undefined, ...ownerBits() })); flushQueue(); };
  ws.onmessage = e => onMeMsg(JSON.parse(e.data));
  ws.onclose = () => { if (live.me === ws && live.code) setTimeout(joinAsPlayer, 1500); };
}
function connectHost() {
  const saved = ssGet("bingo90.soloRoom") || "";
  const ws = new WebSocket(wsUrl()); live.host = ws;
  ws.onopen = () => { ws.send(JSON.stringify({ t: "host", room: saved || undefined })); live.queue.push(["host", { t: "falsecallcfg", cfg: loadFalseCallCfg() }]); if (SPEED_NAMES[me.speed] !== "slow") live.queue.push(["host", { t: "speed", speed: SPEED_NAMES[me.speed] }]); flushQueue(); };
  ws.onmessage = e => onHostMsg(JSON.parse(e.data));
  ws.onclose = () => { if (live.host === ws) setTimeout(connectHost, 1500); };
  ws.onerror = () => {};
}
// If the server can't be reached in 4s, fall back to the old in-browser solo game (Invite then opens /play).
setTimeout(() => { if (live.on === null) { live.on = false; live.queue = []; schedule(); paint(); } }, 4000);
connectHost();

// Owner dials for the false-call moment (Solo sound settings, behind the Owner PIN); synced to the live solo room.
mountFalseCallDials(document.querySelector(".psettings"), { sendCfg: cfg => liveSend({ t: "falsecallcfg", cfg }), isOwner: () => { try { return !!getProfile().owner; } catch { return false; } } });

// ---- 1-tap Pub Hall House Bots on solo /play (26 Dec 2026, JS47) ----
import("/js/pubBots.js?v=pub1").then(({ mountPubBots }) => {
  const left = document.querySelector(".pright");
  const ui = mountPubBots({ where: "play", send: liveSend, controlsHost: left, stripHost: left,
    ownerHost: document.querySelector(".psettings"), isOwner: () => { try { return !!getProfile().owner; } catch { return false; } } });
  // Tidy-up (26 Dec 2026): bot controls + owner dials live in the ⚙️ menu; the live screen keeps only the compact hall badge.
  const stages = document.getElementById("stages");
  if (stages && ui.strip) stages.after(ui.strip);
  // keep the pub strip clear of the fixed bottom dock
  const keepClear = () => { const dock = document.querySelector(".dock"); if (dock) document.body.style.paddingBottom = (dock.getBoundingClientRect().height + 28) + "px"; };
  setTimeout(keepClear, 200); window.addEventListener("resize", keepClear);
  window.__pubBots = ui;
});

// Highlight delay set on this phone's owner dial -> share it with the whole room (TV + every ticket) (JS47).
window.addEventListener("bingo90:highlightDelaySet", (e) => { try { liveSendMe({ t: "highlightDelay", ms: Number(e.detail), pin: "4444" }); } catch {} });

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
