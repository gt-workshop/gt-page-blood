// Writes table.blood: what Unicode's annex 29 and ICU's rules, as Chromium has them, want to know about every character. It
// reads the data files of the Unicode version that the Node running it has, so that native code and JavaScript agree:
//
//   node packages/segments/scripts/table.mjs            from unicode.org
//   node packages/segments/scripts/table.mjs ~/ucd      from a folder that has the files
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const SIZE = 0x110000;
const version = process.versions.unicode;
const folder = process.argv[2];

/** What a data file says of every character. `pick` takes the value from the columns after the range. */
async function read(file, fallback, pick = ([value]) => value) {
  const url = `https://www.unicode.org/Public/${version}.0/ucd/${file}`;
  const text = folder
    ? readFileSync(join(folder, basename(file)), 'utf8')
    : await fetch(url).then((answer) => answer.text());
  const values = new Array(SIZE).fill(fallback);
  for (const line of text.split('\n')) {
    const [range, ...columns] = line
      .replace(/#.*/, '')
      .trim()
      .split(/\s*;\s*/);
    const value = columns.length ? pick(columns) : undefined;
    if (value === undefined) continue;
    const [first, last = first] = range.split('..').map((c) => parseInt(c, 16));
    values.fill(value, first, last + 1);
  }
  return values;
}
const has = (name) => (columns) => (columns[0] === name ? true : undefined);

const [cluster, word, sentence, conjunct, emoji, ideograph, script, line] =
  await Promise.all([
    read('auxiliary/GraphemeBreakProperty.txt', 'Other'),
    read('auxiliary/WordBreakProperty.txt', 'Other'),
    read('auxiliary/SentenceBreakProperty.txt', 'Other'),
    read('DerivedCoreProperties.txt', '', ([name, value]) =>
      name === 'InCB' ? value : undefined
    ),
    read('emoji/emoji-data.txt', false, has('Extended_Pictographic')),
    read('PropList.txt', false, has('Ideographic')),
    read('Scripts.txt', ''),
    read('LineBreak.txt', ''),
  ]);

// The classes of characters.blood, words.blood and sentences.blood, with their names there. The comments name the sets
// of ICU's char.txt, word.txt and sent.txt where they aren't Unicode's own.
const CLUSTERS = {
  CR: 'Cr',
  LF: 'Lf',
  Extend: 'Mark',
  ZWJ: 'Joiner',
  SpacingMark: 'Spacing',
  Regional_Indicator: 'Flag',
  L: 'Lead',
  V: 'Vowel',
  T: 'Tail',
  LV: 'Open',
  LVT: 'Closed',
};
function clusterClass(c) {
  if (conjunct[c] === 'Consonant') return 'Consonant';
  if (conjunct[c] === 'Linker') return 'Linker';
  if (cluster[c] === 'Extend' && !conjunct[c]) return 'Divider';
  if (emoji[c]) return 'Emoji';
  return CLUSTERS[cluster[c]] ?? cluster[c];
}

const WORDS = {
  CR: 'Cr',
  LF: 'Lf',
  Extend: 'Mark',
  Format: 'Mark',
  ZWJ: 'Joiner',
  Regional_Indicator: 'Flag',
  ALetter: 'Letter',
  Hebrew_Letter: 'Hebrew',
  Numeric: 'Digit',
  ExtendNumLet: 'Line',
  Single_Quote: 'Quote',
  Double_Quote: 'DoubleQuote',
  MidNumLet: 'Mid',
  MidNum: 'MidDigit',
  WSegSpace: 'Space',
};
/** What Chromium changes in ICU's rules: a full stop only joins digits, and a colon nothing. */
const CHANGED = {
  0x2e: 'MidDigit',
  0xff0e: 'MidDigit',
  0x3a: 'Other',
  0xfe55: 'Other',
  0xff1a: 'Other',
};
function wordClass(c) {
  const own = CHANGED[c] ?? WORDS[word[c]] ?? word[c];
  // $dictionaryCJK, which $ALetterPlus leaves out.
  if (c >= 0xac00 && c <= 0xd7a3) return 'Syllable';
  if (own === 'Katakana') return own;
  if (script[c] === 'Hiragana') return 'Hiragana';
  if (script[c] === 'Han') return ideograph[c] ? 'Han' : 'HanPart';
  if (own === 'Mark') return own;
  if (ideograph[c]) return 'Ideograph';
  // $ComplexContext, the scripts that ICU divides with a dictionary.
  if (own === 'Letter' || (line[c] === 'SA' && cluster[c] !== 'Control'))
    return emoji[c] ? 'EmojiLetter' : 'Letter';
  return emoji[c] ? 'Emoji' : own;
}

const SENTENCES = {
  CR: 'Cr',
  LF: 'Lf',
  Sep: 'Newline',
  Extend: 'Mark',
  Format: 'Mark',
  Sp: 'Space',
  OLetter: 'Letter',
  Numeric: 'Digit',
  ATerm: 'Dot',
  STerm: 'Stop',
  SContinue: 'Comma',
};
const sentenceClass = (c) => SENTENCES[sentence[c]] ?? sentence[c];

/** Every combination of the three, by the number that the table has for it. */
const kinds = new Map();
const numbers = Uint8Array.from({ length: SIZE }, (_, c) => {
  const kind = [clusterClass(c), wordClass(c), sentenceClass(c)].join();
  if (!kinds.has(kind)) kinds.set(kind, kinds.size);
  return kinds.get(kind);
});

/** Cuts a list into blocks of `size` and keeps one of each: the blocks, and which one each part is. */
function blocks(list, size) {
  const found = new Map();
  const places = [];
  for (let i = 0; i < list.length; i += size) {
    const key = list.slice(i, i + size).join();
    if (!found.has(key)) found.set(key, { place: found.size, i });
    places.push(found.get(key).place);
  }
  const items = [...found.values()].flatMap(({ i }) => [
    ...list.slice(i, i + size),
  ]);
  return { places, items };
}
// Past the first two planes are only Chinese characters and a few marks, so a short list has those.
const NEAR = 0x20000;
const small = blocks(numbers.subarray(0, NEAR), 16);
const large = blocks(small.places, 8);
if (small.places.slice(0, 8).join() !== '0,1,2,3,4,5,6,7')
  throw new Error('The text has to start with the numbers of ASCII.');
const far = [];
for (let c = NEAR; c < SIZE; c++)
  if (c === NEAR || numbers[c] !== numbers[c - 1])
    far.push(c * 128 + numbers[c]);

function rows(items) {
  const lines = [];
  let line = '   ';
  for (const item of items) {
    if (line.length + item.length + 2 > 120) {
      lines.push(line);
      line = '   ';
    }
    line += ` ${item},`;
  }
  return [...lines, line].join('\n');
}
const list = (name, type, items) =>
  `priv const ${name}: [${type}; ${items.length}] = [\n${rows(items.map(String))}\n]`;
const classes = (i) =>
  [...kinds.keys()].map((kind) => `.${kind.split(',')[i]}`);
const text = small.items.map((n) => String.fromCharCode(48 + n)).join('');

writeFileSync(
  new URL('../table.blood', import.meta.url),
  `/// Written by \`scripts/table.mjs\` from Unicode ${version}. Don't edit it.
///
/// Every character has a number for its combination of classes. \`GROUPS\` has a place in \`BLOCKS\` for each 128
/// characters below U+20000, \`BLOCKS\` a place in \`NUMBERS\` for each 16, and that text a number for each, plus 48. It starts
/// with the 128 of ASCII.
namespace segments

${list('GROUPS', 'u8', large.places)}

${list('BLOCKS', 'u16', large.items)}

priv const NUMBERS: str = r#"${text}"#

/// Where each run of characters with one number starts from U+20000 on, times 128, plus the number.
${list('FAR', 'u32', far)}

/// The classes that each number stands for.
${list('CLUSTERS', 'Cluster', classes(0))}
${list('WORDS', 'Word', classes(1))}
${list('SENTENCES', 'Sentence', classes(2))}
`
);
console.log(
  `${kinds.size} combinations, ${large.places.length} + ${large.items.length * 2} + ${text.length} + ${far.length * 4} bytes`
);
