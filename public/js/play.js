import { Drum, ballColour } from "/js/drum.js";
import { buildBoard, paintBoard } from "/js/board.js";
import { TicketView } from "/js/ticket-view.js";
import * as A from "/js/audio.js";
import { winOverlay, toast, hintOnce, winnerBanner } from "/js/fx.js";
import { AVATARS, avatarById } from "/shared/avatars.js";
import { makeDraw, generateTickets, verifyClaim, CALLS, BANTER, STAGES } from "/shared/bingo.js";
import { setupOptionsMenu, paintCounts } from "/js/options.js";

const $ = id => document.getElementById(id);
const drum = new Drum($("drum")); buildBoard($("board"));
const saved = JSON.parse(localStorage.getItem("bingo90.solo") || "{}");
let me = { avatar: saved.avatar || "gav", count: saved.count || 1, auto: saved.auto ?? true, speed: saved.speed ?? 7000 };
let caller = "old_bo", draw, called, stage, status, timer = null;
const tv = new TicketView($("tickets"), { onDab: () => A.dab() });
tv.onUndab = () => A.erase();
const save = () => localStorage.setItem("bingo90.solo", JSON.stringify(me));

function newGame() {
  clearTimeout(timer); draw = makeDraw(); called = []; stage = 1; status = "waiting";
  tv.stage = 1; tv.clearDabs(); tv.setTickets(generateTickets(me.count)); tv.setCalled([]);
  drum.setCalled([]); setBall(null); paint(); $("callTxt").textContent = "Press Eyes Down to start!";
}
function paint() {
  paintBoard($("board"), called);
  const el = $("stages"); el.innerHTML = "";
  [1, 2, 3].forEach((s, i) => { if (i) { const a = document.createElement("span"); a.className = "arrow"; a.textContent = "→"; el.appendChild(a); } const d = document.createElement("span"); d.className = "stage" + (s < stage || status === "over" ? " done" : s === stage ? " now" : ""); d.textContent = STAGES[s]; el.appendChild(d); });
  document.querySelectorAll(".spd").forEach(b => b.classList.toggle("sel", +b.dataset.speed === me.speed));
  paintCounts(me.count, 6);
  document.querySelectorAll("#avatarPick .avatar-pick").forEach(b => b.classList.toggle("sel", b.dataset.id === me.avatar));
  $("auto").textContent = "Auto-Dab: " + (me.auto ? "ON" : "OFF"); $("auto").classList.toggle("on", me.auto);
  $("callerImg").src = avatarById(caller).img;
  $("claim").classList.toggle("ready", status === "playing" && tv.canClaim(stage));
}
function setBall(n) { const c = $("cur"); c.textContent = n ?? "–"; c.style.setProperty("--c", n ? ballColour(n) : "#ffd23f"); c.classList.remove("pop"); void c.offsetWidth; c.classList.add("pop"); }
function say(t, slot) { $("callTxt").textContent = t; A.speak(t, slot); }
function schedule(extra = 0) { clearTimeout(timer); if (status === "playing" && me.speed) timer = setTimeout(nextBall, me.speed + extra); }
function nextBall() {
  if (status === "waiting") status = "playing";
  if (status !== "playing" || called.length >= 90) return;
  const n = draw[called.length]; called.push(n);
  drum.kick(); A.tick();
  setTimeout(() => { drum.setCalled(called); setBall(n); A.chime(); tv.setCalled(called); paint(); setTimeout(() => say(CALLS[n], String(n)), 400); }, 600);
  if (called.length % 10 === 0) caller = AVATARS[(AVATARS.findIndex(a => a.id === caller) + 1) % AVATARS.length].id;
  schedule();
}
$("start").onclick = () => { A.unlock(); if (status !== "waiting") return; status = "playing"; A.gong(); say(BANTER.eyesDown + " " + BANTER.line1, "eyesDown"); paint(); schedule(2500); };
$("next").onclick = () => { A.unlock(); clearTimeout(timer); nextBall(); };
$("newgame").onclick = () => newGame();
$("callerImg").onclick = () => { caller = AVATARS[(AVATARS.findIndex(a => a.id === caller) + 1) % AVATARS.length].id; paint(); };
document.querySelectorAll(".spd").forEach(b => b.onclick = () => { me.speed = +b.dataset.speed; save(); paint(); schedule(); });
document.querySelectorAll(".cnt").forEach(b => b.onclick = () => { if (called.length && status !== "over") { toast("Eyes down! You can change your tickets for the next game 🎟", 2600); return; } me.count = +b.dataset.c; save(); newGame(); });
$("auto").onclick = () => { me.auto = !me.auto; save(); tv.setAuto(me.auto); paint(); };
$("undo").onclick = () => { if (!tv.undoLast()) toast("Nothing to undo yet", 1200); };
$("claim").onclick = () => {
  A.unlock(); if (status !== "playing") return;
  const res = verifyClaim(tv.tickets, called, stage);
  if (!res.ok) { A.buzz(); toast(BANTER.bogus, 3000); return; }
  A.fanfare(stage); const won = stage;
  winnerBanner(won, avatarById(me.avatar).name);
  tv.flashWin(res.ticketIndex ?? 0, won);
  winOverlay({ title: won === 3 ? "FULL HOUSE!" : "BINGO! " + STAGES[won], sub: avatarById(me.avatar).name + " wins " + STAGES[won] + "! 🎉 (fun points only)", avatarImg: avatarById(me.avatar).img });
  say(BANTER["win" + won], "win" + won);
  if (won === 3) { status = "over"; clearTimeout(timer); } else { stage++; tv.stage = stage; tv.refresh(); schedule(5000); }
  paint();
};
const ap = $("avatarPick");
for (const a of AVATARS) { const b = document.createElement("button"); b.className = "avatar-pick"; b.dataset.id = a.id; b.innerHTML = '<img alt="" src="' + a.img + '"><span>' + a.name + "</span>"; b.onclick = () => { me.avatar = a.id; save(); paint(); }; ap.appendChild(b); }
document.querySelectorAll("[data-vol]").forEach(inp => { inp.value = Math.round(A.settings[inp.dataset.vol] * 100); inp.oninput = () => { A.settings[inp.dataset.vol] = inp.value / 100; A.saveSettings(); }; });
$("musicToggle").onclick = () => { if (A.musicPlaying()) A.stopMusic(); else A.startMusic(); $("musicToggle").textContent = "Music: " + (A.musicPlaying() ? "on" : "off"); };
A.loadVoiceSlots();
tv.autoDab = me.auto;
let opts = null;
function flashAuto() { $("auto").classList.toggle("flashFull", !!(opts && opts.flashAuto && called && called.length && tv.allDabbed())); }
tv.onChange = () => flashAuto();
setupOptionsMenu($("optsBtn"), "bingo90.opts", o => { opts = o; tv.setOptions({ autoSort: o.autoSort, togo: o.togo, big: o.big, lastCalled: o.lastCalled }); flashAuto(); });
newGame();
hintOnce("solocaller", "Tip: tap the caller to swap who's calling");
window.__bingoSolo = { tv, get called() { return called; }, get stage() { return stage; } };
