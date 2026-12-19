// Arcades on Acid: Seaside 90-Ball Bingo — shared rules (server + browser). 100% free play-money fun points.
export const COL_RANGES = [[1,9],[10,19],[20,29],[30,39],[40,49],[50,59],[60,69],[70,79],[80,90]];
export const STAGES = { 1: "1 Line", 2: "2 Lines", 3: "Full House" };

export function colOf(n) { return n >= 90 ? 8 : Math.floor(n / 10); }

export function makeRng(seed) {
  if (seed == null) return Math.random;
  let s = (seed >>> 0) || 1;
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}

/** Unbiased Fisher-Yates shuffle (in place). */
export function shuffle(arr, rng = Math.random) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** A fresh 1–90 draw order. */
export function makeDraw(rng = Math.random) {
  return shuffle(Array.from({ length: 90 }, (_, i) => i + 1), rng);
}

/** Place a ticket's numbers (9 column lists) into a 3×9 grid with exactly 5 per row. */
function layoutTicket(cols, rng) {
  for (let attempt = 0; attempt < 500; attempt++) {
    const rowCount = [0, 0, 0];
    const grid = [Array(9).fill(null), Array(9).fill(null), Array(9).fill(null)];
    const order = shuffle([...Array(9).keys()], rng).sort((a, b) => cols[b].length - cols[a].length);
    let ok = true;
    for (const c of order) {
      const k = cols[c].length;
      const free = [0, 1, 2].filter(r => rowCount[r] < 5);
      if (free.length < k) { ok = false; break; }
      // prefer the emptiest rows, random tie-break
      shuffle(free, rng).sort((a, b) => rowCount[a] - rowCount[b]);
      const rows = free.slice(0, k).sort((a, b) => a - b);
      const nums = [...cols[c]].sort((a, b) => a - b);
      rows.forEach((r, i) => { grid[r][c] = nums[i]; rowCount[r]++; });
    }
    if (ok && rowCount.every(n => n === 5)) return grid;
  }
  throw new Error("layout failed");
}

/** A full strip of 6 tickets using every number 1–90 exactly once. Each ticket: 3 rows × 9 cols (null = blank). */
export function generateStrip(rng = Math.random) {
  for (let attempt = 0; attempt < 200; attempt++) {
    const pools = COL_RANGES.map(([a, b]) => shuffle(Array.from({ length: b - a + 1 }, (_, i) => a + i), rng));
    const tickets = Array.from({ length: 6 }, () => Array.from({ length: 9 }, () => []));
    // every ticket gets one number in every column
    pools.forEach((pool, c) => { for (let t = 0; t < 6; t++) tickets[t][c].push(pool.pop()); });
    // hand out the remaining 36 numbers so each ticket reaches 15 and no column exceeds 3
    const extras = [];
    pools.forEach((pool, c) => pool.forEach(n => extras.push([c, n])));
    shuffle(extras, rng);
    // place most-constrained columns first
    extras.sort((x, y) => pools[y[0]].length - pools[x[0]].length);
    const size = t => tickets[t].reduce((s, col) => s + col.length, 0);
    let ok = true;
    for (const [c, n] of extras) {
      const cand = [0, 1, 2, 3, 4, 5].filter(t => size(t) < 15 && tickets[t][c].length < 3);
      if (!cand.length) { ok = false; break; }
      const minSize = Math.min(...cand.map(size));
      const best = cand.filter(t => size(t) === minSize);
      tickets[best[Math.floor(rng() * best.length)]][c].push(n);
    }
    if (!ok) continue;
    try { return tickets.map(cols => layoutTicket(cols, rng)); } catch { continue; }
  }
  throw new Error("strip generation failed");
}

/** True for a valid tickets-per-player count: an integer from 1 to 6. */
export function isValidCount(n) { return Number.isInteger(n) && n >= 1 && n <= 6; }

/**
 * n tickets (any whole number 1–6) — always dealt from one fresh 6-ticket strip, so every ticket is valid
 * and no number repeats across a player's own tickets. 6 = the full strip, which covers 1–90 exactly once.
 */
export function generateTickets(n = 1, rng = Math.random) {
  const count = isValidCount(n) ? n : 1;
  const strip = generateStrip(rng);
  if (count === 6) return strip;
  return shuffle([...strip], rng).slice(0, count);
}

/** "To go" for one ticket at the given stage: how many more called numbers it needs (0 = claimable). */
export function ticketToGo(ticket, called, stage) {
  const calledSet = called instanceof Set ? called : new Set(called);
  const rowsLeft = ticket.map(row => row.filter(n => n != null && !calledSet.has(n)).length).sort((a, b) => a - b);
  const need = stage >= 3 ? 3 : stage;
  return rowsLeft.slice(0, need).reduce((s, x) => s + x, 0);
}

export function ticketNumbers(ticket) { return ticket.flat().filter(n => n != null); }

/** How many rows on this ticket are fully covered by called numbers. */
export function completeRows(ticket, calledSet) {
  return ticket.filter(row => row.filter(n => n != null).every(n => calledSet.has(n))).length;
}

/** Verify a claim for the given stage (1 = one line, 2 = two lines, 3 = full house) across a player's tickets. */
export function verifyClaim(tickets, called, stage) {
  const calledSet = called instanceof Set ? called : new Set(called);
  const need = stage >= 3 ? 3 : stage;
  for (let i = 0; i < tickets.length; i++) {
    if (completeRows(tickets[i], calledSet) >= need) return { ok: true, ticketIndex: i, stage };
  }
  return { ok: false, stage };
}

export function isValidTicket(t) {
  if (!Array.isArray(t) || t.length !== 3 || t.some(r => !Array.isArray(r) || r.length !== 9)) return false;
  if (t.some(r => r.filter(n => n != null).length !== 5)) return false;
  const nums = ticketNumbers(t);
  if (nums.length !== 15 || new Set(nums).size !== 15) return false;
  for (let c = 0; c < 9; c++) {
    const col = [t[0][c], t[1][c], t[2][c]].filter(n => n != null);
    if (col.length === 0) return false;
    const [a, b] = COL_RANGES[c];
    if (col.some(n => n < a || n > b)) return false;
    for (let i = 1; i < col.length; i++) if (col[i] <= col[i - 1]) return false;
  }
  return true;
}

/** 100% original British seaside / fairground caller lines for 1–90. */
export const CALLS = {
  1: "Kelly's eye, number one",
  2: "One little duck, number two",
  3: "Cup of tea on the prom, number three",
  4: "Knock at the beach-hut door, number four",
  5: "Man alive, number five",
  6: "Tom Mix, half a dozen, number six",
  7: "Lucky seven, a stick of rock from heaven",
  8: "Garden gate, number eight",
  9: "Doctor's orders, number nine",
  10: "Kipper for tea, number ten",
  11: "Legs eleven",
  12: "One dozen whelks, twelve",
  13: "Unlucky for some, thirteen",
  14: "Donkey ride on the sand, fourteen",
  15: "Young and keen, fifteen",
  16: "Sweet sixteen, never been kissed",
  17: "Dancing queen on the pier, seventeen",
  18: "Coming of age, eighteen",
  19: "Goodbye teens, nineteen",
  20: "One score, twenty",
  21: "Key of the door, twenty-one",
  22: "Two little ducks, twenty-two",
  23: "Thee and me by the sea, twenty-three",
  24: "Two dozen donkeys, twenty-four",
  25: "Duck and dive, twenty-five",
  26: "Pick and mix, twenty-six",
  27: "Gateway to heaven, twenty-seven",
  28: "In a state, twenty-eight",
  29: "Rise and shine, twenty-nine",
  30: "Dirty Gertie, thirty",
  31: "Get up and run, thirty-one",
  32: "Buckle my shoe, thirty-two",
  33: "All the threes, thirty-three",
  34: "Ask for more chips, thirty-four",
  35: "Jump and jive, thirty-five",
  36: "Three dozen deckchairs, thirty-six",
  37: "A flick of the kite string, thirty-seven",
  38: "Christmas cake, thirty-eight",
  39: "Steps up the lighthouse, thirty-nine",
  40: "Naughty forty",
  41: "Time for fun at the funfair, forty-one",
  42: "Paddle in the blue, forty-two",
  43: "Down on your knees, forty-three",
  44: "Droopy drawers, forty-four",
  45: "Halfway there, forty-five",
  46: "Up to tricks, forty-six",
  47: "Four and seven, a seagull from heaven",
  48: "Four dozen, forty-eight",
  49: "Rise and shine on the promenade, forty-nine",
  50: "Half a century, bang in the middle, fifty",
  51: "Tweak of the thumb, fifty-one",
  52: "Weeks in a year, fifty-two",
  53: "Stuck in the tree, fifty-three",
  54: "Clean the floor, fifty-four",
  55: "Snakes alive, fifty-five",
  56: "Charabanc trip, fifty-six — all aboard",
  57: "All the beans, fifty-seven",
  58: "Make them wait, fifty-eight",
  59: "Brighton line, fifty-nine",
  60: "Five dozen, sixty",
  61: "Bakers bun, sixty-one",
  62: "Tickety-boo, sixty-two",
  63: "Tickle me, sixty-three",
  64: "Red raw sunburn, sixty-four",
  65: "Old age pension, sixty-five",
  66: "Clickety click, sixty-six",
  67: "Made in heaven, sixty-seven",
  68: "Saving grace, sixty-eight",
  69: "Either way up, sixty-nine",
  70: "Three score and ten, seventy",
  71: "Bang on the drum, seventy-one",
  72: "Six dozen, seventy-two",
  73: "Queen bee on the dodgems, seventy-three",
  74: "Candy floss and candy store, seventy-four",
  75: "Strive and strive, seventy-five",
  76: "Trombones on the bandstand, seventy-six",
  77: "Sunset strip, seventy-seven",
  78: "Heaven's gate, seventy-eight",
  79: "One more time, seventy-nine",
  80: "Eight-oh, off we go, eighty",
  81: "Stop and run, eighty-one",
  82: "Straight on through, eighty-two",
  83: "Time for tea and a doughnut, eighty-three",
  84: "Seven dozen, eighty-four",
  85: "Staying alive, eighty-five",
  86: "Between the sticks, eighty-six",
  87: "Torquay in Devon, eighty-seven",
  88: "Two fat ladies, eighty-eight",
  89: "Nearly there, eighty-nine",
  90: "Top of the shop, ninety",
};

export const BANTER = {
  eyesDown: "Eyes down, look in!",
  line1: "We're playing for one line — any one line!",
  line2: "Now playing for two lines on the same ticket!",
  full: "Now for the big one — full house!",
  checking: "Hold your horses, we've got a claim — checking it now!",
  win1: "One line it is! Well done, my love!",
  win2: "Two lines, lovely jubbly!",
  win3: "FULL HOUSE! Give them a big round of applause!",
  bogus: "Ooh, not quite, sweetheart — eyes down, we play on!",
};
