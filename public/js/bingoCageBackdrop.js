// Bingo ball-cage backdrop (Gavin, 27 Dec 2026, JS47): a large, realistic round bingo cage full of glossy numbered
// balls tumbling around, drawn behind the tickets on solo /play and multiplayer /ticket phones. Isolated layer:
// one fixed canvas, pointer-events none, paused when the page is hidden or the pause/menu is open.
// Player settings (Ticket options): show backdrop, animate it. Owner dials (PIN 4444): cage size, see-through strength,
// spin speed, balls in the cage.
import { ballColour } from "/js/drum.js";

const P_KEY = "bingo90.cageBackdrop.player";
const O_KEY = "bingo90.cageBackdrop.owner";
const P_DEF = { show: true, animate: true };
const O_DEF = { size: 100, strength: 70, speed: 100, balls: 36 };
const O_RANGE = { size: [60, 150], strength: [20, 100], speed: [0, 250], balls: [12, 60] };

function load(key, def) {
  let s = {}; try { s = JSON.parse(localStorage.getItem(key) || "{}") || {}; } catch {}
  const o = { ...def };
  for (const k of Object.keys(def)) {
    if (typeof def[k] === "boolean" && typeof s[k] === "boolean") o[k] = s[k];
    if (typeof def[k] === "number" && Number.isFinite(s[k])) o[k] = Math.max(O_RANGE[k][0], Math.min(O_RANGE[k][1], s[k]));
  }
  return o;
}
function save(key, o) { try { localStorage.setItem(key, JSON.stringify(o)); } catch {} }
let player = load(P_KEY, P_DEF);
let owner = load(O_KEY, O_DEF);

const isPhone = () => window.matchMedia("(max-width: 820px)").matches;
const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");

let canvas = null, g = null, raf = 0, last = 0, rot = 0, balls = [], W = 0, H = 0, dpr = 1;
let cage = { cx: 0, cy: 0, R: 100 };

function makeBalls() {
  const n = owner.balls;
  const nums = Array.from({ length: 90 }, (_, i) => i + 1).sort(() => Math.random() - 0.5).slice(0, n);
  balls = nums.map(num => {
    // position inside the disc, biased toward the lower half like balls resting in a cage
    const a = Math.random() * Math.PI * 2;
    const rr = Math.sqrt(Math.random()) * 0.86;
    let x = Math.cos(a) * rr, y = Math.sin(a) * rr;
    const d = Math.hypot(x, y); if (d > 0.86) { x *= 0.86 / d; y *= 0.86 / d; }
    return { num, x, y, vx: (Math.random() - 0.5) * 0.5, vy: (Math.random() - 0.5) * 0.5, depth: 0.75 + Math.random() * 0.35, spin: Math.random() * 6 };
  });
}

function resize() {
  dpr = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth; H = innerHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  canvas.style.width = W + "px"; canvas.style.height = H + "px";
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  place();
}

// Cage sits centred on the ticket area, big enough to spill out around the tickets.
function place() {
  const t = document.getElementById("tickets");
  let cy = H * 0.52, top = H * 0.2, bot = H * 0.85;
  if (t && t.getBoundingClientRect().height > 20) {
    const r = t.getBoundingClientRect();
    top = r.top; bot = r.bottom;
    // centre on the tickets themselves so the round cage sits behind them (Gavin: backdrop, tickets over it)
    const wraps = [...t.querySelectorAll(".ticket-wrap")].filter(w => !w.hidden).slice(0, 3);
    if (wraps.length) { top = wraps[0].getBoundingClientRect().top; bot = wraps[wraps.length - 1].getBoundingClientRect().bottom; }
    cy = (top + bot) / 2;
  }
  const base = Math.max(W * 0.62, (bot - top) * 0.62);
  cage = { cx: W / 2, cy, R: base * owner.size / 100 };
  // Approved phone layout (Gavin, 27 Dec 2026, JS47): with 1-2 tickets the big cage reaches down to the bottom dock.
  if (document.body.classList.contains("bplFew")) {
    const dock = document.querySelector(".dock");
    if (dock && dock.getClientRects().length) {
      const bottom = dock.getBoundingClientRect().top - 14, upper = 100;
      if (bottom - upper > 120) cage = { cx: W / 2, cy: (upper + bottom) / 2, R: (bottom - upper) / 2 * owner.size / 100 };
    }
  }
}

function drawBall(x, y, r, n, depth) {
  const col = ballColour(n);
  // shadow
  g.fillStyle = "rgba(0,0,0,.28)"; g.beginPath(); g.ellipse(x + r * 0.12, y + r * 0.18, r * 0.95, r * 0.85, 0, 0, Math.PI * 2); g.fill();
  // body: glossy sphere
  const grd = g.createRadialGradient(x - r * 0.38, y - r * 0.42, r * 0.08, x, y, r);
  grd.addColorStop(0, "#ffffff"); grd.addColorStop(0.22, col); grd.addColorStop(0.78, col); grd.addColorStop(1, "#0b0b14");
  g.fillStyle = grd; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
  // white number disc
  g.fillStyle = "#fbfbf6"; g.beginPath(); g.arc(x, y, r * 0.56, 0, Math.PI * 2); g.fill();
  g.fillStyle = "rgba(0,0,0,.18)"; g.beginPath(); g.arc(x + r * 0.04, y + r * 0.06, r * 0.56, 0.2, Math.PI - 0.2); g.fill();
  g.fillStyle = "#fbfbf6"; g.beginPath(); g.arc(x, y - r * 0.02, r * 0.52, 0, Math.PI * 2); g.fill();
  if (r >= 7) {
    g.fillStyle = "#141414"; g.font = "900 " + Math.round(r * 0.62) + "px Arial, system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(n), x, y + r * 0.03);
  }
  // specular highlight
  g.fillStyle = "rgba(255,255,255," + (0.75 * depth).toFixed(2) + ")";
  g.beginPath(); g.ellipse(x - r * 0.36, y - r * 0.42, r * 0.26, r * 0.15, -0.6, 0, Math.PI * 2); g.fill();
}

function draw() {
  g.clearRect(0, 0, W, H);
  const { cx, cy, R } = cage;
  const strength = owner.strength / 100;
  g.save();
  g.globalAlpha = strength;
  // glass bowl
  const glass = g.createRadialGradient(cx - R * 0.35, cy - R * 0.4, R * 0.1, cx, cy, R);
  glass.addColorStop(0, "rgba(190,225,255,.22)"); glass.addColorStop(0.7, "rgba(80,140,210,.12)"); glass.addColorStop(1, "rgba(20,40,80,.30)");
  g.fillStyle = glass; g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.fill();
  // back rim shading
  // balls (sorted by y so lower balls overlap upper ones)
  const br = R * (owner.balls > 40 ? 0.085 : 0.1);
  const order = balls.slice().sort((a, b) => a.y - b.y);
  for (const b of order) drawBall(cx + b.x * R, cy + b.y * R, br * b.depth, b.num, b.depth);
  // cage wires: latitude-ish rings and curved ribs, rotating
  g.save();
  g.beginPath(); g.arc(cx, cy, R * 0.985, 0, Math.PI * 2); g.clip();
  g.lineWidth = Math.max(2, R * 0.012);
  g.strokeStyle = "rgba(226,184,84,.55)";
  for (let k = 0; k < 10; k++) {
    const a = rot + k * Math.PI / 5;
    const sx = Math.cos(a); // rib seen at an angle: ellipse width varies
    g.beginPath();
    g.ellipse(cx, cy, Math.abs(sx) * R, R, 0, 0, Math.PI * 2);
    g.globalAlpha = strength * (sx >= 0 ? 0.55 : 0.22);
    g.stroke();
  }
  g.globalAlpha = strength;
  for (const fy of [-0.62, -0.25, 0.25, 0.62]) {
    const yy = cy + fy * R, hw = Math.sqrt(1 - fy * fy) * R;
    g.beginPath(); g.ellipse(cx, yy, hw, hw * 0.16, 0, 0, Math.PI * 2); g.stroke();
  }
  g.restore();
  // brass rim
  const rim = g.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  rim.addColorStop(0, "#fff1b0"); rim.addColorStop(0.25, "#e0b24a"); rim.addColorStop(0.5, "#a8741f"); rim.addColorStop(0.75, "#f0c860"); rim.addColorStop(1, "#8a5a14");
  g.lineWidth = Math.max(6, R * 0.055); g.strokeStyle = rim;
  g.beginPath(); g.arc(cx, cy, R, 0, Math.PI * 2); g.stroke();
  g.lineWidth = Math.max(1.5, R * 0.012); g.strokeStyle = "rgba(255,245,200,.7)";
  g.beginPath(); g.arc(cx, cy, R + g.lineWidth * 1.6, Math.PI * 1.05, Math.PI * 1.55); g.stroke();
  // glass reflection streak
  g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = R * 0.06; g.lineCap = "round";
  g.beginPath(); g.arc(cx, cy, R * 0.8, Math.PI * 1.12, Math.PI * 1.38); g.stroke();
  // hub
  g.fillStyle = "#f2c95a"; g.beginPath(); g.arc(cx, cy, R * 0.045, 0, Math.PI * 2); g.fill();
  g.restore();
}

function step(dt) {
  const sp = owner.speed / 100;
  rot += dt * 0.35 * sp;
  const br = owner.balls > 40 ? 0.085 : 0.1;
  for (const b of balls) {
    // carried round by the spinning cage, with gravity pulling down and a little jitter
    const tx = -b.y, ty = b.x; // tangent
    b.vx += (tx * 0.9 * sp - b.vx) * Math.min(1, dt * 1.2) + (Math.random() - 0.5) * dt * 1.5;
    b.vy += (ty * 0.9 * sp - b.vy) * Math.min(1, dt * 1.2) + 1.6 * dt + (Math.random() - 0.5) * dt * 1.5;
    b.x += b.vx * dt; b.y += b.vy * dt;
    const lim = 0.9 - br * b.depth;
    const d = Math.hypot(b.x, b.y);
    if (d > lim) {
      const nx = b.x / d, ny = b.y / d;
      b.x = nx * lim; b.y = ny * lim;
      const vn = b.vx * nx + b.vy * ny;
      if (vn > 0) { b.vx -= 1.5 * vn * nx; b.vy -= 1.5 * vn * ny; }
    }
  }
  // simple ball-ball separation
  const minD = br * 1.7;
  for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
    const a = balls[i], c = balls[j];
    const dx = c.x - a.x, dy = c.y - a.y, d = Math.hypot(dx, dy);
    if (d > 0 && d < minD) {
      const push = (minD - d) / 2, nx = dx / d, ny = dy / d;
      a.x -= nx * push; a.y -= ny * push; c.x += nx * push; c.y += ny * push;
    }
  }
}

function active() {
  if (!player.show || !isPhone()) return false;
  const gs = document.getElementById("gameScreen");
  if (gs && gs.hidden) return false;
  return true;
}
function shouldRun() {
  return active() && player.animate && !reduced.matches && !document.hidden &&
    !document.documentElement.classList.contains("aoaPzOpen") && owner.speed > 0;
}
function loop(t) {
  raf = 0;
  if (!shouldRun()) { last = 0; return; }
  if (t - last >= 32) { // ~30 fps is plenty for a backdrop
    const dt = last ? Math.min(0.1, (t - last) / 1000) : 0.033;
    last = t;
    place();
    step(dt);
    draw();
  }
  raf = requestAnimationFrame(loop);
}
function refresh() {
  if (!canvas) return;
  const on = active();
  if (canvas.hidden !== !on) canvas.hidden = !on; // only write on change: rewriting hidden re-triggers observers forever
  if (document.body.classList.contains("cageBackdropOn") !== on) document.body.classList.toggle("cageBackdropOn", on);
  if (!on) { if (raf) cancelAnimationFrame(raf); raf = 0; return; }
  resize();
  if (balls.length !== owner.balls) makeBalls();
  draw();
  if (shouldRun() && !raf) { last = 0; raf = requestAnimationFrame(loop); }
  if (!shouldRun() && raf) { cancelAnimationFrame(raf); raf = 0; }
}

// ---------- settings UI inside Ticket options ----------
function mountSettings() {
  const card = document.querySelector("#optsMenu .optsCard");
  if (!card || card.querySelector("#cageBackdropOpts")) return;
  const box = document.createElement("div");
  box.id = "cageBackdropOpts";
  const row = (id, label, hint) => '<button type="button" class="optRow" id="' + id + '" role="switch" data-testid="' + id + '"><span><b>' + label + '</b><small>' + hint + '</small></span><span class="sw"></span></button>';
  box.innerHTML = row("cageShow", "🎱 Ball cage backdrop", "Big bingo cage of balls behind your tickets") +
    row("cageAnim", "🎡 Cage animation", "Balls tumble around inside the cage") +
    '<div id="cageOwner" style="margin:6px 0 2px;color:#fff;font-weight:800">' +
    '<button type="button" class="btn" id="cagePinBtn" style="width:100%;min-height:40px;font-size:15px;opacity:.85">🔒 Owner PIN (ball cage)</button>' +
    '<div id="cagePinRow" hidden style="gap:6px;align-items:center;justify-content:center;margin-top:6px"><input type="password" id="cagePin" inputmode="numeric" maxlength="12" placeholder="Owner PIN" aria-label="Owner PIN" style="flex:1;min-height:40px;font-size:18px;border-radius:10px;padding:0 8px"><button type="button" class="btn" id="cagePinGo" style="min-height:40px">Unlock</button></div>' +
    '<small id="cagePinErr" style="display:block;color:#ff9a9a;text-align:center"></small>' +
    '<div id="cageDials" hidden style="margin-top:6px;padding:10px 12px;border-radius:16px;background:#ffffff14;border:2px solid #ffd23f88">' +
    [["size", "Cage size", "%"], ["strength", "Backdrop strength", "%"], ["speed", "Spin speed", "%"], ["balls", "Balls in cage", ""]].map(([k, l, u]) =>
      '<label for="cage_' + k + '" style="display:flex;justify-content:space-between;gap:8px;font-size:16px;margin-top:4px"><span>' + l + '</span><output id="cage_' + k + '_out" style="color:#ffd23f;font-weight:900"></output></label>' +
      '<input type="range" id="cage_' + k + '" min="' + O_RANGE[k][0] + '" max="' + O_RANGE[k][1] + '" step="' + (k === "balls" ? 1 : 5) + '" style="width:100%;min-height:36px" aria-label="' + l + '">').join("") +
    '</div></div>';
  const anchor = card.querySelector("#hlDelayOwner");
  if (anchor) card.insertBefore(box, anchor); else card.appendChild(box);
  const $ = id => box.querySelector("#" + id);
  let unlocked = false;
  try { unlocked = sessionStorage.getItem("bingo90.cageOwner") === "1"; } catch {}
  const paint = () => {
    for (const [id, on] of [["cageShow", player.show], ["cageAnim", player.animate]]) {
      const b = $(id); b.classList.toggle("on", on); b.setAttribute("aria-checked", String(on)); b.querySelector(".sw").textContent = on ? "ON" : "OFF";
    }
    $("cageAnim").disabled = !player.show;
    $("cagePinBtn").hidden = unlocked;
    $("cageDials").hidden = !unlocked;
    for (const k of Object.keys(O_DEF)) { $("cage_" + k).value = String(owner[k]); $("cage_" + k + "_out").textContent = owner[k] + (k === "balls" ? "" : "%"); }
  };
  $("cageShow").onclick = () => { player.show = !player.show; save(P_KEY, player); paint(); refresh(); };
  $("cageAnim").onclick = () => { player.animate = !player.animate; save(P_KEY, player); paint(); refresh(); };
  $("cagePinBtn").onclick = () => { $("cagePinRow").hidden = false; $("cagePinRow").style.display = "flex"; $("cagePin").focus(); };
  const unlock = () => {
    if (String($("cagePin").value || "").trim() !== "4444") { $("cagePinErr").textContent = "Wrong PIN"; return; }
    unlocked = true; try { sessionStorage.setItem("bingo90.cageOwner", "1"); } catch {}
    $("cagePinErr").textContent = ""; $("cagePin").value = ""; $("cagePinRow").hidden = true; $("cagePinRow").style.display = "none"; paint();
  };
  $("cagePinGo").onclick = unlock;
  $("cagePin").onkeydown = e => { if (e.key === "Enter") { e.preventDefault(); unlock(); } };
  for (const k of Object.keys(O_DEF)) $("cage_" + k).oninput = () => {
    if (!unlocked) return;
    owner[k] = Number($("cage_" + k).value);
    save(O_KEY, owner);
    if (k === "balls") makeBalls();
    paint(); refresh();
  };
  paint();
}

function boot() {
  if (!document.body.classList.contains("phone")) return;
  canvas = document.createElement("canvas");
  canvas.id = "cageBackdrop"; canvas.setAttribute("aria-hidden", "true");
  g = canvas.getContext("2d");
  document.body.insertBefore(canvas, document.body.firstChild);
  makeBalls();
  refresh();
  mountSettings();
  const mo = new MutationObserver(() => { mountSettings(); refresh(); });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  mo.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("resize", refresh);
  window.addEventListener("scroll", () => { if (!shouldRun() && active()) { place(); draw(); } }, { passive: true });
  window.addEventListener("storage", e => { if (e.key === P_KEY) player = load(P_KEY, P_DEF); if (e.key === O_KEY) owner = load(O_KEY, O_DEF); refresh(); });
  window.__bingoCageBackdrop = { refresh, state: () => ({ player, owner, running: !!raf, hidden: canvas.hidden }) };
}
if (document.body) boot(); else document.addEventListener("DOMContentLoaded", boot);
