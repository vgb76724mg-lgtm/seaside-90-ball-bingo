// 1-90 caller board.
export function buildBoard(el) {
  el.innerHTML = "";
  for (let n = 1; n <= 90; n++) { const d = document.createElement("div"); d.className = "bcell"; d.dataset.n = n; d.textContent = n; el.appendChild(d); }
}
export function paintBoard(el, called) {
  const set = new Set(called), last = called[called.length - 1];
  for (const d of el.children) { const n = +d.dataset.n; d.classList.toggle("on", set.has(n)); d.classList.toggle("last", n === last); }
}
