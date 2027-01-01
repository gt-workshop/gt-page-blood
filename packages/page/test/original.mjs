// Puts files of the original's page together for Node, as a browser gets them.
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** The folder of its source. */
export const SOURCE = realpathSync(
  fileURLToPath(new URL('../../../apps/page/src', import.meta.url))
);
const require = createRequire(join(SOURCE, 'root.tsx'));
const { build } = require('esbuild');
export const React = require('react');
export const { renderToStaticMarkup } = require('react-dom/server');

const dir = mkdtempSync(join(tmpdir(), 'page-'));
after(() => rmSync(dir, { recursive: true }));
let count = 0;

/** Leaves imports that fit this to Node, so that the test has the same files. */
const onlyOnce = (filter) => ({
  name: 'once',
  setup(own) {
    own.onResolve({ filter }, async ({ path, pluginData, ...from }) => {
      if (pluginData === filter) return;
      const found = await own.resolve(path, { ...from, pluginData: filter });
      return { path: pathToFileURL(found.path).href, external: true };
    });
  },
});

/**
 * Runs a module with this text, as though it were in this folder of the source. React, and each file whose import fits
 * `once`, is there only once. `define` says what stands for a name, such as `navigator`, as JSON.
 */
export async function load(text, { folder, once = /$^/, define = {} }) {
  const outfile = join(dir, `${count++}.mjs`);
  await build({
    outfile,
    stdin: {
      contents: text,
      resolveDir: join(SOURCE, folder),
      sourcefile: join(SOURCE, folder, 'test.tsx'),
      loader: 'tsx',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    mainFields: ['module', 'main'],
    jsx: 'automatic',
    logLevel: 'error',
    define,
    plugins: [onlyOnce(/^react(-dom)?(\/.*)?$/), onlyOnce(once)],
    // What a file imports and doesn't use is left out.
    tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: false } },
  });
  return import(pathToFileURL(outfile).href);
}
