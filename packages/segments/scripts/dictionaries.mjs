// Writes the files in `dictionaries`: the words of languages that are written without spaces, and the notices of those who
// collected them. They are ICU's lists as Chromium has them, which leaves a few thousand out and adds some, because those are
// in the app's first version:
//
//   node packages/segments/scripts/dictionaries.mjs           from chromium.googlesource.com
//   node packages/segments/scripts/dictionaries.mjs ~/lists   from a folder that has the files
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/** The copy of ICU 78.2 that Chromium 156 is built with, which is the one in Electron 45. */
const COMMIT = 'c66ba5d8cda8b645d16778c92c902a871c0fd45c';
const PLACE = `https://chromium.googlesource.com/chromium/deps/icu/+/${COMMIT}`;

/** The name of each file, its checksum, and how many bits the cost of a word has. Most lists only say what is a word. */
const LISTS = {
  thai: {
    file: 'thaidict.txt',
    sum: '3166abde40c0f44ab91c28f5ce96d7d1472cb7882e1c0bda0a72f8f69dba4274',
    bits: 1,
  },
  lao: {
    file: 'laodict.txt',
    sum: 'd2c4f10b0e80abaa59ef7dcdac0d1adedb785e2f4f40f4f7ff79f87e36bb55f2',
    bits: 1,
  },
  khmer: {
    file: 'khmerdict.txt',
    sum: 'd06150c5e27b1852f89198de7e84f5b71fb9250f0735acd6d0526f343226bed5',
    bits: 1,
  },
  burmese: {
    file: 'burmesedict.txt',
    sum: '61d8abc3d9102b2f9bf0c9f44db0d7ab89b18172d8cd26832e4c83174bd8673b',
    bits: 1,
  },
  chinese: {
    file: 'cjdict.txt',
    sum: '291d3a0496d4e9de65335be86fd5f648b542b02805ae6602738b3cc5dfacdbca',
    bits: 8,
  },
};

const LICENSE = {
  file: 'LICENSE',
  sum: 'e55522d81edc687a341a4411e0776e54ca654e90147f354a90458aaced4116af',
};

async function read({ file, sum }, place = PLACE) {
  const data = process.argv[2]
    ? readFileSync(join(process.argv[2], file))
    : Buffer.from(
        await fetch(`${place}/${file}?format=TEXT`).then((a) => a.text()),
        'base64'
      );
  if (createHash('sha256').update(data).digest('hex') !== sum)
    throw new Error(`${file} isn't the file of this commit.`);
  return data.toString().replace('\ufeff', '');
}

/** The words of a list with what each costs. Without costs it is 1 for all. */
function wordsIn(text) {
  const lines = text.split('\n').map((line) => line.replace(/#.*/, '').trim());
  return lines.filter(Boolean).map((line) => {
    const [word, cost = '1'] = line.split(/\s+/);
    return [word, Number(cost)];
  });
}

const node = (letter) => ({ letter, cost: 0, next: new Map() });
const childrenOf = ({ next }) =>
  [...next.values()].sort((a, b) => a.letter - b.letter);

/** All letters of the words in order. Those between them are there too if they aren't many, as then `c` is the `c - first`th. */
function lettersOf(words) {
  const used = new Set(words.flatMap(([word]) => [...word].map(codeOf)));
  const first = Math.min(...used);
  const near = [...used].filter((c) => c < first + 256);
  if (used.size < 256)
    for (let c = first; c < Math.max(...near); c++) used.add(c);
  return [...used].sort((a, b) => a - b);
}

/** What `tree.blood` reads: all letters, and the nodes behind the first letter of a word, one level after another. */
function treeOf(words) {
  const letters = lettersOf(words);
  const numbers = new Map(letters.map((c, number) => [c, number]));
  const root = node();
  for (const [word, cost] of words) {
    let at = root;
    for (const c of word) {
      const letter = numbers.get(codeOf(c));
      if (!at.next.has(letter)) at.next.set(letter, node(letter));
      at = at.next.get(letter);
    }
    at.cost = cost;
  }
  const first = letters.map((_, letter) => root.next.get(letter) ?? node());
  const nodes = [];
  for (let level = first; level.length; level = level.flatMap(childrenOf))
    for (const parent of level) {
      parent.first = nodes.length;
      const children = childrenOf(parent);
      for (const child of children) nodes.push(child);
      if (children.length) children.at(-1).isLast = true;
    }
  return { letters, first, nodes };
}
const codeOf = (c) => c.codePointAt(0);

/** A number in so many symbols of six bits, the highest first. */
function symbols(number, count) {
  let out = '';
  for (let i = count - 1; i >= 0; i--)
    out += String.fromCharCode(48 + (Math.floor(number / 64 ** i) % 64));
  return out;
}
function rows(items, size, head = () => '') {
  const out = [];
  for (let i = 0; i < items.length; i += size)
    out.push(head(i) + items.slice(i, i + size).join(''));
  return out.join('\n');
}

function written({ letters, first, nodes }, bits) {
  const size = Math.ceil((Math.log2(letters.length) + bits + 2) / 6);
  const entries = letters.map(
    (c, i) => symbols(c * 256 + first[i].cost, 4) + symbols(first[i].first, 4)
  );
  // One more says where the nodes of the last letter end.
  const last = first.at(-1);
  entries.push(symbols(0xffffff, 4) + symbols(last.first + last.next.size, 4));
  const packed = nodes.map(({ letter, cost, next, isLast }) => {
    const shape = (next.size ? 2 : 0) + (isLast ? 1 : 0);
    return symbols((letter * 2 ** bits + cost) * 4 + shape, size);
  });
  const firstAfter = (i) => {
    while (i < nodes.length && !nodes[i].next.size) i++;
    return symbols(nodes[i]?.first ?? nodes.length, 4);
  };
  return {
    size,
    letters: rows(entries, 16),
    nodes: rows(packed, 32, firstAfter),
  };
}

/** ICU's own license, and the notices for the lists that it has from others. */
function noticesIn(license) {
  const [own, ...parts] = license.split(/\n-{70}\n/);
  const files = Object.values(LISTS).map(({ file }) => file);
  const others = parts.filter((part) => files.some((f) => part.includes(f)));
  return [own, ...others].map((part) => part.trim());
}

const folder = new URL('../dictionaries/', import.meta.url);
mkdirSync(folder, { recursive: true });
const notices = [
  `The words in this folder are those of Unicode's ICU (https://icu.unicode.org), as Chromium has them. Its license is the
first. The lists for Chinese and Japanese, Lao and Burmese come from others, whose notices follow.`,
  ...noticesIn(await read(LICENSE)),
];
writeFileSync(
  new URL('LICENSE', folder),
  `${notices.join(`\n\n${'-'.repeat(70)}\n\n`)}\n`
);
for (const [name, list] of Object.entries(LISTS)) {
  const words = wordsIn(
    await read(list, `${PLACE}/source/data/brkitr/dictionaries`)
  );
  const tree = written(treeOf(words), list.bits);
  const text = `/// Written by \`scripts/dictionaries.mjs\` from ${list.file} of ICU 78.2 in Chromium 156. Don't edit it. \`LICENSE\` is
/// for what is in it, and \`../tree.blood\` says how to read it.
namespace segments

/// ${words.length.toLocaleString('en-US')} words.
priv const ${name.toUpperCase()}: Tree = Tree {
    size: ${tree.size}
    bits: ${list.bits}
    letters: r#"${tree.letters}"#
    nodes: r#"${tree.nodes}"#
}
`;
  writeFileSync(new URL(`${name}.blood`, folder), text);
  console.log(`${name}: ${words.length} words, ${text.length} bytes`);
}
