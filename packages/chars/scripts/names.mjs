// Writes names/table.blood from the lists that the original uses:
//
//   node packages/chars/scripts/names.mjs
import { writeFileSync } from 'node:fs';
import { characterEntities, characterEntitiesLegacy } from './original.mjs';

const escaped = (text) =>
  JSON.stringify(text).slice(1, -1).replaceAll('$', '$$$$');

// A digit comes before the mark, so `sup1` comes before `sup`.
const items = Object.entries(characterEntities)
  .map(([name, text]) => [
    ` ${name}${characterEntitiesLegacy.includes(name) ? ';' : ':'}`,
    escaped(text),
  ])
  .sort(([a], [b]) => (a < b ? -1 : 1));
const lines = [''];
for (const item of items) {
  const text = item.join('');
  if (lines.at(-1).length + text.length > 112) lines.push('');
  lines[lines.length - 1] += text;
}

writeFileSync(
  new URL('../names/table.blood', import.meta.url),
  `/// Written by \`scripts/names.mjs\` from character-entities. Don't edit it.
namespace chars.names

/// Each name with a space before it and its characters after it, in order. A name with a semicolon between them is an old
/// one, and the others have a colon.
priv const NAMES: [str; ${lines.length}] = [
${lines.map((text) => `    "${text}"`).join('\n')}
]
`
);
console.log(
  `${items.length} names, ${characterEntitiesLegacy.length} of them old`
);
