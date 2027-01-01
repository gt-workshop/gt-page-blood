// Random texts, and Blood that writes passages as the original does. Checked builds count bytes, as native code does, so
// their offsets are turned into UTF-16 units first.

/** A new seed for each run. Put one that failed in SEED to see it again. */
export const seed = Number(process.env.SEED ?? Date.now() % 2147483647);
console.log(`SEED=${seed}`);
let state = seed;
/** Starts over with a seed of its own. */
export const startFrom = (own) => void (state = own);
export const below = (n) => {
  state = (state * 48271) % 2147483647;
  return state % n;
};
export const pick = (list) => list[below(list.length)];
export const maybe = (n) => below(n) === 0;
/** How seldom something is odd: in a calm round nearly nothing is. */
export const mood = { calm: 1 };
/** One of the rare values about once in `n` times, and the usual one otherwise. */
export const odd = (n, usual, rare) =>
  maybe(n * mood.calm) ? pick(rare) : usual;

const WORDS = [
  'I',
  'wrote',
  'this',
  'café',
  'cafe\u0301',
  'naïve',
  '🦊',
  '👩‍👩‍👧',
  '🇫🇷',
  '你好',
  '각',
  '\u1112\u1161\u11ab',
  'e\u0301\u0323',
  'ﬁn',
  '„so“',
  'it’s',
  'x',
  '…',
  'Ω',
  '\u212b',
  '𝒳𝒴',
  // Long enough that nobody looks for characters in it, alone and after a letter that joins the next one.
  'a whole row of plain words',
  '\u06002027 is another such row',
  // Joins the space before it.
  '\u0301x',
  '\u200d',
  '\u0007',
];
const SPACES = [
  ' ',
  ' ',
  ' ',
  ' ',
  '  ',
  '\n',
  '\r\n',
  '\t',
  '\u00a0',
  '\n\n',
  '\u2003',
  '\ufeff',
];
/** Words and spaces that are hard to count. */
export function prose(words) {
  let out = maybe(4) ? pick(SPACES) : '';
  for (let i = 0; i < words; i++)
    out += pick(WORDS) + (maybe(12) ? '' : pick(SPACES));
  return out;
}

export const USES = [
  'chars',
  'host',
  'json',
  'segments',
  'texts',
  'urls',
  'pangram',
];
export const SHOWN = `
fn shown(text: str, passages: Vec<pangram.Passage>) -> str { json.list([one(text, p) for p in passages]).write() }
fn one(text: str, p: pangram.Passage) -> json.Value {
    let o = json.object()
    o.put("start", units(text, p.from))
    o.put("end", units(text, p.to))
    if p.confidence is .Some(c) { o.put("confidence", confidence(c)) }
    o.done()
}
fn units(text: str, at: u64) -> json.Value { json.number(chars.units(text[0..at]).to_f64()) }
fn confidence(c: pangram.Confidence) -> json.Value {
    match c { .High => json.text("High"), .Medium => json.text("Medium"), .Low => json.text("Low"), .Share(x) => json.number(x) }
}
`;
