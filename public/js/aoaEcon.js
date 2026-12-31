/* Bingo economics owner dials (31 Dec 2026, JS47). PIN 4444: ticket price, prize floors (1 Line, 2 Lines, Full House), house cut %.
   Also keeps the TV pot board text in step: ticket price line and prize pot after the house cut. */
(function () {
  "use strict";
  var sock = null, econ = null, unlocked = false, pin = "";
  var NativeWS = window.WebSocket;
  var W = function (url, protocols) {
    var ws = protocols === undefined ? new NativeWS(url) : new NativeWS(url, protocols);
    sock = ws;
    ws.addEventListener("message", function (e) {
      try {
        var m = JSON.parse(e.data);
        if (m.econ) { econ = m.econ; paint(); }
        if (m.t === "econ") { econ = m.econ; paint(); }
        if (m.t === "econResult") { var n = document.getElementById("econNote"); if (n) n.textContent = m.ok ? "Saved ✔" : (m.msg || "Wrong PIN"); if (m.ok) { econ = m.econ; unlocked = true; paint(); } }
        if (m.pot != null) setTimeout(function () { paintPot(m); }, 0);
      } catch (x) {}
    });
    return ws;
  };
  W.prototype = NativeWS.prototype; W.OPEN = 1; W.CLOSED = 3; W.CONNECTING = 0; W.CLOSING = 2;
  window.WebSocket = W;
  function fmt(n) { return Number(n || 0).toLocaleString("en-GB"); }
  function paintPot(m) {
    var pot = document.getElementById("potBoard"); if (!pot || !econ) return;
    var lines = pot.querySelectorAll("div");
    var last = lines[lines.length - 1];
    if (last && /a ticket/.test(last.textContent)) last.textContent = "🎟 " + fmt(econ.ticketCost) + " fun tokens a ticket · fun tokens only";
    var pp = document.getElementById("econPrizePot");
    if (!pp) { pp = document.createElement("div"); pp.id = "econPrizePot"; pp.style.cssText = "font-size:12px;opacity:.85"; pot.appendChild(pp); }
    if (m.prizePot != null) pp.textContent = "Prize pot " + fmt(m.prizePot) + " (after " + Math.round(econ.houseCut * 100) + "% house)";
  }
  function build() {
    var host = document.getElementById("drawer");
    if (!host || document.getElementById("econBox")) return;
    var box = document.createElement("div"); box.id = "econBox";
    box.style.cssText = "margin:10px 0;padding:10px;border-radius:12px;border:2px solid #ffd23f;color:#fff;text-align:left";
    box.innerHTML = '<h3 style="margin:0 0 6px">🎟 Ticket price & prizes (owner)</h3>' +
      '<div id="econLock"><input id="econPin" type="password" inputmode="numeric" maxlength="4" placeholder="PIN" style="font-size:20px;width:90px;text-align:center"> <button type="button" class="btn" id="econUnlock">Unlock</button></div>' +
      '<div id="econDials" hidden style="display:none">' +
      '<label>Ticket price (fun tokens) <input id="econTicket" type="number" min="10" step="10" style="width:110px"></label><br>' +
      '<label>1 Line floor <input id="econF1" type="number" min="0" step="50" style="width:110px"></label><br>' +
      '<label>2 Lines floor <input id="econF2" type="number" min="0" step="50" style="width:110px"></label><br>' +
      '<label>Full House floor <input id="econF3" type="number" min="0" step="50" style="width:110px"></label><br>' +
      '<label>House cut % <input id="econCut" type="number" min="0" max="50" step="1" style="width:80px"></label><br>' +
      '<button type="button" class="btn" id="econSave">Save</button></div><p id="econNote" class="small"></p>';
    host.appendChild(box);
    box.querySelector("#econUnlock").onclick = function () { pin = box.querySelector("#econPin").value; if (sock) sock.send(JSON.stringify({ t: "econGet" })); box.querySelector("#econDials").hidden = false; box.querySelector("#econDials").style.display = ""; unlocked = true; paint(); };
    box.querySelector("#econSave").onclick = function () {
      if (!sock) return;
      sock.send(JSON.stringify({ t: "econSet", pin: pin, ticketCost: +box.querySelector("#econTicket").value, floors: { line1: +box.querySelector("#econF1").value, line2: +box.querySelector("#econF2").value, fullHouse: +box.querySelector("#econF3").value }, houseCut: +box.querySelector("#econCut").value }));
    };
  }
  function paint() {
    build();
    if (!econ || !unlocked) return;
    var g = function (id) { return document.getElementById(id); };
    if (!g("econTicket") || document.activeElement && /^econ/.test(document.activeElement.id) && document.activeElement.tagName === "INPUT" && document.activeElement.id !== "econPin") return;
    g("econTicket").value = econ.ticketCost; g("econF1").value = econ.floors.line1; g("econF2").value = econ.floors.line2; g("econF3").value = econ.floors.fullHouse; g("econCut").value = Math.round(econ.houseCut * 100);
  }
  setInterval(build, 1500);
})();
