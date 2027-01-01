// The libraries and the schema of the original.
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const page = realpathSync(join(root, 'apps/page'));
const load = (path) => import(pathToFileURL(path).href);
const library = (name) =>
  load(join(page, 'node_modules', name, 'dist/index.js'));

export const model = await library('prosemirror-model');
export const state = await library('prosemirror-state');
export const history = await library('prosemirror-history');
export const commands = await library('prosemirror-commands');
export const lists = await library('prosemirror-schema-list');
// It is only installed beside the libraries that use it.
const beside = dirname(
  realpathSync(join(page, 'node_modules/prosemirror-state'))
);
export const transform = await load(
  join(beside, 'prosemirror-transform/dist/index.js')
);
export const { schema } = await load(join(page, 'src/editor/schema.ts'));
/** The app's own commands for the size of text. */
export const fontSize = await load(join(page, 'src/editor/fontSize.ts'));

/** The library for keys and its table of names, for what a browser says about itself. They read that when they load. */
export async function loadKeymap(navigator) {
  const folder = realpathSync(join(page, 'node_modules/prosemirror-keymap'));
  const inline = (path, imports = {}) => {
    let code = readFileSync(path, 'utf8');
    for (const [name, url] of Object.entries(imports))
      code = code.replace(`'${name}'`, `'${url}'`);
    return `data:text/javascript;base64,${Buffer.from(`const navigator = ${navigator};${code}`).toString('base64')}`;
  };
  const codes = inline(join(dirname(folder), 'w3c-keyname/index.js'));
  const plugins = pathToFileURL(
    join(page, 'node_modules/prosemirror-state/dist/index.js')
  );
  const keymap = inline(join(folder, 'dist/index.js'), {
    'w3c-keyname': codes,
    'prosemirror-state': plugins,
  });
  return { codes: await import(codes), keymap: await import(keymap) };
}
