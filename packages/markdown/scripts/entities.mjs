// Writes entity_names.blood from the list that the original uses:
//
//   node packages/markdown/scripts/entities.mjs
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const find = (base, name) =>
  pathToFileURL(createRequire(base).resolve(name)).href;
const page = new URL('../../../apps/page/package.json', import.meta.url);
const tree = find(page, 'mdast-util-from-markdown');
const { characterEntities } = await import(
  find(find(tree, 'decode-named-character-reference'), 'character-entities')
);
const { characterEntitiesLegacy } = await import(
  find(
    find(find(page, 'mdast-util-mdx'), 'mdast-util-mdx-jsx'),
    'parse-entities'
  ).replace('parse-entities/index.js', 'character-entities-legacy/index.js')
);

const escaped = (text) =>
  text
    .replaceAll('\\', '\\\\')
    .replaceAll('"', '\\"')
    .replaceAll('$', '$$$$')
    .replaceAll('\n', '\\n')
    .replaceAll('\t', '\\t');

const entries = Object.entries(characterEntities)
  .map(([name, text]) => [
    name + (characterEntitiesLegacy.includes(name) ? ';' : ':'),
    text,
  ])
  .sort(([a], [b]) => (a < b ? -1 : 1));
const lines = [];
let line = '';
for (const [name, text] of entries) {
  const item = ` ${name}${escaped(text)}`;
  if (line.length + item.length > 108) {
    lines.push(line);
    line = '';
  }
  line += item;
}
lines.push(line);

writeFileSync(
  new URL('../entity_names.blood', import.meta.url),
  `/// Written by \`scripts/entities.mjs\` from character-entities. Don't edit it.
namespace markdown

/// The names of characters in HTML, and the characters. The lines are in the order of \`name:\`. An old name has a semicolon.
priv const ENTITIES: [str; ${lines.length}] = [
${lines.map((text) => `    "${text}"`).join('\n')}
]
`
);
console.log(`${entries.length} names`);
