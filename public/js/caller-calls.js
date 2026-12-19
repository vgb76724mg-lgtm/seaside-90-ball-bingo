// OLL-355: Seaside 90-Ball Bingo — British pub/seaside caller calls for every ball 1–90 (JS47).
// 100% original text. Traditional UK bingo lingo (Kelly's eye, Legs eleven, Two little ducks, Clickety click,
// Two fat ladies, Top of the shop...) is long-standing caller folklore, filled out with our own seaside rhymes.
// crowd  = cheeky crowd call-and-response tag shown as a badge and voiced by the pub crowd.
// fx     = original Web Audio effect that goes with the crowd moment (see caller-voice.js).
const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const TEENS = ["ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
export function numberWords(n) {
  if (n < 10) return ONES[n];
  if (n < 20) return TEENS[n - 10];
  const t = Math.floor(n / 10), o = n % 10;
  return TENS[t] + (o ? "-" + ONES[o] : "");
}

// [rhyme, crowd|null, fx|null]
const R = {
  1: ["Kelly's eye", null, null],
  2: ["One little duck", "Quack!", "quack"],
  3: ["Cup of tea on the prom", null, null],
  4: ["Knock at the beach-hut door", "Come in!", "knock"],
  5: ["Man alive", null, null],
  6: ["Half a dozen of the best", null, null],
  7: ["Lucky seven, straight from heaven", null, null],
  8: ["Garden gate", null, null],
  9: ["Doctor's orders", null, null],
  10: ["Cock and hen", null, null],
  11: ["Legs eleven", "Whistle!", "whistle"],
  12: ["One dozen whelks", null, null],
  13: ["Unlucky for some", "Ooh!", null],
  14: ["Valentine's Day", null, null],
  15: ["Young and keen", null, null],
  16: ["Sweet sixteen", null, null],
  17: ["Dancing queen on the pier", null, null],
  18: ["Coming of age", null, null],
  19: ["Goodbye teens", null, null],
  20: ["One score", null, null],
  21: ["Key of the door", "Twenty-one!", "cheer"],
  22: ["Two little ducks", "Quack, quack!", "quack2"],
  23: ["Thee and me by the sea", null, null],
  24: ["Two dozen donkeys", "Hee-haw!", null],
  25: ["Duck and dive", null, null],
  26: ["Pick and mix", null, null],
  27: ["Gateway to heaven", null, null],
  28: ["In a state", null, null],
  29: ["Rise and shine", null, null],
  30: ["Dirty Gertie", null, null],
  31: ["Get up and run", null, null],
  32: ["Buckle my shoe", null, null],
  33: ["All the threes", null, null],
  34: ["Ask for more", "Chips!", null],
  35: ["Jump and jive", null, null],
  36: ["Three dozen deckchairs", null, null],
  37: ["More than eleven", null, null],
  38: ["Christmas cake", null, null],
  39: ["Steps up the lighthouse", null, null],
  40: ["Naughty forty", "Ooh, behave!", null],
  41: ["Time for fun at the funfair", null, null],
  42: ["Donkey ride along the sand", null, null],
  43: ["Down on your knees", null, null],
  44: ["Droopy drawers", null, null],
  45: ["Halfway there", null, null],
  46: ["Up to tricks", null, null],
  47: ["Four and seven", null, null],
  48: ["Four dozen", null, null],
  49: ["PC", null, null],
  50: ["Half a century, bullseye", null, null],
  51: ["Tweak of the thumb", null, null],
  52: ["Weeks in a year", null, null],
  53: ["Stuck in the tree", null, null],
  54: ["Clean the floor", null, null],
  55: ["Snakes alive", "Hiss!", null],
  56: ["Was she worth it?", null, null],
  57: ["All the beans", null, null],
  58: ["Make them wait", null, null],
  59: ["Brighton line", null, null],
  60: ["Five dozen", null, null],
  61: ["Baker's bun", null, null],
  62: ["Tickety-boo", null, null],
  63: ["Tickle me", null, null],
  64: ["Red raw", null, null],
  65: ["Old age pension", null, null],
  66: ["Clickety click", "Click, click!", "click"],
  67: ["Made in heaven", null, null],
  68: ["Saving grace", null, null],
  69: ["Either way up", null, null],
  70: ["Three score and ten", null, null],
  71: ["Bang on the drum", null, "drum"],
  72: ["Six dozen", null, null],
  73: ["Queen bee on the dodgems", null, null],
  74: ["Candy store", null, null],
  75: ["Strive and strive", null, null],
  76: ["Trombones", null, null],
  77: ["Sunset strip", null, null],
  78: ["Heaven's gate", null, null],
  79: ["One more time", null, null],
  80: ["Eight and blank", null, null],
  81: ["Stop and run", null, null],
  82: ["Straight on through", null, null],
  83: ["Time for tea", null, null],
  84: ["Seven dozen", null, null],
  85: ["Staying alive", null, null],
  86: ["Between the sticks", null, null],
  87: ["Torquay in Devon", null, null],
  88: ["Two fat ladies", "Wobble, wobble!", "cheer"],
  89: ["Nearly there", null, null],
  90: ["Top of the shop", "Ninety!", "cheer"],
};

export const CALLER_CALLS = {};
for (let n = 1; n <= 90; n++) {
  const [rhyme, crowd, fx] = R[n];
  const words = numberWords(n);
  // Display: "Kelly's eye, 1" / "Legs eleven, 11". Speech: rhyme then the number in words, unless the rhyme already says it.
  const text = rhyme + ", " + n;
  const saysNumber = new RegExp("\\b" + words + "\\b", "i").test(rhyme);
  const say = saysNumber ? rhyme : rhyme + ", " + words;
  CALLER_CALLS[n] = Object.freeze({ n, rhyme, text, say, crowd, fx });
}
Object.freeze(CALLER_CALLS);

export function callFor(n) { return CALLER_CALLS[n] || null; }

/** "Two little ducks, 22" plus optional crowd badge, as safe HTML for the caller display. */
export function callHTML(n, fallback = "") {
  const c = callFor(n);
  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]));
  if (!c) return '<span class="callRhyme">' + esc(fallback) + "</span>";
  return '<span class="callRhyme">' + esc(c.text) + "</span>" + (c.crowd ? '<span class="crowdBadge" data-testid="crowd-badge">👥 ' + esc(c.crowd) + "</span>" : "");
}
