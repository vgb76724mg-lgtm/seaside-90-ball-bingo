// Shared visual helpers: confetti, win overlay, toast, first-time hints.
export function toast(msg, ms = 2600) {
  let el = document.querySelector(".toast");
  if (!el) { el = document.createElement("div"); el.className = "toast"; document.body.appendChild(el); }
  el.textContent = msg; el.classList.add("show");
  clearTimeout(el._t); el._t = setTimeout(() => el.classList.remove("show"), ms);
}
export function confetti(n = 140) {
  const layer = document.createElement("div"); layer.className = "confetti";
  const cols = ["#ffd23f", "#ff4f9a", "#18c3b8", "#ffffff", "#7cf06b", "#ff8a1f"];
  for (let i = 0; i < n; i++) {
    const s = document.createElement("i");
    s.style.left = Math.random() * 100 + "vw"; s.style.background = cols[i % cols.length];
    s.style.animationDelay = Math.random() * 0.8 + "s"; s.style.animationDuration = 2.2 + Math.random() * 1.8 + "s";
    s.style.transform = "rotate(" + Math.random() * 360 + "deg)";
    layer.appendChild(s);
  }
  document.body.appendChild(layer); setTimeout(() => layer.remove(), 5200);
}
export function winOverlay({ title, sub, avatarImg, ms = 5500 }) {
  const el = document.createElement("div"); el.className = "win-overlay";
  el.innerHTML = '<div class="win-card">' + (avatarImg ? '<img class="win-avatar" alt="" src="' + avatarImg + '">' : "") + '<div class="win-title"></div><div class="win-sub"></div></div>';
  el.querySelector(".win-title").textContent = title; el.querySelector(".win-sub").textContent = sub || "";
  el.addEventListener("click", () => el.remove());
  document.body.appendChild(el); confetti(); setTimeout(() => el.remove(), ms);
}
/** A 2-second hint shown once per device, never repeated. */
export function hintOnce(key, msg) {
  const k = "bingo90.hint." + key; if (localStorage.getItem(k)) return;
  localStorage.setItem(k, "1"); toast(msg, 2000);
}

const WIN_LABEL = { 1: "1 LINE WINNER!", 2: "2 LINES WINNER!", 3: "FULL HOUSE WINNER!" };
/** Bright flashing gold/pink winner banner. */
export function winnerBanner(stage, name, ms = 7000) {
  const el = document.getElementById("winnerBanner"); if (!el) return;
  el.innerHTML = "";
  const a = document.createElement("div"); a.className = "wb-title"; a.textContent = "🏆 " + (WIN_LABEL[stage] || "WINNER!") + " 🏆";
  const b = document.createElement("div"); b.className = "wb-name"; b.textContent = name ? name : "";
  el.append(a, b); el.hidden = false; el.classList.remove("flash"); void el.offsetWidth; el.classList.add("flash");
  clearTimeout(el._t); el._t = setTimeout(() => { el.hidden = true; }, ms);
}
