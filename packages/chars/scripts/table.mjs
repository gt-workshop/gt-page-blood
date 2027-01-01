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
// Some characters are both.
const CASES = [/(?!\p{Case_Ignorable})\p{Cased}/u, /\p{Case_Ignorable}/u];

/** Where each run of characters begins that match the same one of the patterns, times `share`, plus which one it is. */
function runs(patterns, share) {
  const list = [];
  let last = -1;
  for (let c = 0; c < 0x110000; c++) {
    // Half of a surrogate pair is no character.
    const text = c >= 0xd800 && c <= 0xdfff ? '' : String.fromCodePoint(c);
    const kind = patterns.findIndex((pattern) => pattern.test(text)) + 1;
    if (kind !== last) list.push(c * share + kind);
    last = kind;
  }
  return list;
}
/** A list of numbers in Blood. */
function written(name, list) {
  const lines = [];
  let line = '   ';
  for (const number of list) {
    const item = ` ${number},`;
    if (line.length + item.length > 120) {
      lines.push(line);
      line = '   ';
    }
    line += item;
  }
  return `priv const ${name}: [u32; ${list.length}] = [
${[...lines, line].join('\n')}
]`;
}
const [classes, cases] = [runs(CLASSES, 8), runs(CASES, 4)];

writeFileSync(
  new URL('../table.blood', import.meta.url),
  `/// Written by \`scripts/table.mjs\` from Unicode ${process.versions.unicode}. Don't edit it.
namespace chars

/// Where each run of characters of one class starts, times eight, plus the class.
${written('RANGES', classes)}

/// Where each run of characters starts that count the same for the case of a letter beside them, times four, plus 1 for
/// letters that have two cases, 2 for what is ignored, and 0 for all others.
${written('CASES', cases)}
`
);
console.log(`${classes.length} and ${cases.length} ranges`);
