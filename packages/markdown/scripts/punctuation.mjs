// Writes inline/punctuation.blood from the Unicode data of the Node that runs it, so that native code and JavaScript
// agree on every character:
//
//   node packages/markdown/scripts/punctuation.mjs
import { writeFileSync } from 'node:fs';

// The original looks at UTF-16 units, so what is above U+FFFF is never punctuation.
const turns = [];
let last = false;
for (let c = 0; c <= 0x10000; c++) {
  const is = c < 0x10000 && /\p{P}|\p{S}/u.test(String.fromCharCode(c));
  if (is !== last) turns.push(c);
  last = is;
}

const lines = [];
let line = '   ';
for (const turn of turns) {
  const item = ` ${turn},`;
  if (line.length + item.length > 120) {
    lines.push(line);
    line = '   ';
  }
  line += item;
}
lines.push(line);

writeFileSync(
  new URL('../inline/punctuation.blood', import.meta.url),
  `/// Written by \`scripts/punctuation.mjs\` from Unicode ${process.versions.unicode}. Don't edit it.
namespace markdown

/// Where runs of punctuation and symbols start and end, by turns: \`[\\p{P}\\p{S}]\`.
priv const PUNCTUATION: [u32; ${turns.length}] = [
${lines.join('\n')}
]
`
);
console.log(`${turns.length / 2} runs`);
