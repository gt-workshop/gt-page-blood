// Our view and the original's in one script for a page.
import { execFile } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const root = fileURLToPath(new URL('../../../..', import.meta.url));
const app = realpathSync(join(root, 'apps/page'));
const here = (path) => fileURLToPath(new URL(path, import.meta.url));

/** The libraries for driving browsers and for putting modules together are installed for the desktop app. */
export const require = createRequire(join(root, 'apps/desktop/package.json'));

/** The random documents and edits of other tests use the original's libraries, which the page finds in another way. */
const inPage = {
  name: 'in the page',
  setup(build) {
    build.onResolve({ filter: /\/original\.mjs$/ }, () => ({
      path: here('page/libraries.mjs'),
    }));
  },
};

/** The script. `entry` is the module in the folder `page` whose exports the page has as `tests`. */
export async function bundle(entry) {
  const dir = mkdtempSync(join(tmpdir(), 'doc-web-'));
  after(() => rmSync(dir, { recursive: true }));
  const args = ['build', 'doc.web.trial', '--emit', 'js', '--fast', '-o', dir];
  await promisify(execFile)(join(root, 'tools/bloodjs/bloodjs'), args, {
    cwd: root,
  });
  const built = await require('esbuild').build({
    entryPoints: [here(`page/${entry}`)],
    alias: { ours: join(dir, 'doc/web/trial.js'), app: join(app, 'src') },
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
