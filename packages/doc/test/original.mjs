// The libraries and the schema of the original.
import { realpathSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const page = realpathSync(join(root, 'apps/page'));
const load = (path) => import(pathToFileURL(path).href);
const library = (name) => load(join(page, 'node_modules', name, 'dist/index.js'));

export const model = await library('prosemirror-model');
export const state = await library('prosemirror-state');
export const history = await library('prosemirror-history');
export const commands = await library('prosemirror-commands');
export const lists = await library('prosemirror-schema-list');
// It is only installed beside the libraries that use it.
const beside = dirname(realpathSync(join(page, 'node_modules/prosemirror-state')));
export const transform = await load(join(beside, 'prosemirror-transform/dist/index.js'));
export const { schema } = await load(join(page, 'src/editor/schema.ts'));
