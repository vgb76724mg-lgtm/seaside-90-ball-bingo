// Top bar tap targets, Txt a friend sms: fallback, and modal stacking guard (26 Dec 2026, JS47).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rd = p => fs.readFileSync(path.join(root, "public", p), "utf8");

test("inviteShare builds proper iOS and Android sms: fallback links", async () => {
  const { buildSmsHref, DEFAULT_BINGO_URL, inviteFeedback } = await import("../public/js/inviteShare.js");
  const ios = buildSmsHref("Come play!", DEFAULT_BINGO_URL, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)");
  assert.ok(ios.startsWith("sms:&body="), "iOS uses sms:&body=");
  assert.ok(decodeURIComponent(ios).includes(DEFAULT_BINGO_URL));
  const android = buildSmsHref("Come play!", DEFAULT_BINGO_URL, "Mozilla/5.0 (Linux; Android 14)");
  assert.ok(android.startsWith("sms:?body="), "Android uses sms:?body=");
  assert.equal(inviteFeedback("sms", DEFAULT_BINGO_URL), "💬 Opening Messages…");
});

test("/play top bar is sticky with >=40px Txt a friend & gear controls and non-sticky LAST CALLS", () => {
  const html = rd("play.html");
  assert.match(html, /<header class="ptop">[\s\S]*?id="inviteFriend"[\s\S]*?💬 Txt a friend[\s\S]*?id="optsBtn"[\s\S]*?<\/header>/);
  const css = rd("css/play.css");
  assert.match(css, /body\.play header\.ptop\{[^}]*position:sticky;top:0;z-index:36/);
  assert.match(css, /body\.play header\.ptop \.invite-friend-btn\.compact\{[^}]*min-height:40px/);
  assert.match(css, /body\.play header\.ptop \.optsBtn\{[^}]*min-width:44px/);
  assert.match(css, /body\.play \.prevCalls\{[^}]*position:relative/);
  assert.match(css, /body\.play \.pctl\.counts\.six \.btn\.cnt\{[^}]*min-height:40px/);
});

test("Settings menu includes Txt a friend and coordinates with TICKETS! and feedback popups", () => {
  const opts = rd("js/options.js");
  assert.match(opts, /data-testid="menu-txt-friend"/);
  assert.match(opts, /💬 Txt a friend/);
  assert.match(opts, /__bingoTicketsPopup\?\.hide/);
  assert.match(opts, /__bingoFeedback\?\.close/);
  const fb = rd("js/feedback.js");
  assert.match(fb, /z-index:73;/);
  assert.doesNotMatch(fb, /2147483000/);
  assert.match(fb, /function otherModalOpen/);
  assert.match(fb, /function onOutside/);
  const tk = rd("js/ticketsPopup.js");
  assert.match(tk, /function onOutside/);
  assert.match(tk, /__bingoFeedback\?\.close/);
});
