// Arcades on Acid — House Bot wallet manager (ES module, zero deps). Credit: JS47.
// Fun chips only · zero cash-out · no real-world value.

// Bingo economics (31 Dec 2026, Gavin: "Go with that !!", JS47): 250 a ticket, floors 850 / 1,700 / 5,000, 10% house cut.
// Live values are adjustable by the owner (PIN 4444) via setEcon(); these are the defaults.
export const TICKET_COST = 250;
export const HOUSE_CUT = 0.10; // share of ticket money kept by the house; prize pot = the rest
export const PRIZE_SPLIT = { line1: 0.20, line2: 0.30, fullHouse: 0.50 };
export const PRIZE_FLOORS = { line1: 850, line2: 1700, fullHouse: 5000 };
export const TOPUP_THRESHOLD = 600; // (legacy) the real threshold is now max(this, 6 tickets at the current price) so bots always afford a full strip      // bots below this get a free fun refill before buying in
export const TOPUP_FALLBACK = 2400;      // refill size if a bot has no starting stack
export const MAX_TICKETS = 6;
export const FUN_ONLY_NOTICE = "Fun chips only · zero cash-out · no real-world value";

const econ = { ticketCost: TICKET_COST, floors: { ...PRIZE_FLOORS }, houseCut: HOUSE_CUT };
export function getEcon() { return { ticketCost: econ.ticketCost, floors: { ...econ.floors }, houseCut: econ.houseCut, prizeSplit: { ...PRIZE_SPLIT } }; }
export function setEcon(next) {
  const n = next || {};
  const num = (v, lo, hi) => { const x = Number(v); return Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : null; };
  if (n.ticketCost !== undefined) { const x = num(n.ticketCost, 10, 100000); if (x !== null) econ.ticketCost = x; }
  if (n.floors && typeof n.floors === "object") for (const k of ["line1", "line2", "fullHouse"]) if (n.floors[k] !== undefined) { const x = num(n.floors[k], 0, 10000000); if (x !== null) econ.floors[k] = x; }
  if (n.houseCut !== undefined) { let x = Number(n.houseCut); if (Number.isFinite(x)) { if (x > 1) x = x / 100; econ.houseCut = Math.min(0.5, Math.max(0, Math.round(x * 1000) / 1000)); } }
  return getEcon();
}
export function ticketCost() { return econ.ticketCost; }
export function prizePotOf(ticketMoney) { return Math.round(ticketMoney * (1 - econ.houseCut)); }
export function houseCutOf(ticketMoney) { return ticketMoney - prizePotOf(ticketMoney); }

const STAGE_ALIASES = {
  line1: "line1", "1line": "line1", "1 line": "line1", oneLine: "line1", line: "line1", third: "line1",
  line2: "line2", "2lines": "line2", "2 lines": "line2", twoLines: "line2", lines: "line2", second: "line2",
  fullHouse: "fullHouse", fullhouse: "fullHouse", "full house": "fullHouse", house: "fullHouse", first: "fullHouse",
};
const WIN_COUNTER = { line1: "line1Wins", line2: "line2Wins", fullHouse: "fullHouseWins" };

export function normaliseStage(stage) {
  const key = STAGE_ALIASES[String(stage)] ?? STAGE_ALIASES[String(stage).toLowerCase().replace(/[_-]/g, " ").trim()];
  if (!key) throw new Error("Unknown prize stage: " + stage);
  return key;
}

/** Exact prize for a stage: share of the pot (rounded to whole chips), never below the floor. */
export function prizeFor(pot, stage) {
  const s = normaliseStage(stage);
  // pot here is the ticket money; prizes are shares of the prize pot (ticket money minus the house cut), never below the floor.
  return Math.max(Math.round(prizePotOf(pot) * PRIZE_SPLIT[s]), econ.floors[s]);
}

export function prizesForPot(pot) {
  return { line1: prizeFor(pot, "line1"), line2: prizeFor(pot, "line2"), fullHouse: prizeFor(pot, "fullHouse") };
}

function cloneBot(b) {
  const w = b.wallet || {};
  const start = Number.isFinite(w.startingChips) ? w.startingChips : (Number.isFinite(w.funChips) ? w.funChips : TOPUP_FALLBACK);
  return {
    id: b.id, name: b.name, handle: b.handle || "", tagline: b.tagline || "",
    avatarPath: b.avatarPath || ("avatars/" + b.id + ".svg"),
    preferredTickets: Math.min(MAX_TICKETS, Math.max(1, b.preferredTickets || 2)),
    isHouseBot: b.isHouseBot !== false,
    wallet: {
      funChips: Number.isFinite(w.funChips) ? w.funChips : start,
      startingChips: start,
      gamesPlayed: w.gamesPlayed || 0,
      line1Wins: w.line1Wins || 0,
      line2Wins: w.line2Wins || 0,
      fullHouseWins: w.fullHouseWins || 0,
      totalWon: w.totalWon || 0,
      totalSpent: w.totalSpent || 0,
      topUps: w.topUps || 0,
      funOnly: true,
    },
  };
}

/**
 * @param {Array|Object} initialRoster roster array or { bots: [...] } (as in roster.json)
 */
export function createHallWalletManager(initialRoster) {
  const list = Array.isArray(initialRoster) ? initialRoster : (initialRoster && initialRoster.bots) || [];
  const bots = new Map();
  for (const b of list) bots.set(b.id, cloneBot(b));
  const humans = new Map(); // optional tracked human fun wallets { id, name, funChips, ... }
  const games = [];

  function getBot(id) {
    const b = bots.get(id);
    if (!b) throw new Error("Unknown bot: " + id);
    return b;
  }

  /** Free fun refill so a house bot never stalls. Returns chips added (0 if not needed). */
  function ensureTopUp(bot) {
    const need = Math.max(TOPUP_THRESHOLD, MAX_TICKETS * econ.ticketCost); // must afford up to 6 tickets at the current price
    if (bot.wallet.funChips >= need) return 0;
    const target = Math.max(bot.wallet.startingChips || 0, TOPUP_FALLBACK, need);
    const add = target - bot.wallet.funChips;
    bot.wallet.funChips = target;
    bot.wallet.topUps += 1;
    return add;
  }

  function resolveTickets(p, bot) {
    let t = (p && typeof p === "object" && p.tickets != null) ? p.tickets : (bot ? bot.preferredTickets : 2);
    t = Math.floor(Number(t));
    if (!Number.isFinite(t)) t = 2;
    return Math.min(MAX_TICKETS, Math.max(1, t));
  }

  /**
   * Buy everyone into a game.
   * participants: array of bot ids, or { id, tickets?, human?, name?, funChips? }.
   * House bots are deducted tickets*100 (auto topped up first if below 600).
   * Humans: if registered via addHuman (or given funChips) their wallet is deducted too
   * (topped up the same way if below 600); otherwise their buy-in is counted into the pot only.
   */
  function buyInGame(participants) {
    if (!Array.isArray(participants) || participants.length === 0) throw new Error("buyInGame needs at least one participant");
    const entries = [];
    const seen = new Set();
    for (const raw of participants) {
      const p = typeof raw === "string" ? { id: raw } : { ...raw };
      if (!p.id) throw new Error("Participant missing id");
      if (seen.has(p.id)) throw new Error("Duplicate participant: " + p.id);
      seen.add(p.id);
      const bot = bots.get(p.id);
      const tickets = resolveTickets(p, bot);
      const cost = tickets * econ.ticketCost;
      let toppedUp = 0, balanceAfter, tracked = true, name;
      if (bot) {
        toppedUp = ensureTopUp(bot);
        bot.wallet.funChips -= cost;
        bot.wallet.totalSpent += cost;
        bot.wallet.gamesPlayed += 1;
        balanceAfter = bot.wallet.funChips;
        name = bot.name;
      } else {
        let h = humans.get(p.id);
        if (!h && Number.isFinite(p.funChips)) { h = addHuman(p.id, p.name, p.funChips); }
        name = p.name || (h && h.name) || p.id;
        if (h) {
          const needH = Math.max(TOPUP_THRESHOLD, MAX_TICKETS * econ.ticketCost);
          if (h.funChips < needH) { toppedUp = Math.max(TOPUP_FALLBACK, needH) - h.funChips; h.funChips = Math.max(TOPUP_FALLBACK, needH); h.topUps += 1; }
          h.funChips -= cost; h.totalSpent += cost; h.gamesPlayed += 1;
          balanceAfter = h.funChips;
        } else {
          tracked = false; balanceAfter = null;
        }
      }
      entries.push({ id: p.id, name, isHouseBot: !!bot, tickets, paid: cost, toppedUp, balanceAfter, tracked });
    }
    const pot = entries.reduce((s, e) => s + e.paid, 0);
    const prizes = prizesForPot(pot);
    const game = {
      gameNo: games.length + 1,
      players: entries.length,
      ticketsSold: entries.reduce((s, e) => s + e.tickets, 0),
      pot, ticketMoney: pot, prizePot: prizePotOf(pot), houseCut: houseCutOf(pot), houseCutPct: econ.houseCut, prizes,
      floorsApplied: {
        line1: prizes.line1 > Math.round(prizePotOf(pot) * PRIZE_SPLIT.line1),
        line2: prizes.line2 > Math.round(prizePotOf(pot) * PRIZE_SPLIT.line2),
        fullHouse: prizes.fullHouse > Math.round(prizePotOf(pot) * PRIZE_SPLIT.fullHouse),
      },
      entries, awards: [], funOnly: true,
    };
    games.push(game);
    return game;
  }

  function addHuman(id, name, funChips = 10000) {
    const h = { id, name: name || id, isHouseBot: false, funChips, startingChips: funChips, gamesPlayed: 0, totalSpent: 0, totalWon: 0, topUps: 0, line1Wins: 0, line2Wins: 0, fullHouseWins: 0, funOnly: true };
    humans.set(id, h);
    return h;
  }

  /** Credit a winner (bot or tracked human). amount defaults to the last game's prize for that stage. */
  function awardPrize(botId, stage, amount) {
    const s = normaliseStage(stage);
    if (amount == null) {
      const last = games[games.length - 1];
      if (!last) throw new Error("No game played yet to take a prize from");
      amount = last.prizes[s];
    }
    amount = Number(amount);
    if (!Number.isFinite(amount) || amount < 0) throw new Error("Bad prize amount: " + amount);
    let w, name;
    if (bots.has(botId)) { const b = bots.get(botId); w = b.wallet; name = b.name; }
    else if (humans.has(botId)) { w = humans.get(botId); name = w.name; }
    else throw new Error("Unknown player: " + botId);
    w.funChips += amount;
    w.totalWon += amount;
    w[WIN_COUNTER[s]] += 1;
    const rec = { id: botId, name, stage: s, amount, balanceAfter: w.funChips };
    if (games.length) games[games.length - 1].awards.push(rec);
    return rec;
  }

  function getLeaderboard(limit = 10) {
    return [...bots.values()]
      .map(b => ({ id: b.id, name: b.name, handle: b.handle, avatarPath: b.avatarPath, funChips: b.wallet.funChips,
                   wins: b.wallet.line1Wins + b.wallet.line2Wins + b.wallet.fullHouseWins, fullHouseWins: b.wallet.fullHouseWins }))
      .sort((a, b) => b.funChips - a.funChips || a.name.localeCompare(b.name))
      .slice(0, Math.max(0, limit))
      .map((r, i) => ({ rank: i + 1, ...r }));
  }

  function getBotProfile(botId) {
    const b = getBot(botId);
    return { id: b.id, name: b.name, handle: b.handle, tagline: b.tagline, avatarPath: b.avatarPath, avatar: b.avatarPath,
             preferredTickets: b.preferredTickets, wallet: { ...b.wallet }, balance: b.wallet.funChips, funOnly: true };
  }

  function getHuman(id) { const h = humans.get(id); return h ? { ...h } : null; }
  function listBots() { return [...bots.values()].map(b => getBotProfile(b.id)); }
  function getGames() { return games.map(g => ({ ...g })); }

  /** Sanity: no NaN or negative balances anywhere. */
  function audit() {
    const bad = [];
    for (const b of bots.values()) for (const [k, v] of Object.entries(b.wallet)) if (typeof v === "number" && (!Number.isFinite(v) || v < 0)) bad.push(b.id + "." + k + "=" + v);
    for (const h of humans.values()) for (const [k, v] of Object.entries(h)) if (typeof v === "number" && (!Number.isFinite(v) || v < 0)) bad.push(h.id + "." + k + "=" + v);
    return { ok: bad.length === 0, problems: bad };
  }

  return { buyInGame, awardPrize, getLeaderboard, getBotProfile, addHuman, getHuman, listBots, getGames, ensureTopUp: (id) => ensureTopUp(getBot(id)), audit,
           get size() { return bots.size; } };
}

export default { TICKET_COST, PRIZE_SPLIT, PRIZE_FLOORS, HOUSE_CUT, getEcon, setEcon, createHallWalletManager };
