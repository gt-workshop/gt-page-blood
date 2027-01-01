// The toolbar and the keys of the original, put together for Node from its own files.
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  commands,
  history,
  model,
  schema,
  state,
} from '../../../doc/test/original.mjs';

export { commands, history, model, schema, state };

const editor = realpathSync(
  fileURLToPath(new URL('../../../../apps/page/src/editor', import.meta.url))
);
const require = createRequire(join(editor, 'Page.tsx'));
const { build } = require('esbuild');

/** What has to be there only once, such as the nodes that both sides of a test have. */
const SHARED =
  /^(react(-dom)?(\/.*)?|prosemirror-(model|state|history|transform)|\.\/schema(\.ts)?)$/;
const shared = {
  name: 'shared',
  setup({ onResolve }) {
    onResolve({ filter: SHARED }, async ({ path, importer }) => {
      const found = path.startsWith('.')
        ? join(editor, 'schema.ts')
        : createRequire(importer)
            .resolve(path)
            .replace(/\.cjs$/, '.js');
      return { path: pathToFileURL(realpathSync(found)).href, external: true };
    });
  },
};

const dir = mkdtempSync(join(tmpdir(), 'page-editor-'));
after(() => rmSync(dir, { recursive: true }));

/**
 * Runs a file of the original, as a computer of this kind does. `name` tells files for the same computer from each other,
 * and `navigator` is what the file takes for what browsers call so.
 */
export async function load(
  contents,
  platform,
  name = platform,
  navigator = JSON.stringify({ platform, userAgent: '' })
) {
  const outfile = join(dir, `${name}.mjs`);
  await build({
    outfile,
    stdin: {
      contents,
      resolveDir: editor,
      sourcefile: join(editor, 'test.tsx'),
      loader: 'tsx',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    mainFields: ['module', 'main'],
    jsx: 'automatic',
    logLevel: 'error',
    define: { navigator },
    plugins: [shared],
    // What a file imports and doesn't use is left out.
    tsconfigRaw: { compilerOptions: { verbatimModuleSyntax: false } },
  });
  return import(pathToFileURL(outfile).href);
}

/** The toolbar on a kind of computer, and the keys of the document, which its page keeps to itself. */
export async function loadEditor(platform) {
  const page = readFileSync(join(editor, 'Page.tsx'), 'utf8');
  const imports = page.match(/^import [^;]*;$/gm);
  const [keys] = page.match(/^const keys = keymap\(\{[\s\S]*?^\}\);$/m);
  return load(
    `${imports.join('\n')}
${keys}
import { ToolbarControls } from './Toolbar';
import { renderToStaticMarkup } from 'react-dom/server';
import { shortcut } from './context';
const plugins = [keys, keymap(baseKeymap)];
export { plugins, renderToStaticMarkup, shortcut, ToolbarControls };`,
    platform
  );
}
