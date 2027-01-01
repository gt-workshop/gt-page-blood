// The original's view in one script for a page.
import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { require, root } from '../../web/test/build.mjs';

const app = realpathSync(join(root, 'apps/page'));
const here = (path) => fileURLToPath(new URL(path, import.meta.url));

/** The random documents of other tests use the original's libraries, which the page finds in another way. */
const inPage = {
  name: 'in the page',
  setup(build) {
    const path = here('../../web/test/page/libraries.mjs');
    build.onResolve({ filter: /\/original\.mjs$/ }, () => ({ path }));
  },
};

/** The script. `entry` is the module in the folder `page` whose exports the page has as `tests`. */
export async function bundle(entry) {
  const built = await require('esbuild').build({
    entryPoints: [here(`page/${entry}`)],
    alias: { app: join(app, 'src') },
    define: { 'process.env.SEED': '"1"' },
    plugins: [inPage],
    // One of the libraries is only installed beside those that use it.
    nodePaths: [
      join(app, 'node_modules'),
      dirname(realpathSync(join(app, 'node_modules/prosemirror-state'))),
    ],
    bundle: true,
    format: 'iife',
    globalName: 'tests',
    write: false,
    logLevel: 'error',
  });
  return built.outputFiles[0].text;
}
