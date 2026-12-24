import { aoa, addFairgroundControl, mountBingoVolumePill } from "/js/aoaBingo.js?v=ios1";
import { Drum, ballColour } from "/js/drum.js";
import { buildBoard, paintBoard } from "/js/board.js";
import * as A from "/js/audio.js?v=ios1";
import * as CV from "/js/caller-voice.js?v=ios1"; // OLL-355 British caller voice + crowd call-and-response (synth only)
import { winOverlay, toast, hintOnce, winnerBanner } from "/js/fx.js";
import { AVATARS, avatarById } from "/shared/avatars.js";
import { STAGES, BANTER } from "/shared/bingo.js";
import { bindInviteButton } from "/js/inviteShare.js";

const $ = id => document.getElementById(id);
const drum = new Drum($("drum"));
buildBoard($("board"));
let state = null, ws = null, code = sessionStorage.getItem("bingo90.room") || new URLSearchParams(location.search).get("room") || "";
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
  for (const id of ["openerQr", "intervalQrImg"]) { const el = $(id); if (el) el.src = $("qr").src; }
  for (const id of ["openerCode", "intervalCode"]) { const el = $(id); if (el) el.textContent = code; }
}
// Between-games / lobby interval: big "Scan to join next game" card once the game is over,
// shown after the Full House celebration has cleared; tucked away while balls are drawing.
let intervalTimer = null, lastStatus = null;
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
  const house = players.filter(p => p.isHouse);
  let shown = players;
  if (house.length) {
    const humans = players.filter(p => !p.isHouse);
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
    b.className = "badge" + (p.online ? "" : " off"); b.innerHTML = '<img alt="" src="' + a.img + '"><span></span>';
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
  while (visible > 0 && !fits()) { visible--; chips[visible].hidden = true; more.textContent = "+" + (total - visible) + " more"; }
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
  if (m.t === "hosted") { code = m.code; sessionStorage.setItem("bingo90.room", code); paintQR(); }
  else if (m.t === "state") {
    const first = !state; state = m;
    updateIntervalQr(m);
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
  else if (m.t === "eyesdown") { A.gong(); CV.showLine($("bubble"), m.line + " " + BANTER.line1); { const c = $("caller"); c.classList.remove("talk"); void c.offsetWidth; c.classList.add("talk"); } CV.callOpener(m.line + " " + BANTER.line1); drum.kick(); }
  else if (m.t === "ball") {
    drum.kick(); A.tick(); A.ballTumble(0.7); // hollow bingo balls rattle in the cage, chute-pop lands with the ball
    setTimeout(() => {
      drum.setCalled(state ? [...state.called] : [m.n]); showBall(m.n); A.chime();
      setTimeout(() => talkBall(m.n, m.call), 450);
      if ($("rotate").checked && ++ballsSinceCaller >= 10) { ballsSinceCaller = 0; const i = AVATARS.findIndex(a => a.id === (state && state.caller)); send({ t: "caller", caller: AVATARS[(i + 1) % AVATARS.length].id }); }
    }, 700);
  }
  else if (m.t === "checking") { talk(m.name + " says BINGO! " + m.line, "checking"); }
  else if (m.t === "bogus") { A.buzz(); talk("Sorry " + m.name + ". " + m.line, "bogus"); }
  else if (m.t === "freshstart") { toast("📲 " + m.name + " joined — fresh game, everyone gets new tickets!", 3200); }
  else if (m.t === "win") {
    A.fanfare(m.stage); if (m.stage >= 3) { aoa.playCashDrawer(); aoa.playCoinTrough(12); } else aoa.playCoinClink(3);
    if (m.stage >= 2) aoa.playCoinCascade(m.stage >= 3); else aoa.playCoinClink(3);
    { const winText = m.line + " " + m.name + " wins " + m.stageName + "!" + (m.stage === 1 ? " " + BANTER.line2 : m.stage === 2 ? " " + BANTER.full : "");
      // OLL-355: spoken winner announcement + pub crowd cheer/clap burst (bigger on Full House).
      CV.showLine($("bubble"), winText); CV.callWin(winText, m.stage); }
    winnerBanner(m.stage, m.name + " wins " + m.stageName + "!");
    winOverlay({ title: m.stage === 3 ? "FULL HOUSE!" : "BINGO! " + m.stageName, sub: m.name + " wins " + m.stageName + "! 🎉 (fun points only)", avatarImg: avatarById(m.avatar).img });
  }
}

// controls
$("start").onclick = () => { A.unlock(); aoa.playTokenDrop(); send({ t: "start" }); };
$("next").onclick = () => { A.unlock(); send({ t: "next" }); };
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
$("openHall").onclick = () => { A.unlock(); A.startMusic(); $("musicToggle").textContent = "Music: on"; $("opener").remove(); talk("Welcome to the seaside bingo hall! Scan the QR code to grab your ticket.", "welcome"); hintOnce("tvcaller", "Tip: tap the caller to swap who's calling"); };
window.__bingoTV = { get state() { return state; }, get code() { return code; }, joinUrl };
resolveBase().then(() => { paintQR(); connect(); });

// One-tap Invite Friend: shares the phone ticket join link for this hall.
bindInviteButton($("inviteFriend"), "Seaside 90-Ball Bingo", () => (code ? location.origin + "/ticket?room=" + code : ""));

addFairgroundControl(document.querySelector(".aoaFairSlot"));
mountBingoVolumePill($("bingoVolSlot"), { showMusic: true });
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
    join.classList.toggle("qrTucked", (playing && narrow()) || popOpen); // never two QRs at once
    if (playing && !wasPlaying && narrow()) window.scrollTo(0, 0);
    wasPlaying = playing;
  }, 400);
})();
