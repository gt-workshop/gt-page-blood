// Writes table.blood with what Oniguruma says about the characters beyond ASCII. It asks the engine
// that Shiki runs, so that every class holds the same characters as there:
//
//   node packages/highlight/regex/scripts/table.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const require = createRequire(
  new URL('../../../../apps/page/package.json', import.meta.url)
);
const { createOnigurumaEngine } = await import(
  pathToFileURL(require.resolve('shiki/engine/oniguruma')).href
);
const wasm = readFileSync(require.resolve('shiki/onig.wasm'));
const engine = await createOnigurumaEngine(() =>
  Promise.resolve(
    new Response(wasm, { headers: { 'Content-Type': 'application/wasm' } })
  )
);

const COUNT = 0x110000;
/** More kinds than this, and the end of a line, wouldn't fit into 30 bits. */
const KINDS = 29;

// Every character in order, and where each one starts. Half a surrogate pair is a character there too.
let everything = '';
const starts = new Uint32Array(COUNT);
for (let c = 0; c < COUNT; c++) {
  if (c === 0xdc00) everything += ' ';
  starts[c] = everything.length;
  everything +=
    c >= 0xd800 && c < 0xe000
      ? String.fromCharCode(c)
      : String.fromCodePoint(c);
}
const owner = new Int32Array(everything.length + 1).fill(-1);
starts.forEach((at, c) => (owner[at] = c));
const subject = engine.createString(everything);

/** Which characters a pattern for one character matches. */
function members(source) {
  const scanner = engine.createScanner([`(?:${source})+`]);
  const found = new Uint8Array(COUNT);
  let from = 0;
  for (;;) {
    const match = scanner.findNextMatchSync(subject, from, 0);
    if (!match) return found;
    const { start, end } = match.captureIndices[0];
    for (let at = start; at < end; at++)
      if (owner[at] >= 0) found[owner[at]] = 1;
    from = end;
  }
}

const POSIX = [
  'alnum',
  'alpha',
  'ascii',
  'blank',
  'cntrl',
  'digit',
  'graph',
  'lower',
  'print',
  'punct',
  'space',
  'upper',
  'word',
  'xdigit',
];
const CATEGORIES = [
  'l',
  'lu',
  'll',
  'lt',
  'lm',
  'lo',
  'm',
  'mn',
  'mc',
  'me',
  'n',
  'nd',
  'nl',
  'no',
  'p',
  'pc',
  'pd',
  'ps',
  'pe',
  'pi',
  'pf',
  'po',
  's',
  'sm',
  'sc',
  'sk',
  'so',
  'z',
  'zs',
  'zl',
  'zp',
  'c',
  'cc',
  'cf',
  'cs',
  'co',
  'cn',
];
const sets = new Map();
// `\w` holds six characters, such as `²`, that `[\w]` doesn't.
sets.set('\\w', members('\\w'));
for (const name of POSIX) sets.set(name, members(`[[:${name}:]]`));
for (const name of CATEGORIES) sets.set(name, members(`\\p{${name}}`));
sets.set('alphabetic', members('\\p{alphabetic}'));
sets.set('greek', members('\\p{greek}'));

// The classes that the grammars name tell this many kinds of characters apart.
const TELLING = [
  '\\w',
  'alpha',
  'blank',
  'lower',
  'print',
  'space',
  'upper',
  'word',
  'lu',
  'll',
  'lt',
  'lm',
  'lo',
  'mn',
  'mc',
  'me',
  'nd',
  'nl',
  'no',
  'p',
  'pc',
  'sm',
  'sc',
  'sk',
  'so',
  'cc',
  'cf',
];
const signatures = new Map();
const kindOf = new Uint8Array(COUNT);
for (let c = 0x80; c < COUNT; c++) {
  let signature = '';
  for (const name of TELLING) signature += sets.get(name)[c];
  const kind = signatures.get(signature) ?? { signature, size: 0 };
  signatures.set(signature, kind);
  kind.size++;
}
// The smallest kinds become part of the one most like them. Classes then name their few characters.
const kinds = [...signatures.values()].sort((a, b) => b.size - a.size);
const far = (a, b) =>
  [...a.signature].filter((bit, i) => bit !== b.signature[i]).length;
for (const small of kinds.slice(KINDS))
  small.into = kinds
    .slice(0, KINDS)
    .sort((a, b) => far(a, small) - far(b, small) || b.size - a.size)[0];
kinds.length = Math.min(kinds.length, KINDS);
kinds.forEach((kind, i) => (kind.number = i));
for (let c = 0x80; c < COUNT; c++) {
  let signature = '';
  for (const name of TELLING) signature += sets.get(name)[c];
  const kind = signatures.get(signature);
  kindOf[c] = (kind.into ?? kind).number;
}

/**
 * A class as eight words for ASCII, how many pieces follow, and the pieces: where each starts, and a bit for each kind
 * that is in the class from there on. A piece ends where a kind is in the class that wasn't, or the other way round.
 */
function pieces(set) {
  const words = Array.from({ length: 8 }, (_, w) => {
    let word = 0;
    for (let bit = 0; bit < 16; bit++) word |= set[w * 16 + bit] << bit;
    return word;
  });
  const list = [];
  let [from, inside, outside] = [0x80, 0, 0];
  for (let c = 0x80; c < COUNT; c++) {
    const bit = 1 << kindOf[c];
    if ((set[c] ? outside : inside) & bit) {
      list.push(from, inside);
      [from, inside, outside] = [c, 0, 0];
    }
    if (set[c]) inside |= bit;
    else outside |= bit;
  }
  list.push(from, inside);
  return [...words, list.length / 2, ...list];
}

const names = [];
const offsets = [];
const named = [];
for (const [name, set] of sets) {
  const words = pieces(set);
  // The kinds can't tell these, and no grammar names one.
  if (words.length > 180) continue;
  names.push(name);
  offsets.push(named.length);
  named.push(...words);
}

/** Runs of numbers as text: six bits to a character from `0` on, after one that holds the kind and whether the run is long. */
const digit = (n) => String.fromCharCode(48 + n);
const runs = [];
let last = 0x80;
for (let c = 0x81; c <= COUNT; c++) {
  if (c < COUNT && kindOf[c] === kindOf[last]) continue;
  const size = c - last - 1;
  const kind = kindOf[last];
  runs.push(
    size < 64
      ? digit(kind * 2) + digit(size)
      : digit(kind * 2 + 1) +
          digit(size >> 18) +
          digit((size >> 12) & 63) +
          digit((size >> 6) & 63) +
          digit(size & 63)
  );
  last = c;
}

// What a pattern that ignores case takes for the same character: everything beyond ASCII that folds
// to one character, as runs with the step between them and how far away that one is.
const folds = (from, to) => {
  const scanner = engine.createScanner([
    `(?i)^${to >= 0x80 ? `\\x{${to.toString(16)}}` : String.fromCodePoint(to)}$`,
  ]);
  return (
    scanner.findNextMatchSync(`${String.fromCodePoint(from)}`, 0, 0) !== null
  );
};
const parent = new Map();
const root = (c) => {
  while (parent.has(c)) c = parent.get(c);
  return c;
};
for (let c = 0x41; c < COUNT; c++) {
  if (c >= 0xd800 && c < 0xe000) continue;
  const text = String.fromCodePoint(c);
  for (const other of [
    text.toLowerCase(),
    text.toUpperCase(),
    text.toUpperCase().toLowerCase(),
  ]) {
    const d = other.codePointAt(0);
    if (String.fromCodePoint(d) !== other || root(d) === root(c)) continue;
    const [low, high] = [root(c), root(d)].sort((a, b) => a - b);
    parent.set(high, low);
  }
}
const groups = new Map();
for (const c of [...parent.keys()]) {
  const all = groups.get(root(c)) ?? [root(c)];
  groups.set(root(c), all);
  all.push(c);
}
const pairs = [];
for (const all of groups.values()) {
  // The lowercase character that the others fold to.
  const main =
    all.find((c) => c < 0x80 && /[a-z]/.test(String.fromCodePoint(c))) ??
    all.find(
      (c) =>
        String.fromCodePoint(c).toLowerCase() === String.fromCodePoint(c) &&
        all.every((d) => d === c || folds(d, c))
    ) ??
    all[0];
  for (const c of all)
    if (c >= 0x80 && c !== main && folds(c, main)) pairs.push([c, main]);
}
pairs.sort((a, b) => a[0] - b[0]);
const foldRuns = [];
for (const [c, main] of pairs) {
  const run = foldRuns[foldRuns.length - 1];
  const away = main - c;
  if (
    run &&
    run.away === away &&
    (run.to === run.from ? c - run.to <= 2 : c - run.to === run.step)
  ) {
    run.step = c - run.to;
    run.to = c;
  } else foldRuns.push({ from: c, to: c, step: 1, away });
}

const wrap = (items, join, open = '    ') => {
  const lines = [];
  let line = open;
  for (const item of items) {
    if (line.length + item.length > 118) {
      lines.push(line.trimEnd());
      line = open;
    }
    line += item + join;
  }
  lines.push(line.trimEnd());
  return lines.join('\n');
};
const texts = [];
let text = '';
for (const run of runs) {
  if (text.length + run.length > 110) {
    texts.push(text);
    text = '';
  }
  text += run;
}
texts.push(text);
const foldNumbers = foldRuns.flatMap(({ from, to, step, away }) => [
  from,
  to,
  step,
  from + away,
]);

writeFileSync(
  new URL('../table.blood', import.meta.url),
  `/// Written by \`scripts/table.mjs\` from Oniguruma 6.9.8. Don't edit it.
namespace highlight.regex

/// The names of classes of characters, in lowercase. The first is \`\\w\` outside of brackets.
priv const NAMES: [str; ${names.length}] = [
${wrap(
  names.map((name) => JSON.stringify(name)),
  ', '
)}
]

/// Where each of them starts in [[NAMED]].
priv const NAMED_AT: [u32; ${names.length}] = [
${wrap(offsets.map(String), ', ')}
]

/// Each class as a set in [[Sets]].
priv const NAMED: [u32; ${named.length}] = [
${wrap(named.map(String), ', ')}
]

/// Runs of characters of one kind, from \`0x80\` on. Each is a digit for the kind, doubled, plus one when it is long. A
/// short run then has one digit for its length, less one, and a long one four. A digit counts from \`0\`.
priv const RUNS: [str; ${texts.length}] = [
${texts.map((line) => `    r"${line}",`).join('\n')}
]

/// Runs of characters that count as another one when case is ignored: the first, the last, the step between them, and
/// what the first counts as.
priv const FOLDS: [u32; ${foldNumbers.length}] = [
${wrap(foldNumbers.map(String), ', ')}
]
`
);
console.log(
  `${kinds.length} kinds, ${runs.length} runs, ${names.length} classes, ${foldRuns.length} runs of folds`
);
