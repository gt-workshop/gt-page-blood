// Writes table.blood from the Unicode data of the Node that runs it, so that native code and
// JavaScript agree on every character:
//
//   node packages/chars/scripts/table.mjs
import { writeFileSync } from 'node:fs';

// In the order of `chars.Class`, whose first is everything else.
const CLASSES = [
  /\p{Lu}/u,
  /\p{Ll}/u,
  /\p{Lt}/u,
  /\p{L}/u,
  /\p{M}/u,
  /\p{Nd}/u,
  /\p{N}/u,
];

const ranges = [];
let last = -1;
for (let c = 0; c < 0x110000; c++) {
  // Half of a surrogate pair is no character.
  const text = c >= 0xd800 && c <= 0xdfff ? '' : String.fromCodePoint(c);
  const kind = CLASSES.findIndex((pattern) => pattern.test(text)) + 1;
  if (kind !== last) ranges.push((c * 8 + kind) >>> 0);
  last = kind;
}

const lines = [];
let line = '   ';
for (const range of ranges) {
  const item = ` ${range},`;
  if (line.length + item.length > 120) {
    lines.push(line);
    line = '   ';
  }
  line += item;
}
lines.push(line);

writeFileSync(
  new URL('../table.blood', import.meta.url),
  `/// Written by \`scripts/table.mjs\` from Unicode ${process.versions.unicode}. Don't edit it.
namespace chars

/// Where each run of characters of one class starts, times eight, plus the class.
priv const RANGES: [u32; ${ranges.length}] = [
${lines.join('\n')}
]
`
);
console.log(`${ranges.length} ranges`);
