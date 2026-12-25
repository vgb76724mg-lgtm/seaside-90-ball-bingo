// Arcades on Acid — shared Acid Wallet profile helper (browser, ES module). Credit: JS47.
// One profile per phone, shared by the Hub, Seaside Bingo and Neon Pub Quiz:
//   localStorage "aoa_wallet_profile_v1" { v, playerName, selfie, useSelfie, setupSeen, sprite, owner, updatedAt }
//   localStorage "aoa_wallet_mock_v1"    (Acid Wallet record: chips, sprite, playerName)
// Different games run on different ports, and localStorage is per port, so the small profile
// (name, cast sprite, owner flag) and the wallet record also ride in cookies, which ignore the port.
// The selfie sprite is kept in its own cookie only when it is small enough (cookie ~4 KB limit).
// Fun chips only · zero cash-out · no real-world value.

export const PROFILE_KEY = "aoa_wallet_profile_v1";
export const WALLET_KEY = "aoa_wallet_mock_v1";
export const PROFILE_COOKIE = "aoa_profile_sync";
export const SELFIE_COOKIE = "aoa_profile_selfie";
export const WALLET_COOKIE = "aoa_wallet_sync";
export const OWNER_PIN = "4444";
export const NAME_MAX = 16;
export const STARTER_CHIPS = 5000;
export const RESERVED_NAME_MSG = "Plain Gav / Gavin is reserved for the owner. Add something to it, like Gav B, Big Gav or Gavin 2.";

export const CAST = [
  { id: "perp_boy", name: "Perp Boy" }, { id: "old_bo", name: "Old Bo" }, { id: "karen", name: "Karen" },
  { id: "kim", name: "Kim" }, { id: "tinfoil", name: "Tinfoil Terry" }, { id: "itch", name: "Itch" },
  { id: "alice", name: "Alice" }, { id: "tiggy_kid", name: "Tiggy Kid" }, { id: "gav", name: "Plasterer" },
];

export function isReservedOwnerName(name) {
  const t = String(name || "").trim().toLowerCase();
  return t === "gav" || t === "gavin";
}
export function cleanName(s) {
  return String(s == null ? "" : s).replace(/[<>"'&\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, NAME_MAX);
}
const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
function cookieRead(name) {
  try { const m = document.cookie.match(new RegExp("(?:^|; )" + name + "=([^;]*)")); return m ? JSON.parse(decodeURIComponent(m[1])) : null; } catch { return null; }
}
function cookieWrite(name, obj) {
  try {
    const txt = encodeURIComponent(JSON.stringify(obj));
    if (txt.length > 3800) return false;
    document.cookie = name + "=" + txt + "; path=/; max-age=31536000; SameSite=Lax";
    return true;
  } catch { return false; }
}
function cookieClear(name) { try { document.cookie = name + "=; path=/; max-age=0; SameSite=Lax"; } catch {} }

/** Wallet record, merged with the cross-port sync cookie exactly like the Acid Wallet / passes page do. */
export function loadWallet() {
  const local = lsGet(WALLET_KEY, null);
  const ck = cookieRead(WALLET_COOKIE);
  let S;
  if (ck && (!local || (ck.bandit && (ck.bandit.rev || 0) > ((local.bandit && local.bandit.rev) || 0)))) {
    S = Object.assign({}, local || {}, ck);
    if (local && local.hist && !ck.hist) S.hist = local.hist;
  } else S = Object.assign({}, local || {});
  if (typeof S.chips !== "number" || !Number.isFinite(S.chips)) S.chips = STARTER_CHIPS;
  return S;
}
export function saveWallet(S) {
  S.bandit = S.bandit || {};
  S.bandit.rev = (S.bandit.rev || 0) + 1;
  S.bandit.savedAt = Date.now();
  lsSet(WALLET_KEY, S);
  try {
    const c = JSON.parse(JSON.stringify(S)); delete c.hist;
    let txt = encodeURIComponent(JSON.stringify(c));
    if (txt.length > 3800) { c.gifts = (c.gifts || []).slice(-6); txt = encodeURIComponent(JSON.stringify(c)); }
    document.cookie = WALLET_COOKIE + "=" + txt + "; path=/; max-age=31536000; SameSite=Lax";
  } catch {}
}
/** Add (or take) fun chips on this phone's Acid Wallet. Returns the new balance. */
export function addChips(delta, label) {
  const S = loadWallet();
  S.chips = Math.max(0, Math.round((Number(S.chips) || 0) + Number(delta || 0)));
  if (label) { S.hist = Array.isArray(S.hist) ? S.hist : []; S.hist.unshift({ ic: delta >= 0 ? "🏆" : "🎟", t: label, d: "Just now", amt: (delta >= 0 ? "+" : "−") + Math.abs(delta), k: "c" }); S.hist = S.hist.slice(0, 14); }
  saveWallet(S);
  return S.chips;
}

function readProfileRecord() {
  const local = lsGet(PROFILE_KEY, null);
  const ck = cookieRead(PROFILE_COOKIE);
  let p = local && typeof local === "object" ? local : null;
  if (ck && typeof ck === "object" && (!p || (ck.updatedAt || 0) > (p.updatedAt || 0))) {
    p = Object.assign({}, p || {}, ck);
    // selfie lives locally or in its own cookie
    if (!p.selfie) { const sc = cookieRead(SELFIE_COOKIE); if (sc && sc.selfie && sc.at === ck.selfieAt) p.selfie = sc.selfie; }
  }
  return p || {};
}

/** Full profile view for this phone. hasProfile = a saved name exists (returning player). */
export function getProfile() {
  const p = readProfileRecord();
  const w = loadWallet();
  let name = cleanName(p.playerName || p.displayName || w.playerName || w.displayName || "");
  if (!name) { try { name = cleanName(localStorage.getItem("ar_name") || localStorage.getItem("pf_name") || localStorage.getItem("ap_name_v1") || ""); } catch {} }
  let selfie = p.useSelfie !== false && typeof p.selfie === "string" && p.selfie.startsWith("data:image/") ? p.selfie : null;
  const castIds = CAST.map(c => c.id);
  let sprite = castIds.includes(p.sprite) ? p.sprite : (castIds.includes(w.sprite) ? w.sprite : "perp_boy");
  const owner = p.owner === true || lsGet("npq.owner.v1", false) === true || lsGet("aoa_owner_phone_v1", false) === true;
  return {
    name, selfie, sprite, owner,
    chips: Math.round(Number(w.chips) || 0),
    hasProfile: !!name,
    avatarSrc: selfie || castSrc(sprite),
  };
}
const HOUSE_SVG = new Set(["arthur","baz","beryl","big_trev","brenda","chippy_chas","colin","dave","doris","dot","gav","gerry","gladys","itch","joan","karen","kev","kim","madge","marge","maureen","mick","nana_pat","norm","old_bo","pier_pete","prichard","reg","ron","seagull_sam","shazza","sid","tinfoil_terry","tricia","val","vera"]);
const CAST_PNG = { perp_boy: "/avatars/perp_boy.png", tinfoil: "/avatars/tinfoil.png", alice: "/avatars/alice.png", tiggy_kid: "/avatars/tiggy_kid.png" };
const HUB_ART = { perp_boy: "/art/perp_boy.png", tinfoil: "/art/tinfoil.png", alice: "/art/alice.png", tiggy_kid: "/art/tiggy_kid.png", old_bo: "/art/oldbo.png" };
export function castSrc(id) {
  id = CAST.some(c => c.id === id) ? id : "perp_boy";
  const hub = !location.pathname.startsWith("/ticket") && !location.pathname.startsWith("/play") && !location.pathname.startsWith("/tv") && !!document.querySelector(".hub-shell");
  if (HOUSE_SVG.has(id)) return "/avatars/house/" + id + ".svg";
  if (hub) return HUB_ART[id] || "/art/perp_boy.png";
  return CAST_PNG[id] || "/avatars/" + id + ".png";
}

/** Save name / sprite / selfie. Returns { ok, msg }. Reserved plain Gav/Gavin only for the owner phone. */
export function saveProfile({ name, sprite, selfie, useSelfie, owner } = {}) {
  const cur = readProfileRecord();
  const nm = cleanName(name != null ? name : cur.playerName);
  const isOwner = owner != null ? !!owner : (cur.owner === true || getProfile().owner);
  if (!nm) return { ok: false, msg: "Pop in a player name first 🙂" };
  if (isReservedOwnerName(nm) && !isOwner) return { ok: false, reserved: true, msg: RESERVED_NAME_MSG };
  const p = Object.assign({}, cur, {
    v: 1, playerName: nm, setupSeen: true, owner: isOwner, updatedAt: Date.now(),
  });
  if (sprite !== undefined) p.sprite = sprite;
  if (selfie !== undefined) p.selfie = selfie;
  if (useSelfie !== undefined) p.useSelfie = !!useSelfie;
  if (selfie && useSelfie === undefined) p.useSelfie = true;
  if (!p.sprite) p.sprite = getProfile().sprite;
  lsSet(PROFILE_KEY, p);
  const small = { v: 1, playerName: p.playerName, sprite: p.sprite, useSelfie: !!p.useSelfie && !!p.selfie, owner: !!p.owner, setupSeen: true, updatedAt: p.updatedAt };
  if (p.selfie && p.useSelfie !== false) {
    small.selfieAt = p.updatedAt;
    if (!cookieWrite(SELFIE_COOKIE, { selfie: p.selfie, at: p.updatedAt })) { delete small.selfieAt; cookieClear(SELFIE_COOKIE); }
  }
  cookieWrite(PROFILE_COOKIE, small);
  try { const w = loadWallet(); w.playerName = nm; if (p.sprite) w.sprite = p.sprite; saveWallet(w); } catch {}
  try { window.dispatchEvent(new CustomEvent("aoa-profile-change")); } catch {}
  return { ok: true, profile: getProfile() };
}

/** Owner phone unlock with the owner PIN. Optionally sets the name to Gav. */
export function unlockOwner(pin) {
  if (String(pin || "").trim() !== OWNER_PIN) return { ok: false, msg: "Wrong owner PIN" };
  lsSet("aoa_owner_phone_v1", true);
  const cur = readProfileRecord();
  const p = Object.assign({}, cur, { v: 1, owner: true, updatedAt: Date.now() });
  if (!cleanName(p.playerName)) p.playerName = "Gav";
  lsSet(PROFILE_KEY, p);
  cookieWrite(PROFILE_COOKIE, { v: 1, playerName: p.playerName, sprite: p.sprite, useSelfie: !!p.useSelfie && !!p.selfie, owner: true, setupSeen: !!p.setupSeen, updatedAt: p.updatedAt });
  return { ok: true, profile: getProfile() };
}
export function lockOwner() {
  lsSet("aoa_owner_phone_v1", false); lsSet("npq.owner.v1", false);
  const p = Object.assign({}, readProfileRecord(), { owner: false, updatedAt: Date.now() });
  lsSet(PROFILE_KEY, p);
  cookieWrite(PROFILE_COOKIE, { v: 1, playerName: p.playerName, sprite: p.sprite, owner: false, updatedAt: p.updatedAt });
}

/** Bits to send with a join so the server knows this is the owner phone. */
export function ownerBits() { return getProfile().owner ? { owner: true, ownerPin: OWNER_PIN } : {}; }

/** Selfie -> pixel sprite, done on the phone (same look as the Acid Wallet: square crop, 40x40 grid, punchy colour, dark outline). */
export function selfieToSprite(fileOrBlob, outPx = 160) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fileOrBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const GRID = 40;
        const side = Math.min(img.naturalWidth, img.naturalHeight);
        const sx = (img.naturalWidth - side) / 2, sy = Math.max(0, (img.naturalHeight - side) / 2 - side * 0.06);
        const g = document.createElement("canvas"); g.width = GRID; g.height = GRID;
        const gx = g.getContext("2d"); gx.drawImage(img, sx, sy, side, side, 0, 0, GRID, GRID);
        const d = gx.getImageData(0, 0, GRID, GRID), px = d.data;
        const lum = new Float32Array(GRID * GRID);
        for (let i = 0; i < GRID * GRID; i++) {
          let r = px[i * 4], gg = px[i * 4 + 1], b = px[i * 4 + 2];
          const avg = (r + gg + b) / 3;
          r = avg + (r - avg) * 1.35; gg = avg + (gg - avg) * 1.35; b = avg + (b - avg) * 1.35;
          r = (r - 128) * 1.15 + 128; gg = (gg - 128) * 1.15 + 128; b = (b - 128) * 1.15 + 128;
          const q = v => Math.max(0, Math.min(255, Math.round(Math.max(0, Math.min(255, v)) / 51) * 51));
          px[i * 4] = q(r); px[i * 4 + 1] = q(gg); px[i * 4 + 2] = q(b); px[i * 4 + 3] = 255;
          lum[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
        }
        // simple dark edge outline where brightness jumps between neighbouring cells
        const edge = [];
        for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
          const i = y * GRID + x;
          const rx = x + 1 < GRID ? lum[i + 1] : lum[i], dy = y + 1 < GRID ? lum[i + GRID] : lum[i];
          if (Math.abs(lum[i] - rx) > 70 || Math.abs(lum[i] - dy) > 70) edge.push(i);
        }
        for (const i of edge) { px[i * 4] = Math.round(px[i * 4] * 0.35); px[i * 4 + 1] = Math.round(px[i * 4 + 1] * 0.35); px[i * 4 + 2] = Math.round(px[i * 4 + 2] * 0.35); }
        gx.putImageData(d, 0, 0);
        const out = document.createElement("canvas"); out.width = outPx; out.height = outPx;
        const ox = out.getContext("2d"); ox.imageSmoothingEnabled = false;
        ox.drawImage(g, 0, 0, outPx, outPx);
        ox.strokeStyle = "#1a1030"; ox.lineWidth = Math.max(2, outPx / 40);
        ox.strokeRect(ox.lineWidth / 2, ox.lineWidth / 2, outPx - ox.lineWidth, outPx - ox.lineWidth);
        URL.revokeObjectURL(url);
        resolve(out.toDataURL("image/png"));
      } catch (e) { URL.revokeObjectURL(url); reject(e); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read that picture")); };
    img.src = url;
  });
}

export const fmtChips = n => Math.round(Number(n) || 0).toLocaleString("en-GB");
