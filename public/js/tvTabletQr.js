// Tablet host layer (27 Dec 2026, JS47): QR closes on Eyes Down / New Game, X on the big QR,
// and an optional "My tickets" pop-up tab so the pad host can play in the same room while it keeps calling.
import { TicketView } from "/js/ticket-view.js?v=fit7";

const $ = id => document.getElementById(id);
const portrait = () => matchMedia("(max-width: 820px), (orientation: portrait)").matches;
const syncPortrait = () => document.body.classList.toggle("tqPortrait", portrait());
syncPortrait();
addEventListener("resize", syncPortrait);

const roomCode = () => ($("code") && $("code").textContent || "").trim().toUpperCase();
const popup = $("intervalQr");

function closePopup() { if (popup && !popup.hidden) popup.hidden = true; }
function hideLobbyQr() { if (portrait()) document.body.classList.add("tqHideLobbyQr"); }
function qrOff() { closePopup(); hideLobbyQr(); }

function addX(card, label, onClose) {
  if (!card || card.querySelector(":scope > .tqX")) return;
  const b = document.createElement("button");
  b.type = "button"; b.className = "tqX"; b.textContent = "✕";
  b.setAttribute("aria-label", label); b.dataset.testid = "qr-close";
  b.addEventListener("click", e => { e.stopPropagation(); onClose(); });
  card.appendChild(b);
}
addX(document.querySelector(".join .qrCard"), "Close the big QR code", hideLobbyQr);
addX(document.querySelector("#intervalQr .intervalQrCard"), "Close the QR pop-up", closePopup);

// Eyes Down: big QR goes off.
$("start")?.addEventListener("click", () => qrOff());

// New Game asks "Start a brand new game?" first; only hide the QR if the host says yes.
$("newgame")?.addEventListener("click", () => {
  const orig = window.confirm;
  let ok = null;
  window.confirm = function (msg) { const r = orig.call(window, msg); ok = r; return r; };
  setTimeout(() => { window.confirm = orig; if (ok) qrOff(); }, 0);
}, true);

// If the game starts some other way, still tuck the lobby QR away on the pad.
let lastPlaying = false;
setInterval(() => {
  const playing = $("start") && $("start").disabled;
  if (playing && !lastPlaying) qrOff();
  lastPlaying = !!playing;
}, 500);

// ---------- My tickets pop-up tab ----------
const playBtn = document.createElement("button");
playBtn.type = "button";
playBtn.className = "btn tqPlayBtn";
playBtn.id = "tqPlayBtn";
playBtn.dataset.testid = "tv-my-tickets";
playBtn.textContent = "🎟 My tickets";
playBtn.hidden = true;
const qrBtn = $("tvQrBtn");
if (qrBtn) qrBtn.after(playBtn); else document.querySelector("header.top")?.appendChild(playBtn);

const tab = document.createElement("div");
tab.className = "tqTab";
tab.id = "tqTab";
tab.hidden = true;
tab.setAttribute("role", "dialog");
tab.setAttribute("aria-label", "My Bingo tickets");
tab.innerHTML = '<div class="tqSheet"><button type="button" class="tqClose" id="tqClose" aria-label="Close my tickets" data-testid="my-tickets-close">✕</button>' +
  '<div class="tqHead"><div class="tqBall" id="tqBall">–</div><div><div class="tqTitle">🎟 My tickets</div><div class="tqNote" id="tqNote">The pad keeps calling while you play.</div></div></div>' +
  '<div class="tqCount" id="tqCount"><span>Tickets:</span></div>' +
  '<div class="tqBody"><div id="tqTickets"></div></div>' +
  '<div class="tqFoot"><button type="button" class="btn pink" id="tqClaim">BINGO! CLAIM</button></div></div>';
document.body.appendChild(tab);

const view = new TicketView($("tqTickets"), {});
let pws = null, joined = false, pstate = null, wantJoin = false, myCount = 2;
const pidKey = () => "bingo90.tabletpid." + roomCode();

function hostName() {
  try {
    const me = JSON.parse(localStorage.getItem("bingo90.me") || "{}");
    const n = String(me.name || "").trim();
    if (n && !/^(gav|gavin|you)$/i.test(n)) return n.slice(0, 16);
  } catch {}
  return "Tablet";
}

function note(t) { $("tqNote").textContent = t; }

function paintCount() {
  const box = $("tqCount");
  box.querySelectorAll("button").forEach(b => b.remove());
  const can = !pstate || pstate.canChangeTickets !== false;
  for (let c = 1; c <= 6; c++) {
    const b = document.createElement("button");
    b.type = "button"; b.textContent = String(c); b.classList.toggle("sel", c === myCount);
    b.disabled = !can;
    b.onclick = () => { myCount = c; if (pws && pws.readyState === 1) pws.send(JSON.stringify({ t: "tickets", count: c })); paintCount(); };
    box.appendChild(b);
  }
}
paintCount();

function connectPlayer() {
  const code = roomCode();
  if (!code || code.includes("·")) { wantJoin = true; return; }
  if (pws && (pws.readyState === 0 || pws.readyState === 1)) return;
  pws = new WebSocket((location.protocol === "https:" ? "wss://" : "ws://") + location.host + "/ws");
  pws.onopen = () => {
    let pid = null;
    try { pid = localStorage.getItem(pidKey()); } catch {}
    pws.send(JSON.stringify({ t: "join", room: code, name: hostName(), count: myCount, pid: pid || undefined }));
  };
  pws.onmessage = e => {
    let m; try { m = JSON.parse(e.data); } catch { return; }
    if (m.t === "tickets") {
      joined = true;
      try { localStorage.setItem(pidKey(), m.pid); } catch {}
      myCount = m.count || m.tickets.length || myCount;
      view.setTickets(m.tickets);
      paintCount();
      note("You're in as " + m.name + ". Tap a number to dab it.");
    } else if (m.t === "state") {
      pstate = m;
      view.setCalled(m.called || [], { ended: m.status === "over" });
      $("tqBall").textContent = m.current == null ? "–" : String(m.current);
      paintCount();
      if (m.status === "waiting" && !(m.called || []).length) note("Waiting for Eyes Down. The pad keeps calling.");
      else if (m.status === "over") note("Game over. Fresh tickets come with New Game.");
    } else if (m.t === "ball") {
      $("tqBall").textContent = String(m.n);
    } else if (m.t === "claim_result") {
      note(m.ok ? "Bingo! 🎉" : (m.msg || "Not yet — check your numbers"));
    } else if (m.t === "error") {
      note(m.msg || "Could not join");
    }
  };
  pws.onclose = () => { if (joined || wantJoin) setTimeout(connectPlayer, 1500); };
}

function openTab() {
  tab.hidden = false;
  closePopup();
  // Join only when the host asks to play, and only before Eyes Down or between games,
  // so opening mid-game never restarts the room.
  const inPlay = document.body.dataset.bingoPhase === "play";
  if (!joined) {
    if (!inPlay) { wantJoin = true; connectPlayer(); note("Getting your tickets…"); }
    else note("Open My tickets before Eyes Down, or after the game, to play this room.");
  }
}
function closeTab() { tab.hidden = true; }

playBtn.onclick = () => { if (tab.hidden) openTab(); else closeTab(); };
$("tqClose").onclick = closeTab;
$("tqClaim").onclick = () => {
  if (!joined || !pws || pws.readyState !== 1) { note("Open My tickets before Eyes Down to play."); return; }
  pws.send(JSON.stringify({ t: "claim", stage: pstate ? pstate.stage : undefined }));
};

// Show the choice once the hall is open (portrait pad only).
const showChoice = () => { if (!$("opener") && portrait()) playBtn.hidden = false; };
setInterval(showChoice, 600);
showChoice();

// If the host asked to play while the room code was not ready, join as soon as it is.
setInterval(() => { if (wantJoin && !joined && portrait()) connectPlayer(); }, 800);


// Room code sits just above the friends' / players' names, and stays there when the big QR is closed.
// Beside it, show the initials of both parties (the pad host and the friends who joined), without changing the room code itself.
(() => {
  const join = document.querySelector(".join");
  const roomEl = document.querySelector(".roomCode");
  const players = $("players");
  if (!join || !roomEl || !players) return;
  const row = document.createElement("div");
  row.className = "tqRoomRow";
  row.dataset.testid = "room-near-names";
  join.insertBefore(row, players);
  const home = document.createComment("room-code-home");
  roomEl.before(home);
  const placeRoom = () => {
    if (portrait()) { if (roomEl.parentElement !== row) row.prepend(roomEl); }
    else if (roomEl.previousSibling !== home) home.after(roomEl);
  };
  placeRoom();
  addEventListener("resize", placeRoom);
  const ini = document.createElement("span");
  ini.className = "tqInitials";
  ini.id = "tqInitials";
  ini.dataset.testid = "party-initials";
  row.appendChild(ini);

  const initialOf = name => {
    const t = String(name || "").trim();
    const m = t.match(/[A-Za-z0-9]/);
    return m ? m[0].toUpperCase() : "";
  };
  const hostInitial = () => initialOf(hostName()) || "T";
  let locked = "";
  const lockKey = () => "bingo90.partyInitials." + roomCode();
  try { locked = sessionStorage.getItem(lockKey()) || ""; } catch {}

  const paintInitials = () => {
    const code = roomCode();
    if (!code || code.includes("·")) return;
    if (!locked) { try { locked = sessionStorage.getItem(lockKey()) || ""; } catch {} }
    const humans = [...players.querySelectorAll('.badge[data-kind="human"] span:last-child')]
      .map(el => el.textContent.replace(/\s*[×x].*$/, "").trim())
      .filter(Boolean);
    const host = hostName();
    const friend = humans.find(n => n.toLowerCase() !== host.toLowerCase() && n.toLowerCase() !== "tablet");
    if (!locked && friend) {
      locked = hostInitial() + initialOf(friend);
      try { sessionStorage.setItem(lockKey(), locked); } catch {}
    }
    const shown = locked || (hostInitial() + "·");
    ini.textContent = shown;
    ini.title = locked ? "Initials of both parties" : "Host initial — friend's initial appears when they join";
    ini.setAttribute("aria-label", ini.title + ": " + shown);
  };
  new MutationObserver(paintInitials).observe(players, { childList: true, subtree: true });
  setInterval(paintInitials, 800);
  paintInitials();
})();
