// Writes form_table.blood, what native code knows of Unicode's compatible forms: every character that has a plainer one.
// It is what the Node that runs this says, because a JavaScript build asks the browser:
//
//   node packages/script/scripts/forms.mjs
import { writeFileSync } from 'node:fs';

/** The characters with a plainer form, each with that. */
const all = [];
for (let c = 0; c < 0x110000; c++) {
  if (c >= 0xd800 && c < 0xe000) continue;
  const text = String.fromCodePoint(c);
  const plain = text.normalize('NFKD');
  if (plain !== text.normalize('NFD')) all.push({ c, plain });
}

/** How many of those from `i` on follow one another and have plain forms that do, too. */
function run(i) {
  const first = all[i];
  const is = ({ c, plain }, by) =>
    c === first.c + by &&
    plain === String.fromCodePoint(first.plain.codePointAt(0) + by);
  let count = 1;
  while (i + count < all.length && is(all[i + count], count)) count++;
  return is(first, 0) ? count : 1;
}
const shown = (text) => text.replaceAll(' ', '␣');

// Each line says where it starts, so that a program can look for the right one.
const lines = [];
let line = '';
let next = -1;
for (let i = 0; i < all.length; ) {
  const { c, plain } = all[i];
  const count = run(i);
  const end = all[i + count - 1];
  const piece = count > 2 ? `${plain}..${end.plain}` : shown(plain);
  const place = `^${c}`;
  const more = c === next ? ` ${piece}` : ` ${place} ${piece}`;
  if (line && line.length + more.length < 112) line += more;
  else {
    if (line) lines.push(line);
    line = `${place} ${piece}`;
  }
  i += count > 2 ? count : 1;
  next = c + (count > 2 ? count : 1);
}
lines.push(line);

const text = `/// Written by \`scripts/forms.mjs\` from Unicode ${process.versions.unicode}. Don't edit it.
namespace script

/// The characters that have a plainer form, in order, each as that form. \`^\` and a number say which one comes next,
/// \`a..c\` stands for three of them, and \`␣\` for a space.
priv const PLAINER: str = """
${lines
  .map((l) => `    ${l.replaceAll('\\', '\\\\').replaceAll('$', '$$$$')}`)
  .join('\n')}
    """
`;
writeFileSync(new URL('../form_table.blood', import.meta.url), text);
console.log(
  `${all.length} characters, ${lines.length} lines, ${Buffer.byteLength(text)} bytes`
);
