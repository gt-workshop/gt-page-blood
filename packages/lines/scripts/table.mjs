// Writes table.blood: what Unicode's annexes 9 and 14 want to know about every character. It reads the data files of the
// Unicode version that the Node running it has, which is the one that Chrome has too:
//
//   node packages/lines/scripts/table.mjs            from unicode.org
//   node packages/lines/scripts/table.mjs ~/ucd      from a folder that has the files
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';

const SIZE = 0x110000;
const version = process.versions.unicode;
const folder = process.argv[2];

async function text(file) {
  if (folder) return readFileSync(join(folder, basename(file)), 'utf8');
  const url = `https://www.unicode.org/Public/${version}.0/ucd/${file}`;
  return fetch(url).then((answer) => answer.text());
}

/** The lines of a data file: a range of characters, and the columns after it. */
function* lines(file) {
  for (const line of file.split('\n')) {
    const [range, ...columns] = line
      .replace(/#.*/, '')
      .trim()
      .split(/\s*;\s*/);
    if (!columns.length) continue;
    const [first, last = first] = range.split('..').map((c) => parseInt(c, 16));
    yield { first, last, columns };
  }
}

/** What a data file says of every character. `missing` has the short names of what it says about all others. */
async function read(file, fallback, pick = ([value]) => value, missing = {}) {
  const values = new Array(SIZE).fill(fallback);
  const data = await text(file);
  for (const [, first, last, name] of data.matchAll(
    /^# @missing: (\w+)\.\.(\w+); (\w+)$/gm
  ))
    if (missing[name])
      values.fill(missing[name], parseInt(first, 16), parseInt(last, 16) + 1);
  for (const { first, last, columns } of lines(data)) {
    const value = pick(columns);
    if (value !== undefined) values.fill(value, first, last + 1);
  }
  return values;
}

const [line, width, category, way, pictograph] = await Promise.all([
  read('LineBreak.txt', 'XX'),
  read('EastAsianWidth.txt', 'N'),
  read('extracted/DerivedGeneralCategory.txt', 'Cn'),
  read('extracted/DerivedBidiClass.txt', 'L', undefined, {
    Right_To_Left: 'R',
    Arabic_Letter: 'AL',
    European_Terminator: 'ET',
  }),
  read('emoji/emoji-data.txt', false, ([name]) =>
    name === 'Extended_Pictographic' ? true : undefined
  ),
]);

// The names that kinds.blood has for the classes of annex 14, where they aren't alike.
const KINDS = {
  AL: 'Letter',
  AI: 'Letter',
  SG: 'Letter',
  XX: 'Letter',
  HL: 'Hebrew',
  NU: 'Digit',
  CM: 'Mark',
  ZWJ: 'Joiner',
  SP: 'Space',
  BK: 'Hard',
  NL: 'Hard',
  CR: 'Cr',
  LF: 'Lf',
  ZW: 'Gap',
  WJ: 'Glue',
  GL: 'Tie',
  OP: 'Open',
  CL: 'Close',
  CP: 'Paren',
  EX: 'End',
  IS: 'Comma',
  SY: 'Slash',
  BA: 'After',
  BB: 'Before',
  B2: 'Dash',
  HY: 'Hyphen',
  HH: 'TrueHyphen',
  CB: 'Box',
  NS: 'Small',
  IN: 'Dots',
  PR: 'Prefix',
  PO: 'Postfix',
  ID: 'Ideograph',
  CJ: 'Ideograph',
  EB: 'Person',
  EM: 'Tone',
  RI: 'Flag',
  JL: 'Lead',
  JV: 'Vowel',
  JT: 'Tail',
  H2: 'OpenSyllable',
  H3: 'ClosedSyllable',
  AK: 'Aksara',
  AP: 'AksaraBefore',
  AS: 'AksaraStart',
  VF: 'ViramaEnd',
  VI: 'Virama',
};
function kind(c) {
  const value = line[c];
  if (c === 0x25cc) return 'Circle';
  if (value === 'SA') return /M[nc]/.test(category[c]) ? 'Mark' : 'Unspaced';
  if (value === 'QU')
    return { Pi: 'QuoteStart', Pf: 'QuoteEnd' }[category[c]] ?? 'Quote';
  if (value === 'ID' && pictograph[c] && category[c] === 'Cn')
    return 'NewEmoji';
  if (!KINDS[value]) throw new Error(`The class ${value} is new.`);
  return KINDS[value];
}
const isWide = (c) => /^[FWH]$/.test(width[c]);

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

function rows(items) {
  const out = [];
  let row = '   ';
  for (const item of items) {
    if (row.length + item.length + 2 > 120) {
      out.push(row);
      row = '   ';
    }
    row += ` ${item},`;
  }
  return [...out, row].join('\n');
}
const list = (name, type, items) =>
  `priv const ${name}: [${type}; ${items.length}] = [\n${rows(items.map(String))}\n]`;

/** The table of what `of` says about each character: the lists, and how the numbers in them are called. */
function table(name, of) {
  const names = new Map();
  const numbers = Uint8Array.from({ length: SIZE }, (_, c) => {
    const value = of(c);
    if (!names.has(value)) names.set(value, names.size);
    return names.get(value);
  });
  if (names.size > 78) throw new Error(`${name} has ${names.size} numbers.`);
  // Past the first two planes are only Chinese characters and a few marks, so a short list has those.
  const NEAR = 0x20000;
  const small = blocks(numbers.subarray(0, NEAR), 16);
  const large = blocks(small.places, 8);
  const far = [];
  for (let c = NEAR; c < SIZE; c++)
    if (c === NEAR || numbers[c] !== numbers[c - 1])
      far.push(c * 128 + numbers[c]);
  const text = small.items.map((n) => String.fromCharCode(48 + n)).join('');
  console.log(
    `${name}: ${names.size} numbers, ${large.places.length} + ${large.items.length * 2} + ${text.length} + ${far.length * 4} bytes`
  );
  return {
    names: [...names.keys()],
    lists: [
      list(`${name}_GROUPS`, 'u8', large.places),
      list(`${name}_BLOCKS`, 'u16', large.items),
      `priv const ${name}_NUMBERS: str = r#"${text}"#`,
      list(`${name}_FAR`, 'u32', far),
      list(`${name}_ASCII`, 'u8', [...numbers.slice(0, 128)]),
    ].join('\n\n'),
  };
}

const kinds = table('KIND', (c) => `${kind(c)},${isWide(c)}`);
const ways = table('WAY', (c) => way[c]);

const pairs = [];
for (const { first, columns } of lines(await text('BidiBrackets.txt')))
  if (columns[1] === 'o') pairs.push(first, parseInt(columns[0], 16));

writeFileSync(
  new URL('../table.blood', import.meta.url),
  `/// Written by \`scripts/table.mjs\` from Unicode ${version}. Don't edit it.
///
/// Every character has a number in two tables: one for how lines break around it, and one for its direction. \`GROUPS\` has
/// a place in \`BLOCKS\` for each 128 characters below U+20000, \`BLOCKS\` a place in \`NUMBERS\` for each 16, and that text a
/// number for each, plus 48. \`FAR\` has where each run of characters with one number starts from U+20000 on, times 128,
/// plus the number.
namespace lines

${kinds.lists}

/// What each number says about lines, and whether the character is as wide as a Chinese one.
${list(
  'KINDS',
  'Kind',
  kinds.names.map((name) => `.${name.split(',')[0]}`)
)}
${list(
  'IS_WIDE',
  'bool',
  kinds.names.map((name) => name.split(',')[1])
)}

${ways.lists}

/// The direction that each number stands for, by its name in annex 9.
${list(
  'WAYS',
  'Way',
  ways.names.map((name) => `.${name[0]}${name.slice(1).toLowerCase()}`)
)}

/// The brackets that come in pairs: an opening one, and the one that closes it.
${list('BRACKETS', 'u32', pairs)}
`
);
