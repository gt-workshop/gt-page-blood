// The original's decorations, and its marks for images.
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = realpathSync(
  fileURLToPath(new URL('../../../../apps/page', import.meta.url))
);
const load = (path) => import(pathToFileURL(join(app, path)).href);
const view = realpathSync(join(app, 'node_modules/prosemirror-view'));
export const { Decoration, DecorationSet } = await import(
  pathToFileURL(join(view, 'dist/index.js')).href
);
export const { selectedImages } = await load('src/editor/pageDocument.ts');
