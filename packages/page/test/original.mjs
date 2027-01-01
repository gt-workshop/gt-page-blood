// The original's own code for Node, put together from its files.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Where its files are. */
export const SOURCE = realpathSync(
  fileURLToPath(new URL('../../../apps/page/src', import.meta.url))
);
const { build } = createRequire(join(SOURCE, 'main.tsx'))('esbuild');
const find = createRequire(import.meta.url);
const dir = mkdtempSync(join(tmpdir(), 'page-original-'));
after(() => rmSync(dir, { recursive: true }));

/** What has to be there only once, such as the nodes that both sides of a test have. */
const LIBRARIES =
  /^(react(-dom)?(\/.*)?|prosemirror-(model|state|history|transform))$/;
const SCHEMA = join(SOURCE, 'editor/schema.ts');
const once = {
  name: 'once',
  setup({ onResolve }) {
    const share = (path) => ({
      path: pathToFileURL(realpathSync(path)).href,
      external: true,
    });
    onResolve({ filter: LIBRARIES }, ({ path, importer }) =>
      share(
        createRequire(importer)
          .resolve(path)
          .replace(/\.cjs$/, '.js')
      )
    );
    // Its grader is the last version in TypeScript, which ours is compared with too. It doesn't have to be built first.
    onResolve({ filter: /^gt-grader(\/plugins)?$/ }, ({ path }) =>
      share(find.resolve(path.replace('gt-grader', 'gt-grader-typescript')))
    );
    onResolve({ filter: /\/schema(\.ts)?$/ }, ({ path, resolveDir }) => {
      const found = resolve(resolveDir, path.replace(/(\.ts)?$/, '.ts'));
      return found === SCHEMA ? share(found) : undefined;
    });
  },
};

let count = 0;
/** Takes other code for some files of the original, by their paths in `src`. */
const instead = (files) => ({
  name: 'instead',
  setup({ onLoad }) {
    onLoad({ filter: /\.tsx?$/ }, ({ path }) => {
      const contents = files[relative(SOURCE, path)];
      return contents && { contents, loader: 'tsx', resolveDir: dirname(path) };
    });
  },
});

/**
 * Runs code that could be in this folder of the original. `define` says what some names stand for, `files` has other code
 * for some of its files, and `plugins` of esbuild can let something else stand for a library.
 */
export async function original(
  contents,
  { folder = '.', define = {}, files = {}, plugins = [] } = {}
) {
  const outfile = join(dir, `${count++}.mjs`);
  const resolveDir = join(SOURCE, folder);
  const sourcefile = join(resolveDir, 'test.tsx');
  await build({
    outfile,
    stdin: { contents, resolveDir, sourcefile, loader: 'tsx' },
    bundle: true,
    format: 'esm',
    // Libraries are the ones that a browser gets.
    platform: 'neutral',
    mainFields: ['module', 'main'],
    jsx: 'automatic',
    logLevel: 'error',
    loader: { '.css': 'empty' },
    define,
    plugins: [...plugins, once, instead(files)],
    // What a file imports and doesn't use is left out.
    tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: false } },
  });
  return import(pathToFileURL(outfile).href);
}

/** What says that the original runs as the app. */
export const AS_APP = {
  'import.meta.env': JSON.stringify({ GT_PAGE_DESKTOP: 'true' }),
  location: JSON.stringify({ origin: 'gtpage://app' }),
  // Dialogs go to the end of the page, and the editor looks at its styles to find out which browser it is.
  document: JSON.stringify({
    body: { nodeType: 1 },
    documentElement: { style: {} },
  }),
};
