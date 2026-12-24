// Auto-Dab dock look (24 Dec 2026, JS47): ON = solid green, OFF = solid red; only the ON/OFF word flashes gently.
// Shared by solo /play (play.js) and the phone ticket page (ticket.js). Styles live at the end of css/phone.css.
export function paintAutoLook(btn, on) {
  if (!btn) return;
  let st = btn.querySelector(".autoState");
  if (!st) { btn.textContent = "Auto-Dab: "; st = document.createElement("span"); st.className = "autoState"; btn.appendChild(st); }
  st.textContent = on ? "ON" : "OFF";
  btn.classList.toggle("on", !!on);
}
