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
import { SOURCE, load, renderToStaticMarkup } from '../../test/original.mjs';

export { commands, history, model, renderToStaticMarkup, schema, state };

/** What has to be there only once, such as the nodes that both sides of a test have. */
const SHARED =
  /^(prosemirror-(model|state|history|transform)|\.\/schema(\.ts)?)$/;

/** The toolbar on a kind of computer, and the keys of the document, which its page keeps to itself. */
export async function loadEditor(platform) {
  const page = readFileSync(join(SOURCE, 'editor/Page.tsx'), 'utf8');
  const imports = page.match(/^import [^;]*;$/gm);
  const [keys] = page.match(/^const keys = keymap\(\{[\s\S]*?^\}\);$/m);
  return load(
    `${imports.join('\n')}
${keys}
import { ToolbarControls } from './Toolbar';
const plugins = [keys, keymap(baseKeymap)];
export { plugins, ToolbarControls };`,
    {
      folder: 'editor',
      once: SHARED,
      define: { navigator: JSON.stringify({ platform, userAgent: '' }) },
    }
  );
}
