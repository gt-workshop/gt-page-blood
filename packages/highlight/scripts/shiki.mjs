// The grammars and themes of the installed Shiki.
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(
  new URL('../../../apps/page/package.json', import.meta.url)
);
/** Where a file of Shiki is, such as `shiki/onig.wasm`. */
export const find = (name) => require.resolve(name);
const load = (name) => import(pathToFileURL(find(name)).href);

/** What loads a language, by each of its names. */
export const { bundledLanguages } = await load('shiki/langs');

/** The names of the grammars that each of these brings, in the order in which Shiki loads them. */
export const brings = new Map();
/** Every grammar that one of them needs, by its name. */
export const grammars = new Map();
for (const [name, get] of Object.entries(bundledLanguages)) {
  const all = new Set((await get()).default);
  for (const grammar of all) grammars.set(grammar.name, grammar);
  brings.set(
    name,
    Array.from(all, (grammar) => grammar.name)
  );
}

export const [day, night] = await Promise.all(
  ['light', 'dark'].map(
    async (kind) => (await load(`shiki/themes/github-${kind}.mjs`)).default
  )
);

/** The license of the package that holds the grammars. */
export const license = fileURLToPath(
  new URL(
    '../LICENSE',
    pathToFileURL(
      createRequire(find('shiki/langs')).resolve('@shikijs/langs/abap')
    )
  )
);
