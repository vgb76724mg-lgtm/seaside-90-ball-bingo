// Entry speed-up (24 Dec 2026, JS47): serve a lighter WebP copy of our PNG art when the browser accepts WebP.
// The PNG files stay in place as the fallback, and the URL stays the same (.png), so no game code changes.
// Also lets browsers keep images/audio for a day (scripts/styles keep their existing rules).
import fs from "node:fs";
import path from "node:path";

export function speedStatic(roots, opts = {}) {
  const mediaMaxAge = opts.mediaMaxAge ?? 86400;
  return function speedStaticMiddleware(req, res, next) {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    let p;
    try { p = decodeURIComponent(req.path); } catch { return next(); }
    if (p.includes("..") || p.includes("\0")) return next();
    const ext = path.extname(p).toLowerCase();
    if ([".png", ".jpg", ".jpeg", ".webp", ".svg", ".ico", ".mp3", ".ogg", ".wav", ".m4a"].includes(ext)) {
      res.setHeader("Cache-Control", "public, max-age=" + mediaMaxAge);
    }
    if (ext !== ".png") return next();
    const accept = String(req.headers.accept || "");
    if (!/image\/webp/i.test(accept)) return next();
    for (const root of roots) {
      const base = path.resolve(root);
      const file = path.resolve(base, "." + p.replace(/\.png$/i, ".webp"));
      if (!file.startsWith(base + path.sep)) continue;
      try {
        const st = fs.statSync(file);
        if (!st.isFile() || st.size === 0) continue;
      } catch { continue; }
      res.setHeader("Content-Type", "image/webp");
      res.setHeader("Vary", "Accept");
      return res.sendFile(file, { cacheControl: false });
    }
    return next();
  };
}

// express.static resets Cache-Control; re-apply the 1-day media cache for PNG fallbacks and audio.
export function keepMediaCache(res, filePath) {
  const ext = path.extname(String(filePath)).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".webp", ".svg", ".ico", ".mp3", ".ogg", ".wav", ".m4a"].includes(ext)) {
    res.setHeader("Cache-Control", "public, max-age=86400");
  }
}
