// Writes parse/names.blood from the list of HTML that the original's Markdown uses:
//
//   node packages/doc/html/scripts/names.mjs
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

/** Loads a package as the one before it in the list finds it, starting with the app. */
async function load(...names) {
  let file = new URL('../../../../apps/page/package.json', import.meta.url);
  for (const name of names)
    file = pathToFileURL(createRequire(file).resolve(name));
  return import(file.href);
}
const { characterEntities } = await load(
  'mdast-util-from-markdown',
  'decode-named-character-reference',
  'character-entities'
);
const { characterEntitiesLegacy } = await load(
  'mdast-util-mdx',
  'mdast-util-mdx-jsx',
  'parse-entities',
  'character-entities-legacy'
);

const escaped = (text) => JSON.stringify(text).slice(1, -1).replaceAll('$', '$$$$');
const lines = [''];
for (const name of Object.keys(characterEntities).sort()) {
  const mark = characterEntitiesLegacy.includes(name) ? ';' : ':';
  const item = ` ${name}${mark}${escaped(characterEntities[name])}`;
  if (lines.at(-1).length + item.length > 112) lines.push('');
  lines[lines.length - 1] += item;
}

writeFileSync(
  new URL('../parse/names.blood', import.meta.url),
  `/// Written by \`scripts/names.mjs\` from character-entities. Don't edit it.
namespace doc.html

/// The names of characters in HTML in the order of the alphabet, each with a space before it and its character after it.
/// A name with a semicolon between them is an old one, which also counts without the semicolon that ends a reference.
priv const CHARACTER_NAMES: [str; ${lines.length}] = [
${lines.map((line) => `    "${line}"`).join('\n')}
]
`
);
console.log(`${Object.keys(characterEntities).length} names, ${characterEntitiesLegacy.length} of them old`);
