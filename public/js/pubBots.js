// Seaside 90-Ball Bingo — 1-tap Pub Hall House Bots UI for /tv, /play and joined /ticket phones (JS47).
// Free play-money fun chips only · zero cash-out.
const PUB_INFO = {
  pub_kev: "Big Kev", pub_brenda: "Brenda", pub_dave: "Dodgy Dave", pub_nigel: "Posh Nigel", pub_pat: "Auntie Pat", pub_sid: "Sparky Sid",
};

function css() {
  if (document.getElementById("pubBotsCss")) return;
  const st = document.createElement("style"); st.id = "pubBotsCss";
  st.textContent = `
.pubBar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;justify-content:center;font-weight:800}
.pubBar .btn{font-weight:900;white-space:nowrap}
.pubBar .pubFill{background:linear-gradient(#ffb347,#f57c00);color:#2b1400;border-color:#7a3e00}
.pubBar .pubCount{font-size:.85em;padding:2px 8px;border-radius:999px;background:#fff4c2;color:#3a2208;border:1px solid #c9a227}
body.tv .pubBar{font-size:2vmin;gap:.8vmin}
body.tv .pubBar .btn{font-size:max(13px,2vmin);padding:.35em .8em;min-height:36px}
body.tv footer.controls .pubBar{flex:1 0 100%;order:9}
body.play .pubBar{margin:2px 0}
body.play .pubBar .btn{font-size:14px;padding:.4em .7em;min-height:34px}
.pubStrip{display:flex;flex-wrap:wrap;gap:6px;justify-content:center;align-items:flex-start}
.pubStrip[hidden]{display:none}
.pubChip{position:relative;display:inline-flex;flex-direction:column;align-items:center;gap:1px;font-weight:900;line-height:1.1}
.pubChip img{border-radius:50%;border:2px solid #ffd23f;background:#fff;display:block}
.pubChip .pubNm{white-space:nowrap}
.pubChip .pubDg{font-size:.75em;opacity:.85;font-weight:800}
.pubChip .pubSay{position:absolute;left:50%;bottom:calc(100% + 4px);transform:translateX(-50%);background:#fff;color:#1b1b1b;border:2px solid #ff4f9a;border-radius:10px;padding:3px 7px;font-size:12px;white-space:nowrap;z-index:30;box-shadow:0 2px 6px #0008}
.pubChip .pubSay.win{background:#ffd23f;border-color:#b8860b}
body.tv .pubStrip{gap:.8vmin;margin-top:.4vmin}
body.tv .pubChip{font-size:1.9vmin}
body.tv .pubChip img{width:4.4vmin;height:4.4vmin;min-width:28px;min-height:28px}
body.tv .pubChip{font-size:1.6vmin}
body.tv .pubChip .pubDg{display:none}
body.tv .pubStrip{gap:.3vmin 1.2vmin;margin-bottom:.4vmin}
body.tv .pubChip{flex:0 0 auto}
body.tv .pubChip .pubSay{bottom:calc(100% + 3px)}
body.tv .pubChip .pubSay{font-size:max(12px,1.9vmin)}
body.phone .pubStrip{gap:6px;padding:2px 0}
body.phone .pubChip{font-size:11px}
body.phone .pubChip img{width:36px;height:36px}
.pubOwner{margin-top:8px;padding:8px;border:2px dashed #ffd23f88;border-radius:12px}
.pubOwner h3,.pubOwner h4{margin:4px 0}
.pubOwner .row{display:flex;gap:6px;align-items:center;flex-wrap:wrap;margin:6px 0}
.pubOwner input.pin{width:80px;font-size:18px;padding:4px 8px;border-radius:8px}
.pubOwner .btn.on{outline:3px solid #ff4f9a}
.pubOwner .err{color:#ff8a80;font-weight:800}
.pubMenu{margin:4px 0 2px;padding:8px 10px;border:2px solid #ffd23f88;border-radius:16px;background:#ffffff0d}
.pubMenu h3{margin:2px 0 6px;font-size:18px}
.pubMenu .pubAutoRow{width:100%;margin:0 0 8px;min-height:52px}
.pubBar.inMenu{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
.pubBar.inMenu .btn{min-height:46px;font-size:15px;padding:.3em .3em;white-space:normal}
.pubBar.inMenu .pubCount{grid-column:1/-1;justify-self:center}
.pubMenu .pubOwner{margin-top:8px}
.pubMenu .pubOwner .btn{min-height:44px;min-width:44px}
.pubMenu .pubOwner input.pin{min-height:44px}
.optsHubLink{display:flex;align-items:center;justify-content:center;min-height:46px;border-radius:14px;border:2px solid #ffd54f;background:#ffffff14;color:#fff;font-weight:900;font-size:17px;text-decoration:none;margin:2px 0}
`;
  document.head.appendChild(st);
}

/**
 * where: "tv" | "play" | "ticket"
 * send: host sender (controls only on tv/play)
 * controlsHost / stripHost: elements to append to
 */
export function mountPubBots({ where, send, controlsHost, stripHost, ownerHost, isOwner }) {
  css();
  const controls = where !== "ticket";
  // Tidy-up (26 Dec 2026): on solo /play the bot controls live inside the options menu, never on the live play screen.
  const inMenu = where === "play";
  let menuHost = null;
  if (inMenu) {
    const card = document.querySelector("#optsMenu .optsCard");
    if (card) {
      menuHost = document.createElement("div"); menuHost.className = "pubMenu"; menuHost.dataset.testid = "pub-menu-play";
      const done = card.querySelector(".optsClose");
      if (done) card.insertBefore(menuHost, done); else card.appendChild(menuHost);
      controlsHost = menuHost;
      ownerHost = menuHost;
    }
  }
  let bar = null;
  if (controls && controlsHost) {
    bar = document.createElement("div"); bar.className = "pubBar" + (inMenu ? " inMenu" : ""); bar.dataset.testid = "pub-bot-bar-" + where;
    if (inMenu && menuHost) {
      const h = document.createElement("h3"); h.className = "pubMenuHead"; h.textContent = "🍻 Pub Bots"; menuHost.appendChild(h);
      const tog = document.createElement("button"); tog.type = "button"; tog.className = "pubAutoRow"; tog.dataset.testid = "pub-autofill-play";
      tog.setAttribute("role", "switch");
      tog.innerHTML = '<span><b>🍻 Auto-Fill Hall</b><small>Pub regulars fill empty seats when real players are light</small></span><span class="sw">ON</span>';
      tog.onclick = () => send({ t: "pubAutoFill", on: tog.getAttribute("aria-checked") !== "true" });
      menuHost.appendChild(tog);
    }
    bar.innerHTML = '<button type="button" class="btn pubFill" data-testid="pub-fill-' + where + '">🍻 ' + (inMenu ? '+ Fill Hall' : '+ Fill Hall with Pub Bots') + '</button>' +
      '<button type="button" class="btn" data-testid="pub-add-' + where + '">+1 Bot</button>' +
      '<button type="button" class="btn" data-testid="pub-clear-' + where + '">Clear Bots</button>' +
      '<span class="pubCount" data-testid="pub-count-' + where + '" hidden></span>';
    controlsHost.appendChild(bar);
    bar.querySelector(".pubFill").onclick = () => send({ t: "pubFill" });
    bar.querySelector('[data-testid="pub-add-' + where + '"]').onclick = () => send({ t: "pubAdd" });
    bar.querySelector('[data-testid="pub-clear-' + where + '"]').onclick = () => send({ t: "pubClear" });
  }
  const strip = document.createElement("div"); strip.className = "pubStrip"; strip.id = "pubStrip"; strip.dataset.testid = "pub-strip-" + where; strip.hidden = true;
  strip.setAttribute("aria-label", "Pub bots in the hall");
  if (stripHost) stripHost.appendChild(strip);

  // Owner dials behind PIN 4444 (server checks the PIN too).
  let owner = null, pin = "", unlocked = false;
  try { unlocked = sessionStorage.getItem("bingo90.pubOwner") === "1"; } catch {}
  if (isOwner && isOwner()) unlocked = true;
  if (controls && ownerHost) {
    owner = document.createElement("div"); owner.className = "pubOwner"; owner.dataset.testid = "pub-owner-" + where;
    ownerHost.appendChild(owner);
    const draw = () => {
      if (!unlocked) {
        owner.innerHTML = '<h3>🍻 Pub Bots (owner)</h3><div class="row"><input class="pin" type="password" inputmode="numeric" maxlength="4" placeholder="PIN" aria-label="Owner PIN" data-testid="pub-pin-' + where + '"><button type="button" class="btn" data-testid="pub-pin-unlock-' + where + '">Unlock</button><span class="err"></span></div>';
        const inp = owner.querySelector("input");
        owner.querySelector("button").onclick = () => {
          pin = inp.value.replace(/\D/g, "");
          if (pin === "4444") { unlocked = true; try { sessionStorage.setItem("bingo90.pubOwner", "1"); } catch {} draw(); }
          else owner.querySelector(".err").textContent = "Wrong PIN";
        };
      } else {
        owner.innerHTML = '<h3>🍻 Pub Bots (owner)</h3><div class="row" data-testid="pub-cap-' + where + '"><span>Bot count:</span>' + [1, 2, 3, 4, 5, 6].map(v => '<button type="button" class="btn" data-cap="' + v + '">' + v + '</button>').join("") +
          '</div><label class="row"><input type="checkbox" data-testid="pub-banter-' + where + '"> Cheeky pub banter bubbles</label><p class="small">Fill seats up to the bot count. Fun chips only · zero cash-out.</p>';
        owner.querySelectorAll("[data-cap]").forEach(b => b.onclick = () => send({ t: "pubSettings", pin: pin || "4444", cap: +b.dataset.cap }));
        owner.querySelector("input[type=checkbox]").onchange = e => send({ t: "pubSettings", pin: pin || "4444", banter: e.target.checked });
      }
      paintOwner();
    };
    owner._draw = draw;
  }
  if (inMenu && menuHost) {
    const hub = document.createElement("a"); hub.className = "optsHubLink"; hub.href = "https://arcades-on-acid-hub.onrender.com/";
    hub.dataset.testid = "menu-arcade-hub"; hub.textContent = "← Arcade Hub";
    const card = menuHost.parentNode; const done = card.querySelector(".optsClose");
    const contact = card.querySelector('[data-testid="menu-save-contact"]');
    if (contact) card.insertBefore(hub, contact); else if (done) card.insertBefore(hub, done); else card.appendChild(hub);
  }
  // Joined /ticket phones: same ← Arcade Hub link in the ⚙️ menu, so Save to Contacts sits alongside it there too (JS47).
  if (where === "ticket") {
    const card = document.querySelector("#optsMenu .optsCard");
    if (card && !card.querySelector('[data-testid="menu-arcade-hub"]')) {
      const hub = document.createElement("a"); hub.className = "optsHubLink"; hub.href = "https://arcades-on-acid-hub.onrender.com/";
      hub.dataset.testid = "menu-arcade-hub"; hub.textContent = "← Arcade Hub";
      const contact = card.querySelector('[data-testid="menu-save-contact"]');
      const done = card.querySelector(".optsClose");
      if (contact) card.insertBefore(hub, contact); else if (done) card.insertBefore(hub, done); else card.appendChild(hub);
    }
  }
  let last = null;
  function paintOwner() {
    if (!owner || !unlocked || !last) return;
    owner.querySelectorAll("[data-cap]").forEach(b => b.classList.toggle("on", +b.dataset.cap === (last.pubCap ?? 6)));
    const cb = owner.querySelector("input[type=checkbox]"); if (cb) cb.checked = last.pubBanterOn !== false;
  }
  if (owner) owner._draw();

  const chips = new Map();
  function paint(m) {
    last = m;
    const pubs = (m.players || []).filter(p => p.isPub);
    if (bar) {
      const n = pubs.length, cap = m.pubCap ?? 6;
      const full = n >= cap;
      bar.querySelector(".pubFill").disabled = full;
      bar.querySelector('[data-testid="pub-add-' + where + '"]').disabled = full;
      bar.querySelector('[data-testid="pub-clear-' + where + '"]').disabled = n === 0;
      const c = bar.querySelector(".pubCount"); c.hidden = n === 0; c.textContent = n + " pub bot" + (n === 1 ? "" : "s");
    }
    strip.hidden = pubs.length === 0;
    const keep = new Set(pubs.map(p => p.pid));
    for (const [pid, el] of chips) if (!keep.has(pid)) { el.remove(); chips.delete(pid); }
    for (const p of pubs) {
      let el = chips.get(p.pid);
      if (!el) {
        el = document.createElement("span"); el.className = "pubChip"; el.dataset.pid = p.pid; el.dataset.testid = "pub-chip";
        el.innerHTML = '<img alt="" src="' + (p.avatarSrc || "/avatars/pub/" + p.pubKey + ".svg") + '"><span class="pubNm"></span><span class="pubDg"></span>';
        chips.set(p.pid, el);
      }
      el.querySelector(".pubNm").textContent = p.name;
      el.querySelector(".pubDg").textContent = (p.daubed ?? 0) + "/15 dabbed";
      el.title = p.name + " · " + (p.daubed ?? 0) + " of 15 dabbed" + (p.togo != null ? " · " + p.togo + " to go" : "");
      strip.appendChild(el);
    }
    if (inMenu && bar) {
      const tog = document.querySelector('[data-testid="pub-autofill-play"]');
      if (tog) { const on = m.pubAutoFill !== false; tog.classList.toggle("on", on); tog.setAttribute("aria-checked", on); tog.querySelector(".sw").textContent = on ? "ON" : "OFF"; }
    }
    paintOwner();
  }


  const timers = new Map();
  function chat(m) {
    const el = chips.get(m.pid) || [...chips.values()].find(c => c.querySelector(".pubNm").textContent === m.name);
    if (!el) return;
    el.querySelectorAll(".pubSay").forEach(x => x.remove());
    // one bubble at a time across the strip keeps it tidy
    strip.querySelectorAll(".pubSay").forEach(x => x.remove());
    const b = document.createElement("span"); b.className = "pubSay" + (m.kind === "win" ? " win" : ""); b.dataset.testid = "pub-say"; b.textContent = m.text;
    el.appendChild(b);
    // keep bubble inside the viewport horizontally
    requestAnimationFrame(() => {
      const r = b.getBoundingClientRect();
      if (r.left < 4) b.style.transform = "translateX(calc(-50% + " + (4 - r.left) + "px))";
      else if (r.right > innerWidth - 4) b.style.transform = "translateX(calc(-50% - " + (r.right - innerWidth + 4) + "px))";
    });
    clearTimeout(timers.get(m.pid));
    timers.set(m.pid, setTimeout(() => b.remove(), Math.max(2000, Math.min(3000, m.ms || 2600))));
  }
  function onMessage(m) {
    if (!m) return;
    if (m.t === "state") paint(m);
    else if (m.t === "pubchat") chat(m);
    else if (m.t === "pub_settings_result" && !m.ok && owner) { const e = owner.querySelector(".err"); if (e) e.textContent = m.msg || "Wrong PIN"; }
  }
  return { onMessage, strip, bar };
}
