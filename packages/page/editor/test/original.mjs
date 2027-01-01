// The toolbar and the keys of the original, put together for Node from its own files.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  commands,
  history,
  model,
  schema,
  state,
} from '../../../doc/test/original.mjs';
import { SOURCE, original } from '../../test/original.mjs';

export { commands, history, model, schema, state };

/** The toolbar on a kind of computer, and the keys of the document, which its page keeps to itself. */
export async function loadEditor(platform) {
  const page = readFileSync(join(SOURCE, 'editor/Page.tsx'), 'utf8');
  const imports = page.match(/^import [^;]*;$/gm);
  const [keys] = page.match(/^const keys = keymap\(\{[\s\S]*?^\}\);$/m);
  return original(
    `${imports.join('\n')}
${keys}
import { ToolbarControls } from './Toolbar';
import { renderToStaticMarkup } from 'react-dom/server';
import { shortcut } from './context';
const plugins = [keys, keymap(baseKeymap)];
export { plugins, renderToStaticMarkup, shortcut, ToolbarControls };`,
    {
      folder: 'editor',
      define: { navigator: JSON.stringify({ platform, userAgent: '' }) },
    }
  );
}
