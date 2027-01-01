// Where the cursor is among the components of a document, as the editor knows it. While a tab or a button has the focus, the
// selection of the browser is somewhere else.
import { schema } from '../../../../doc/markdown/test/original.mjs';

/** The innermost component around the cursor, by its number in the document, or -1 without one. */
function around({ document, selection }) {
  const head = selection.head ?? selection.anchor ?? 0;
  let [found, n] = [-1, -1];
  schema.nodeFromJSON(document).descendants((node, pos) => {
    if (!/^mdx_(?:component|span)$/.test(node.type.name)) return;
    n++;
    if (pos < head && head < pos + node.nodeSize) found = n;
  });
  return found;
}

/** Whether the cursor is in a tab that isn't the open one. */
export async function isCursorHidden(page) {
  const n = around(await page.evaluate(() => globalThis.tests.now()));
  return page.evaluate((n) => globalThis.tests.isHidden(n), n);
}
