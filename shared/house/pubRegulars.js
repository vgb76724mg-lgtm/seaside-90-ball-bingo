// Seaside 90-Ball Bingo — 1-tap Pub Hall House Bots: the same 6 British pub regulars as Perpoker Face (JS47).
// Free play-money fun chips only · zero cash-out · no real-world value.

/** Names no house bot may ever take (plain, case-insensitive). */
export const RESERVED_BOT_NAMES = ["gav", "gavin"];
export function isReservedBotName(name) {
  return RESERVED_BOT_NAMES.includes(String(name || "").trim().toLowerCase());
}

export const PUB_REGULARS = [
  { key: "pub_kev", name: "Big Kev", tagline: "Steady, attentive dauber", avatarSrc: "/avatars/pub/pub_kev.svg",
    banter: ["Steady on, eyes down.", "Got that one, lovely.", "No rush, it'll come.", "Nice and steady."],
    oneToGo: ["One to go, steady now."], beaten: ["Ah well, next line.", "Fair play, well done."] },
  { key: "pub_brenda", name: "Brenda", tagline: "Cheeky, loves a shout", avatarSrc: "/avatars/pub/pub_brenda.svg",
    banter: ["1 to go! Ooh, nearly!", "Two fat ladies, eighty-eight!", "Come on my lucky numbers!", "Pass the crisps, chuck!"],
    oneToGo: ["1 to go! Come on!", "One to go, chuck!"], beaten: ["Well I never! Beaten to it!", "Ooh, cheeky!"] },
  { key: "pub_dave", name: "Dodgy Dave", tagline: "Cheeky chancer", avatarSrc: "/avatars/pub/pub_dave.svg",
    banter: ["Nothing dodgy going on here…", "I've got a feeling about this one.", "Trust me, my ticket's hot.", "Whistle whistle."],
    oneToGo: ["One to go… totally legit."], beaten: ["Somebody's been peeking…", "Didn't want it anyway."] },
  { key: "pub_nigel", name: "Posh Nigel", tagline: "Grumpy and particular", avatarSrc: "/avatars/pub/pub_nigel.svg",
    banter: ["Do keep up, caller.", "This hall is frightfully noisy.", "I expect standards.", "Hmph."],
    oneToGo: ["One to go. Obviously."], beaten: ["Outrageous. Simply outrageous.", "Beaten to it? Preposterous."] },
  { key: "pub_pat", name: "Auntie Pat", tagline: "Seaside bingo queen", avatarSrc: "/avatars/pub/pub_pat.svg",
    banter: ["Eyes down, duck!", "Lovely, poppet!", "I've seen worse at bingo, duck.", "Come on, my lovelies!"],
    oneToGo: ["One to go, duck!"], beaten: ["Cheeky beggars, duck!", "Never mind, duck."] },
  { key: "pub_sid", name: "Sparky Sid", tagline: "Excitable wildcard", avatarSrc: "/avatars/pub/pub_sid.svg",
    banter: ["Woo! Love that one!", "Spark it up!", "Lit up like Blackpool!", "Yes! Keep 'em coming!"],
    oneToGo: ["One to go! Fully charged!"], beaten: ["Short circuit!", "Zapped at the post!"] },
];

export const PUB_BY_KEY = new Map(PUB_REGULARS.map(b => [b.key, b]));
export const PUB_MAX = 6;

/** Roster with reserved names stripped, so a bot can never sit down as plain Gav / Gavin. */
export function safePubRoster() {
  return PUB_REGULARS.filter(b => !isReservedBotName(b.name));
}

/** Legitimate shout for a pub bot that has just won a stage. */
export function pubWinShout(stage) {
  return stage >= 3 ? "HOUSE!" : stage === 2 ? "2 LINES!" : "LINE!";
}

/** Daubed numbers on a bot's tickets (what the bot has marked off against the called balls). */
export function daubedNumbers(tickets, called) {
  const set = called instanceof Set ? called : new Set(called);
  const out = [];
  for (const t of tickets || []) for (const row of t) for (const n of row) if (n != null && set.has(n)) out.push(n);
  return out;
}
