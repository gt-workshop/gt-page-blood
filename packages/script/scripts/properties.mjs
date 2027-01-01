// Writes search/table.blood, what native code knows of the characters and emoji that `\p{..}` asks for. It is what the Node
// that runs this says, because a JavaScript build asks the browser:
//
//   node packages/script/scripts/properties.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const COUNT = 0x110000;
const source = readFileSync(
  new URL('../pattern/property.blood', import.meta.url),
  'utf8'
);
/** One of the lists of names there. */
const names = (list) =>
  new RegExp(`const ${list}: str = """([^]*?)"""`)
    .exec(source)[1]
    .trim()
    .split(/\s+/);

// Every character in order. One half of a pair stands for all of them, because two would be a pair.
let everything = '';
for (let c = 0; c < COUNT; c++)
  if (c <= 0xd800 || c > 0xdfff) everything += String.fromCodePoint(c);
/** Which character starts at a place of that text. */
const at = (i) => {
  if (i <= 0xd800) return i;
  return i <= 0xf801 ? i + 0x7ff : 0x10000 + (i - 0xf801) / 2;
};
/** Where the characters with a property start and end, or nothing for a name that Node doesn't know. */
function edges(property) {
  let pattern;
  try {
    pattern = new RegExp(`\\p{${property}}+`, 'gu');
  } catch {
    return;
  }
  return [...everything.matchAll(pattern)].flatMap(({ 0: run, index }) => [
    at(index),
    at(index + run.length),
  ]);
}

const letters = (n) =>
  String.fromCharCode(97 + Math.floor(n / 26), 97 + (n % 26));
/** Ranges of kinds, each as the letters of its first and its last one. */
function ranges(kinds) {
  const out = [];
  for (const kind of kinds)
    if (out.at(-1)?.[1] === kind - 1) out.at(-1)[1] = kind;
    else out.push([kind, kind]);
  return out.flat().map(letters).join('');
}

/**
 * Divides all characters into kinds, where those of one kind have the same properties. Gives the kinds of all characters
 * in order, each with how many follow one another, and the kinds that have each property.
 */
function divide(properties) {
  const all = new Map();
  for (const property of properties) all.set(property, edges(property) ?? []);
  const changes = new Map();
  for (const [property, list] of all)
    for (const c of list) changes.set(c, [...(changes.get(c) ?? []), property]);
  // First what changes at each place, and then the kinds in an order that keeps like ones together.
  const now = new Set();
  const runs = [];
  const places = [...new Set([0, ...changes.keys()])].sort((a, b) => a - b);
  for (const c of places) {
    for (const property of changes.get(c) ?? [])
      if (!now.delete(property)) now.add(property);
    const has = properties.map((one) => (now.has(one) ? 1 : 0)).join('');
    if (runs.at(-1)?.has !== has) runs.push({ from: c, has });
  }
  const kinds = [...new Set(runs.map(({ has }) => has))].sort().reverse();
  const numbers = new Map(kinds.map((has, i) => [has, i]));
  return {
    runs: runs.map(({ from, has }, i) => {
      const length = (runs[i + 1]?.from ?? COUNT) - from;
      return letters(numbers.get(has)) + (length > 1 ? length : '');
    }),
    kindsOf: (property) => {
      const i = properties.indexOf(property);
      return ranges(kinds.flatMap((has, k) => (has[i] === '1' ? [k] : [])));
    },
  };
}

/** Names that mean the same, one line for each meaning. */
function lines(list, meaning) {
  const same = new Map();
  for (const name of list) {
    const means = meaning(name);
    if (means.length > 1) same.set(means, [...(same.get(means) ?? []), name]);
  }
  return [...same].map(([means, all]) => `${all.join(' ')}=${means}`);
}
const CATEGORIES = names('CATEGORIES');
const SCRIPTS = names('SCRIPTS');
const general = divide([...CATEGORIES, ...names('BINARY')]);
const scripts = divide(
  SCRIPTS.flatMap((name) => [`sc=${name}`, `scx=${name}`])
);

// The emoji.
const all = (property) => {
  const list = edges(property);
  const out = [];
  for (let i = 0; i < list.length; i += 2)
    for (let c = list[i]; c < list[i + 1]; c++)
      out.push(String.fromCodePoint(c));
  return out;
};
const emojiOf = (name) => {
  const pattern = new RegExp(`^\\p{${name}}$`, 'v');
  return (text) => pattern.test(text);
};
const [isBasic, isFlag, isToned, isJoined] = [
  'Basic_Emoji',
  'RGI_Emoji_Flag_Sequence',
  'RGI_Emoji_Modifier_Sequence',
  'RGI_Emoji_ZWJ_Sequence',
].map(emojiOf);
const TONES = all('Emoji_Modifier');
const isColorful = new Set(all('Emoji_Presentation'));
/** An emoji as it is joined with others: some need a sign that they aren't meant as text. */
const shown = (c) => (isColorful.has(c) ? c : `${c}\ufe0f`);
const plain = all('Emoji').filter((c) => isBasic(shown(c)));
const toned = all('Emoji_Modifier_Base');

const abc = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
const letter = (l) => String.fromCodePoint(0x1f1e6 + abc.indexOf(l));
const flags = abc
  .flatMap((a) => abc.map((b) => a + b))
  .filter((pair) => isFlag([...pair].map(letter).join('')));

// How the emoji that are joined can have tones: not at all, the first one, or the first and the last one, which have to
// differ or not. A few only go together with tones.
const join = (parts) => parts.join('\u200d');
const withTones = (parts, [first, last]) =>
  join(
    parts.map((c, i) => {
      if (i === 0 && first !== undefined) return c + TONES[first];
      return i === parts.length - 1 && last !== undefined
        ? c + TONES[last]
        : shown(c);
    })
  );
function marks(parts) {
  const has = (tones) => isJoined(withTones(parts, tones));
  const is = [has([]), has([0]), has([0, 1]), has([0, 0])].map(Number).join('');
  return { 1000: '', 1100: '1', '0010': '2', 1011: '3' }[is];
}
/** All lists of emoji that go together. Each part of one begins or ends a pair, or joins two people. */
function joined() {
  const isOne = (parts) =>
    isJoined(withTones(parts, [])) || isJoined(withTones(parts, [0, 1]));
  const every = (...lists) =>
    lists
      .reduce(
        (all, list) => all.flatMap((a) => list.map((b) => [...a, b])),
        [[]]
      )
      .filter(isOne);
  const pairs = every(plain, plain);
  const one = (lists, i) => [...new Set(lists.map((parts) => parts.at(i)))];
  const [first, last] = [one(pairs, 0), one(pairs, -1)];
  const people = first.filter((c) => pairs.filter(([a]) => a === c).length > 9);
  const triples = first.flatMap((c) => every([c], plain, [...last, ...people]));
  const middle = [...one(triples, 1), '💋'];
  const quadruples = people.flatMap((c) =>
    every([c], middle, middle, one(triples, -1))
  );
  return [...pairs, ...triples, ...quadruples];
}
const groups = joined().map((parts) => parts.join('') + marks(parts));
/** How many emoji a group stands for. */
const countOf = (group) => ({ 1: 6, 2: 20, 3: 26 })[group.at(-1)] ?? 1;

/** Puts as many pieces into each line as fit. */
function wrapped(pieces, between = '') {
  // An emoji takes about two places.
  const width = (text) => text.replace(/[^\0-\x7f]/gu, 'ab').length;
  const out = [];
  let line = '';
  for (const piece of pieces) {
    if (width(line + between + piece) > 116) {
      out.push(line);
      line = piece;
    } else line += line && between ? between + piece : piece;
  }
  return [...out, line].map((text) => `    ${text}`).join('\n');
}
const text = `/// Written by \`scripts/properties.mjs\` from Unicode ${process.versions.unicode}. Don't edit it.
namespace script.search

/// All characters in order, by kinds that have the same properties. Two letters say a kind, and a number behind them
/// how many characters of it follow one another, unless it is just one.
priv const CHARACTERS: str = """
${wrapped(general.runs)}
    """
/// The names of each property and the kinds that have it, from one to another, two letters for each
priv const PROPERTIES: str = """
${lines([...CATEGORIES, ...names('BINARY')], general.kindsOf)
  .map((line) => `    ${line}`)
  .join('\n')}
    """

/// The same by scripts
priv const WRITTEN: str = """
${wrapped(scripts.runs)}
    """
/// The names of each script with the kinds of \`Script\`, and with those of \`Script_Extensions\`
priv const SCRIPTS: str = """
${lines(
  SCRIPTS,
  (name) => `${scripts.kindsOf(`sc=${name}`)},${scripts.kindsOf(`scx=${name}`)}`
)
  .map((line) => `    ${line}`)
  .join('\n')}
    """

/// The countries that have a flag
priv const FLAGS: str = """
${wrapped(flags)}
    """
/// What can have a tone in general, but not as an emoji
priv const UNTONED: str = "${toned.filter((c) => !isToned(c + TONES[0])).join('')}"
/// Emoji that are joined to one. A number says which have tones: 1 that the first can have one, 3 that the first and the
/// last one can, and 2 that these two always have different ones.
priv const JOINED: str = """
${wrapped(groups, ' ')}
    """
`;
writeFileSync(new URL('../search/table.blood', import.meta.url), text);
const emoji =
  plain.length +
  all('Emoji').filter((c) =>
    emojiOf('Emoji_Keycap_Sequence')(`${c}\ufe0f\u20e3`)
  ).length +
  toned.length * TONES.length -
  toned.filter((c) => !isToned(c + TONES[0])).length * TONES.length +
  flags.length +
  ['England', 'Scotland', 'Wales'].length +
  groups.reduce((sum, group) => sum + countOf(group), 0);
// Unicode says how many emoji there are, which shows whether all that are joined were found.
console.log(
  `${general.runs.length} and ${scripts.runs.length} runs, ${emoji} emoji, ${Buffer.byteLength(text)} bytes`
);
