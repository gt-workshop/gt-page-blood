// Writes search/letters.blood, the letters with several cases, from the Unicode data of the Node that runs it:
//
//   node packages/script/scripts/letters.mjs
import { writeFileSync } from 'node:fs';

/** The capital letter by which patterns without `u` compare a unit. */
function capital(c) {
  const upper = String.fromCharCode(c).toUpperCase();
  if (upper.length !== 1) return c;
  const d = upper.charCodeAt(0);
  return c >= 128 && d < 128 ? c : d;
}
function capitalBeyond(c) {
  const upper = String.fromCodePoint(c).toUpperCase();
  return [...upper].length === 1 ? upper.codePointAt(0) : c;
}

// Letters that follow one another in steps of one or two, and whose capitals do the same.
const runs = [];
for (let c = 128; c < 0x20000; c++) {
  const shift = (c < 0x10000 ? capital(c) : capitalBeyond(c)) - c;
  if (shift === 0) continue;
  const last = runs.at(-1);
  if (last?.shift === shift) {
    const step = c - last.to;
    if (last.from === last.to ? step <= 2 : last.step === step) {
      last.step = step;
      last.to = c;
      continue;
    }
  }
  runs.push({ from: c, to: c, step: 1, shift });
}

const lines = [];
let line = '   ';
for (const { from, to, step, shift } of runs) {
  const item = ` ${from}, ${to}, ${step}, ${shift},`;
  if (line.length + item.length > 120) {
    lines.push(line);
    line = '   ';
  }
  line += item;
}
lines.push(line);

writeFileSync(
  new URL('../search/letters.blood', import.meta.url),
  `/// Written by \`scripts/letters.mjs\` from Unicode ${process.versions.unicode}. Don't edit it.
namespace script.search

/// Runs of letters beyond ASCII that have a capital: the first, the last, the step between them, and how far away the
/// capitals are.
priv const LETTERS: [i32; ${runs.length * 4}] = [
${lines.join('\n')}
]
`
);
console.log(`${runs.length} runs`);
