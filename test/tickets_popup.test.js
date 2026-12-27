// Between-games "TICKETS!" shout at ~3.5s on /play, /tv and /ticket + temporary 1–6 drop-down picker (26 Dec 2026, JS47).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const rd = p => fs.readFileSync(path.join(root, "public", p), "utf8");

test("TICKETS! shout delay is 3500ms and the old 7600ms wait is gone", async () => {
  const mod = await import("../public/js/ticketsPopup.js");
  assert.equal(mod.TICKETS_DELAY_MS, 3500);
  assert.ok(mod.TICKETS_POPUP_MS >= 9000 && mod.TICKETS_POPUP_MS <= 10000, "auto-dismiss ~9–10s");
  for (const f of ["js/play.js", "js/ticket.js", "js/tv.js"]) assert.ok(!rd(f).includes("7600"), f + " still has 7600");
});

test("/play schedules the TICKETS! shout + picker at 3500ms and clears it when a new game starts", () => {
  const s = rd("js/play.js");
  assert.match(s, /import \{ mountTicketsPopup, TICKETS_DELAY_MS, ticketsDelayMs \} from "\/js\/ticketsPopup\.js/);
  assert.match(s, /playTicketsCall\(\);\s*ticketsPopup\.show\(\);\s*\}, ticketsDelayMs\(\)\)/);
  assert.match(s, /if \(status !== "over" \|\| n\.hidden\) return;/);
  assert.match(s, /if \(!over\) \{ nudgeWasShown = false; clearTicketsMoment\(\); \}/);
  assert.match(s, /function clearTicketsMoment\(\) \{ clearTimeout\(ticketsTimer\); ticketsTimer = null; ticketsPopup\.hide\(\); \}/);
  assert.match(s, /onPick: c => setTicketCount\(c\)/);
});

test("/ticket wires the TICKETS! shout + picker at 3500ms, cleared on a new game", () => {
  const s = rd("js/ticket.js");
  assert.match(s, /import \{ playTicketsCall \} from "\/js\/caller-clips\.js/);
  assert.match(s, /playTicketTicketsCall\(\);\s*ticketsPopup\.show\(\);\s*\}, ticketsDelayMs\(\)\)/);
  assert.match(s, /if \(!over\) \{ nudgeWasShown = false; clearTicketsMoment\(\); \}/);
  assert.match(s, /onPick: c => requestCount\(c\)/);
  assert.match(s, /A\.settings\.muted \|\| A\.settings\.callerOn === false/);
});

test("/tv shouts TICKETS! 3500ms after the game goes over, cleared if a new game starts", () => {
  const s = rd("js/tv.js");
  assert.match(s, /import \{ playTicketsCall \} from "\/js\/caller-clips\.js/);
  assert.match(s, /updateTicketsShout\(m\);/);
  assert.match(s, /playTicketsCall\(\); \}, 3500\)/);
  assert.match(s, /if \(!over\) \{ clearTimeout\(tvTicketsTimer\); tvTicketsTimer = null;/);
});

test("temporary 1–6 TICKETS! drop-down picker markup, dismiss and layering", () => {
  const s = rd("js/ticketsPopup.js");
  assert.match(s, /🎟 TICKETS!/);
  assert.match(s, /Tap 1–/);
  assert.match(s, /\[1, 2, 3, 4, 5, 6\]\.map/);
  assert.match(s, /id="tkPopX"/);
  assert.match(s, /dataset.testid = "tickets-popup"/);
  const css = rd("css/phone.css");
  const m = css.match(/\.tkPop\{[^}]*z-index:(\d+)/);
  assert.ok(m, "popup css present");
  const z = +m[1];
  assert.ok(z > 70 && z < 75, "above celebration, below Settings menu (75)");
  assert.match(css, /\.tkPop\{[^}]*position:fixed/);
  for (const f of ["play.html", "ticket.html"]) assert.match(rd(f), /phone\.css\?v=tk1/);
  const clips = rd("js/caller-clips.js");
  assert.match(clips, /tickets: "tickets\.mp3"/);
  assert.ok(fs.existsSync(path.join(root, "public", "sfx", "caller", "tickets.mp3")));
});
