// The original's functions, with their answers in the form that ours give.
import { createRequire } from 'node:module';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const app = realpathSync(
  fileURLToPath(new URL('../../../../apps/page', import.meta.url))
);
const load = (path) => import(pathToFileURL(join(app, path)).href);
export const { schema } = await load('src/editor/schema.ts');
const { parseMarkdown } = await load('src/editor/markdown.ts');
const { serializeMarkdown } = await load('src/editor/serializeMarkdown.ts');
export const require = createRequire(join(app, 'package.json'));

/** A document as JSON, or the line and the column of a mistake, or nothing. */
export function read(text, way) {
  let doc;
  try {
    doc = parseMarkdown(text, way);
  } catch (error) {
    if (!error.ruleId) throw error;
    const [, line, column] =
      /\((\d+):(\d+)-\d+:\d+\)$/.exec(error.message) ?? [];
    return {
      line: error.line ?? Number(line),
      column: error.column ?? Number(column),
    };
  }
  doc?.check();
  return doc ? doc.toJSON() : null;
}
/** A node that is given as JSON, written as Markdown. */
export const write = (node, form, landscape) =>
  serializeMarkdown(schema.nodeFromJSON(node), form, landscape || undefined);
