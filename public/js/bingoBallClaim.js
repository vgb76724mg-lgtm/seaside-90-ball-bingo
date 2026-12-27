// Current ball over the pink BINGO! CLAIM button (Gavin, 27 Dec 2026, JS47).
// Isolated layer for solo /play and multiplayer /ticket phones, all ticket counts.
// The whole current ball sits over the top-right corner of the CLAIM button. It is a pointer-events:none copy,
// so a tap on the ball still presses CLAIM. The real ball is only hidden while the copy is shown. No pause added.
// Remove this file + its <script> tags to revert.
(function () {
  "use strict";
  if (window.__bingoBallClaim) return;
  const css = `
@media (max-width:820px){
  body.phone.bbcOn #cur{visibility:hidden !important}
  body.phone.bbcOn #bplBallClone{display:none !important}
  #bbcBall{position:fixed !important;z-index:46 !important;pointer-events:none !important;margin:0 !important;transform:none !important;
    box-shadow:0 5px 14px #000a;animation:none !important;visibility:visible !important}
  #bbcBall[hidden]{display:none !important}
}`;
  const isPhone = () => matchMedia("(max-width:820px)").matches;
  function inGame() {
    const gs = document.getElementById("gameScreen");
    if (gs && gs.hidden) return false;
    return true;
  }
  function menuOpen() {
    if (document.documentElement.classList.contains("aoaPzOpen")) return true;
    if (document.getElementById("aoaFriendPop")) return true;
    for (const id of ["optsMenu", "aoaPauseMenu", "ticketsPopup", "tkPop"]) {
      const m = document.getElementById(id);
      if (m && !m.hidden && m.getClientRects().length) return true;
    }
    return false;
  }
  let ball = null;
  function hide() {
    document.body.classList.remove("bbcOn");
    if (ball && !ball.hidden) ball.hidden = true;
  }
  function update() {
    if (!document.body || !document.body.classList.contains("phone")) return;
    const cur = document.getElementById("cur");
    const claim = document.getElementById("claim");
    const dockCall = document.getElementById("dockCall");
    const started = !dockCall || dockCall.hidden || !dockCall.getClientRects().length;
    const txt = cur ? cur.textContent.trim() : "";
    const active = isPhone() && started && cur && claim && claim.getClientRects().length && inGame() && !menuOpen() &&
      getComputedStyle(claim).visibility !== "hidden" && /\d/.test(txt);
    if (!active) { hide(); return; }
    if (!ball) { ball = document.createElement("div"); ball.id = "bbcBall"; ball.setAttribute("aria-hidden", "true"); document.body.appendChild(ball); }
    const cn = "cur " + [...cur.classList].filter(c => c !== "cur" && c !== "pop").join(" ");
    if (ball.className !== cn.trim()) ball.className = cn.trim();
    const cr = claim.getBoundingClientRect();
    const size = Math.round(Math.max(64, Math.min(92, cr.height * 0.66)));
    let left = Math.round(cr.right - size - 4);
    let top = Math.round(cr.top - size * 0.56);
    left = Math.min(left, innerWidth - size - 2);
    top = Math.max(2, top);
    if (ball.textContent !== txt) ball.textContent = txt;
    const col = getComputedStyle(cur).getPropertyValue("--c").trim();
    if (col && ball.style.getPropertyValue("--c") !== col) ball.style.setProperty("--c", col);
    const px = v => v + "px";
    if (ball.style.width !== px(size)) { ball.style.width = px(size); ball.style.height = px(size); ball.style.fontSize = px(Math.round(size * 0.5)); ball.style.borderWidth = px(Math.max(4, Math.round(size * 0.055))); }
    if (ball.style.left !== px(left)) ball.style.left = px(left);
    if (ball.style.top !== px(top)) ball.style.top = px(top);
    if (ball.hidden) ball.hidden = false;
    document.body.classList.add("bbcOn");
  }
  let queued = false;
  function queue() { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; try { update(); } catch (e) {} }); }
  function boot() {
    if (!document.body) { document.addEventListener("DOMContentLoaded", boot, { once: true }); return; }
    const st = document.createElement("style"); st.id = "bbcStyle"; st.textContent = css; document.head.appendChild(st);
    window.addEventListener("resize", queue);
    window.addEventListener("scroll", queue, { passive: true });
    document.addEventListener("click", () => setTimeout(queue, 60), true);
    setInterval(queue, 300);
    queue();
    window.__bingoBallClaim = { update };
  }
  boot();
})();
