// The names of characters as the original's Markdown has them.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

/** Loads a package as the one before it in the list finds it, starting with the app. */
async function load(...names) {
  let file = new URL('../../../apps/page/package.json', import.meta.url);
  for (const name of names)
    file = pathToFileURL(createRequire(file).resolve(name));
  return import(file.href);
}

export const { characterEntities } = await load(
  'mdast-util-from-markdown',
  'decode-named-character-reference',
  'character-entities'
);
/** Those that also count without the semicolon at their end. */
export const { characterEntitiesLegacy } = await load(
  'mdast-util-mdx',
  'mdast-util-mdx-jsx',
  'parse-entities',
  'character-entities-legacy'
);
