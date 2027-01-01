// The original's decorations.
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const view = realpathSync(
  join(root, 'apps/page/node_modules/prosemirror-view')
);
export const { Decoration, DecorationSet } = await import(
  pathToFileURL(join(view, 'dist/index.js')).href
);
