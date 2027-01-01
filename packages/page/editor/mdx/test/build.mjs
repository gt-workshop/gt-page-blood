// Both versions of GT Page as scripts for a page, and what the page loads besides.
import { dirname, join as path } from 'node:path';
import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from '../../../../../apps/web/build/styles.ts';
import { app, require } from './folders.mjs';
import { program } from './program.mjs';

const here = (file) => fileURLToPath(new URL(`page/${file}`, import.meta.url));

/** The original without its writing checks, and with a view that the test can reach. */
const reachable = {
  name: 'reachable',
  setup(build) {
    build.onResolve({ filter: /^prosemirror-view$/ }, ({ importer }) =>
      importer === here('views.mjs') ? undefined : { path: here('views.mjs') }
    );
    build.onResolve(
      { filter: /^(?:\.\.\/grading\/index\.ts|\.\/Writing|\.\/WritingNotes)$/ },
      () => ({ path: here('unchecked.mjs') })
    );
  },
};

/** The script with one version. The page has what it exports as `tests`. */
async function bundle(side, program) {
  const libraries = realpathSync(path(app, 'node_modules/prosemirror-state'));
  const built = await require('esbuild').build({
    entryPoints: [here('person.mjs')],
    alias: {
      side: here(side),
      app: path(app, 'src'),
      ...(program && { program }),
    },
    define: {
      'process.env.NODE_ENV': '"production"',
      'import.meta.url': '"http://localhost/"',
      // What the build of the website writes into the code.
      IS_APP: 'false',
      MDX_STYLES: '"/mdx.css"',
    },
    loader: { '.css': 'empty' },
    jsx: 'automatic',
    plugins: [reachable],
    // One of the libraries is only installed beside those that use it.
    nodePaths: [path(app, 'node_modules'), dirname(libraries)],
    bundle: true,
    format: 'iife',
    globalName: 'tests',
    write: false,
    logLevel: 'error',
  });
  return built.outputFiles[0].text;
}

const styles = (...names) =>
  join(
    names.map((name) => path(app, 'src', name)),
    (file) => file
  );

/** What the pages of both versions load, by the name of the version and the file. */
export async function files() {
  const [ours, theirs, page, mdx] = await Promise.all([
    bundle('ours.mjs', program()),
    bundle('theirs.mjs'),
    styles('workspace/host.css', 'editor/page.css', 'editor/surfaces.css'),
    styles('editor/mdx.css', 'editor/mdxDocs.css'),
  ]);
  return { ours, theirs, page, mdx };
}
