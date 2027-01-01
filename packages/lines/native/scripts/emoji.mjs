// Writes emoji_table.blood: which characters are emoji, which of them are shown in color when nothing else is asked for,
// and which can have a skin color. It reads the data file of the Unicode version that the Node running it has:
//
//   node packages/lines/native/scripts/emoji.mjs          from unicode.org
//   node packages/lines/native/scripts/emoji.mjs ~/ucd    from a folder that has the file
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const version = process.versions.unicode;
const folder = process.argv[2];
const data = folder
  ? readFileSync(join(folder, 'emoji-data.txt'), 'utf8')
  : await fetch(
      `https://www.unicode.org/Public/${version}.0/ucd/emoji/emoji-data.txt`
    ).then((answer) => answer.text());

/** The characters with any of these properties, as the first and last of each run of them. */
function runs(...names) {
  const all = new Set();
  for (const [, from, to, name] of data.matchAll(
    /^(\w+)(?:\.\.(\w+))?\s*;\s*(\w+)/gm
  )) {
    if (!names.includes(name)) continue;
    for (let c = parseInt(from, 16); c <= parseInt(to ?? from, 16); c++)
      all.add(c);
  }
  const sorted = [...all].sort((a, b) => a - b);
  return sorted.flatMap((c, i) => [
    ...(sorted[i - 1] === c - 1 ? [] : [c]),
    ...(sorted[i + 1] === c + 1 ? [] : [c]),
  ]);
}

function list(name, items) {
  const rows = [];
  for (const item of items.map((c) => `0x${c.toString(16)}`)) {
    const row = rows.at(-1);
    if (row && row.length + item.length + 2 <= 120)
      rows[rows.length - 1] = `${row} ${item},`;
    else rows.push(`    ${item},`);
  }
  return `priv const ${name}: [u32; ${items.length}] = [\n${rows.join('\n')}\n]`;
}

writeFileSync(
  new URL('../emoji_table.blood', import.meta.url),
  `/// Written by \`scripts/emoji.mjs\` from Unicode ${version}. Don't edit it. Each list has the first and the last character of
/// every run of them.
namespace lines.native

${list('EMOJI', runs('Emoji'))}

/// Those that are shown in color when nothing else is asked for, and those that can have a skin color.
${list('COLORED', runs('Emoji_Presentation', 'Emoji_Modifier_Base'))}

/// Only those that can have a skin color.
${list('SKINNED', runs('Emoji_Modifier_Base'))}
`
);
