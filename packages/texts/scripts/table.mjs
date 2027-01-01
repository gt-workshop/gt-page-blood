// Writes table.blood: where every character comes in the order of names. It reads CLDR's collation data of the version
// that the Node running it has, so that native code and JavaScript agree:
//
//   node packages/texts/scripts/table.mjs            from github.com/unicode-org/cldr
//   node packages/texts/scripts/table.mjs ~/cldr     from a folder that has allkeys_CLDR.txt
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const version = process.versions.cldr;
const release = version.replace(/\.0$/, '').replace('.', '-');
const folder = process.argv[2];
const file = folder
  ? readFileSync(join(folder, 'allkeys_CLDR.txt'), 'utf8')
  : await fetch(
      `https://raw.githubusercontent.com/unicode-org/cldr/release-${release}/common/uca/allkeys_CLDR.txt`
    ).then((answer) => answer.text());

// A character weighs a list of elements. In the order of names first their letters count, then their marks, then their
// forms, such as capitals. An element without a letter is a mark, and one with neither doesn't count.
const own = new Map();
const joined = new Map();
for (const line of file.split('\n')) {
  const match = /^([\dA-F ]+?) *; *((?:\[[.*][\dA-F.]+\])+)/.exec(line);
  if (!match) continue;
  const text = match[1]
    .split(' ')
    .map((hex) => String.fromCodePoint(parseInt(hex, 16)))
    .join('');
  const weight = Array.from(match[2].matchAll(/[\dA-F.]+/g), ([element]) => {
    const [letter, mark, form] = element
      .split('.')
      .filter(Boolean)
      .map((hex) => parseInt(hex, 16));
    return { letter, mark, form };
  });
  (Array.from(text).length === 1 ? own : joined).set(text, chinese(weight));
}
/** Chinese characters, which aren't in the file, are two elements there. Ours have the character as their letter. */
function chinese(weight) {
  const list = [];
  for (let i = 0; i < weight.length; i++) {
    const { letter, mark, form } = weight[i];
    if (letter >= 0xfb40 && letter < 0xfbc0) {
      i++;
      const code = ((letter & 0x3f) << 15) | (weight[i].letter & 0x7fff);
      list.push({ character: String.fromCodePoint(code), mark, form });
    } else list.push(weight[i]);
  }
  return list;
}
const PLAIN = 32;
const SMALL = 2;
const LARGE = 8;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const weightOf = (c) =>
  own.get(c) ?? [{ character: c, mark: PLAIN, form: SMALL }];
const apart = (c) => Array.from(c.normalize('NFD'));
const code = (c) => c.codePointAt(0);

// The characters for the table: all but the Chinese ones that stand for themselves or for another one. A letter with its
// marks, such as `й`, can be another letter than the sum of its parts.
const weights = new Map();
for (const [c, weight] of own) {
  const isChinese = weight[0].character === apart(c).join('');
  if (!(isChinese && same(weight, weightOf(weight[0].character))))
    weights.set(c, joined.get(c.normalize('NFD')) ?? weight);
}
for (const c of '\ufffd\uffff') weights.delete(c);

// Letters and marks get numbers without gaps. Whole numbers, such as 12, come right before the digit zero.
const all = [...weights.values()].flat();
const ranks = (values) =>
  new Map([...new Set(values)].sort((a, b) => a - b).map((v, i) => [v, i + 1]));
const NUMBER = own.get('0')[0].letter - 0.5;
const letters = ranks([...all.map((e) => e.letter).filter(Boolean), NUMBER]);
const marks = ranks(
  all.filter((e) => !e.letter && !e.character && e.mark).map((e) => e.mark)
);
const isIgnored = (weight) =>
  weight.every((e) => !e.letter && !e.mark && !e.character);
const isOne = ([e, ...more]) =>
  !more.length && !e.character && (!e.letter || e.mark === PLAIN);

// The forms of capitals differ in what is written with several characters, such as `㎒`. places.blood has the same rule.
const CAPITALS = { 2: 8, 3: 9, 4: 10, 5: 11, 6: 12, 28: 29 };
/** The form of a part, whose own form is given, in a character of this form. */
const formed = (whole, part) =>
  part === LARGE ? (CAPITALS[whole] ?? whole) : whole;

/** The character that stands for a letter or a mark where others are spelled. */
const spellings = new Map();
for (const c of [...weights.keys()].sort()) {
  const weight = weights.get(c);
  const before = spellings.get(pair(weight[0]));
  if (isOne(weight) && !(before && formOf(before) <= weight[0].form))
    spellings.set(pair(weight[0]), c);
}
function pair({ letter, mark }) {
  return `${letter} ${mark}`;
}
function formOf(c) {
  return weights.get(c)[0].form;
}
// Some marks are in no character by themselves. Code points that no text has stand for them.
const SPARE = 0xfdd0;
let spare = SPARE;
function spell(e, whole) {
  if (e.character) return e.character;
  if (!spellings.has(pair(e))) {
    if (e.letter) throw new Error(`No character is the letter ${pair(e)}.`);
    const c = String.fromCodePoint(spare++);
    spellings.set(pair(e), c);
    weights.set(c, [{ ...e, form: SMALL }]);
  }
  const small = spellings.get(pair(e));
  if (formed(whole, formOf(small)) === e.form) return small;
  const large = small.toUpperCase();
  if (formed(whole, LARGE) === e.form && /^.$/u.test(large) && large !== small)
    return large;
  throw new Error(`${small} can't have the form ${e.form} in one of ${whole}.`);
}
// What characters with several elements are made of: others in one form, or in the form 0 each in its own.
const spelled = new Map();
for (const [c, weight] of [...weights]) {
  if (isOne(weight) || isIgnored(weight)) continue;
  const parts = apart(c);
  const isSum = parts[1] && same(weight, parts.flatMap(weightOf));
  const form = isSum ? 0 : Math.min(...weight.map((e) => e.form));
  const text = isSum ? parts : weight.map((e) => spell(e, form));
  if (text.includes(c)) throw new Error(`${c} can't be spelled with itself.`);
  spelled.set(c, { form, text: text.join('') });
}

// Two characters that count as a third one, though Unicode doesn't compose them, and which characters can be another
// letter with one after them or with one before. Nor is a vowel here that is written before its consonant and counts
// after it: reading.blood has a rule for those.
const pairs = [];
const firsts = new Set();
const others = new Set();
for (const [text, weight] of joined) {
  const [a, b, ...more] = Array.from(text);
  const isSwapped = same(weight, [...weightOf(b), ...weightOf(a)]);
  if (isSwapped && !more.length) continue;
  firsts.add(a);
  for (const c of [b, ...more]) others.add(c);
  // Longer ones follow from pairs, and `l` with a dot of another number from the one with the usual dot.
  const isComposed = /^.$/u.test(text.normalize('NFC'));
  const isSum = same(weight, [...weightOf(a), ...weightOf(b)]);
  const isOther = apart(b).length === 1 && apart(b)[0] !== b;
  if (more.length || isComposed || isSum || isOther) continue;
  const one = [...own.keys()].find((c) => same(own.get(c), weight));
  if (!one) throw new Error(`${text} needs a rule.`);
  pairs.push([a, b, one].map((c) => `0x${code(c).toString(16)}`).join(', '));
}
/** Whether a mark changes places with others. The iota goes after all of them. */
const IOTA = '\u0345';
const moves = (c) => c === IOTA || (IOTA + c).normalize('NFD') !== IOTA + c;

const FIRST = 1;
const OTHER = 2;
const MOVES = 4;
function traitsOf(c) {
  const [first] = apart(c);
  const [isFirst, isOther] = [firsts.has(first), others.has(first)];
  return (
    (isFirst ? FIRST : 0) + (isOther ? OTHER : 0) + (moves(first) ? MOVES : 0)
  );
}

// Every character has a kind, a form, a value and the traits above. The characters of a run follow each other, and so do
// their values.
const LETTER = 0;
const MARK = 1;
/** The value is another character, which this one is a form of. */
const LIKE = 2;
/** The value is the place of its text among the spelled ones. */
const SPELLED = 3;
const LONGEST = 2048;
const texts = [];
const runs = [];
function add(c, kind, form, value, like) {
  const [from, traits] = [code(c), traitsOf(c)];
  const run = runs.at(-1);
  const follows =
    run &&
    run.from + run.count === from &&
    run.form === form &&
    run.traits === traits &&
    run.count < LONGEST;
  // Letters that don't count have the form 0 and the value 0.
  const isCounted = kind !== LETTER || form !== 0;
  if (
    follows &&
    run.kind === kind &&
    run.value + isCounted * run.count === value
  )
    return run.count++;
  if (follows && like && run.like + run.count === like) {
    if (run.count === 1) Object.assign(run, { kind: LIKE, value: run.like });
    if (run.kind === LIKE) return run.count++;
  }
  runs.push({ from, count: 1, kind, form, traits, value, like });
}
for (const c of [...weights.keys()].sort((a, b) => code(a) - code(b))) {
  const weight = weights.get(c);
  const [{ letter, mark, form }] = weight;
  if (isIgnored(weight)) add(c, LETTER, 0, 0);
  else if (spelled.has(c)) {
    const { form, text } = spelled.get(c);
    add(c, SPELLED, form, texts.length);
    texts.push(text);
  } else if (!letter) add(c, MARK, form, marks.get(mark));
  else {
    const like = spellings.get(pair(weight[0]));
    const other = like === c ? undefined : code(like);
    add(c, LETTER, form, letters.get(letter), other);
  }
}

/** A number in base 32, with the lowest digit first. Each digit but the last has 32 added. */
function digits(n) {
  const more = n >= 32;
  const digit = String.fromCharCode(48 + (n % 32) + (more ? 32 : 0));
  return digit + (more ? digits(Math.floor(n / 32)) : '');
}
let packed = '';
let end = 0;
const next = [0, 0, 0, 0];
for (const { from, count, kind, form, traits, value } of runs) {
  const [gap, far] = [from - end, value - next[kind]];
  const [hasGap, isLong] = [gap > 0, count > 1];
  packed += digits(
    kind +
      (hasGap ? 4 : 0) +
      (form === SMALL ? 0 : 8) +
      (isLong ? 16 : 0) +
      traits * 32
  );
  if (hasGap) packed += digits(gap);
  if (form !== SMALL) packed += digits(form);
  if (isLong) packed += digits(count - 2);
  packed += digits(far < 0 ? far * -2 - 1 : far * 2);
  end = from + count;
  if (kind !== LETTER || form) next[kind] = value + count;
}
const spellingsText = texts.map((text) => `${text}|`).join('');
if (/"#/.test(spellingsText) || /\|/.test(texts.join('')))
  throw new Error('The spelled texts need other marks between them.');

writeFileSync(
  new URL('../table.blood', import.meta.url),
  `/// Written by \`scripts/table.mjs\` from CLDR ${version}. Don't edit it.
///
/// Where ${weights.size} characters come in the order of names. \`places.blood\` has the code that reads this.
namespace texts

/// Runs of characters as numbers in base 32, their lowest digit first. Each digit has 48 added, and 32 more if another
/// follows.
priv const RUNS: str = r#"${packed}"#
priv const PLACES: [[u32; 2]; ${runs.length}] = places()
priv fn places() -> [[u32; 2]; ${runs.length}] {
    let list: [[u32; 2]; ${runs.length}] = [[0; 2]; ${runs.length}]
    read_runs(mut list)
    list
}

/// What characters such as \`½\` are made of, and where each starts.
priv const SPELLED: str = r#"${spellingsText}"#
priv const STARTS: [u16; ${texts.length}] = starts()
priv fn starts() -> [u16; ${texts.length}] {
    let list: [u16; ${texts.length}] = [0; ${texts.length}]
    read_starts(mut list)
    list
}

/// The letter of whole numbers. That of the digit zero follows.
priv const NUMBER: u32 = ${letters.get(NUMBER)}

/// Two characters that count as the third.
priv const PAIRS: [[u32; 3]; ${pairs.length}] = [
${pairs.map((pair) => `    [${pair}],`).join('\n')}
]
`
);
console.log(
  `${weights.size} characters, ${runs.length} runs in ${packed.length} bytes, ${texts.length} spelled in ${Buffer.byteLength(spellingsText)}`
);
