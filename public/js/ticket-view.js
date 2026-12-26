// Giant high-contrast UK 90-ball ticket renderer with tap-to-dab ink stamps.
// Multi-ticket upgrade: 1–6 tickets, compact stack, optional pager, auto-sort, to-go badges,
// Big Numbers mode, last-called highlight. Ticket identity = original deal index (data-ti),
// so claims, Undo Dab and the flashing winner row always land on the right ticket after re-sorting.
import { ticketToGo } from "/shared/bingo.js";
import { paintPrevCalls } from "/js/prevCalls.js";
const INKS = ["#ff2e88", "#ff2e88", "#7b2cff", "#0094ff"];
const AUTO_DAB_NEXT_CALL_MS = 1200; // dab a missed ball as the next number starts being spoken
export class TicketView {
  constructor(el, { onDab } = {}) {
    this.el = el; this.tickets = []; this.dabbed = new Set(); this.called = new Set(); this.calledList = []; this.autoDab = false;
    this._autoTimer = null; this._ended = false; // Auto-Dab holds the current ball until the next ball starts (25 Dec 2026, JS47)
    this.onDab = onDab; this.onUndab = null; this.onChange = null; this.stage = 1; this.history = []; this.erased = new Set();
    this.opts = { autoSort: false, togo: true, big: false, lastCalled: false };
    this.page = 0; this.pages = 1; this.perPage = 99; this.mode = "normal"; this.fit = false;
    this._ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => this.layout()) : null;
    if (this._ro) this._ro.observe(el);
  }
  setOptions(o) { Object.assign(this.opts, o); this.page = 0; this.render(); }
  setTickets(tickets) {
    const changed = tickets.length !== this.tickets.length;
    this.tickets = tickets; const keep = n => tickets.some(t => t.flat().includes(n));
    this.dabbed = new Set([...this.dabbed].filter(keep)); this.erased = new Set([...this.erased].filter(keep)); this.history = this.history.filter(h => keep(h.n));
    if (changed) this.page = 0;
    this.render();
  }
  // Kept so older callers (speed dial) don't break. Auto-Dab waits until the NEXT ball
  // is actually being called (about 1200ms after that ball's state arrives), so the
  // player has the whole call to spot and dab the number themselves.
  setCallInterval(_ms) {}
  /** Game finished (full house claimed, or the drum ran out): sweep the last ball too, so a winning final ball isn't left undabbed. */
  setEnded(ended) {
    const on = !!ended;
    if (on === this._ended) return;
    this._ended = on;
    if (on) this._sweepAuto(true);
    this.refresh();
  }
  _cancelAutoTimer() { clearTimeout(this._autoTimer); this._autoTimer = null; }
  _sweepAuto(includeLatest) {
    this._cancelAutoTimer();
    if (!this.autoDab || !this.calledList.length) return false;
    const latest = this.calledList[this.calledList.length - 1];
    const holdLatest = !includeLatest && !this._ended;
    let changed = false;
    for (const t of this.tickets) for (const n of t.flat()) {
      if (n == null || !this.called.has(n) || this.erased.has(n) || this.dabbed.has(n)) continue;
      if (holdLatest && n === latest) continue;
      this.dabbed.add(n);
      changed = true;
    }
    return changed;
  }
  // Dab called numbers that sit before `ball` in the called list (not `ball` itself, not the latest).
  _sweepOlderThan(ball) {
    if (!this.autoDab || ball == null || !this.calledList.length) return false;
    const idx = this.calledList.indexOf(ball);
    if (idx <= 0) return false;
    const older = new Set(this.calledList.slice(0, idx));
    let changed = false;
    for (const t of this.tickets) for (const n of t.flat()) {
      if (n == null || !older.has(n) || this.erased.has(n) || this.dabbed.has(n)) continue;
      this.dabbed.add(n);
      changed = true;
    }
    return changed;
  }
  _scheduleNextCallSweep() {
    this._cancelAutoTimer();
    if (!this.autoDab || this._ended || this.calledList.length < 2) return;
    this._autoTimer = setTimeout(() => {
      this._autoTimer = null;
      if (this._ended) this._sweepAuto(true);
      else this._sweepAuto(false); // earlier un-dabbed balls only; latest stays open
      this.refresh();
    }, AUTO_DAB_NEXT_CALL_MS);
  }
  setCalled(called, opts) {
    const prevLen = this.calledList.length;
    const prevLatest = prevLen ? this.calledList[prevLen - 1] : null;
    const timerPending = this._autoTimer != null;
    if (opts && opts.ended != null) this._ended = !!opts.ended;
    if (!called.length) { this._ended = false; this._cancelAutoTimer(); }
    this.calledList = [...called];
    this.called = new Set(called);
    const newLen = this.calledList.length;
    if (this._ended) {
      this._sweepAuto(true);
    } else if (newLen > prevLen) {
      // A new ball: do NOT dab at 0ms. Wait until the next number is being spoken (~1200ms).
      // If the list jumped by more than one ball, or another ball arrived while a sweep was
      // still waiting, catch balls older than the previous ball now, then wait 1200ms to
      // catch the newly-previous ball (the one just before the latest).
      if (newLen - prevLen > 1 || (timerPending && prevLen > 0)) this._sweepOlderThan(prevLatest);
      this._scheduleNextCallSweep();
    }
    // Same length (delayed ball reveal / state refresh): leave any pending timer alone, and do not dab early.
    this.refresh();
  }
  setAuto(on) {
    this.autoDab = on;
    this._cancelAutoTimer();
    // Turning Auto-Dab on catches earlier misses, but leaves the ball currently being called for the player to spot.
    if (on) this._sweepAuto(this._ended);
    this.refresh();
  }
  togo(ti) { return ticketToGo(this.tickets[ti], this.called, this.stage); }
  /** Display order of original ticket indices. */
  order() {
    const idx = this.tickets.map((_, i) => i);
    if (this.opts.autoSort && this.called.size) idx.sort((a, b) => this.togo(a) - this.togo(b) || a - b);
    return idx;
  }
  render() {
    this.el.innerHTML = "";
    this.pager = document.createElement("div"); this.pager.className = "pager"; this.pager.hidden = true;
    this.pager.innerHTML = '<button type="button" class="pg pgPrev" aria-label="Previous tickets">◀</button><div class="pgMid"><div class="pgDots"></div><div class="pgStrip"></div></div><button type="button" class="pg pgNext" aria-label="Next tickets">▶</button>';
    this.pager.querySelector(".pgPrev").onclick = () => this.goPage(this.page - 1);
    this.pager.querySelector(".pgNext").onclick = () => this.goPage(this.page + 1);
    this.list = document.createElement("div"); this.list.className = "ticket-list";
    // swipe left/right to page
    let x0 = null, y0 = null;
    this.list.addEventListener("touchstart", e => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
    this.list.addEventListener("touchend", e => {
      if (x0 == null || this.pages <= 1) return;
      const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) this.goPage(this.page + (dx < 0 ? 1 : -1));
      x0 = null;
    }, { passive: true });
    this.tickets.forEach((t, ti) => {
      const wrap = document.createElement("div"); wrap.className = "ticket-wrap"; wrap.dataset.ti = ti;
      const head = document.createElement("div"); head.className = "ticket-head"; head.innerHTML = '<span>Ticket ' + (ti + 1) + '</span><span class="togo"></span>';
      const grid = document.createElement("div"); grid.className = "ticket"; grid.dataset.ti = ti;
      t.forEach((row, r) => row.forEach((n, c) => {
        const cell = document.createElement("button"); cell.type = "button";
        cell.className = n == null ? "tcell blank" : "tcell num"; cell.dataset.row = r;
        if (n != null) {
          cell.dataset.n = n; cell.innerHTML = '<span class="ink"></span><span class="tn">' + n + "</span>";
          const ink = cell.firstChild; ink.style.background = INKS[(n * 7) % INKS.length]; ink.style.transform = "rotate(" + ((n * 37) % 360) + "deg)";
          ink.style.borderRadius = (44 + (n % 9)) + "% " + (56 - (n % 7)) + "% " + (48 + (n % 5)) + "% " + (52 - (n % 6)) + "%";
          cell.addEventListener("click", () => this.toggle(n));
        } else cell.tabIndex = -1;
        grid.appendChild(cell);
      }));
      wrap.append(head, grid); this.list.appendChild(wrap);
    });
    this.el.append(this.pager, this.list);
    this.refresh();
  }
  wrapOf(ti) { return this.list ? this.list.querySelector('.ticket-wrap[data-ti="' + ti + '"]') : null; }
  goPage(p) { this.page = Math.max(0, Math.min(this.pages - 1, p)); this.applyPages(); }
  /** Pick normal / compact / big layout, decide whether a pager is needed, and size tickets so the numbers stay >= ~24px. */
  layout() {
    if (!this.list || !this.el.clientWidth) return;
    const n = this.tickets.length;
    this.mode = this.opts.big ? "big" : n >= 4 ? "compact" : "normal";
    this.el.classList.toggle("compact", this.mode === "compact");
    this.el.classList.toggle("big", this.mode === "big");
    this.el.classList.toggle("many", n >= 4); document.body.classList.toggle("many", n >= 4);
    document.body.classList.toggle("twoTk", n === 2); // 2 tickets from the off: squeeze both onto one phone screen (24 Dec 2026, JS47)
    // Scroll mode (Gavin, 19 Dec 2026): every ticket is shown in one vertical stack and the page scrolls
    // up and down through them, so the pager is no longer needed.
    for (const w of this.list.children) w.hidden = false;
    this.pager.hidden = true;
    this.perPage = n || 1; this.pages = 1; this.page = 0;
    this.applyPages();
    this.pinStrip();
  }
  /** Keep the sticky LAST CALLS strip pinned just below the sticky top bar (phone /ticket) or at the top (/play). */
  pinStrip() {
    const strip = this.el.previousElementSibling && this.el.previousElementSibling.classList.contains("prevCalls") ? this.el.previousElementSibling : document.querySelector(".prevCalls");
    if (!strip) return;
    const bar = document.querySelector("#gameScreen .bar");
    const top = bar && bar.offsetParent !== null && getComputedStyle(bar).position === "sticky" ? Math.round(bar.getBoundingClientRect().height) : 0;
    strip.style.top = top + "px";
  }
  /** Height available for tickets between the top of #tickets and the fixed dock (minus anything below #tickets). */
  availHeight() {
    const dock = document.querySelector(".dock");
    const dockTop = dock ? dock.getBoundingClientRect().top - window.scrollY : window.innerHeight; // fixed dock: viewport coords
    const top = this.el.getBoundingClientRect().top + window.scrollY;
    let below = 0;
    for (let s = this.el.nextElementSibling; s; s = s.nextElementSibling) if (!s.hidden && getComputedStyle(s).position !== "fixed") below += s.offsetHeight + 12;
    return Math.max(120, dockTop + window.scrollY - top - below - 6);
  }
  applyPages() {
    if (!this.list) return;
    const ord = this.order();
    ord.forEach((ti, pos) => { const w = this.wrapOf(ti); if (w) { w.style.order = pos; w.hidden = this.pages > 1 && Math.floor(pos / this.perPage) !== this.page; } });
    this.list.style.display = "flex"; this.list.style.flexDirection = "column";
    if (this.pages > 1) {
      const dots = this.pager.querySelector(".pgDots"); dots.innerHTML = "";
      for (let p = 0; p < this.pages; p++) { const d = document.createElement("button"); d.type = "button"; d.className = "pgDot" + (p === this.page ? " on" : ""); d.setAttribute("aria-label", "Tickets page " + (p + 1)); d.onclick = () => this.goPage(p); dots.appendChild(d); }
      const strip = this.pager.querySelector(".pgStrip"); strip.innerHTML = "";
      ord.forEach((ti, pos) => {
        const s = document.createElement("button"); s.type = "button"; s.className = "pgT"; s.dataset.ti = ti;
        const tg = this.togo(ti);
        s.innerHTML = "<b>T" + (ti + 1) + "</b><small>" + (tg === 0 ? "BINGO" : tg + " to go") + "</small>";
        if (Math.floor(pos / this.perPage) === this.page) s.classList.add("on");
        if (tg === 0) s.classList.add("ready");
        s.onclick = () => this.goPage(Math.floor(pos / this.perPage));
        strip.appendChild(s);
      });
      this.pager.querySelector(".pgPrev").disabled = this.page === 0;
      this.pager.querySelector(".pgNext").disabled = this.page === this.pages - 1;
    }
    // keep ticket widths centred in big mode
    this.list.style.alignItems = "stretch";
  }
  /** Show the page that holds ticket ti (used by the winner flash). */
  showTicket(ti) {
    if (this.pages <= 1) {
      const w = this.wrapOf(ti);
      if (w && this.tickets.length > 2) { const r = w.getBoundingClientRect(); if (r.top < 0 || r.bottom > window.innerHeight) w.scrollIntoView({ block: "nearest", behavior: "smooth" }); }
      return;
    }
    const pos = this.order().indexOf(ti); if (pos < 0) return;
    this.goPage(Math.floor(pos / this.perPage));
  }
  toggle(n) {
    if (this.dabbed.has(n)) this.undab(n); else { this.dabbed.add(n); this.erased.delete(n); this.history.push({ n, added: true }); this.onDab && this.onDab(n); }
    this.refresh();
  }
  /** Tap-again / erase: take the ink off a number (Auto-Dab won't put it back until tapped again). */
  undab(n) {
    if (!this.dabbed.has(n)) return false;
    this.dabbed.delete(n); this.erased.add(n); this.history.push({ n, added: false });
    this.onUndab && this.onUndab(n); this.refresh(); return true;
  }
  /** Undo the last dab action: removes the last dab, or puts back the last erased dab. Works across all tickets. */
  undoLast() {
    const h = this.history.pop(); if (!h) return null;
    if (h.added) { this.dabbed.delete(h.n); this.erased.add(h.n); this.onUndab && this.onUndab(h.n); }
    else { this.dabbed.add(h.n); this.erased.delete(h.n); this.onDab && this.onDab(h.n); }
    if (h) this.showTicket(this.tickets.findIndex(t => t.flat().includes(h.n)));
    this.refresh(); return h;
  }
  clearDabs() { this._cancelAutoTimer(); this.dabbed.clear(); this.history = []; this.erased.clear(); }
  /** Flash the winning rows of the winning ticket: stage 1 = its completed row(s), 2 = completed rows, 3 = whole ticket. */
  flashWin(ticketIndex, stage, ms = 7000) {
    const t = this.tickets[ticketIndex]; if (!t) return;
    this.showTicket(ticketIndex);
    const wrap = this.wrapOf(ticketIndex); if (!wrap) return;
    const rows = stage >= 3 ? [0, 1, 2] : t.map((row, r) => row.filter(n => n != null).every(n => this.called.has(n)) ? r : -1).filter(r => r >= 0);
    wrap.classList.add("winner");
    wrap.querySelectorAll(".tcell").forEach(c => { if (rows.includes(+c.dataset.row)) c.classList.add("winrow"); });
    clearTimeout(this._flashT);
    this._flashT = setTimeout(() => { wrap.classList.remove("winner"); wrap.querySelectorAll(".winrow").forEach(c => c.classList.remove("winrow")); }, ms);
  }
  refresh() {
    if (!this.list) return;
    const last = this.calledList.length ? this.calledList[this.calledList.length - 1] : null;
    for (const cell of this.list.querySelectorAll(".tcell.num")) {
      const n = +cell.dataset.n;
      cell.classList.toggle("dabbed", this.dabbed.has(n));
      cell.classList.toggle("called", this.called.has(n) && !this.dabbed.has(n) && n !== last);
      cell.classList.toggle("lastcalled", this.opts.lastCalled && n === last);
    }
    this.tickets.forEach((t, ti) => {
      const wrap = this.wrapOf(ti); if (!wrap) return;
      const togo = this.togo(ti);
      const el = wrap.querySelector(".togo");
      el.hidden = !this.opts.togo;
      el.textContent = togo === 0 ? "BINGO! Press CLAIM!" : togo + " to go";
      el.classList.toggle("one", togo === 1);
      wrap.classList.toggle("ready", togo === 0);
    });
    this.layout();
    paintPrevCalls(this.calledList, this.tickets.length);
    this.onChange && this.onChange();
  }
  /** true if all called numbers on the player's tickets are dabbed (and at least one ball is out) */
  allDabbed() {
    if (!this.called.size) return false;
    return this.tickets.every(t => t.flat().every(n => n == null || !this.called.has(n) || this.dabbed.has(n)));
  }
  /** Smallest rendered ticket-number font size in px (visible tickets). */
  minFont() {
    const els = [...this.list.querySelectorAll(".ticket-wrap:not([hidden]) .tcell.num")];
    return els.length ? Math.min(...els.map(e => parseFloat(getComputedStyle(e).fontSize))) : 0;
  }
  /** true if any ticket has a claimable pattern for the stage, based on called numbers */
  canClaim(stage) { return this.tickets.some(t => ticketToGo(t, this.called, stage) === 0); }
}
