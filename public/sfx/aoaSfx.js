/* Arcades on Acid — shared bells, horns, whistles, crowd & win-loop snippets (JS47, 26 Dec 2026).
 * Gavin-approved pack from /workspace/aoa_sfx_pack (100% original synth). Pub Funk loop deliberately NOT included.
 * Rules baked in:
 *  - gentle background level: stingers 0.22–0.40 (default 0.30), beds 0.16–0.20 (default 0.18), multiplied by the
 *    host game's own volume / mute (opts.level() returns 0 when muted).
 *  - one stinger at a time, at least 3.5 s between stingers (global), plus optional per-category cooldowns.
 *  - only plays after a user gesture (pointer / touch / key); NotAllowedError is swallowed silently.
 *  - beds rotate through loop_retro_arcade_16s + the original Perp Boy tunes, crossfading at each track end.
 */
(function () {
  if (typeof window === "undefined" || window.AoaSfx) return;
  var BASE = "/sfx/";
  var FILES = {
    bell: "bell_brass_ding.mp3",
    bellWin: "bell_win_loop.mp3",
    jackpot: "jackpot_win_loop.mp3",
    airhorn: "horn_airhorn_klaxon.mp3",
    clown: "horn_clown_honk.mp3",
    wah: "horn_wah_wah_miss.mp3",
    refWhistle: "whistle_ref_trill.mp3",
    slideUp: "whistle_slide_up.mp3",
    slideDown: "whistle_slide_down.mp3",
    tennis: "crowd_tennis_clap.mp3",
    football: "crowd_football_cheer.mp3",
    buzzer: "false_call_buzzer.mp3", // existing original comic buzzer, used in the Full House big celebration (27 Dec 2026)
    retro: "loop_retro_arcade_16s.mp3",
    perpBmx: "perp_80s_bmx_synthfunk.mp3",
    perpHouseFunk: "perp_french_house_funk.mp3",
    perpTwilightSynth: "perp_twilight_synthwave.mp3",
    perpNoirBell: "perp_dark_noir_bell.mp3",
    perp1221: "perp_1221_v2.mp3"
  };
  var BEDS = ["perpBmx", "perp1221", "perpTwilightSynth", "perpHouseFunk", "perpNoirBell", "retro"];
  var STINGERS = ["bell", "bellWin", "jackpot", "airhorn", "clown", "wah", "refWhistle", "slideUp", "slideDown", "tennis", "football", "buzzer"];
  var GAP_MS = 3500;
  var levelFn = function () { return 1; };
  var gestured = false, busyUntil = 0, lastStart = -1e9;
  var catLast = {};
  var alt = {};
  var log = [];
  var pool = {};

  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function note(e) { e.at = Math.round(now()); log.push(e); if (log.length > 80) log.shift(); }
  function clamp(v, lo, hi) { v = Number(v); if (!isFinite(v)) v = lo; return Math.max(lo, Math.min(hi, v)); }
  function level() { try { var v = Number(levelFn()); return isFinite(v) ? Math.max(0, Math.min(1, v)) : 0; } catch (e) { return 0; } }
  var musicLevelFn = null;
  function musicLevel() {
    if (typeof musicLevelFn === "function") {
      try { var v = Number(musicLevelFn()); return isFinite(v) ? Math.max(0, Math.min(1, v)) : 0; } catch (e) { return 0; }
    }
    return level();
  }
  function musicCurve(v) {
    v = Number(v);
    if (!isFinite(v)) return 0;
    v = Math.max(0, Math.min(1, v));
    if (v <= 0.35) return 0;
    var t = (v - 0.35) / 0.65;
    return t * t;
  }
  function markGesture() { gestured = true; bedRetry(); }
  ["pointerdown", "touchend", "keydown", "mousedown", "click"].forEach(function (t) {
    document.addEventListener(t, markGesture, { capture: true, passive: true });
  });

  function makeAudio(name) {
    var a = new Audio(BASE + FILES[name]);
    a.preload = "auto";
    return a;
  }
  function getAudio(name) {
    if (!pool[name]) { try { pool[name] = makeAudio(name); } catch (e) { return null; } }
    return pool[name];
  }
  function safePlay(a, onFail) {
    try {
      var p = a.play();
      if (p && p.catch) p.catch(function () { if (onFail) onFail(); });
      return true;
    } catch (e) { if (onFail) onFail(); return false; }
  }

  /** Play one stinger. opts: { gain 0.22–0.40, category, cooldown (ms for that category), force } */
  function play(name, opts) {
    opts = opts || {};
    if (STINGERS.indexOf(name) < 0) { note({ name: name, played: false, reason: "unknown" }); return false; }
    var lv = level();
    if (!(lv > 0)) { note({ name: name, played: false, reason: "muted" }); return false; }
    if (!gestured) { note({ name: name, played: false, reason: "no gesture yet" }); return false; }
    var t = now();
    if (!opts.force && (t < busyUntil || t - lastStart < GAP_MS)) { note({ name: name, played: false, reason: "cooldown" }); return false; }
    if (opts.category && opts.cooldown && catLast[opts.category] != null && t - catLast[opts.category] < opts.cooldown) {
      note({ name: name, played: false, reason: "category cooldown" }); return false;
    }
    var a = getAudio(name);
    if (!a) return false;
    var g = clamp(opts.gain == null ? 0.30 : opts.gain, 0.22, 0.40);
    if (opts.category) catLast[opts.category] = t;
    var begin = function () {
      try { a.pause(); a.currentTime = 0; } catch (e) {}
      a.volume = Math.max(0, Math.min(1, g * lv));
      a._lvl = lv; a._g = g;
      var dur = (isFinite(a.duration) && a.duration > 0) ? a.duration : 2.5;
      lastStart = now();
      busyUntil = lastStart + dur * 1000 + 150;
      safePlay(a, function () { note({ name: name, played: false, reason: "blocked" }); busyUntil = now(); });
      note({ name: name, played: true, volume: a.volume });
    };
    var T = window.BingoTurns;
    if (T && typeof T.mediaLap === "function") {
      // Coordination layer: minor snippets only play when the caller is quiet; win snippets wait until the caller finishes.
      var important = name === "bellWin" || name === "jackpot" || name === "football" || name === "tennis" || name === "airhorn" || ((name === "buzzer" || name === "bell" || name === "clown") && opts.important === true);
      var turn = T.mediaLap(a, begin, { important: important, label: (opts.lineWin ? "snippet:linewin:" : "snippet:") + name });
      if (turn === "skipped") return "skipped";
    } else begin();
    return true;
  }

  /** Designed pair (e.g. jackpot + crowd cheer): second starts right after the first ends, never overlapping. */
  function playPair(first, second, opts) {
    opts = opts || {};
    var firstTurn = play(first, opts);
    if (!firstTurn) return false;
    // First of the pair was skipped (e.g. an extra line-win bell): don't let the safety timer fire the second ~25 s later.
    if (firstTurn === "skipped") return false;
    var a = pool[first];
    var dur = (a && isFinite(a.duration) && a.duration > 0) ? a.duration : 4.5;
    // Follow the FIRST sound's real end (it may be waiting for the caller), so the pair never overlaps or gets lost.
    var fired = false;
    var fireSecond = function () {
      if (fired) return; fired = true;
      if (a) a.removeEventListener("ended", fireSecond);
      play(second, { gain: opts.gain2 == null ? opts.gain : opts.gain2, force: true });
    };
    if (a && window.BingoTurns) {
      a.addEventListener("ended", fireSecond);
      setTimeout(fireSecond, Math.round(dur * 1000) + 25000); // safety only
    } else {
      setTimeout(fireSecond, Math.round(dur * 1000) + 80);
    }
    return true;
  }

  /** Alternate between two snippets on each successful call (spaced by the global cooldown). */
  function playAlternate(key, a, b, opts) {
    var pick = alt[key] ? b : a;
    var ok = play(pick, opts);
    if (ok) alt[key] = !alt[key];
    return ok;
  }

  // ---------------- background bed (rotating, low) ----------------
  var bed = { want: false, cur: null, name: null, gain: 0.18, order: [], idx: 0, fade: null, watch: null, pendingGesture: false };
  function shuffle(arr) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function nextBedName() {
    if (bed.idx >= bed.order.length) {
      var o = shuffle(BEDS);
      if (bed.name && o.length > 1 && o[0] === bed.name) { var t = o[0]; o[0] = o[1]; o[1] = t; }
      bed.order = o; bed.idx = 0;
    }
    return bed.order[bed.idx++];
  }
  var bedDuckMul = 1;
  var bedMusicMul = 1;
  var bedFading = false;
  function bedTarget() {
    var lv = level(), mv = musicLevel();
    if (!(lv > 0) || !(mv > 0)) return 0;
    return Math.max(0, Math.min(1, bed.gain * lv * (musicCurve(mv) / mv) * bedDuckMul * bedMusicMul));
  }
  /** Bingo: smoothly duck / restore the bed (caller voice) without changing the shared gain. */
  function bedDuck(on, mul) {
    bedDuckMul = on ? clamp(mul == null ? 0.22 : mul, 0, 1) : 1;
    fadeBedNow(on ? 280 : 700);
  }
  /** Bingo: music slider mix, 0..1, applied on top of the host level. */
  function bedMusic(mul) {
    bedMusicMul = clamp(mul == null ? 1 : mul, 0, 1);
    fadeBedNow(220);
  }
  function fadeBedNow(ms) {
    var a = bed.cur;
    if (!a || !bed.want) return;
    bedFading = true;
    fadeTo(a, bedTarget(), ms, function () { bedFading = false; });
  }
  var fadeIv = null;
  function fadeTo(a, target, ms, done) {
    if (fadeIv) { clearInterval(fadeIv); fadeIv = null; }
    var from = a.volume, t0 = now();
    var iv = fadeIv = setInterval(function () {
      var k = Math.min(1, (now() - t0) / ms);
      try { a.volume = Math.max(0, Math.min(1, from + (target - from) * k)); } catch (e) {}
      if (k >= 1) { clearInterval(iv); if (fadeIv === iv) fadeIv = null; if (done) done(); }
    }, 50);
    return iv;
  }
  function startBedTrack() {
    if (!bed.want) return;
    var name = nextBedName();
    var a;
    try { a = makeAudio(name); } catch (e) { return; }
    a.loop = false;
    a.volume = 0;
    bed.cur = a; bed.name = name;
    var started = function () { bed.pendingGesture = false; fadeTo(a, bedTarget(), 1200); note({ bed: name, played: true }); };
    if (!gestured) { bed.pendingGesture = true; note({ bed: name, played: false, reason: "no gesture yet" }); }
    else {
      try {
        var p = a.play();
        if (p && p.then) p.then(started, function () { bed.pendingGesture = true; note({ bed: name, played: false, reason: "blocked" }); });
        else started();
      } catch (e) { bed.pendingGesture = true; }
    }
    a.addEventListener("ended", function () { if (bed.cur === a && bed.want) { bed.cur = null; startBedTrack(); } });
  }
  function bedRetry() {
    if (bed.want && bed.cur && bed.pendingGesture && gestured) {
      var a = bed.cur;
      try { var p = a.play(); if (p && p.then) p.then(function () { bed.pendingGesture = false; fadeTo(a, bedTarget(), 1200); }, function () {}); else { bed.pendingGesture = false; fadeTo(a, bedTarget(), 1200); } } catch (e) {}
    }
  }
  // Bingo background-music layer switch (localStorage "bingo90.bgMusicMode", default off).
  function bingoBedAllowed() {
    return false; // Bingo has no music at all; older saved "on" / "intervals" ignored (Gavin, 27 Dec 2026)
  }
  function bedStart(opts) {
    if (!bingoBedAllowed()) { if (bed.want) bedStop(); return; }
    opts = opts || {};
    bed.gain = clamp(opts.gain == null ? 0.18 : opts.gain, 0.16, 0.20);
    if (bed.want) { bedSync(); return; }
    bed.want = true;
    startBedTrack();
    if (!bed.watch) bed.watch = setInterval(bedSync, 700);
  }
  function bedStop() {
    bed.want = false;
    if (bed.watch) { clearInterval(bed.watch); bed.watch = null; }
    var a = bed.cur; bed.cur = null;
    if (a) fadeTo(a, 0, 600, function () { try { a.pause(); } catch (e) {} });
  }
  /** Keep bed volume in step with the host game's mute / volume slider. */
  function bedSync() {
    if (bed.want && !bingoBedAllowed()) { bedStop(); return; }
    var a = bed.cur; if (!a || !bed.want) return;
    var tgt = bedTarget();
    if (!bedFading && Math.abs(a.volume - tgt) > 0.0004 && !a.paused) { try { a.volume = tgt; } catch (e) {} }
    if (tgt <= 0 && !a.paused) { try { a.pause(); } catch (e) {} }
    else if (tgt > 0 && a.paused && gestured && !bed.pendingGesture && !a.ended) { safePlay(a); }
    else if (a.ended && bed.want) { bed.cur = null; startBedTrack(); }
  }

  ["input", "change"].forEach(function (t) {
    document.addEventListener(t, function () { try { bedSync(); } catch (e) {} }, true);
  });
  window.AoaSfx = {
    files: FILES,
    beds: BEDS.slice(),
    configure: function (o) { if (o && typeof o.level === "function") levelFn = o.level; if (o && typeof o.musicLevel === "function") musicLevelFn = o.musicLevel; if (o && o.base) BASE = o.base; },
    play: play,
    playPair: playPair,
    playAlternate: playAlternate,
    bedStart: bedStart,
    bedStop: bedStop,
    bedSync: bedSync,
    musicCurve: musicCurve,
    bedDuck: bedDuck,
    bedMusic: bedMusic,
    unlocked: function () { return gestured; },
    state: function () { return { gestured: gestured, level: level(), bedWant: bed.want, bedNow: bed.name, log: log.slice() }; }
  };
})();
